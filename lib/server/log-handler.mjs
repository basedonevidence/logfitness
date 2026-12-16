// De schrijfweg voor de vier logsoorten: daglog, voeding, workout en meting (10/12/2026).
//
// Waarom: tot nu schreef de browser deze rijen zelf in de databank. De databank bewaakte wie wat
// mag schrijven, maar wat er in een log stond, controleerde alleen de pagina. Deze route is de
// eerste stap naar een API-laag die elke app gebruikt (web nu, een smartphone-app later): de
// inhoudscontrole (assets/services/log-regels.js) draait hier, op de server.
//
// Afspraken:
//   - De gebruiker komt uit de bevestigde sessie, nooit uit het verzoek. `user_id` in het verzoek
//     zegt alleen voor wie een coach schrijft.
//   - Er wordt geschreven met de aanmelding van de gebruiker zelf, niet met de servicesleutel. De
//     toegangsregels in de databank blijven dus de laatste grens: een fout hier geeft niemand
//     toegang tot de logs van een ander.
//   - Zelfde gedrag als de vroegere schrijfweg in core.js: daglog en meting overschrijven de rij
//     van die dag, voeding en workout krijgen een aanvraag-id zodat opnieuw proberen geen dubbele
//     rij maakt, verwijderen kan alleen bij voeding.
//   - Lezen blijft rechtstreeks: daar doet de databank haar werk al.
//   - Uitzondering (fase 2): de actie voeding-dag (GET) leest één dag en rekent ze uit met de
//     regels van assets/services/voeding-rekenen.js: totaal, doelen, stand en de som per maaltijd.
//     Een app hoeft die regels zo niet zelf te kennen.
//   - Zelfde uitzondering voor training (11/12/2026), met de regels van assets/services/training-rekenen.js:
//     `training-stand` (GET) geeft de stand voor Progressie (trainingen en volume van de laatste 30 dagen,
//     nieuwe records, elke oefening met haar beste waarden en haar verloop); `training` (GET, met `id`)
//     geeft één training in cijfers, met de records die ze opleverde.
//   - `voortgang` (GET, 11/12/2026): de reeksen achter de grafieken van de coach (lichaam, kracht, volume,
//     welzijn, voeding) en de laatste stand per meetwaarde, met het model dat het coachportaal zelf gebruikt
//     (assets/features/coach/client-progress-model.js). Met `metric` komt alleen die ene grafiek terug.
//   - `doelen` (GET, 11/12/2026): de doelen van de klant (gewicht, vetpercentage, spiermassa, een gewicht op een
//     oefening, workouts dit jaar, stappen) met hun stand: wat er laatst gelogd is, met de datum, en hoe ver het
//     nog is (assets/services/doelen-rekenen.js). `beginscherm` is de kaart op het beginscherm: het
//     hoofddoel en de kleine doelen die de coach koos (assets/services/beginscherm-doelen.js).
//   - Actie `gezondheid` (10/12/2026): een toestel levert stappen, slaap, gewicht, rusthartslag en HRV
//     per dag aan. Anders dan `save` vervangt ze de check-in niet: alleen die velden worden gezet, en
//     wat de klant met de hand invulde blijft staan (assets/services/gezondheid-regels.js).
import {LOG_TABELLEN,LogFout,controleerLog} from '../../assets/services/log-regels.js';
import {behoudGezondheidMerk,controleerGezondheid,voegGezondheidIn} from '../../assets/services/gezondheid-regels.js';
import {today,validateDate} from '../../assets/services/core.js';
import {dagOverzicht} from '../../assets/services/voeding-rekenen.js';
import {trainingOverzicht,trainingStand} from '../../assets/services/training-rekenen.js';
import {doelenStand,doelenVan} from '../../assets/services/doelen-rekenen.js';
import {beginschermStand} from '../../assets/services/beginscherm-doelen.js';
import {buildClientProgress,selectClientSeries,CLIENT_PROGRESS_METRICS} from '../../assets/features/coach/client-progress-model.js';

