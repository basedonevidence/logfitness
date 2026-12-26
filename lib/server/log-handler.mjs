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
//
// Versie 1.1 (22/12/2026). Verzoek en antwoord van elk adres hieronder staan in docs/api-app11.md. Een tekst in het
// antwoord maakt de server zelf, in de taal van het verzoek (`taal`: nl of en); de app toont ze letterlijk.
//   - `dagboek-kaart` (GET): de kaart van één dag, met de vragen die erbij horen (assets/services/dagboek-kaart.js).
//   - `dagboek` (POST): zet losse antwoorden in de check-in van een dag. Anders dan `save` vervangt ze de rij niet:
//     enkel die velden veranderen, ook als een ander toestel op hetzelfde moment schrijft.
//   - `progressie` (GET): één zin over de klant en vier kaarten over 90 dagen; `progressie-gewicht` en
//     `progressie-kracht` (GET): de twee detailpagina's die er nog niet waren (assets/services/progressie-kaart.js).
//   - `opening` (GET): waarmee het MDK’tje een nieuw gesprek opent (assets/services/mdktje-opening.js).
//   - `eten-vaak` (GET): wat de klant vaak eet bij een maaltijd, en wat hij er gisteren at (assets/services/eten-vaak.js).
import {LOG_TABELLEN,LogFout,controleerLog} from '../../assets/services/log-regels.js';
import {behoudGezondheidMerk,controleerGezondheid,voegGezondheidIn} from '../../assets/services/gezondheid-regels.js';
import {today,validateDate} from '../../assets/services/core.js';
import {MAALTIJDEN,dagOverzicht} from '../../assets/services/voeding-rekenen.js';
import {trainingOverzicht,trainingStand} from '../../assets/services/training-rekenen.js';
import {doelenStand,doelenVan} from '../../assets/services/doelen-rekenen.js';
import {beginschermStand} from '../../assets/services/beginscherm-doelen.js';
import {controleerDagboek,dagErbij,dagboekKaart,kaartVanaf,voegDagboekIn} from '../../assets/services/dagboek-kaart.js';
import {progressieGewicht,progressieKracht,progressieStand,vanafDag} from '../../assets/services/progressie-kaart.js';
import {openingenVan} from '../../assets/services/mdktje-opening.js';
import {ETEN_DAGEN,etenVaak} from '../../assets/services/eten-vaak.js';
import {taalUit,zeg} from '../../assets/services/kaart-tekst.js';
import {VELDEN,reeksVan} from '../../assets/features/client/progressie-model.js';
import {buildClientProgress,selectClientSeries,CLIENT_PROGRESS_METRICS} from '../../assets/features/coach/client-progress-model.js';
// De maten bij voeding ("sneetje", "stuk"). Een vaste import: zo reist het bestand zeker mee met de serverfunctie, en
// ontbreekt het, dan laadt deze handler niet. Dat valt op; stil alles in gram zetten niet.
import voedingMaten from '../../data/voeding-maten.json' with {type:'json'};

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

 // Losse antwoorden in de check-in van één dag zetten (versie 1.1). Zelfde weg als bij `gezondheid`: lezen, invoegen
 // en enkel schrijven als de rij sinds het lezen niet veranderde. Twee antwoorden kort na elkaar, of een toestel dat
 // op dat moment stappen aanlevert, overschrijven elkaar zo niet. Opnieuw sturen kan geen kwaad.
 async function dagboek(client,gebruiker,body){
  const taal=taalUit(body.taal),mislukt=zeg(taal,'Je dagboek is niet bewaard. Probeer opnieuw.','Your journal was not saved. Please try again.');
  const userId=await doel(client,gebruiker,body.user_id);
  let logDate,velden;
  try{logDate=validateDate(body.log_date);}catch{fail(400,'VALIDATION',zeg(taal,'Vul een geldige datum in.','Enter a valid date.'),'log_date');}
  // Eén dag speling: de server rekent in Brusselse tijd, een toestel op reis kan al een dag verder zijn.
  if(logDate>dagErbij(today(new Date(now())),1))fail(400,'VALIDATION',zeg(taal,'Een dag in de toekomst kan niet.','A day in the future is not possible.'),'log_date');
  try{velden=controleerDagboek(body.velden,{taal});}
  catch(error){if(error instanceof LogFout)fail(400,'VALIDATION',error.message,error.veld);throw error;}
  for(let poging=0;poging<POGINGEN;poging++){
   const rij=uitkomst(await client.from('daily_logs').select('*').eq('user_id',userId).eq('log_date',logDate).maybeSingle(),mislukt)||null;
   const {data}=voegDagboekIn(rij?.data,velden,{datum:logDate});
   // Er verandert niets. Bestaat de dag niet (enkel wissen), dan komt er ook geen lege rij bij.
   if(!data)return rij??{id:null,user_id:userId,log_date:logDate,data:{},updated_at:null};
   const geschreven=rij
    ?uitkomst(await client.from('daily_logs').update({data}).eq('id',rij.id).eq('user_id',userId).eq('updated_at',rij.updated_at).select('*'),mislukt)
    :uitkomst(await client.from('daily_logs').upsert({user_id:userId,log_date:logDate,data},{onConflict:'user_id,log_date',ignoreDuplicates:true}).select('*'),mislukt);
   if(geschreven?.length)return geschreven[0];
  }
  fail(409,'WRITE_UNCONFIRMED',mislukt);
 }
 const ACTIES={save:bewaar,delete:verwijder,gezondheid,dagboek};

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
 async function alleRijen(client,tabel,userId,kolommen='*',{van=null,tot=null}={}){
  const rijen=[];let na=0;
  for(let blad=0;blad<MAX_BLADZIJDEN;blad++){
   let zoek=client.from(tabel).select(kolommen).eq('user_id',userId).gt('id',na);
   if(van)zoek=zoek.gte('log_date',van);
   if(tot)zoek=zoek.lte('log_date',tot);
   const stuk=uitkomst(await zoek.order('id',{ascending:true}).limit(BLADZIJDE),OPHALEN)||[];
   rijen.push(...stuk);
   if(stuk.length<BLADZIJDE)return rijen;
   na=stuk.at(-1).id;
  }
  return rijen;
 }
 const alleTrainingen=(client,userId)=>alleRijen(client,'workout_logs',userId,'id,log_date,data');
 const wie=(gebruiker,vraag)=>{const userId=vraag.get('user_id')||gebruiker.id;if(!UUID.test(userId))fail(400,'VALIDATION','Ongeldige klant.');return userId;};

 // Een datum uit het verzoek. `vandaag` mag de app meegeven (haar eigen kalenderdag); anders de dag van de server.
 function datumUit(vraag,naam,anders){
  if(!vraag.get(naam))return anders;
  try{return validateDate(vraag.get(naam));}catch{fail(400,'VALIDATION','Vul een geldige datum in.',naam);}
 }
 const vandaagUit=vraag=>datumUit(vraag,'vandaag',today(new Date(now())));

 // De stand voor Progressie.
 // Wie de stand van een ander vraagt, krijgt alleen wat de databank hem laat lezen: voor een vreemde een lege stand.
 async function trainingStandVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag);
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
  const vandaag=vandaagUit(vraag);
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
 // De programma's, nieuwste eerst, zonder hun inhoud: enkel welk actief is en hoe vaak per week.
 const programmasVan=(client,userId)=>client.from('programs').select('id,program_id:data->>program_id,status:data->>status,workouts_per_week:data->workouts_per_week').eq('user_id',userId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(200);
 // De doelen met hun stand. De doelen komen uit de doelenrij die vandaag geldt; de stand uit de laatste
 // metingen en check-ins en uit alle trainingen (een oefendoel meet tegen de zwaarste set ooit).
 async function doelenVanKlant(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag);
  const userId=wie(gebruiker,vraag);
  const laatste=tabel=>client.from(tabel).select('id,log_date,data').eq('user_id',userId).lte('log_date',vandaag).order('log_date',{ascending:false}).limit(400);
  const [doelRijen,metingen,dagboek,trainingen,voeding,programmas]=await Promise.all([
   client.from('targets').select('*').eq('user_id',userId).lte('valid_from',vandaag).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(200),
   laatste('body_metrics'),laatste('daily_logs'),alleTrainingen(client,userId),
   client.from('nutrition_logs').select('id,log_date,data').eq('user_id',userId).eq('log_date',vandaag).limit(1000),
   programmasVan(client,userId),
  ]);
  const versies=uitkomst(doelRijen,OPHALEN)||[],rij=versies[0]||null,gezet=doelenVan(rij?.data||null);
  const bronnen={metingen:uitkomst(metingen,OPHALEN)||[],dagboek:uitkomst(dagboek,OPHALEN)||[],trainingen,voeding:uitkomst(voeding,OPHALEN)||[],programmas:uitkomst(programmas,OPHALEN)||[]};
  return {user_id:userId,vandaag,geldig_vanaf:rij?.valid_from??null,door:rij?(rij.data?.authored_by==='client'?'klant':'coach'):null,
   onderhoud_kcal:gezet.onderhoudKcal,
   doelen:doelenStand(rij?.data||null,bronnen,vandaag),beginscherm:beginschermStand(versies,bronnen,vandaag)};
 }

 // ---- versie 1.1 ----------------------------------------------------------------------------------------------
 const doelRijVan=(client,userId,vandaag)=>client.from('targets').select('id,valid_from,data').eq('user_id',userId).lte('valid_from',vandaag).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(1);

 // De kaart van één dag in het Dagboek. De eigen lijst met vragen en het geslacht horen bij het account van de klant
 // zelf: leest een coach mee, dan blijven die onbekend.
 async function dagboekKaartVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),datum=datumUit(vraag,'datum',vandaag),userId=wie(gebruiker,vraag),zelf=userId===gebruiker.id;
  const vanaf=kaartVanaf(vandaag);
  const [recent,dieDag,training,metingen,wegingen,doelRij,kenmerken]=await Promise.all([
   client.from('daily_logs').select('id,log_date,data').eq('user_id',userId).gte('log_date',vanaf).lte('log_date',vandaag).order('log_date',{ascending:true}).limit(100),
   datum>=vanaf&&datum<=vandaag?null:client.from('daily_logs').select('id,log_date,data').eq('user_id',userId).eq('log_date',datum).limit(1),
   client.from('workout_logs').select('id').eq('user_id',userId).eq('log_date',datum).limit(1),
   client.from('body_metrics').select('id,log_date,data').eq('user_id',userId).lt('log_date',datum).order('log_date',{ascending:false}).limit(30),
   client.from('daily_logs').select('id,log_date,data').eq('user_id',userId).lt('log_date',datum).not('data->>gewicht','is',null).order('log_date',{ascending:false}).limit(30),
   doelRijVan(client,userId,vandaag),
   zelf?client.from('klant_kenmerken').select('geslacht').eq('user_id',userId).maybeSingle():null,
  ]);
  const vorig=reeksVan('gewicht',{metingen:uitkomst(metingen,OPHALEN)||[],dagboek:uitkomst(wegingen,OPHALEN)||[]},dagErbij(datum,-1)).at(-1);
  return dagboekKaart({datum,vandaag,
   dagen:[...(uitkomst(recent,OPHALEN)||[]),...(uitkomst(dieDag,OPHALEN)||[])],
   doelData:(uitkomst(doelRij,OPHALEN)||[])[0]?.data??null,
   eigenVragen:zelf?gebruiker.user_metadata?.dagboek_vragen:null,
   geslacht:uitkomst(kenmerken,OPHALEN)?.geslacht??null,
   vorigGewicht:vorig?{datum:vorig.datum,kg:Math.round(vorig.waarde*10)/10}:null,
   trainingGelogd:(uitkomst(training,OPHALEN)||[]).length>0,
  });
 }

 // Elke weging van de klant, uit Metingen en uit het Dagboek: enkel de velden die een gewicht kunnen dragen, want wie
 // al twee jaar elke dag invult, heeft honderden check-ins.
 const GEWICHT_KOLOMMEN=['id','log_date',...VELDEN.gewicht.sleutels.map(sleutel=>`${sleutel}:data->>${sleutel}`)].join(',');
 async function wegingenVan(client,userId){
  const [metingen,dagboek]=await Promise.all(['body_metrics','daily_logs'].map(async tabel=>(await alleRijen(client,tabel,userId,GEWICHT_KOLOMMEN)).map(({id,log_date,...data})=>({id,log_date,data}))));
  return {metingen,dagboek};
 }
 // Progressie: de zin, de vier kaarten en de laatste regel van de coach. Of de klant zijn kaart Gewicht verborg, staat
 // bij zijn eigen account; een coach ziet het gewicht altijd.
 async function progressieVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),taal=taalUit(vraag.get('taal')),userId=wie(gebruiker,vraag),vanaf=vanafDag(vandaag);
  const [trainingen,wegingen,voeding,doelRij,programmas,feedback]=await Promise.all([
   alleTrainingen(client,userId),wegingenVan(client,userId),
   alleRijen(client,'nutrition_logs',userId,'id,log_date,data',{van:vanaf,tot:vandaag}),
   doelRijVan(client,userId,vandaag),programmasVan(client,userId),
   client.from('feedback').select('id,log_date,data').eq('user_id',userId).eq('status','published').gte('log_date',vanaf).order('log_date',{ascending:false}).order('id',{ascending:false}).limit(1),
  ]);
  // Geen training en geen eten in 90 dagen: logde hij ooit iets, dan is hij geen nieuwe klant.
  const ooitGegeten=voeding.length||trainingen.length?true:(uitkomst(await client.from('nutrition_logs').select('id').eq('user_id',userId).limit(1),OPHALEN)||[]).length>0;
  return progressieStand({trainingen,...wegingen,voeding,ooitGegeten,doelData:(uitkomst(doelRij,OPHALEN)||[])[0]?.data??null,programmas:uitkomst(programmas,OPHALEN)||[],feedback:(uitkomst(feedback,OPHALEN)||[])[0]??null},
   {vandaag,taal,gewichtVerborgen:userId===gebruiker.id&&gebruiker.user_metadata?.gewicht_verborgen===true});
 }
 async function progressieGewichtVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),userId=wie(gebruiker,vraag);
  const [wegingen,doelRij]=await Promise.all([wegingenVan(client,userId),doelRijVan(client,userId,vandaag)]);
  return progressieGewicht({...wegingen,doelData:(uitkomst(doelRij,OPHALEN)||[])[0]?.data??null},{vandaag,taal:taalUit(vraag.get('taal'))});
 }
 async function progressieKrachtVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),userId=wie(gebruiker,vraag);
  return progressieKracht({trainingen:await alleTrainingen(client,userId)},{vandaag,taal:taalUit(vraag.get('taal'))});
 }

 // Waarmee het MDK’tje een nieuw gesprek opent. De laatste rijen volstaan om te weten wat er vandaag gebeurde en wat
 // de volgende training is. Enkel wie vandaag trainde, vraagt meer: een record meet tegen alles wat ervoor kwam.
 const BRUSSELS_UUR=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Europe/Brussels'});
 async function openingVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),taal=taalUit(vraag.get('taal')),userId=wie(gebruiker,vraag),gevraagdUur=vraag.get('uur');
  if(gevraagdUur&&!/^(?:[01]?\d|2[0-3])$/.test(gevraagdUur))fail(400,'VALIDATION','Geef een uur van 0 tot 23.','uur');
  const uur=Number(gevraagdUur||BRUSSELS_UUR.format(new Date(now())));
  const laatste=(tabel,velden,aantal)=>client.from(tabel).select(['id','log_date',...velden.map(veld=>`${veld}:data->>${veld}`)].join(',')).eq('user_id',userId).order('log_date',{ascending:false}).order('id',{ascending:false}).limit(aantal);
  const [profiel,trainingen,voeding,metingen,dagboek,eten,doelRij,programmas]=await Promise.all([
   client.from('profiles').select('voornaam').eq('id',userId).maybeSingle(),
   laatste('workout_logs',['program_id','workout_id','workout_name','logged_by'],60),laatste('nutrition_logs',['logged_by'],30),laatste('body_metrics',['logged_by'],30),
   client.from('daily_logs').select('id,log_date,data').eq('user_id',userId).order('log_date',{ascending:false}).limit(30),
   client.from('nutrition_logs').select('id,log_date,data').eq('user_id',userId).eq('log_date',vandaag).order('id',{ascending:true}).limit(1000),
   doelRijVan(client,userId,vandaag),programmasVan(client,userId),
  ]);
  const licht=antwoord=>(uitkomst(antwoord,OPHALEN)||[]).map(({id,log_date,...data})=>({id,log_date,data})),recent=licht(trainingen);
  const heeftGetraind=recent.some(rij=>rij.log_date===vandaag),eerder=heeftGetraind?await alleTrainingen(client,userId):[];
  const versies=new Map();
  for(const p of uitkomst(programmas,OPHALEN)||[]){const sleutel=p.program_id||String(p.id);if(!versies.has(sleutel))versies.set(sleutel,p);}
  const actief=[...versies.values()].find(p=>['actief','active'].includes(String(p.status).toLowerCase()));
  const programma=actief&&!heeftGetraind?uitkomst(await client.from('programs').select('id,data').eq('user_id',userId).eq('id',actief.id).maybeSingle(),OPHALEN):null;
  return {openingen:openingenVan({
   voornaam:uitkomst(profiel,OPHALEN)?.voornaam||(userId===gebruiker.id?gebruiker.user_metadata?.voornaam:''),
   trainingen:recent,voeding:licht(voeding),metingen:licht(metingen),dagboek:uitkomst(dagboek,OPHALEN)||[],eten:uitkomst(eten,OPHALEN)||[],
   vandaagGetraind:eerder.filter(rij=>rij.log_date===vandaag),eerder,
   doelData:(uitkomst(doelRij,OPHALEN)||[])[0]?.data??null,programmas:programma?[programma]:[],
  },{vandaag,uur,taal})};
 }

 // Eten toevoegen met één tik: wat de klant bij deze maaltijd vaak eet, en wat hij er de dag ervoor at.
 async function etenVaakVan(client,gebruiker,vraag){
  const vandaag=vandaagUit(vraag),datum=datumUit(vraag,'datum',vandaag),userId=wie(gebruiker,vraag),maaltijd=vraag.get('maaltijd');
  if(!MAALTIJDEN.includes(maaltijd))fail(400,'VALIDATION','Kies ontbijt, lunch, diner of snack.','maaltijd');
  const kolommen='id,log_date,maaltijd:data->>maaltijd,name:data->>name,items:data->items',rijenUit=lijst=>(lijst||[]).map(({id,log_date,...data})=>({id,log_date,data}));
  const [rijen,dagErvoor]=await Promise.all([
   alleRijen(client,'nutrition_logs',userId,kolommen,{van:dagErbij(vandaag,1-ETEN_DAGEN),tot:vandaag}),
   client.from('nutrition_logs').select(kolommen).eq('user_id',userId).eq('log_date',dagErbij(datum,-1)).order('id',{ascending:true}).limit(200),
  ]);
  return etenVaak({rijen:rijenUit(rijen),dagErvoor:rijenUit(uitkomst(dagErvoor,OPHALEN))},
   {datum,maaltijd,maten:voedingMaten.producten,inGram:userId===gebruiker.id&&gebruiker.user_metadata?.porties_in_gram===true,taal:taalUit(vraag.get('taal'))});
 }
 const LEZEN={'dagboek-kaart':dagboekKaartVan,opening:openingVan,'eten-vaak':etenVaakVan,progressie:progressieVan,'progressie-gewicht':progressieGewichtVan,'progressie-kracht':progressieKrachtVan,doelen:doelenVanKlant,'voeding-dag':voedingDag,'training-stand':trainingStandVan,training:trainingVan,voortgang:voortgangVan};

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
