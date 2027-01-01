// Jouw MDK’tje (eerder "Vraag je raak"): de klant stelt een vraag, de server stuurt ze met de regels van de masterprompt
// naar DeepSeek en geeft het antwoord terug. Alleen voor aangemelde gebruikers.
//
// Sinds 19/11/2026 (beslissing Maxime) heeft elke klant een MDK’tje, ook wie in begeleiding is (zonder Kompas). Voor
// zo'n klant kan het MDK’tje niets inplannen en niets wijzigen aan zijn schema of zijn voedingsdoelen: de server
// geeft het model voor hem geen hulpmiddel om iets voor te stellen, leest geen voorstel uit het antwoord en stuurt
// dus nooit een kaart mee. Opzoeken in zijn eigen logboek kan wel, onder dezelfde voorwaarden als voor een Kompas-lid.
//
// Naar DeepSeek gaat standaard uitsluitend: de regels en de tekst van het gesprek. Geen naam, e-mail,
// gebruikers-id, doelen of logboek. De sleutel staat alleen op de server (ANTHROPIC_API_KEY).
//
// Sinds 18/11/2026 (beslissing Maxime) bewaart de server van elk gesprek van een klant een kopie zonder naam
// (vraag-anoniem.mjs), tenzij de klant dat bij Meer uitzette. Daar staat geen gebruikers-id, naam of e-mailadres in.
//
// Masterprompt v2 rekent op FEITEN van de klant (doelen, recente logs). Dat staat achter een schakelaar
// (metFeiten, op de server MDK_VRAAG_FEITEN=aan) en is standaard UIT: DeepSeek verwerkt buiten de EU en
// gezondheidsgegevens meesturen is een beslissing van Maxime. Staat de schakelaar aan, dan leest de
// server de feiten via de sessie van de klant zelf (RLS), nooit met de servicesleutel, en gaan ze mee
// zonder naam, e-mail of id: doelen, voeding van 7 dagen (dagtotalen), check-ins van 14 dagen (met de vrije
// notitie), trainingen van 28 dagen (de recentste met elke set) en de actieve schema's met hun oefeningen.
import {CHAT_URL,CLAUDE_MODELLEN} from './claude-vertaling.mjs';
import {geldigGesprek,ANTWOORD_GEFILTERD} from '../../assets/features/client/vraag-model.js';
import {systeemprompt,MASTERPROMPT,MASTERPROMPT_VERSIE} from './vraag-masterprompt.mjs';
import {antwoordTaal,metTaal,geldigeAppTaal} from './vraag-taal.mjs';
import {leesVoorKopie,profielVoorKopie,anoniemeRij} from './vraag-anoniem.mjs';
import {coachVoornaam,JE_COACH} from './vraag-coach.mjs';
import {kompasChatFacts} from './kompas-facts.mjs';
import {today} from '../../assets/services/core.js';
import {openingZonderNaam} from '../../assets/services/mdktje-opening.js';
import {aiToestemmingUit} from '../../assets/features/client/consent-model.js';
import {HULPMIDDELEN,leesAanroepen,voorstelDoelen,voorstelSchema,VOORSTEL_SLOT,VOORSTEL_ZONDER_TEKST,VOORSTEL_AFGEWEZEN,VOORSTEL_NIET_GELEZEN,afgewezenZonderReden} from '../../assets/features/client/mdktje-voorstel.js';
import {ACTIE_HULPMIDDELEN,GRENZEN_ACTIES,ACTIE_ZIN,leesActieAanroepen} from '../../assets/features/client/mdktje-actie.js';
import catalogData from '../../data/exercises.json' with {type:'json'};
import videoIndex from '../../data/exercise-video/index.json' with {type:'json'};
import {teKiezen} from '../../assets/features/oefening-met-video.js';
import {FOTO_GRENZEN,FOTO_TEKSTEN,FOTO_MERK,GRENZEN_FOTO,geldigeFoto,metFotoNotitie} from '../../assets/features/client/mdktje-foto.js';
import {bekijkFoto,BEELD_MODEL} from './vraag-foto.mjs';
import {schermVoorstellen,schermTekst} from '../../assets/features/client/mdktje-scherm.js';
import {OPZOEK_HULPMIDDEL,OPZOEK_GRENZEN,leesOpzoekAanroepen,zoekOp,krimpOpgezocht,logboekBereik} from './vraag-opzoeken.mjs';

// Voorstellen (17/11/2026): een Kompas-lid van wie de doelen en schema's meegeleverd zijn, kan het MDK’tje om een
// aanpassing vragen. Het model krijgt dan twee hulpmiddelen mee. Roept het er een aan, dan kijkt de server het
// voorstel na tegen de echte doelen en schema's van de klant (gelezen met zijn eigen sessie) en tegen de
// oefenlijst, en stuurt het als kaart mee met het antwoord. De server wijzigt zelf niets: de klant tikt in de
// app op Toepassen, en dat loopt langs dezelfde weg als wanneer hij het zelf in de app aanpast.
// De vaste zinnen staan in mdktje-voorstel.js, het deel dat de app ook laadt: zo herkent de app ze letterlijk en
// toont ze ze in de taal van de klant (de server zelf schrijft altijd Nederlands).
export {VOORSTEL_ZONDER_TEKST};
// Schrijft het model zelf niets bij een voorstel (in de metingen van 17/11/2026 was dat bijna altijd zo), dan maakt de
// server de zin uit de reden van het eerste voorstel. Die reden staat dan niet nog eens op de kaart. Zonder reden
// blijft de vaste zin.
export function zinBijVoorstel(voorstellen){
 const eerste=Array.isArray(voorstellen)?voorstellen[0]:null,reden=String(eerste?.reden||'').trim();
 if(!reden)return VOORSTEL_ZONDER_TEKST;
 eerste.reden='';
 return `${/[.!?…]$/.test(reden)?reden:`${reden}.`} ${VOORSTEL_SLOT}`;
}
// Een regel "[Voorstel ...]" is een notitie van de app bij een antwoord van het MDK’tje (wat er getoond is en of de
// klant het toepaste). Typt de klant er zelf een, dan gaat ze niet mee naar het model: in de metingen geloofde het
// een nagemaakte notitie ("door de klant toegepast") boven de FEITEN.
export const NOTITIE_WEG='(regel weggelaten: alleen de app schrijft notities over voorstellen)';
export function zonderNagemaakteNotitie(tekst){return String(tekst??'').replace(/\[\s*(?:voorstel\b|voeding (?:gelogd|klaargezet)\b|training(?: gelogd| bezig|:)|uit de schermafbeelding\b)[^\]\n]*\]?/gi,NOTITIE_WEG);}
export async function leesVoorstelBasis(client,userId,vandaag){
 const lees=async vraag=>{const uit=await vraag;if(uit?.error)throw Error('Database unavailable');return uit?.data||[];};
 const [doelen,programmas]=await Promise.all([
  lees(client.from('targets').select('valid_from,data').eq('user_id',userId).lte('valid_from',vandaag).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(1)),
  lees(client.from('programs').select('id,data').eq('user_id',userId).order('id',{ascending:false}).limit(60)),
 ]);
 return {doelen:doelen[0]?.data||null,programmas};
}

