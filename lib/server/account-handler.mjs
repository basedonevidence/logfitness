import {timingSafeEqual} from 'node:crypto';
// De rechten van de klant uit de AVG, in de app zelf (26/11/2026, DPIA M17; ook een eis van de App Store en Google Play):
// - export: alles wat over hem bewaard is, als één JSON-bestand (recht op inzage en overdraagbaarheid, art. 15 en 20).
//   Gelezen met zijn eigen sessie: de rijbeveiliging geeft alleen zijn eigen rijen, precies wat hij ook in de app ziet.
// - verwijder: zijn account met al zijn gegevens (recht op wissen, art. 17). Eerst zijn foto's en rapporten uit de opslag, dan het
//   account; de databank ruimt de rest op (on delete cascade vanaf profiles). Alleen een klant kan dit voor zichzelf;
//   een coach of beheerder niet via de app. Een bevestiging met het woord VERWIJDER is verplicht.
// De kopie zonder naam van chatgesprekken (mdktje_anonieme_gesprekken) is niet aan het account gekoppeld en blijft.
// - anonimiseer: de nachtelijke taak van Vercel Cron (DPIA M14, beslissing Maxime 26/11/2026). Wie 2 jaar niet
//   aanmeldde en niets logde, wordt anoniem: zie supabase/migrations/20261127090000_anonimiseren_na_2_jaar.sql.
//   Alleen met het geheim van Vercel Cron (CRON_SECRET). Zolang ANONIMISEREN niet op "aan" staat, telt de taak alleen.
export const EXPORT_TABELLEN=Object.freeze([
 ['profiles','id','*'],
 ['klant_profielen','user_id','*'],['klant_kenmerken','user_id','*'],['consents','user_id','*'],
 ['targets','user_id','*'],['programs','user_id','*'],
 ['daily_logs','user_id','*'],['nutrition_logs','user_id','*'],['workout_logs','user_id','*'],['body_metrics','user_id','*'],
 ['feedback','user_id','*'],['dag_summaries','user_id','*'],['weekly_summaries','user_id','*'],
 ['personal_meals','user_id','*'],['mdktje_gesprekken','user_id','*'],
 ['media_assets','owner_id','id,bucket,path,content_type,state,created_at'],
 ['client_reports','user_id','*'],
]);
export const BEVESTIG_WOORD='VERWIJDER';
const FOTO_BUCKET='nutrition-photos',RAPPORT_BUCKET='client-reports';
export const INACTIEF_DAGEN=730,MAX_PER_NACHT=25;
const gelijk=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y);};
const PAGINA=1000,MAX_PAGINAS=20;

class AccountFout extends Error{constructor(status,message,code='ACCOUNT_ERROR'){super(message);this.status=status;this.code=code;}}
const fail=(status,message,code)=>{throw new AccountFout(status,message,code);};
const reply=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
async function leesBody(req,max=2000){
 const delen=[];let grootte=0;
 for await(const deel of req){grootte+=deel.length;if(grootte>max)fail(413,'Het verzoek is te groot.');delen.push(deel);}
 if(!delen.length)return {};
 try{return JSON.parse(Buffer.concat(delen).toString('utf8'));}catch{fail(400,'Gebruik een JSON-verzoek.');}
}

// Alle rijen van één tabel voor deze gebruiker, in pagina's. Een tabel die de klant niet mag lezen of die (nog) niet
// bestaat, komt als lege lijst met een opmerking: de export gaat dan toch door.
async function leesTabel(client,[tabel,kolom,velden],userId){
 const rijen=[];
 for(let p=0;p<MAX_PAGINAS;p++){
  const uit=await client.from(tabel).select(velden).eq(kolom,userId).range(p*PAGINA,p*PAGINA+PAGINA-1);
  if(uit?.error)return {rijen,opmerking:'niet te lezen'};
  const deel=Array.isArray(uit?.data)?uit.data:[];rijen.push(...deel);
  if(deel.length<PAGINA)return {rijen};
 }
 return {rijen,opmerking:'ingekort: te veel rijen'};
}

// Alle bestanden van één gebruiker uit een opslagmap. Een map die op deze databank nog niet bestaat, heeft niets te wissen.
async function wisMap(serverClient,bucket,userId){
 for(let ronde=0;ronde<50;ronde++){
  const lijst=await serverClient.storage.from(bucket).list(userId,{limit:100});
  if(/bucket not found/i.test(lijst?.error?.message||''))return;
  if(lijst?.error)throw Error('lijst');
  const namen=(Array.isArray(lijst?.data)?lijst.data:[]).map(o=>o?.name).filter(Boolean);
  if(!namen.length)return;
  const weg=await serverClient.storage.from(bucket).remove(namen.map(n=>`${userId}/${n}`));
  if(weg?.error)throw Error('verwijderen');
 }
}

