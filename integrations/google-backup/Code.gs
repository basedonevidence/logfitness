// Isolated MDK Loggen 2 backup. Access is limited to files created by this script.
const MDK_URL = 'https://app.example.com/api/v2/backup/';
function verbindGoogle() {
  const token = ScriptApp.getIdentityToken();
  if (!token) throw new Error('Geef toestemming voor je Google-identiteit.');
  const claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  console.log(JSON.stringify({audience: claims.aud, subject: claims.sub, email: claims.email}));
}
function startBackups() {
  synchroniseerBackups();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'synchroniseerBackups')) {
    ScriptApp.newTrigger('synchroniseerBackups').timeBased().everyMinutes(15).create();
  }
  console.log('Automatische back-up ingesteld: iedere 15 minuten.');
}
function mdk_(action, payload) {
  const options = {headers:{Authorization:'Bearer ' + ScriptApp.getIdentityToken()},muteHttpExceptions:true};
  if(payload){options.method='post';options.contentType='application/json';options.payload=JSON.stringify(payload);}
  const response=UrlFetchApp.fetch(MDK_URL+action,options),result=JSON.parse(response.getContentText());
  if(response.getResponseCode()!==200||result.ok!==true)throw new Error(result.error||'Back-up niet bevestigd.');
  return result;
}
function folder_(key,name,parent) {
  const props=PropertiesService.getScriptProperties();let id=props.getProperty(key);
  if(id){const file=Drive.Files.get(id,{fields:'id,trashed'});if(file.trashed)throw new Error('De back-upmap staat in de prullenbak. Herstel de map eerst.');return id;}
  const meta={name:name,mimeType:'application/vnd.google-apps.folder'};if(parent)meta.parents=[parent];
  id=Drive.Files.create(meta,null,{fields:'id'}).id;props.setProperty(key,id);return id;
}
function syncClient_(client,root) {
  const payload=mdk_('snapshot?client_id='+client.id),props=PropertiesService.getScriptProperties(),key='client:'+client.id;
  const folder=folder_(key+':folder',(client.voornaam||client.email)+' — '+client.id.slice(0,8),root);
  let document=props.getProperty(key+':document');
  if(!document){document=Drive.Files.create({name:'MDK Loggen 2 — '+(client.voornaam||client.email),mimeType:'application/vnd.google-apps.document',parents:[folder]},null,{fields:'id'}).id;props.setProperty(key+':document',document);}
  if(Drive.Files.get(document,{fields:'trashed'}).trashed)throw new Error('Het back-updocument staat in de prullenbak. Herstel het document eerst.');
  if(props.getProperty(key+':hash')!==payload.source_hash){
    const archive=folder_(key+':archive','Archief',folder),date=Utilities.formatDate(new Date(),'Europe/Brussels','yyyy-MM-dd');
    const name='Loggen 2 — '+date+'.json',blob=Utilities.newBlob(JSON.stringify({...payload.snapshot,exported_at:payload.generated_at},null,2),'application/json',name);
    const files=Drive.Files.list({q:"'"+archive+"' in parents and trashed = false and name = '"+name+"'",fields:'files(id)',pageSize:2}).files||[];
    if(files.length)Drive.Files.update({},files[0].id,blob);else Drive.Files.create({name:name,parents:[archive]},blob,{fields:'id'});
    const doc=Docs.Documents.get(document),body=doc.body.content,end=body[body.length-1].endIndex-1;
    const text=payload.report+'\nBijgewerkt: '+payload.generated_at+'\nArchief: https://drive.google.com/drive/folders/'+archive+'\n';
    const requests=[];if(end>1)requests.push({deleteContentRange:{range:{startIndex:1,endIndex:end}}});
    requests.push({insertText:{location:{index:1},text:text}});
    requests.push({updateParagraphStyle:{range:{startIndex:1,endIndex:text.indexOf('\n')+1},paragraphStyle:{namedStyleType:'TITLE'},fields:'namedStyleType'}});
    Docs.Documents.batchUpdate({requests:requests,writeControl:{requiredRevisionId:doc.revisionId}},document);
    props.setProperty(key+':hash',payload.source_hash);
  }
  mdk_('confirm?client_id='+client.id,{document_id:document,folder_id:folder,source_hash:payload.source_hash});
}
function synchroniseerBackups() {
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try{
    const start=Date.now(),props=PropertiesService.getScriptProperties(),clients=mdk_('clients').clients;
    const root=folder_('root','MDK Loggen 2 — Back-ups'),offset=Number(props.getProperty('cursor')||0)%Math.max(1,clients.length);let failures=0;
    for(let i=0;i<clients.length;i++){
      const index=(offset+i)%clients.length;
      if(Date.now()-start>240000){props.setProperty('cursor',String(index));break;}
      try{syncClient_(clients[index],root);}catch(error){failures++;console.error('Back-up mislukt voor klant '+clients[index].id+': '+error.message);}
      props.setProperty('cursor',String((index+1)%clients.length));
    }
    console.log('Back-upmap: https://drive.google.com/drive/folders/'+root);
    if(failures)throw new Error(failures+' klantback-up(s) niet bijgewerkt. Bestaande kopieën zijn behouden.');
  }finally{lock.releaseLock();}
}

// Read-only verification: report matches the source, archive exists and sharing is private.
function controleerBackups() {
  const props=PropertiesService.getScriptProperties(),clients=mdk_('clients').clients;
  const triggerCount=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='synchroniseerBackups').length;
  if(triggerCount!==1)throw new Error('Er moet precies één automatische back-uptaak zijn.');
  for(const client of clients){
    const key='client:'+client.id,document=props.getProperty(key+':document'),folder=props.getProperty(key+':folder'),archive=props.getProperty(key+':archive');
    const payload=mdk_('snapshot?client_id='+client.id),doc=Docs.Documents.get(document);
    const content=(doc.body.content||[]).flatMap(e=>e.paragraph?.elements||[]).map(e=>e.textRun?.content||'').join('');
    if(!content.startsWith(payload.report+'\n'))throw new Error('Het document moet nog worden bijgewerkt voor '+client.id);
    for(const id of [props.getProperty('root'),folder,archive,document]){
      const permissions=Drive.Permissions.list(id,{fields:'permissions(type,role,emailAddress)'}).permissions||[];
      if(permissions.length!==1||permissions[0].type!=='user'||permissions[0].role!=='owner'||permissions[0].emailAddress!==Session.getEffectiveUser().getEmail())throw new Error('De back-up wordt gedeeld buiten de eigenaar.');
    }
    const files=Drive.Files.list({q:"'"+archive+"' in parents and trashed = false",fields:'files(id,name)',pageSize:100}).files||[];
    const documents=Drive.Files.list({q:"'"+folder+"' in parents and trashed = false and mimeType = 'application/vnd.google-apps.document'",fields:'files(id)',pageSize:100}).files||[];
    if(!files.length||documents.length!==1)throw new Error('Controleer het archief en het aantal documenten.');
    console.log(JSON.stringify({client_id:client.id,document_id:document,sourceMatches:true,privateOnly:true,archiveFiles:files.length,documents:documents.length,triggerCount:triggerCount}));
  }
}