// Sinds 26/11/2026 antwoordt Claude Haiku 5.5 (Anthropic). De handler stelt zijn vraag nog op in de vorm van
// chat-completions; claude-vertaling.mjs zet die om (zie daar waarom). DEEPSEEK_URL is alleen nog het adres waaraan
// die vertaallaag een chatvraag herkent.
export const DEEPSEEK_URL=CHAT_URL;
export const STANDAARD_MODEL=CLAUDE_MODELLEN.chat;
export const STANDAARD_LIMIETEN=Object.freeze({
 // 12 per uur en 30 per dag (advies bij de kostenberekening van 17/11/2026). De telling staat in de databank
 // (functie mdktje_vraag_teller) en geldt dus over alle serverexemplaren heen; een dag is een kalenderdag in België.
 perKlantPerUur:12,perKlantPerDag:30,
 samenPerMinuut:30,                     // alle klanten samen, per serverexemplaar
 maxTokens:500,temperatuur:0.4,wachttijd:25000,maxBytes:24000,maxFeitenTekens:16000,
 // Opzoeken (vraag-opzoeken.mjs): zoekt het model iets op, dan volgt een tweede ronde. Beide rondes samen blijven
 // onder de tijd die de serverfunctie krijgt (vercel.json: 60 seconden).
 wachttijdSamen:50000,maxOpzoekTekens:OPZOEK_GRENZEN.maxTekens,
});

// Vangnet voor een antwoord dat op de lengtegrens is afgebroken: de tekst tot en met de laatste volledige zin.
// Een zin eindigt op . ! ? of …, eventueel gevolgd door een sluitend aanhalingsteken of haakje, en daarna
// witruimte of het einde van de tekst. Geen zinseinde: een punt in een getal (1.5), na een regelnummer vooraan
// een regel (1. Eet ...) of na een gangbare afkorting. Is er geen zinseinde, of blijven er minder dan 40 tekens
// over, dan komt de tekst terug zoals hij was.
const AFKORTINGEN=new Set('bv bijv ca nl o.a m.a.w d.w.z t.o.v i.p.v vs nr evt incl excl max min resp ong'.split(' '));
export function totLaatsteZin(tekst){
 const bron=String(tekst??'').trimEnd();
 for(let i=bron.length-1;i>=0;i--){
  if(!'.!?…'.includes(bron[i]))continue;
  let eind=i+1;while(eind<bron.length&&'"\'”’»)]'.includes(bron[eind]))eind++;
  if(eind<bron.length&&!/\s/.test(bron[eind]))continue;
  if(bron[i]==='.'){
   // regel = wat er op dezelfde regel voor de punt staat; het woord direct voor de punt bepaalt of het een afkorting is.
   // "Max." met hoofdletter is de naam van de coach aan het einde van een zin, geen afkorting.
   const regel=bron.slice(bron.lastIndexOf('\n',i)+1,i),woord=regel.match(/[\p{L}.]+$/u)?.[0]||'';
   if(/^\s*\d+$/.test(regel)||(woord!=='Max'&&AFKORTINGEN.has(woord.toLowerCase())))continue;
  }
  return eind<40?bron:bron.slice(0,eind);
 }
 return bron;
}

// De feiten van één klant, gelezen met zijn eigen sessie: zijn doelen en logboek (kompas-facts.mjs), plus het
// soort klant (Kompas-lid of begeleiding): de regels verschillen per soort. Een coach of beheerder die de chat
// nakijkt heeft geen eigen logboek; het model krijgt dat te horen. `lid` is wat de route al weet uit de
// Kompas-status (dezelfde bron als de keuze welke regels en hulpmiddelen gelden); zonder `lid` leest de functie
// het zelf.
const KLANTTYPE=Object.freeze({lid:'Kompas-lid (traint zelfstandig)',begeleiding:'klant in begeleiding bij een MDK-coach'});
export async function leesKlantFeiten(client,userId,vandaag,{rol='client',lid}={}){
 const feiten=await kompasChatFacts(client,userId,vandaag);
 let klanttype=null;
 if(['coach','admin'].includes(rol))klanttype='coach of beheerder die de chat nakijkt (geen klant: geen eigen doelen of logboek)';
 else if(typeof lid==='boolean')klanttype=lid?KLANTTYPE.lid:KLANTTYPE.begeleiding;
 else try{const r=await client.from('kompas_access').select('mode,grant_status').eq('user_id',userId).maybeSingle();if(!r.error)klanttype=r.data?.mode==='kompas'&&r.data?.grant_status==='active'?KLANTTYPE.lid:KLANTTYPE.begeleiding;}catch{/* onbekend blijft onbekend */}
 return {vandaag,...(klanttype?{klanttype}:{}),...feiten};
}

