import {createHash} from 'node:crypto';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const docId=/^[A-Za-z0-9_-]{10,160}$/;
const sources={klant_profielen:'Klantprofiel',targets:'Voedingsdoelen',programs:'Trainingsprogramma’s',daily_logs:'Dagelijkse check-ins',nutrition_logs:'Voeding',workout_logs:'Trainingen',body_metrics:'Metingen en voortgang',weekly_summaries:'Reflecties',feedback:'Coachfeedback',coach_notes:'Coachnotities',personal_meals:'Mijn maaltijden',dag_summaries:'Dagsamenvattingen'};
const data=result=>{if(result.error)throw Error('Database unavailable');return result.data;};
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
class BackupError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new BackupError(status,message);};
export function backupReport(snapshot){
 const label=key=>({eiwit:'Eiwit (g)',vet:'Vet (g)',kh:'Koolhydraten (g)',kcal:'Calorieën',grams:'Portie (g)',sets:'Sets',reps:'Herhalingen',weight_kg:'Gewicht (kg)',duration_min:'Duur (min)',distance_km:'Afstand (km)',name:'Naam',maaltijd:'Maaltijd',text:'Tekst',datum:'Datum',items:'Ingrediënten'}[key]||key.replaceAll('_',' '));
 const omit=new Set(['user_id','created_by','author_id','set_by','request_id','asset_id','photoPath','photoUrl','_migration','_gezondheid','legacyPhotoUrl','remember','timestamp','_sheets','klant_email','email','_raw_begeleidingstype']);
 function details(value,depth=0){if(value==null)return '—';if(typeof value!=='object')return String(value);if(depth>8)return JSON.stringify(value);if(Array.isArray(value))return value.map((v,i)=>`${i+1}. ${details(v,depth+1)}`).join('\n');return Object.entries(value).filter(([k])=>!omit.has(k)).map(([k,v])=>`${'  '.repeat(depth)}${label(k)}: ${details(v,depth+1)}`).join('\n');}
 const lines=[`MDK LOGGEN 2 — ${snapshot.client.voornaam||snapshot.client.email}`,snapshot.client.email,`Klant-ID: ${snapshot.client.id}`,'Automatische privékopie. Wijzigingen maak je in Loggen 2.','Volledige brongegevens staan ook in het JSON-archief in deze klantmap.',''];
 for(const [table,title] of Object.entries(sources)){lines.push(title.toUpperCase(), '');const rows=snapshot.records[table]||[];if(!rows.length)lines.push('Nog geen gegevens.');for(const row of rows){lines.push(`${row.log_date||row.week||row.valid_from||row.summary_date||row.created_at||row.updated_at||''} · #${row.id||row.user_id}`,details(row.data||{}),'');}lines.push('');}
 return lines.join('\n');
}
export function createBackupHandler({serverClient,verifyIdentity,coachId,googleSubject,googleAudience,now=()=>new Date()}){
 return async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost'),action=url.pathname.split('/').at(-1);
  if(!['clients','snapshot','confirm'].includes(action))fail(404,'Onbekende back-upactie.');
  if(req.method!==(action==='confirm'?'POST':'GET'))fail(405,'Ongeldige methode.');
  if(!UUID.test(coachId||'')||!googleSubject||!googleAudience)fail(503,'Google-back-up is nog niet verbonden.');
  const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];if(!token)fail(401,'Google-identiteit ontbreekt.');
  let claims;try{claims=await verifyIdentity(token,googleAudience);}catch{fail(401,'Google-identiteit is niet geldig.');}
  if(claims?.sub!==googleSubject||claims?.aud!==googleAudience||claims?.email_verified!==true)fail(403,'Deze Google-identiteit heeft geen toegang.');
  const coach=data(await serverClient.from('profiles').select('id,role').eq('id',coachId).maybeSingle());if(coach?.role!=='coach')fail(403,'De coachkoppeling is niet actief.');
  if(action==='clients'){
   const rows=[];for(let offset=0;;offset+=500){const page=data(await serverClient.from('profiles').select('id,voornaam,email').eq('coach_id',coachId).eq('role','client').is('geanonimiseerd_op',null).order('id').range(offset,offset+499));rows.push(...page);if(page.length<500)break;}return send(res,200,{ok:true,clients:rows});
  }
  const clientId=url.searchParams.get('client_id');if(!UUID.test(clientId||''))fail(400,'Ongeldige klant.');
  const client=data(await serverClient.from('profiles').select('id,voornaam,email').eq('id',clientId).eq('coach_id',coachId).eq('role','client').maybeSingle());if(!client)fail(403,'Deze klant hoort niet bij deze coach.');
  if(action==='confirm'){
   let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>1500)fail(413,'Verzoek te groot.');}let body;try{body=JSON.parse(text);}catch{fail(400,'Ongeldige bevestiging.');}
   if(!docId.test(body.document_id||'')||!docId.test(body.folder_id||'')||!/^[a-f0-9]{64}$/.test(body.source_hash||''))fail(400,'Ongeldige back-upverwijzing.');
   data(await serverClient.from('backup_documents').upsert({user_id:clientId,coach_id:coachId,document_id:body.document_id,folder_id:body.folder_id,source_hash:body.source_hash,last_synced_at:now().toISOString()}));return send(res,200,{ok:true});
  }
  const records=Object.fromEntries(await Promise.all(Object.keys(sources).map(async table=>{
   const rows=[];let after=null;const key=table==='klant_profielen'?'user_id':'id';
   for(;;){let q=serverClient.from(table).select('*').eq('user_id',clientId).order(key).limit(200);if(after!==null)q=q.gt(key,after);const page=data(await q);rows.push(...page);if(page.length<200)break;after=page.at(-1)[key];if(rows.length>50000)fail(413,'Deze back-up vereist een groter exportvenster. De vorige kopie blijft behouden.');}
   return [table,rows];
  })));
  // Re-check assignment before releasing data collected by a privileged client.
  const stillAssigned=data(await serverClient.from('profiles').select('id').eq('id',clientId).eq('coach_id',coachId).eq('role','client').maybeSingle());if(!stillAssigned)fail(403,'De klantkoppeling is gewijzigd.');
  const snapshot={version:1,client,records},json=JSON.stringify(snapshot),hash=createHash('sha256').update(json).digest('hex');
  if(Buffer.byteLength(json)>2200000)fail(413,'Deze back-up is te groot voor één export. De vorige kopie blijft behouden.');
  const report=backupReport(snapshot);send(res,200,{ok:true,snapshot,source_hash:hash,generated_at:now().toISOString(),report:report.length>700000?report.slice(0,650000)+'\n\nHet volledige logboek staat in het JSON-archief in deze klantmap.\n':report});
 }catch(error){send(res,error.status||503,{ok:false,error:error instanceof BackupError?error.message:'Back-up ophalen niet bevestigd. De bestaande Google-kopie blijft behouden.'});}};
}