// Eén klant anoniem maken: de rapporten (PDF met naam) uit de opslag, het account blokkeren, dan de databank.
// Elke stap mag opnieuw: lukt er een niet, dan probeert de volgende nacht het opnieuw.
async function anonimiseerEen(serverClient,{id,rapporten}){
 const paden=(Array.isArray(rapporten)?rapporten:[]).filter(Boolean);
 if(paden.length){const weg=await serverClient.storage.from(RAPPORT_BUCKET).remove(paden);if(weg?.error)throw Error('rapporten');}
 const blok=await serverClient.auth.admin.updateUserById(id,{ban_duration:'876000h',user_metadata:{}});
 if(blok?.error)throw Error('account');
 const uit=await serverClient.rpc('anonimiseer_klant',{p_id:id,p_dagen:INACTIEF_DAGEN});
 if(uit?.error)throw Error('databank');
 return uit.data||{};
}
async function anonimiseerNacht({req,res,serverClient,cronSecret,aan,log}){
 if(req.method!=='GET'){res.setHeader?.('Allow','GET');fail(405,'Gebruik GET.');}
 const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];
 if(!cronSecret||!token||!gelijk(token,cronSecret))fail(401,'Geen toegang.','ANONIEM_GEEN_TOEGANG');
 if(!serverClient)fail(503,'Dit lukte nu niet.','ANONIEM_UIT');
 const lijst=await serverClient.rpc('anonimiseren_kandidaten',{p_dagen:INACTIEF_DAGEN,p_max:MAX_PER_NACHT});
 if(lijst?.error)fail(503,'Dit lukte nu niet.','ANONIEM_LIJST');
 const kandidaten=(Array.isArray(lijst.data)?lijst.data:[]).filter(r=>r?.id);
 if(!aan){log(`anonimiseren: ${kandidaten.length} klant(en) komen in aanmerking; de taak staat uit en past niets aan`);reply(res,200,{ok:true,data:{aan:false,kandidaten:kandidaten.length}});return;}
 let gedaan=0,mislukt=0;const mappen=[];
 for(const klant of kandidaten){
  try{const uit=await anonimiseerEen(serverClient,klant);if(uit.gedaan){gedaan++;if(uit.backup_map)mappen.push(uit.backup_map);}}
  catch(fout){mislukt++;log(`anonimiseren: een klant lukte niet (${fout.message})`);}
 }
 log(`anonimiseren: ${gedaan} klant(en) anoniem gemaakt, ${mislukt} mislukt${mappen.length?`; Google-back-upmappen om te verwijderen: ${mappen.join(', ')}`:''}`);
 reply(res,200,{ok:true,data:{aan:true,kandidaten:kandidaten.length,gedaan,mislukt,backup_mappen:mappen}});
}

export function createAccountHandler({userClientForToken,serverClient,cronSecret=null,anonimiserenAan=false,now=()=>new Date(),log=()=>{}}={}){
 return async function(req,res){
  try{
   const action=new URL(req.url,'http://localhost').pathname.split('/').at(-1);
   if(action==='anonimiseer'){await anonimiseerNacht({req,res,serverClient,cronSecret,aan:anonimiserenAan,log});return;}
   if(!['export','verwijder'].includes(action))fail(404,'Deze actie bestaat niet.');
   if(req.method!=='POST'){res.setHeader?.('Allow','POST');fail(405,'Gebruik POST.');}
   const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];if(!token)fail(401,'Log opnieuw in.');
   const client=await userClientForToken(token);const auth=await client.auth.getUser(token);
   if(auth.error||!auth.data?.user?.id)fail(401,'Log opnieuw in.');
   const user=auth.data.user;
   const profiel=await client.from('profiles').select('id,role').eq('id',user.id).maybeSingle();
   if(profiel?.error||!profiel?.data)fail(403,'Je account heeft geen toegang.');
   const input=await leesBody(req);
   if(action==='export'){
    const tabellen={},opmerkingen={};
    for(const tabel of EXPORT_TABELLEN){const {rijen,opmerking}=await leesTabel(client,tabel,user.id);tabellen[tabel[0]]=rijen;if(opmerking)opmerkingen[tabel[0]]=opmerking;}
    reply(res,200,{ok:true,data:{gemaakt:now().toISOString(),account:{id:user.id,email:user.email||null},verantwoordelijke:'MDK Coaching BV, Tuinwijk 8, 8730 Beernem, BE0779.246.728',tabellen,...(Object.keys(opmerkingen).length?{opmerkingen}:{})}});
    return;
   }
   // verwijder
   if(profiel.data.role!=='client')fail(403,'Een coach of beheerder verwijdert zijn account niet via de app.','ACCOUNT_STAF');
   if(input?.bevestig!==BEVESTIG_WOORD)fail(400,'Typ VERWIJDER om te bevestigen.','ACCOUNT_BEVESTIG');
   if(!serverClient)fail(503,'Je account kon nu niet verwijderd worden. Probeer later opnieuw.','ACCOUNT_UIT');
   // De bestanden eerst, want die ruimt de databank niet zelf op: de foto's en de rapporten (PDF met naam).
   try{for(const bucket of [FOTO_BUCKET,RAPPORT_BUCKET])await wisMap(serverClient,bucket,user.id);}
   catch{log('account: foto\'s of rapporten niet verwijderd');fail(503,'Je account kon nu niet verwijderd worden. Probeer later opnieuw.','ACCOUNT_FOTOS');}
   const weg=await serverClient.auth.admin.deleteUser(user.id);
   if(weg?.error){log(`account: verwijderen mislukt (${String(weg.error.message||'').slice(0,80)})`);fail(503,'Je account kon nu niet verwijderd worden. Probeer later opnieuw.','ACCOUNT_VERWIJDEREN');}
   log('account: een klant verwijderde zijn account');
   reply(res,200,{ok:true,data:{verwijderd:true}});
  }catch(error){
   const bekend=error instanceof AccountFout;
   reply(res,bekend?error.status:503,{ok:false,error:{code:bekend?error.code:'ACCOUNT_ERROR',message:bekend?error.message:'Dit lukte nu niet. Probeer later opnieuw.'}});
  }
 };
}