// Houdt de feiten binnen de grens, zodat een klant die veel logt niet zonder feiten valt. In stappen, van wat
// het minst kost naar wat het meest kost: (1) de oudste trainingen zonder sets, de drie recentste houden ze;
// (2) de schema's zonder hun oefeningen; (3) de vrije notities uit de check-ins; (4) alle trainingen zonder sets.
// Past het dan nog niet, of kent de functie de vorm niet, dan komt er null terug en gaat de vraag zonder feiten.
export function krimpFeiten(feiten,max){
 const past=f=>JSON.stringify(f).length<=max;
 if(!feiten||typeof feiten!=='object')return null;
 if(past(feiten))return feiten;
 const f=structuredClone(feiten),SLEUTEL='trainingen_laatste_28_dagen';
 // Een training met sets heeft per oefening een object; de korte vorm draagt alleen namen.
 const kort=t=>Array.isArray(t?.oefeningen)&&t.oefeningen.some(o=>o&&typeof o==='object')?{datum:t.datum,workout:t.workout,sets:t.oefeningen.reduce((som,o)=>som+String(o?.sets||'').split(', ').filter(Boolean).length,0),oefeningen:t.oefeningen.map(o=>o?.naam).filter(Boolean).slice(0,12)}:t;
 if(Array.isArray(f[SLEUTEL]))for(let i=f[SLEUTEL].length-1;i>=3&&!past(f);i--)f[SLEUTEL][i]=kort(f[SLEUTEL][i]);
 if(!past(f)&&Array.isArray(f.actieve_schemas))f.actieve_schemas=f.actieve_schemas.map(s=>({...s,workouts:(Array.isArray(s?.workouts)?s.workouts:[]).map(w=>typeof w==='string'?w:w?.naam).filter(Boolean)}));
 if(!past(f)&&Array.isArray(f.checkins_laatste_14_dagen))f.checkins_laatste_14_dagen=f.checkins_laatste_14_dagen.map(({notities,...rest})=>rest);
 if(!past(f)&&Array.isArray(f[SLEUTEL]))f[SLEUTEL]=f[SLEUTEL].map(kort);
 return past(f)?f:null;
}

// Met de regel over de foto erbij mag de vraag van de klant iets langer zijn dan wat hij zelf mag typen.
const VRAAG_TEKENS_MET_FOTO=1200+FOTO_GRENZEN.schermTekens+80;
// Versie 1.1 (22/12/2026): het MDK’tje begint zelf, met een zin die de server maakte (GET /api/v2/log/opening). Bij de
// eerste vraag stuurt de app die zin mee in `opening`, zodat "ja" begrepen wordt. Een gesprek met het model begint altijd
// bij de klant; daarom staat er deze regel voor.
const CHAT_GEOPEND=Object.freeze({role:'user',content:'(De klant opent de chat.)'});
// Zo lang mag een vraag met een foto in totaal duren (bekijken en antwoorden samen); de serverfunctie krijgt 60 seconden.
const TIJD_MET_FOTO=56000;
class VraagError extends Error{constructor(status,message,code='VRAAG_ERROR'){super(message);this.status=status;this.code=code;}}
const fail=(status,message,code)=>{throw new VraagError(status,message,code);};
const result=r=>{if(r.error)throw Error('Database unavailable');return r.data;};
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}

// Telt verzoeken in een schuivend venster. vrij() kijkt, neem() boekt.
function teller(max,venster,nu){
 const stempels=new Map();
 const recent=sleutel=>(stempels.get(sleutel)||[]).filter(s=>s>nu()-venster);
 return {
  vrij(sleutel='alles'){return recent(sleutel).length<max;},
  neem(sleutel='alles'){
   const lijst=recent(sleutel);lijst.push(nu());stempels.set(sleutel,lijst);
   if(stempels.size>2000)for(const [k,v] of stempels)if(!v.some(s=>s>nu()-venster))stempels.delete(k);
  },
 };
}

async function body(req,maxBytes){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'Gebruik een JSON-verzoek.');
 let size=0;const parts=[];
 for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>maxBytes)fail(413,'Dit gesprek is te lang geworden. Begin een nieuw gesprek.');parts.push(b);}
 try{const parsed=JSON.parse(Buffer.concat(parts));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();return parsed;}
 catch{fail(400,'Het verzoek is niet geldig.');}
}

// Leest een lijst gebruikers-id's uit een omgevingsvariabele: gescheiden door komma's of witruimte.
export function leesIdLijst(tekst){return String(tekst??'').split(/[\s,]+/).map(s=>s.trim().toLowerCase()).filter(Boolean);}