class LogError extends Error{constructor(status,code,message,veld=null){super(message);this.status=status;this.code=code;this.veld=veld;}}
const fail=(status,code,message,veld)=>{throw new LogError(status,code,message,veld);};
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY=100_000;
const gewoonObject=w=>w!==null&&typeof w==='object'&&!Array.isArray(w);
// Een rij-id is een oplopend geheel getal; als tekst mag het ook, zolang het alleen cijfers zijn.
const rijId=id=>(Number.isSafeInteger(id)&&id>0)||(typeof id==='string'&&/^[1-9]\d{0,17}$/.test(id));
// Dezelfde vertaling van databankfouten als de datalaag in de browser (resultData in core.js).
const DATABANK={'42501':[403,'Je hebt geen toegang tot deze actie.'],'23505':[409,'Deze registratie bestaat al.'],'23503':[409,'De gekoppelde registratie bestaat niet.'],'23514':[400,'Controleer de ingevulde waarden.'],PGRST116:[404,'De registratie ontbreekt of je hebt geen toegang.']};
function uitkomst(antwoord,bericht){
 if(antwoord?.error){const code=String(antwoord.error.code||'');const bekend=DATABANK[code];if(bekend)fail(bekend[0],code,bekend[1]);fail(502,'SERVICE_ERROR',bericht);}
 return antwoord?.data;
}

async function leesBody(req){
 if(Number(req.headers['content-length'])>MAX_BODY)fail(413,'VALIDATION','Deze registratie is te groot om te bewaren.');
 const stukken=[];let grootte=0;
 for await(const stuk of req){grootte+=stuk.length;if(grootte>MAX_BODY)fail(413,'VALIDATION','Deze registratie is te groot om te bewaren.');stukken.push(stuk);}
 try{const body=JSON.parse(Buffer.concat(stukken).toString('utf8'));if(!gewoonObject(body))throw 0;return body;}
 catch{fail(400,'VALIDATION','Ongeldige registratie.');}
}