// zonderLimiet: gebruikers-id's waarvoor de limiet per klant (per uur en per dag) niet geldt. Bedoeld voor een
// testaccount van Maxime, zodat een reeks testvragen na elkaar kan (op de server: MDK_VRAAG_ZONDER_LIMIET).
// De limiet voor alle klanten samen per minuut blijft ook voor die accounts gelden.
// bewaarKopie: schrijft één rij van de kopie zonder naam weg (op de server: met de servicesleutel, want de klant
// heeft geen rechten op die tabel). Zonder die functie komt er geen kopie. leesKopie leest met de sessie van de
// klant of de kopie mag en welke kenmerken erbij horen.
// Heeft de klant Jouw MDK’tje zelf aangezet (sinds 26/11/2026 nodig)? Niet te lezen telt als nee.
export const VRAAG_ZONDER_TOESTEMMING='Jouw MDK’tje staat uit. Zet het aan om je vraag te stellen.';
export async function vraagToestemming(client,userId){
 try{const keuze=await client.from('consents').select('data,created_at').eq('user_id',userId);if(keuze?.error)return false;return aiToestemmingUit(keuze?.data).ai_vraag.aan===true;}
 catch{return false;}
}
// leesCoach: geeft bij het id van een coach zijn naamveld (op de server: coachLezer in vraag-coach.mjs, met de
// servicesleutel, want de klant mag dat profiel niet lezen). Zonder die functie blijven de regels zoals ze geschreven zijn.
// Een voorstel kiest uit dezelfde oefeningen als de schemabouwer.
const KIESBAAR=teKiezen(catalogData.exercises,videoIndex);
export function createVraagHandler({userClientForToken,apiKey,model=STANDAARD_MODEL,masterprompt=MASTERPROMPT,metFeiten=false,leesFeiten=leesKlantFeiten,leesBasis=leesVoorstelBasis,metOpzoeken=true,metActies=true,beeldSleutel=null,beeldModel=BEELD_MODEL,bekijk=bekijkFoto,zoek=zoekOp,leesBereik=logboekBereik,catalogus=KIESBAAR,fetchImpl=fetch,now=()=>Date.now(),limieten={},zonderLimiet=[],bewaarKopie=null,leesKopie=leesVoorKopie,leesCoach=null,log=()=>{}}={}){
 const vrijgesteld=new Set((Array.isArray(zonderLimiet)?zonderLimiet:[]).map(id=>String(id).toLowerCase()));
 const L={...STANDAARD_LIMIETEN,...limieten};
 const beschikbaar=typeof apiKey==='string'&&apiKey.length>0;
 const perUur=teller(L.perKlantPerUur,3600*1000,now),perDag=teller(L.perKlantPerDag,24*3600*1000,now),samen=teller(L.samenPerMinuut,60*1000,now);
 const feitenAan=metFeiten===true;
 // Een foto bekijken kan alleen met de sleutel van OpenAI op de server (dezelfde als voor de maaltijdherkenning).
 const fotoKan=typeof beeldSleutel==='string'&&beeldSleutel.length>0;

 // Lukt het lezen niet of passen de feiten ook ingekort niet binnen de grens, dan gaat de vraag zonder feiten en
 // weet het model dat.
 // Geeft de regels voor dit gesprek, en of het model een voorstel mag doen: alleen voor een Kompas-lid van wie de
 // feiten echt meegaan. Een klant in begeleiding (`lid` is false) krijgt de regels in hun lezing voor begeleiding
 // en nooit een hulpmiddel om iets voor te stellen, met of zonder feiten. Een coach of beheerder die de chat
 // nakijkt, krijgt geen hulpmiddelen.
 // Opzoeken mag voor elke klant van wie de feiten meegaan, Kompas-lid of niet. De feiten krijgen er dan bij
 // sinds wanneer hij logt, zodat het model weet hoe ver terug er iets te vinden is.
 // `coach` is de voornaam van zijn eigen coach (coachVan hieronder).
 async function systeemVoor(client,userId,rol,lid,coach){
  const begeleiding=rol==='client'&&!lid;
  const kaal=()=>systeemprompt(masterprompt,null,{begeleiding,coach});
  const zonder={systeem:kaal(),voorstellen:false,opzoeken:false,metFeiten:false,metOpgezocht:kaal};
  if(!feitenAan)return zonder;
  // Heeft de klant het meesturen van zijn doelen en logboek zelf uitgezet (pagina Meer), dan gaat de vraag zonder
  // feiten. Zonder keuze staat het aan (beslissing Maxime, 13/11/2026). Lukt het lezen van die keuze niet, dan
  // gaat de vraag ook zonder feiten.
  try{
   const keuze=await client.from('consents').select('data,created_at').eq('user_id',userId);
   if(keuze?.error)throw Error('keuze niet gelezen');
   if(!aiToestemmingUit(keuze?.data).ai_vraag.aan)return zonder;
  }catch{log('vraag: toestemming niet gelezen, vraag gaat zonder feiten');return zonder;}
  try{
   let feiten=krimpFeiten(await leesFeiten(client,userId,today(new Date(now())),{rol,...(rol==='client'?{lid}:{})}),L.maxFeitenTekens);if(!feiten)throw Error('te groot');
   const voorstellen=rol==='client'&&lid,opzoeken=metOpzoeken===true&&rol==='client';
   if(opzoeken){
    try{const bereik=await leesBereik(client,userId);if(bereik&&typeof bereik==='object')feiten={...feiten,logboek_sinds:bereik};}
    catch{log('vraag: begin van het logboek niet gelezen');}
   }
   return {systeem:systeemprompt(masterprompt,feiten,{voorstellen,opzoeken,begeleiding,coach}),voorstellen,opzoeken,metFeiten:true,
    // De tweede ronde: dezelfde regels en feiten, met wat er opgezocht is, en zonder het hulpmiddel om te zoeken.
    metOpgezocht:opgezocht=>systeemprompt(masterprompt,feiten,{voorstellen,opgezocht,begeleiding,coach})};
  }catch{log('vraag: feiten niet gelezen, vraag gaat zonder feiten');return zonder;}
 }

 // De coach die het MDK’tje noemt: de hoofdcoach van de klant. Een coach of beheerder die de chat nakijkt, leest zijn
 // eigen naam, zoals zijn klanten. Geen coach, geen naam of niet te lezen: '' ("je coach"), en de vraag gaat gewoon door.
 async function coachVan(profile){
  if(typeof leesCoach!=='function')return undefined;
  if(profile.role!=='client')return coachVoornaam(profile.voornaam);
  if(!profile.coach_id)return '';
  try{return coachVoornaam(await leesCoach(profile.coach_id));}
  catch{log('vraag: naam van de coach niet gelezen');return '';}
 }

 // Maakt van wat het model via een hulpmiddel vraagt een nagekeken voorstel, of een reden waarom het niet kan.
 async function bouwVoorstellen(aanroepen,client,userId,coach){
  const voorstellen=[],afgewezen=[];
  let basis;
  try{basis=await leesBasis(client,userId,today(new Date(now())));}
  catch{log('vraag: doelen en schema’s niet gelezen, geen voorstel');return {voorstellen,afgewezen:[VOORSTEL_NIET_GELEZEN]};}
  for(const {naam,args} of aanroepen){
   const uit=naam==='stel_voedingsdoelen_voor'?voorstelDoelen(args,basis.doelen,{coach}):voorstelSchema(args,basis.programmas,catalogus,{coach});
   if(uit.ok)voorstellen.push({...uit.voorstel,stand:'open'});else{afgewezen.push(uit.fout);log(`vraag: voorstel afgewezen (${naam})`);}
  }
  return {voorstellen,afgewezen};
 }

 // De telling per klant staat in de databank en wordt gelezen met de sessie van de klant zelf. Met boek=true telt
 // de functie er een vraag bij, tenzij een grens bereikt is. Bestaat de functie nog niet of lukt de lezing niet,
 // dan telt dit serverexemplaar zelf, zoals vroeger: de chat blijft dan werken, met een minder strenge grens.
 async function telling(client,userId,boek){
  try{
   const r=await client.rpc('mdktje_vraag_teller',{p_per_uur:L.perKlantPerUur,p_per_dag:L.perKlantPerDag,p_boek:boek});
   const stand=r?.data;
   if(r?.error||!stand||!['ok','uur','dag'].includes(stand.state)||!Number.isInteger(stand.vandaag)||stand.vandaag<0)throw Error('telling niet gelezen');
   return {state:stand.state,rest:Math.max(0,L.perKlantPerDag-stand.vandaag)};
  }catch{
   if(!boek)return {state:'ok',rest:null};
   log('vraag: telling in de databank lukt niet, dit serverexemplaar telt zelf');
   if(!perUur.vrij(userId))return {state:'uur',rest:null};
   if(!perDag.vrij(userId))return {state:'dag',rest:null};
   perUur.neem(userId);perDag.neem(userId);
   return {state:'ok',rest:null};
  }
 }
 // De kopie zonder naam. Wacht hoogstens twee seconden en gooit nooit een fout: het antwoord aan de klant gaat voor.
 const kopieAan=typeof bewaarKopie==='function';
 async function bewaar(kopie,{berichten,antwoord,voornaam,coach,vandaag,metFeiten,metVoorstel,afgekapt,test}){
  if(!kopie)return;
  let klok;
  try{
   await Promise.race([(async()=>{
    const gelezen=await kopie;if(!gelezen?.aan)return;
    const rij=anoniemeRij({berichten,antwoord,voornaam,coach,vandaag,metFeiten,metVoorstel,afgekapt,test,masterprompt:masterprompt===MASTERPROMPT?MASTERPROMPT_VERSIE:'eigen',profiel:profielVoorKopie({kenmerken:gelezen.kenmerken,gewicht:gelezen.gewicht,klanttype:gelezen.klanttype,vandaag,voornaam})});
    if(rij)await bewaarKopie(rij);
   })(),new Promise((_,stop)=>{klok=setTimeout(()=>stop(Error('te traag')),2000);})]);
  }catch{log('vraag: kopie zonder naam niet bewaard');}
  finally{clearTimeout(klok);}
 }
 // Hoeveel vragen er vandaag nog kunnen: alleen mee in het antwoord als de databank het weet.
 const metRest=(data,rest)=>rest===null?data:{...data,rest};

 // hulpmiddelen: de lijst die het model in deze ronde mag gebruiken (leeg = geen).
 async function vraagDeepseek(berichten,systeem,hulpmiddelen=[],wachttijd=L.wachttijd){
  const metHulpmiddelen=hulpmiddelen.some(h=>HULPMIDDELEN.includes(h)),magZoeken=hulpmiddelen.includes(OPZOEK_HULPMIDDEL),metActies=hulpmiddelen.some(h=>ACTIE_HULPMIDDELEN.includes(h));
  let response;
  try{
   response=await fetchImpl(DEEPSEEK_URL,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(wachttijd),
    headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:`Bearer ${apiKey}`},
    // thinking uit: korte, snelle antwoorden; zonder die regel denkt het model standaard lang na.
    body:JSON.stringify({model,messages:[{role:'system',content:systeem},...berichten],thinking:{type:'disabled'},max_tokens:L.maxTokens,temperature:L.temperatuur,stream:false,...(hulpmiddelen.length?{tools:hulpmiddelen}:{})}),
   });
  }catch{log('vraag: AI-dienst onbereikbaar of te traag');fail(503,'Het antwoord laat te lang op zich wachten. Probeer het zo opnieuw.','VRAAG_TRAAG');}
  if(!response.ok){
   log(`vraag: AI-dienst HTTP ${response.status}`);
   // 401 = sleutel fout, 402 = tegoed op: dat lost de klant niet op door opnieuw te proberen.
   if(response.status===401||response.status===402)fail(503,'Jouw MDK’tje is even niet beschikbaar. Stel je vraag gerust aan je coach.','VRAAG_UIT');
   fail(503,'Het is even druk. Probeer het zo opnieuw.','VRAAG_DRUK');
  }
  let data;try{data=await response.json();}catch{fail(503,'Het antwoord kwam niet goed door. Probeer het zo opnieuw.','VRAAG_DRUK');}
  const keuze=data?.choices?.[0],tekst=typeof keuze?.message?.content==='string'?keuze.message.content.trim():'';
  if(keuze?.finish_reason==='content_filter')return {antwoord:ANTWOORD_GEFILTERD,afgekapt:false,aanroepen:[],zoekvragen:[],acties:[]};
  // Een hulpmiddel aangeroepen: dan mag de tekst leeg zijn, het voorstel is het antwoord. Een zoekvraag is geen
  // antwoord: de server zoekt op en vraagt het model daarna opnieuw.
  const aanroepen=metHulpmiddelen?leesAanroepen(keuze?.message):[],zoekvragen=magZoeken?leesOpzoekAanroepen(keuze?.message):[];
  // Een actie (voeding klaarzetten, training starten): de app toont ze; de tekst mag dan leeg zijn.
  const acties=metActies?leesActieAanroepen(keuze?.message):[];
  if(zoekvragen.length)return {antwoord:'',afgekapt:false,aanroepen:[],zoekvragen,acties:[]};
  if(!tekst&&(aanroepen.length||acties.length))return {antwoord:'',afgekapt:false,aanroepen,zoekvragen:[],acties};
  if(!tekst)fail(503,'Er kwam geen antwoord terug. Probeer het zo opnieuw.','VRAAG_DRUK');
  // Afgebroken op de lengtegrens: het antwoord eindigt op de laatste volledige zin en de app zet er zijn notitie onder.
  const afgekapt=keuze?.finish_reason==='length';
  return {antwoord:(afgekapt?totLaatsteZin(tekst):tekst).slice(0,6000),afgekapt,aanroepen,zoekvragen:[],acties};
 }

 return async function(req,res){
  try{
   const action=new URL(req.url,'http://localhost').pathname.split('/').at(-1);
   if(!['chat','status'].includes(action))fail(404,'Deze actie bestaat niet.');
   const methode=action==='chat'?'POST':'GET';
   if(req.method!==methode){res.setHeader('Allow',methode);fail(405,`Gebruik ${methode}.`);}
   const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];if(!token)fail(401,'Log opnieuw in.');
   const client=await userClientForToken(token);const auth=await client.auth.getUser(token);if(auth.error||!auth.data?.user?.id)fail(401,'Log opnieuw in.');
   const user=auth.data.user;
   // De voornaam van een klant gaat nergens naartoe: hij dient alleen om hem uit de kopie zonder naam te halen.
   const profile=result(await client.from('profiles').select('id,role,voornaam,coach_id').eq('id',user.id).maybeSingle());if(!profile||!['client','coach','admin'].includes(profile.role))fail(403,'Je account heeft geen toegang.');
   // Elke klant mag (beslissing Maxime, 19/11/2026; tot dan alleen Kompas-leden). De coach en de beheerder mogen ook
   // (beslissing Maxime, 11/11): zo kan hij de chat nakijken met zijn eigen account.
   // De Kompas-status bepaalt niet meer wie binnen mag, wel wat het MDK’tje kan: alleen een Kompas-lid krijgt een
   // voorstel. Ze komt uit de databank via de sessie van de klant zelf; die functie is voor de klant alleen-lezen.
   // Is ze niet te lezen, dan komt er geen antwoord: liever dat dan de regels van de verkeerde soort klant.
   const staf=['coach','admin'].includes(profile.role);
   const lid=!staf&&result(await client.rpc('kompas_access_state',{p_user_id:user.id}))?.enabled===true;
   // `toegang` blijft in de status staan voor een toestel dat nog de vorige versie van de pagina draait.
   // `voorstellen` zegt de pagina of deze gebruiker een voorstel kan krijgen (alleen een Kompas-lid).
   // Sinds 26/11/2026 (overstap naar Anthropic, DPIA) gebruikt een klant het MDK’tje pas na zijn uitdrukkelijke
   // toestemming (schakelaar ai_vraag). Zonder keuze, uitgezet of niet te lezen: niets naar de AI-dienst. De status
   // zegt het de pagina (`toestemming:false`), die dan een knop toont om het aan te zetten. Coach en beheerder lezen
   // hun eigen (lege) logboek en vallen hier niet onder.
   const toestemming=staf?true:await vraagToestemming(client,user.id);
   if(action==='status'){reply(res,200,{ok:true,data:metRest({beschikbaar,feiten:feitenAan,toegang:true,voorstellen:lid,...(beschikbaar&&fotoKan?{foto:true}:{}),...(toestemming?{}:{toestemming:false})},beschikbaar&&!vrijgesteld.has(String(user.id).toLowerCase())?(await telling(client,user.id,false)).rest:null)});return;}
   if(!beschikbaar)fail(503,'Jouw MDK’tje is nog niet beschikbaar.','VRAAG_UIT');
   if(!toestemming)fail(403,'Jouw MDK’tje staat uit. Zet het aan om je vraag te stellen.','VRAAG_TOESTEMMING');
   // Met een foto erbij is het verzoek groter; het gesprek zelf blijft aan zijn eigen grens gebonden.
   const input=await body(req,L.maxBytes+FOTO_GRENZEN.maxTekens);
   if(Buffer.byteLength(JSON.stringify({...input,foto:undefined}))>L.maxBytes)fail(413,'Dit gesprek is te lang geworden. Begin een nieuw gesprek.');
   // `taal` is de taal van de klant-app en gaat alleen bij Engels mee; zonder dat veld is alles zoals voorheen.
   // `foto` is één verkleinde foto bij de laatste vraag (mdktje-foto.js); zonder dat veld is alles zoals voorheen.
   // `opening` is de zin waarmee het MDK’tje vandaag begon (versie 1.1), bij de eerste vraag van een gesprek.
   if(Object.keys(input).some(k=>!['messages','taal','foto','opening'].includes(k)))fail(400,'Het verzoek bevat onbekende velden.');
   if(!geldigeAppTaal(input.taal))fail(400,'Deze taal wordt niet ondersteund. Kies Nederlands of Engels.');
   const gesprek=geldigGesprek(input.messages);if(!gesprek.ok)fail(400,gesprek.fout);
   const metFoto=input.foto!==undefined;
   if(metFoto){
    if(!geldigeFoto(input.foto)||gesprek.berichten.at(-1).role!=='user')fail(400,'Deze foto kan niet gelezen worden. Kies een andere foto.','VRAAG_FOTO');
    if(!fotoKan)fail(503,'Een foto bekijken kan nog niet. Beschrijf in woorden wat je wilt weten.','VRAAG_FOTO_UIT');
    // De foto gaat naar de AI-dienst (Claude), zoals een maaltijdfoto. Zette de klant die herkenning uit (pagina Meer), dan gaat
    // er geen foto de deur uit. Is zijn keuze niet te lezen, dan ook niet.
    let aan=false;
    try{const keuze=await client.from('consents').select('data,created_at').eq('user_id',user.id);if(keuze?.error)throw Error('keuze niet gelezen');aan=aiToestemmingUit(keuze?.data).ai_maaltijd.aan;}
    catch{log('vraag: toestemming voor de foto niet gelezen');fail(503,'Je foto is niet bekeken. Probeer het zo opnieuw.','VRAAG_FOTO');}
    if(!aan)fail(403,'AI-herkenning van foto’s staat uit. Zet ze aan op de pagina Meer.','VRAAG_FOTO_UIT');
   }
   // Een vrijgesteld account (MDK_VRAAG_ZONDER_LIMIET, het testaccount van Maxime) wordt niet geteld, ook niet in
   // de databank. De grens voor alle klanten samen per minuut blijft ook voor die accounts gelden.
   const telt=!vrijgesteld.has(String(user.id).toLowerCase());
   if(!samen.vrij())fail(429,'Het is even druk. Probeer het over een minuut opnieuw.','VRAAG_DRUK');
   // De naam van zijn coach wordt gelezen naast de telling, zodat de klant er niet op wacht. Dit gooit nooit een fout.
   const coachBelofte=coachVan(profile);
   const stand=telt?await telling(client,user.id,true):{state:'ok',rest:null};
   if(stand.state==='uur')fail(429,'Je hebt het voorbije uur veel vragen gesteld. Probeer het straks opnieuw, of stel je vraag aan je coach.','VRAAG_LIMIET');
   if(stand.state==='dag')fail(429,'Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder, of stel je vraag aan je coach.','VRAAG_LIMIET');
   samen.neem();
   // De keuze en de kenmerken voor de kopie zonder naam worden gelezen terwijl het model antwoordt.
   const vandaag=today(new Date(now()));
   const kopie=kopieAan&&profile.role==='client'?Promise.resolve().then(()=>leesKopie(client,user.id,vandaag,{lid})).catch(()=>null):null;
   const coach=await coachBelofte,regels=await systeemVoor(client,user.id,profile.role,lid,coach);
   const berichten=gesprek.berichten.map(b=>b.role==='user'?{...b,content:zonderNagemaakteNotitie(b.content)}:b);
   // In die eerste zin staat iets uit het logboek (een training, wat er vandaag nog over is). Ze gaat dus alleen mee als
   // het logboek mee mag, en zonder de voornaam. Later in het gesprek, een andere tekst of te lang: stil weggelaten.
   const opening=regels.metFeiten&&berichten.length===1?openingZonderNaam(input.opening):null;
   const geopend=opening?[{role:'assistant',content:opening}]:[];
   // De foto: één blik (OpenAI), en daarna gaat alleen de beschrijving in woorden verder. De foto wordt niet bewaard.
   let beeld=null,schermActies=[];
   const start=now();
   if(metFoto){
    const laatste=berichten.at(-1),eigenTekst=!FOTO_TEKSTEN.includes(laatste.content.trim());
    try{beeld=await bekijk({foto:input.foto,vraag:eigenTekst?laatste.content:'',vandaag,apiKey:beeldSleutel,model:beeldModel,fetchImpl});}
    catch{log('vraag: foto niet bekeken');fail(503,'Je foto is niet bekeken. Probeer het opnieuw of beschrijf in woorden wat je wilt weten.','VRAAG_FOTO');}
    // Eten zonder vraag erbij: de app zet de foto klaar in het blad van een maaltijdfoto. Daar komt de assistent
    // niet aan te pas, en de klant voegt zelf toe.
    if(beeld.soort==='voeding'&&!eigenTekst&&metActies===true&&profile.role==='client'){
     const antwoord=ACTIE_ZIN.voedingFoto;
     await bewaar(kopie,{berichten,antwoord,voornaam:profile.voornaam,coach,vandaag,metFeiten:false,metVoorstel:false,afgekapt:false,test:!telt});
     reply(res,200,{ok:true,data:metRest({antwoord,afgekapt:false,acties:[{soort:'voeding',tekst:'',foto:true,stand:'open'}],foto:beeld},stand.rest)});return;
    }
    // Een schermafbeelding van een andere app (27/11/2026): de gegevens die erop staan worden voorstellen die de
    // klant in de app nakijkt en zelf bewaart (mdktje-scherm.js). De server bewaart niets. Naar de assistent en
    // terug naar de app gaat alleen de tekst met die gegevens, niet wat het model ruw teruggaf.
    if(beeld.soort==='scherm'){
     if(metActies===true&&profile.role==='client')schermActies=schermVoorstellen(beeld.scherm,vandaag).acties;
     beeld={soort:'scherm',beschrijving:schermTekst(beeld.scherm,vandaag,beeld.beschrijving)};
     // Zonder vraag erbij zijn de kaarten het antwoord: daar komt de assistent niet aan te pas.
     if(schermActies.length&&!eigenTekst){
      const antwoord=schermActies[0].datum?ACTIE_ZIN.scherm:ACTIE_ZIN.schermDag;
      await bewaar(kopie,{berichten,antwoord,voornaam:profile.voornaam,coach,vandaag,metFeiten:false,metVoorstel:false,afgekapt:false,test:!telt});
      reply(res,200,{ok:true,data:metRest({antwoord,afgekapt:false,acties:schermActies,foto:beeld},stand.rest)});return;
     }
    }
    berichten[berichten.length-1]={...laatste,content:metFotoNotitie(laatste.content,beeld.beschrijving,VRAAG_TEKENS_MET_FOTO)};
   }
   // Staat er in het gesprek een beschreven foto, dan krijgt de assistent de regels daarvoor erbij.
   const fotoRegels=berichten.some(b=>b.role==='user'&&b.content.includes(FOTO_MERK));
   // Loggen en trainen via de chat (24/11/2026): elke klant krijgt de twee hulpmiddelen waarmee de app iets
   // klaarzet. Daar hoeven geen feiten voor mee: de app leest zelf wat ze nodig heeft, met de sessie van de klant.
   // Een coach of beheerder die de chat nakijkt, heeft geen eigen logboek en krijgt ze niet.
   const actieHulp=metActies===true&&profile.role==='client'?ACTIE_HULPMIDDELEN:[];
   const metActieRegels=systeem=>`${actieHulp.length?`${systeem}\n\n${GRENZEN_ACTIES}`:systeem}${fotoRegels?`\n\n${GRENZEN_FOTO}`:''}`;
   const begin=now(),voorstelHulp=[...(regels.voorstellen?HULPMIDDELEN:[]),...actieHulp];
   // De taal van het antwoord kiest de server (lib/server/vraag-taal.mjs): de taal van de vraag, anders die van de
   // app. Bij Engels of Frans krijgt het model die taal opgelegd; bij Nederlands is `inTaal` exact `berichten`
   // en de regels exact wat ze waren. De kopie zonder naam en het antwoord aan de klant gebruiken altijd `berichten`.
   const taal=antwoordTaal(berichten,input.taal);
   const {systeem:eersteRegels,berichten:inTaal}=metTaal(taal,metActieRegels(regels.systeem),berichten);
   const naarModel=opening?[CHAT_GEOPEND,...geopend,...inTaal]:inTaal;
   // Met een foto erbij is een deel van de tijd al op aan het bekijken.
   const tijdOver=()=>metFoto?TIJD_MET_FOTO-(now()-start):Infinity;
   if(tijdOver()<3000)fail(503,'Het antwoord laat te lang op zich wachten. Probeer het zo opnieuw.','VRAAG_TRAAG');
   let uit=await vraagDeepseek(naarModel,eersteRegels,[...voorstelHulp,...(regels.opzoeken?[OPZOEK_HULPMIDDEL]:[])],Math.min(L.wachttijd,tijdOver()));
   // Het model wil eerst iets opzoeken: de server leest het met de sessie van de klant zelf (alleen zijn eigen
   // rijen) en vraagt het model dan opnieuw, met het resultaat erbij en zonder het hulpmiddel om te zoeken.
   // Voor de klant blijft dit één vraag.
   if(uit.zoekvragen.length){
    const opgezocht=krimpOpgezocht(await Promise.all(uit.zoekvragen.map(args=>Promise.resolve().then(()=>zoek(client,user.id,args,vandaag)).catch(()=>({fout:'Opzoeken lukte nu niet.'})))),L.maxOpzoekTekens);
    log(`vraag: opgezocht (${uit.zoekvragen.length})`);
    const over=Math.min(L.wachttijdSamen-(now()-begin),tijdOver());
    if(over<3000)fail(503,'Het antwoord laat te lang op zich wachten. Probeer het zo opnieuw.','VRAAG_TRAAG');
    uit=await vraagDeepseek(naarModel,metTaal(taal,metActieRegels(regels.metOpgezocht(opgezocht)),berichten).systeem,voorstelHulp,Math.min(L.wachttijd,over));
   }
   // Een voorstel bestaat alleen voor wie de hulpmiddelen kreeg (een Kompas-lid met feiten). Geeft het model er
   // toch een terug aan iemand anders, dan wordt het hier niet eens bekeken: er gaat geen kaart naar de klant.
   // Vraagt de assistent bij een foto van eten om ze klaar te zetten, dan gebruikt de app de foto zelf.
   // Bij een schermafbeelding staan de gegevens al op een kaart: een tweede keer voeding klaarzetten hoeft dan niet.
   const {afgekapt}=uit,aanroepen=regels.voorstellen?uit.aanroepen:[],acties=[...schermActies,...(actieHulp.length?uit.acties:[]).filter(a=>!(schermActies.length&&a.soort==='voeding')).map(a=>beeld?.soort==='voeding'&&a.soort==='voeding'?{...a,foto:true}:a)];
   // Bij een actie zonder tekst van het model schrijft de server de vaste zin.
   const antwoord=uit.antwoord||(acties.length?(acties[0].soort==='overname'?(acties[0].datum?ACTIE_ZIN.scherm:ACTIE_ZIN.schermDag):acties[0].soort==='training'?ACTIE_ZIN.training:acties[0].foto?ACTIE_ZIN.voedingFoto:acties[0].tekst?ACTIE_ZIN.voeding:ACTIE_ZIN.voedingLeeg):'');
   // Stuurt het antwoord terug, nadat de kopie zonder naam bewaard is (of dat niet lukte: de klant merkt daar niets van).
   const klaar=async data=>{
    await bewaar(kopie,{berichten:[...geopend,...berichten],antwoord:data.antwoord,voornaam:profile.voornaam,coach,vandaag,metFeiten:regels.metFeiten,metVoorstel:Array.isArray(data.voorstellen)&&data.voorstellen.length>0,afgekapt:data.afgekapt===true,test:!telt});
    reply(res,200,{ok:true,data:metRest(beeld?{...data,foto:beeld}:data,stand.rest)});
   };
   if(!aanroepen.length){await klaar({antwoord,afgekapt,...(acties.length?{acties}:{})});return;}
   const aanspreek=coach===''?JE_COACH:coach,{voorstellen,afgewezen}=await bouwVoorstellen(aanroepen,client,user.id,aanspreek);
   // Geen enkel voorstel hield stand: dan is de reden het antwoord, niet de tekst die een voorstel aankondigt.
   if(!voorstellen.length){await klaar(acties.length?{antwoord,afgekapt,acties}:{antwoord:`${VOORSTEL_AFGEWEZEN} ${afgewezen[0]||afgewezenZonderReden(aanspreek)}`,afgekapt:false});return;}
   const tekst=antwoord||zinBijVoorstel(voorstellen);
   await klaar({antwoord:afgewezen.length?`${tekst}\n\n(${afgewezen[0]})`:tekst,afgekapt,voorstellen,...(acties.length?{acties}:{})});
  }catch(error){
   const bekend=error instanceof VraagError;
   reply(res,bekend?error.status:503,{ok:false,error:{code:bekend?error.code:'VRAAG_ERROR',message:bekend?error.message:'Je vraag is niet beantwoord. Probeer het zo opnieuw.'}});
  }
 };
}