export function createLogHandler({userClientForToken,now=()=>Date.now(),limiet={}}={}){
 if(typeof userClientForToken!=='function')throw new Error('Log handler dependencies are required.');
 // Een rem per gebruiker, zolang dit serverexemplaar warm blijft. Ruim genoeg voor een wachtrij die
 // na een dag zonder verbinding in één keer leegloopt.
 const L={perGebruiker:300,venster:60_000,...limiet};
 const stempels=new Map();
 function neem(id){
  const t=now(),lijst=(stempels.get(id)||[]).filter(s=>s>t-L.venster);
  if(lijst.length>=L.perGebruiker){stempels.set(id,lijst);return false;}
  lijst.push(t);stempels.set(id,lijst);
  if(stempels.size>5000)for(const [sleutel,waarde] of stempels)if(!waarde.some(s=>s>t-L.venster))stempels.delete(sleutel);
  return true;
 }

 // Voor wie wordt geschreven. Voor een ander schrijven mag alleen een coach of beheerder; of het
 // dan ook zíjn klant is, beslist de databank (private.can_manage) bij het schrijven zelf.
 async function doel(client,gebruiker,userId){
  if(userId===undefined||userId===null||userId===gebruiker.id)return gebruiker.id;
  if(typeof userId!=='string'||!UUID.test(userId))fail(400,'VALIDATION','Ongeldige klant.');
  const profiel=uitkomst(await client.from('profiles').select('id,role').eq('id',gebruiker.id).maybeSingle(),'Je toegang kon niet worden gecontroleerd.');
  if(!profiel||!['coach','admin'].includes(profiel.role))fail(403,'FORBIDDEN','Deze actie is alleen voor je coach.');
  return userId;
 }

 async function bewaar(client,gebruiker,body){
  const tabel=body.table,rij=body.row;
  if(!LOG_TABELLEN.includes(tabel))fail(400,'VALIDATION','Onbekende gegevensbron.');
  if(!gewoonObject(rij)||!gewoonObject(rij.data))fail(400,'VALIDATION','Ongeldige registratie.');
  const userId=await doel(client,gebruiker,rij.user_id);
  let logDate;
  try{logDate=validateDate(rij.log_date);}catch{fail(400,'VALIDATION','Vul een geldige datum in.','log_date');}
  if(rij.id!==undefined&&!rijId(rij.id))fail(400,'VALIDATION','Ongeldige registratie-ID.');
  try{controleerLog(tabel,rij.data,{logDate,vandaag:today(new Date(now()))});}
  catch(error){if(error instanceof LogFout)fail(400,'VALIDATION',error.message,error.veld);throw error;}
  const payload={user_id:userId,log_date:logDate,data:rij.data};
  // Het merkteken van het toestel is van de server: wat er al stond blijft, wat een app meestuurt telt niet.
  if(tabel==='daily_logs'){
   const zoek=client.from('daily_logs').select('data').eq('user_id',userId);
   const oud=uitkomst(await (rij.id?zoek.eq('id',rij.id):zoek.eq('log_date',logDate)).maybeSingle(),'Opslaan is mislukt. Probeer opnieuw.');
   payload.data=behoudGezondheidMerk(rij.data,oud?.data);
  }
  const aanvullen=['nutrition_logs','workout_logs'].includes(tabel);
  if(aanvullen&&!rij.id){
   if(typeof rij.request_id!=='string'||!UUID.test(rij.request_id))fail(400,'VALIDATION','Registratie-ID ontbreekt of is ongeldig. Probeer opnieuw.');
   payload.request_id=rij.request_id;
  }
  if(rij.id)return bevestigd(uitkomst(await client.from(tabel).update(payload).eq('id',rij.id).eq('user_id',userId).select().single(),'Opslaan is mislukt. Probeer opnieuw.'));
  if(aanvullen){
   // Een herhaalde aanvraag geeft de eerst bewaarde rij terug; ze kan de geschiedenis niet stil herschrijven.
   uitkomst(await client.from(tabel).upsert(payload,{onConflict:'user_id,request_id',ignoreDuplicates:true}),'Opslaan is mislukt. Probeer opnieuw.');
   return bevestigd(uitkomst(await client.from(tabel).select('*').eq('user_id',userId).eq('request_id',rij.request_id).single(),'Opslaan werd niet bevestigd. Probeer opnieuw.'));
  }
  return bevestigd(uitkomst(await client.from(tabel).upsert(payload,{onConflict:'user_id,log_date'}).select().single(),'Opslaan is mislukt. Probeer opnieuw.'));
 }
 const bevestigd=rij=>{if(!rij)fail(502,'WRITE_UNCONFIRMED','Opslaan werd niet bevestigd.');return rij;};

 async function verwijder(client,gebruiker,body){
  if(body.table!=='nutrition_logs')fail(403,'FORBIDDEN','Verwijderen niet toegestaan.');
  if(!rijId(body.id))fail(400,'VALIDATION','Ongeldige registratie-ID.');
  const userId=await doel(client,gebruiker,body.user_id);
  const rijen=uitkomst(await client.from('nutrition_logs').delete().eq('id',body.id).eq('user_id',userId).select('id'),'Verwijderen is mislukt. Probeer opnieuw.');
  if(!rijen?.length)fail(409,'WRITE_UNCONFIRMED','Verwijderen niet bevestigd. Herlaad en probeer opnieuw.');
  return rijen[0];
 }

 // Gegevens van een toestel in de check-ins zetten. Per dag: lezen, invoegen volgens de regel wie wint,
 // en alleen schrijven als de rij sinds het lezen niet veranderd is. Is ze wel veranderd (de klant
 // bewaarde net zijn check-in), dan opnieuw lezen en invoegen; zo gaat er niets van de klant verloren.
 const KOLOMMEN='id,log_date,data,updated_at',POGINGEN=3;
 async function gezondheid(client,gebruiker,body){
  const userId=await doel(client,gebruiker,body.user_id);
  let invoer;
  try{const {user_id:_wie,...rest}=body;invoer=controleerGezondheid(rest,{vandaag:today(new Date(now()))});}
  catch(error){if(error instanceof LogFout)fail(400,'VALIDATION',error.message,error.veld);throw error;}
  const mislukt='De gegevens van je toestel zijn niet bewaard. Probeer opnieuw.';
  const op=new Date(now()).toISOString();
  const gelezen=uitkomst(await client.from('daily_logs').select(KOLOMMEN).eq('user_id',userId).in('log_date',invoer.dagen.map(d=>d.log_date)),mislukt)||[];
  const perDag=new Map(gelezen.map(rij=>[rij.log_date,rij]));
  const dagen=[];
  for(const dag of invoer.dagen){
   let rij=perDag.get(dag.log_date)||null,klaar=null;
   for(let poging=0;poging<POGINGEN&&!klaar;poging++){
    if(poging)rij=uitkomst(await client.from('daily_logs').select(KOLOMMEN).eq('user_id',userId).eq('log_date',dag.log_date).maybeSingle(),mislukt)||null;
    const uit=voegGezondheidIn(rij?.data,dag.waarden,{bron:invoer.bron,op,datum:dag.log_date});
    if(!uit.data){klaar=uit;break;}
    const geschreven=rij
     ?uitkomst(await client.from('daily_logs').update({data:uit.data}).eq('id',rij.id).eq('user_id',userId).eq('updated_at',rij.updated_at).select('id'),mislukt)
     :uitkomst(await client.from('daily_logs').upsert({user_id:userId,log_date:dag.log_date,data:uit.data},{onConflict:'user_id,log_date',ignoreDuplicates:true}).select('id'),mislukt);
    if(geschreven?.length)klaar=uit;
   }
   if(!klaar)fail(409,'WRITE_UNCONFIRMED',mislukt);
   dagen.push({log_date:dag.log_date,bewaard:klaar.bewaard,overgeslagen:klaar.overgeslagen,ongewijzigd:klaar.ongewijzigd});
  }
  return {bron:invoer.bron,dagen};
 }
 const ACTIES={save:bewaar,delete:verwijder,gezondheid};

 // Eén dag voeding, uitgerekend. Wie de dag van een ander vraagt, krijgt alleen wat de databank
 // hem laat lezen (zijn eigen klanten); voor al de rest komt er een lege dag terug, geen fout die
 // verraadt of de klant bestaat.
 async function voedingDag(client,gebruiker,vraag){
  let datum;
  try{datum=validateDate(vraag.get('datum')||'');}catch{fail(400,'VALIDATION','Vul een geldige datum in.','datum');}
  const userId=vraag.get('user_id')||gebruiker.id;
  if(!UUID.test(userId))fail(400,'VALIDATION','Ongeldige klant.');
  const [rijen,doelen]=await Promise.all([
   client.from('nutrition_logs').select('*').eq('user_id',userId).eq('log_date',datum).order('id',{ascending:true}).limit(1000),
   // Dezelfde keuze als de web-app: de doelen die vandaag gelden, ook voor een dag in het verleden.
   client.from('targets').select('*').eq('user_id',userId).lte('valid_from',today(new Date(now()))).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(1),
  ]);
  const lijst=uitkomst(rijen,'Gegevens ophalen is mislukt. Probeer opnieuw.')||[];
  const doel=(uitkomst(doelen,'Gegevens ophalen is mislukt. Probeer opnieuw.')||[])[0]||null;
  return {datum,user_id:userId,...dagOverzicht(lijst,doel?.data||null),rijen:lijst};
 }

 // De hele trainingshistoriek van één gebruiker, in bladzijden op oplopende id. Records en verloop
 // vergelijken met alles wat eerder gelogd is, dus een deel van de historiek volstaat niet.
 const BLADZIJDE=1000,MAX_BLADZIJDEN=20,OPHALEN='Gegevens ophalen is mislukt. Probeer opnieuw.';
 async function alleRijen(client,tabel,userId,kolommen='*'){
  const rijen=[];let na=0;
  for(let blad=0;blad<MAX_BLADZIJDEN;blad++){
   const stuk=uitkomst(await client.from(tabel).select(kolommen).eq('user_id',userId).gt('id',na).order('id',{ascending:true}).limit(BLADZIJDE),OPHALEN)||[];
   rijen.push(...stuk);
   if(stuk.length<BLADZIJDE)return rijen;
   na=stuk.at(-1).id;
  }
  return rijen;
 }
 const alleTrainingen=(client,userId)=>alleRijen(client,'workout_logs',userId,'id,log_date,data');
 const wie=(gebruiker,vraag)=>{const userId=vraag.get('user_id')||gebruiker.id;if(!UUID.test(userId))fail(400,'VALIDATION','Ongeldige klant.');return userId;};

 // De stand voor Progressie. `vandaag` mag de app meegeven (haar eigen kalenderdag); anders de dag van de server.
 // Wie de stand van een ander vraagt, krijgt alleen wat de databank hem laat lezen: voor een vreemde een lege stand.
 async function trainingStandVan(client,gebruiker,vraag){
  let vandaag=today(new Date(now()));
  if(vraag.get('vandaag')){try{vandaag=validateDate(vraag.get('vandaag'));}catch{fail(400,'VALIDATION','Vul een geldige datum in.','vandaag');}}
  const userId=wie(gebruiker,vraag);
  return {user_id:userId,...trainingStand(await alleTrainingen(client,userId),vandaag)};
 }

 // Eén training in cijfers: sets, oefeningen, volume en de records die ze opleverde, gemeten tegen al de rest.
 async function trainingVan(client,gebruiker,vraag){
  const id=vraag.get('id')||'';
  if(!rijId(id))fail(400,'VALIDATION','Ongeldige registratie-ID.');
  const userId=wie(gebruiker,vraag);
  const rijen=await alleTrainingen(client,userId);
  const rij=rijen.find(r=>String(r.id)===id);
  if(!rij)fail(404,'NOT_FOUND','De registratie ontbreekt of je hebt geen toegang.');
  return {id:rij.id,user_id:userId,...trainingOverzicht(rij,rijen),rij};
 }
 // De voortgang zoals de coach ze ziet: de laatste stand per meetwaarde en de reeksen achter de grafieken.
 // Zelfde bronnen en zelfde model als het coachportaal; de hele historiek, want een periode is alleen een
 // filter op wat getoond wordt. Zonder `metric` komt het hele model terug; met `metric` (en `range`, en bij
 // kracht `exercise_id`) alleen de stand en die ene grafiek, wat voor een app op een telefoon volstaat.
 const BRONNEN={daily:'daily_logs',weekly:'weekly_summaries',metrics:'body_metrics',workouts:'workout_logs',nutrition:'nutrition_logs'};
 const PERIODES=['14','30','90','365','all'];
 async function voortgangVan(client,gebruiker,vraag){
  let vandaag=today(new Date(now()));
  if(vraag.get('vandaag')){try{vandaag=validateDate(vraag.get('vandaag'));}catch{fail(400,'VALIDATION','Vul een geldige datum in.','vandaag');}}
  const userId=wie(gebruiker,vraag);
  const metric=vraag.get('metric'),range=vraag.get('range')||'30',exerciseId=vraag.get('exercise_id')||undefined;
  if(metric!==null&&!CLIENT_PROGRESS_METRICS.some(m=>m.key===metric))fail(400,'VALIDATION','Kies een bekende grafiek.','metric');
  if(!PERIODES.includes(range))fail(400,'VALIDATION','Kies een geldige periode.','range');
  if(exerciseId!==undefined&&exerciseId.length>200)fail(400,'VALIDATION','Ongeldige oefening.','exercise_id');
  const namen=Object.keys(BRONNEN);
  const gelezen=await Promise.all(namen.map(naam=>alleRijen(client,BRONNEN[naam],userId)));
  const model=buildClientProgress(Object.fromEntries(namen.map((naam,i)=>[naam,gelezen[i]])),{},vandaag);
  if(metric===null)return {user_id:userId,...model};
  const {stats,exercises,latest}=model;
  return {user_id:userId,today:vandaag,stats,exercises,latest,grafiek:selectClientSeries(model,{metric,range,exerciseId,today:vandaag})};
 }
 // De doelen met hun stand. De doelen komen uit de doelenrij die vandaag geldt; de stand uit de laatste
 // metingen en check-ins en uit alle trainingen (een oefendoel meet tegen de zwaarste set ooit).
 async function doelenVanKlant(client,gebruiker,vraag){
  let vandaag=today(new Date(now()));
  if(vraag.get('vandaag')){try{vandaag=validateDate(vraag.get('vandaag'));}catch{fail(400,'VALIDATION','Vul een geldige datum in.','vandaag');}}
  const userId=wie(gebruiker,vraag);
  const laatste=tabel=>client.from(tabel).select('id,log_date,data').eq('user_id',userId).lte('log_date',vandaag).order('log_date',{ascending:false}).limit(400);
  const [doelRijen,metingen,dagboek,trainingen,voeding,programmas]=await Promise.all([
   client.from('targets').select('*').eq('user_id',userId).lte('valid_from',vandaag).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(200),
   laatste('body_metrics'),laatste('daily_logs'),alleTrainingen(client,userId),
   client.from('nutrition_logs').select('id,log_date,data').eq('user_id',userId).eq('log_date',vandaag).limit(1000),
   client.from('programs').select('id,program_id:data->>program_id,status:data->>status,workouts_per_week:data->workouts_per_week').eq('user_id',userId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(200),
  ]);
  const versies=uitkomst(doelRijen,OPHALEN)||[],rij=versies[0]||null,gezet=doelenVan(rij?.data||null);
  const bronnen={metingen:uitkomst(metingen,OPHALEN)||[],dagboek:uitkomst(dagboek,OPHALEN)||[],trainingen,voeding:uitkomst(voeding,OPHALEN)||[],programmas:uitkomst(programmas,OPHALEN)||[]};
  return {user_id:userId,vandaag,geldig_vanaf:rij?.valid_from??null,door:rij?(rij.data?.authored_by==='client'?'klant':'coach'):null,
   onderhoud_kcal:gezet.onderhoudKcal,
   doelen:doelenStand(rij?.data||null,bronnen,vandaag),beginscherm:beginschermStand(versies,bronnen,vandaag)};
 }
 const LEZEN={doelen:doelenVanKlant,'voeding-dag':voedingDag,'training-stand':trainingStandVan,training:trainingVan,voortgang:voortgangVan};

 return async function(req,res){
  try{
   const url=new URL(req.url,'http://localhost');
   const actie=url.pathname.split('/').at(-1);
   const lezen=Object.hasOwn(LEZEN,actie);
   if(!lezen&&!Object.hasOwn(ACTIES,actie))fail(404,'NOT_FOUND','Deze actie bestaat niet.');
   const methode=lezen?'GET':'POST';
   if(req.method!==methode){res.setHeader('Allow',methode);fail(405,'METHOD',`Gebruik ${methode}.`);}
   const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];
   if(!token)fail(401,'AUTH_REQUIRED','Log opnieuw in.');
   const client=await userClientForToken(token);
   const auth=await client.auth.getUser(token);
   const gebruiker=auth?.data?.user;
   if(auth?.error||!gebruiker?.id)fail(401,'AUTH_REQUIRED','Log opnieuw in.');
   if(!neem(gebruiker.id))fail(429,'RATE_LIMIT',lezen?'Te veel aanvragen na elkaar. Wacht een minuut en probeer opnieuw.':'Je bewaart te veel na elkaar. Wacht een minuut en probeer opnieuw.');
   if(lezen){reply(res,200,{ok:true,data:await LEZEN[actie](client,gebruiker,url.searchParams)});return;}
   const body=await leesBody(req);
   reply(res,200,{ok:true,data:await ACTIES[actie](client,gebruiker,body)});
  }catch(error){
   if(error instanceof LogError){reply(res,error.status,{ok:false,error:{code:error.code,message:error.message,...(error.veld?{veld:error.veld}:{})}});return;}
   reply(res,502,{ok:false,error:{code:'SERVICE_ERROR',message:req.method==='GET'?'Gegevens ophalen is mislukt. Probeer opnieuw.':'Opslaan is mislukt. Probeer opnieuw.'}});
  }
 };
}
