// Jouw MDK’tje zoekt zelf op in het logboek van de klant (18/11/2026). Wens van Maxime: "ik wil ook dat het
// mdktje alle context heeft van iedereen of het kan opzoeken want nu kon hij enkel de check ins zien van 14
// dagen geleden". De FEITEN bij elke vraag blijven een vast venster (check-ins 14 dagen, voeding 7, trainingen
// 28): alles meesturen zou elke vraag trager en duurder maken. Wil het model verder terugkijken, of het verloop
// van één oefening zien, dan vraagt het dat met het hulpmiddel hieronder en haalt de server het op.
//
// Grenzen die hier vastliggen:
// - Elke klant alleen zijn eigen logboek. Het hulpmiddel heeft geen veld voor een gebruiker: de server leest met
//   de sessie van de klant die de vraag stelt (rijbeveiliging), en vraagt alleen rijen met zijn eigen id.
// - Alleen lezen. Er wordt niets geschreven.
// - Alleen als de klant het meesturen van zijn doelen en logboek niet uitzette (zelfde schakelaar als de FEITEN).
// - Geen naam, e-mailadres of id in wat er teruggaat; alleen wat de klant zelf logde.
// - Een lange periode komt samengevat terug (per week of per maand), zodat het antwoord binnen de grens blijft.
import {checkinDay,nutritionPerDay,sessionShort,sessionSets,setText} from './kompas-facts.mjs';

export const OPZOEK_NAAM='zoek_in_logboek';
export const OPZOEK_SOORTEN=Object.freeze(['checkins','voeding','trainingen','oefening','metingen']);
export const OPZOEK_GRENZEN=Object.freeze({
 aanroepen:3,        // hoogstens drie zoekvragen per vraag van de klant
 maxTekens:9000,     // alle resultaten samen, als tekst
 maxDagen:1100,      // hoe ver terug: ongeveer drie jaar
 standaardDagen:90,  // zonder begindatum: de voorbije 90 dagen
 perDag:31,          // tot en met zoveel dagen komt elke dag apart terug
 perWeek:60,         // tot en met zoveel weken per week, daarboven per maand
 sessiesMetSets:12,  // zoveel trainingen komen met al hun sets terug
 sessiesKort:60,     // zoveel trainingen als korte regel, daarboven per week
 oefenSessies:40,    // zoveel sessies van één oefening
 pagina:1000,paginas:5,
});

export const OPZOEK_HULPMIDDEL=Object.freeze({type:'function',function:{name:OPZOEK_NAAM,
 description:'Zoek in het eigen logboek van de klant, verder terug dan wat in de FEITEN staat: oudere check-ins, voeding, trainingen of metingen, of elke keer dat hij één oefening deed. Gebruik dit als de vraag gaat over een periode of een oefening die niet (volledig) in de FEITEN staat. Een lange periode komt samengevat terug per week of per maand.',
 parameters:{type:'object',properties:{
  soort:{type:'string',enum:[...OPZOEK_SOORTEN],description:'checkins = dagelijkse check-ins (gewicht, slaap, stappen, energie, stress); voeding = kcal en macro’s per dag; trainingen = gelogde workouts; oefening = het verloop van één oefening; metingen = lichaamsmetingen (gewicht, vetpercentage, spiermassa)'},
  van:{type:'string',description:'Begindatum JJJJ-MM-DD. Zonder: de voorbije 90 dagen; bij soort oefening en metingen: alles.'},
  tot:{type:'string',description:'Einddatum JJJJ-MM-DD. Zonder: vandaag.'},
  oefening:{type:'string',description:'Alleen bij soort oefening: de naam van de oefening, of een deel ervan.'},
 },required:['soort']}}});

const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const num=value=>{if(value==null||value==='')return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;};
const dagTerug=(datum,dagen)=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-dagen);return d.toISOString().slice(0,10);};
const dagenTussen=(van,tot)=>Math.round((Date.parse(`${tot}T12:00:00Z`)-Date.parse(`${van}T12:00:00Z`))/86400000);
const echteDatum=tekst=>DATUM.test(tekst)&&!Number.isNaN(Date.parse(`${tekst}T12:00:00Z`))&&new Date(`${tekst}T12:00:00Z`).toISOString().slice(0,10)===tekst;
const eenTiende=n=>Math.round(n*10)/10;
const schoon=item=>Object.fromEntries(Object.entries(item).filter(([,value])=>value!==null&&value!==''&&value!==undefined));
const naamVorm=tekst=>String(tekst??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();

// De zoekvragen uit het antwoord van het model: alleen dit ene hulpmiddel, hoogstens drie.
export function leesOpzoekAanroepen(bericht){
 const uit=[];
 for(const aanroep of Array.isArray(bericht?.tool_calls)?bericht.tool_calls:[]){
  if(uit.length>=OPZOEK_GRENZEN.aanroepen)break;
  if(aanroep?.function?.name!==OPZOEK_NAAM)continue;
  let args;try{args=typeof aanroep.function.arguments==='string'?JSON.parse(aanroep.function.arguments):aanroep.function.arguments;}catch{args=null;}
  uit.push(args);
 }
 return uit;
}

// Maakt van wat het model vraagt een nagekeken zoekvraag. Datums buiten de grenzen worden bijgestuurd, niet
// geweigerd: een einddatum in de toekomst wordt vandaag, een te lange periode wordt ingekort tot de grens.
// Vroeg het model uitdrukkelijk verder terug dan de grens, dan draagt de zoekvraag `begrensd`: het resultaat zegt
// dan zelf dat verder terug niet kan, zodat het model de datum van die grens niet als iets van de klant voorstelt
// (meting met het echte model, 18/11/2026). Zonder begindatum doorzoeken een oefening en de metingen alles: wie
// naar zijn laatste meting vraagt, bedoelt niet de voorbije 90 dagen.
const ALLES_ZONDER_PERIODE=['oefening','metingen'];
export function geldigeZoekvraag(args,vandaag){
 if(!args||typeof args!=='object'||Array.isArray(args))return {ok:false,fout:'De zoekvraag is niet leesbaar.'};
 const soort=String(args.soort??'');
 if(!OPZOEK_SOORTEN.includes(soort))return {ok:false,fout:'Dit soort gegevens kan ik niet opzoeken.'};
 if(!echteDatum(String(vandaag??'')))return {ok:false,fout:'De datum van vandaag is niet gekend.'};
 const gegeven=waarde=>waarde!==undefined&&waarde!==null&&waarde!=='';
 for(const veld of ['van','tot'])if(gegeven(args[veld])&&!echteDatum(String(args[veld])))return {ok:false,fout:`De datum bij ${veld} is niet geldig.`};
 const vroegste=dagTerug(vandaag,OPZOEK_GRENZEN.maxDagen-1);
 let tot=gegeven(args.tot)?String(args.tot):vandaag;
 let van=gegeven(args.van)?String(args.van):null;
 // Omgekeerd opgegeven: omdraaien. Daarna binnen de grenzen: niet na vandaag, niet verder terug dan de grens.
 if(van!==null&&van>tot)[van,tot]=[tot,van];
 const begrensd=(van!==null&&van<vroegste)||tot<vroegste;
 if(tot>vandaag)tot=vandaag;
 if(tot<vroegste)tot=vroegste;
 if(van===null)van=ALLES_ZONDER_PERIODE.includes(soort)?vroegste:dagTerug(tot,OPZOEK_GRENZEN.standaardDagen-1);
 if(van<vroegste)van=vroegste;
 if(van>tot)van=tot;
 const vraag={soort,van,tot,...(begrensd?{begrensd:true}:{})};
 if(soort==='oefening'){
  const oefening=String(args.oefening??'').replace(/\s+/g,' ').trim().slice(0,80);
  if(oefening.length<2)return {ok:false,fout:'Geef de naam van de oefening.'};
  vraag.oefening=oefening;
 }
 return {ok:true,vraag};
}

const rijen=result=>{if(result?.error)throw Error('Database unavailable');return result?.data||[];};
// Alle rijen van één tabel in een periode, nieuwste eerst, in pagina's. Alleen de eigen rijen van de klant.
async function lees(client,tabel,userId,{van,tot}){
 const alles=[];
 for(let pagina=0;pagina<OPZOEK_GRENZEN.paginas;pagina++){
  const begin=pagina*OPZOEK_GRENZEN.pagina;
  const deel=rijen(await client.from(tabel).select('log_date,data').eq('user_id',userId).gte('log_date',van).lte('log_date',tot).order('log_date',{ascending:false}).order('id',{ascending:false}).range(begin,begin+OPZOEK_GRENZEN.pagina-1));
  alles.push(...deel);
  if(deel.length<OPZOEK_GRENZEN.pagina)return {rijen:alles,volledig:true};
 }
 return {rijen:alles,volledig:false};
}

// De maandag van de week van een datum, en de maand: de sleutels van een samenvatting.
const weekVan=datum=>{const d=new Date(`${datum}T12:00:00Z`),dag=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-dag);return d.toISOString().slice(0,10);};
const maandVan=datum=>datum.slice(0,7);
const groepeer=(lijst,sleutel)=>{const groepen=new Map();for(const item of lijst){const k=sleutel(item.datum);if(!groepen.has(k))groepen.set(k,[]);groepen.get(k).push(item);}return [...groepen.entries()].sort(([a],[b])=>b.localeCompare(a));};
const gemiddelde=(lijst,veld,decimalen=1)=>{const waarden=lijst.map(item=>num(item[veld])).filter(v=>v!==null);if(!waarden.length)return null;const g=waarden.reduce((a,b)=>a+b,0)/waarden.length;return decimalen?eenTiende(g):Math.round(g);};
// Per dag als het weinig dagen zijn, anders per week, en bij heel veel weken per maand.
function samengevat(dagen,perGroep){
 if(dagen.length<=OPZOEK_GRENZEN.perDag)return {per:'dag',dagen};
 const weken=groepeer(dagen,weekVan);
 if(weken.length<=OPZOEK_GRENZEN.perWeek)return {per:'week',weken:weken.map(([week,lijst])=>schoon({week_van:week,...perGroep(lijst)}))};
 return {per:'maand',maanden:groepeer(dagen,maandVan).map(([maand,lijst])=>schoon({maand,...perGroep(lijst)}))};
}

async function zoekCheckins(client,userId,vraag){
 const {rijen:lijst,volledig}=await lees(client,'daily_logs',userId,vraag);
 const dagen=lijst.map(checkinDay);
 return {dagen_gelogd:dagen.length,...samengevat(dagen,groep=>({dagen_gelogd:groep.length,gewicht_kg:gemiddelde(groep,'gewicht_kg'),slaapscore:gemiddelde(groep,'slaapscore',0),stappen:gemiddelde(groep,'stappen',0),energie:gemiddelde(groep,'energie'),stemming:gemiddelde(groep,'stemming'),stress:gemiddelde(groep,'stress'),spierherstel:gemiddelde(groep,'spierherstel')})),...(volledig?{}:{let_op:'Niet alles gelezen: de periode is te lang.'})};
}
async function zoekVoeding(client,userId,vraag){
 const {rijen:lijst,volledig}=await lees(client,'nutrition_logs',userId,vraag);
 const dagen=nutritionPerDay(lijst);
 return {dagen_gelogd:dagen.length,...samengevat(dagen,groep=>({dagen_gelogd:groep.length,kcal_per_gelogde_dag:gemiddelde(groep,'kcal',0),eiwit_g:gemiddelde(groep,'eiwit_g',0),kh_g:gemiddelde(groep,'kh_g',0),vet_g:gemiddelde(groep,'vet_g',0),vezels_g:gemiddelde(groep,'vezels_g',0)})),...(volledig?{}:{let_op:'Niet alles gelezen: de periode is te lang.'})};
}
async function zoekTrainingen(client,userId,vraag){
 const {rijen:lijst,volledig}=await lees(client,'workout_logs',userId,vraag);
 const basis={aantal_trainingen:lijst.length,...(volledig?{}:{let_op:'Niet alles gelezen: de periode is te lang.'})};
 if(lijst.length<=OPZOEK_GRENZEN.sessiesMetSets)return {...basis,per:'training met sets',trainingen:lijst.map(sessionSets)};
 if(lijst.length<=OPZOEK_GRENZEN.sessiesKort)return {...basis,per:'training',trainingen:lijst.map(sessionShort)};
 const kort=lijst.map(sessionShort);
 return {...basis,per:'week',weken:groepeer(kort,weekVan).map(([week,groep])=>({week_van:week,trainingen:groep.length,sets:groep.reduce((som,t)=>som+t.sets,0),workouts:[...new Set(groep.map(t=>t.workout))].slice(0,6)}))};
}
// Elke keer dat de klant één oefening deed: de sets per sessie, de nieuwste eerst, en de zwaarste set ooit. De naam
// mag een deel zijn ("squat" vindt ook "Back Squat"). Niets gevonden: de namen die wel in het logboek staan.
async function zoekOefening(client,userId,vraag){
 const {rijen:lijst,volledig}=await lees(client,'workout_logs',userId,vraag);
 const gezocht=naamVorm(vraag.oefening),sessies=[],namen=new Map(),gevonden=new Set();
 let beste=null;
 for(const rij of lijst){
  const sets=Array.isArray(rij.data?.sets)?rij.data.sets:[];
  const eigen=[];
  for(const set of sets){
   const naam=String(set?.exercise_name||'').slice(0,80);if(!naam)continue;
   namen.set(naam,(namen.get(naam)||0)+1);
   if(!naamVorm(naam).includes(gezocht))continue;
   gevonden.add(naam);eigen.push(set);
   const kg=num(set?.weight_kg??set?.kg),reps=num(set?.reps??set?.reps_done);
   // Bij gelijk gewicht de meeste herhalingen; blijft dat gelijk, dan de oudste datum (toen werd het voor het eerst gehaald).
   if(kg!==null&&kg>0&&reps!==null&&(!beste||kg>beste.kg||(kg===beste.kg&&reps>beste.reps)||(kg===beste.kg&&reps===beste.reps&&rij.log_date<beste.datum)))beste={kg,reps,datum:rij.log_date};
  }
  if(eigen.length)sessies.push({datum:rij.log_date,sets:eigen.slice(0,12).map(setText).filter(Boolean).join(', ')});
 }
 const let_op=volledig?{}:{let_op:'Niet alles gelezen: de periode is te lang.'};
 if(!sessies.length)return {gezocht:vraag.oefening,aantal_sessies:0,oefeningen_in_het_logboek:[...namen.entries()].sort((a,b)=>b[1]-a[1]).slice(0,40).map(([naam])=>naam),...let_op};
 return schoon({gezocht:vraag.oefening,gevonden_als:[...gevonden].slice(0,6),aantal_sessies:sessies.length,eerste_keer:sessies.at(-1).datum,laatste_keer:sessies[0].datum,zwaarste_set:beste?`${beste.kg} kg x ${beste.reps} op ${beste.datum}`:null,sessies:sessies.slice(0,OPZOEK_GRENZEN.oefenSessies),...(sessies.length>OPZOEK_GRENZEN.oefenSessies?{getoond:`de ${OPZOEK_GRENZEN.oefenSessies} recentste sessies`}:{}),...let_op});
}
// Lichaamsmetingen zoals de klant ze invoerde (pagina Metingen): gewicht, vetpercentage, spiermassa.
const eerste=(data,velden)=>{for(const veld of velden){const n=num(data?.[veld]);if(n!==null)return n;}return null;};
async function zoekMetingen(client,userId,vraag){
 const {rijen:lijst}=await lees(client,'body_metrics',userId,vraag);
 const metingen=lijst.map(rij=>schoon({datum:rij.log_date,gewicht_kg:eerste(rij.data,['gewicht_kg','weight','weight_kg','tanitaGewicht','gewicht']),vet_pct:eerste(rij.data,['fat_pct','tanitaVet']),spiermassa_kg:eerste(rij.data,['muscle_kg','muscle','tanitaSpier']),water_pct:eerste(rij.data,['water_pct','tanitaWater']),visceraal_vet:eerste(rij.data,['visceral','tanitaVisceraal'])})).filter(m=>Object.keys(m).length>1);
 return {aantal_metingen:metingen.length,metingen:metingen.slice(0,60),...(metingen.length>60?{getoond:'de 60 recentste metingen'}:{})};
}
const ZOEKERS={checkins:zoekCheckins,voeding:zoekVoeding,trainingen:zoekTrainingen,oefening:zoekOefening,metingen:zoekMetingen};

// Eén zoekvraag uitvoeren. Geeft altijd een object terug dat het model kan lezen: het resultaat, of waarom het
// niet lukte. `client` is de sessie van de klant zelf.
export async function zoekOp(client,userId,args,vandaag){
 const nagekeken=geldigeZoekvraag(args,vandaag);
 if(!nagekeken.ok)return {gevraagd:args&&typeof args==='object'?String(args.soort??'').slice(0,20):'',fout:nagekeken.fout};
 const {vraag}=nagekeken;
 // Vroeg het model verder terug dan de grens, dan staat dat bovenaan het resultaat.
 const grens=vraag.begrensd?{grens:`Verder terug dan ${vraag.van} kan de app niet zoeken. Over de tijd daarvoor is hier niets op te zoeken; zeg dat zo, zonder die datum te noemen als iets van de klant.`}:{};
 try{return {soort:vraag.soort,periode:{van:vraag.van,tot:vraag.tot,dagen:dagenTussen(vraag.van,vraag.tot)+1},...grens,...await ZOEKERS[vraag.soort](client,userId,vraag)};}
 catch{return {soort:vraag.soort,periode:{van:vraag.van,tot:vraag.tot},...grens,fout:'Opzoeken lukte nu niet.'};}
}

// Houdt de resultaten samen binnen de grens: de langste lijst verliest telkens haar oudste regels, tot het past.
// Wat ingekort is, zegt dat erbij, zodat het model niet doet alsof het alles zag.
const LIJSTEN=['dagen','weken','maanden','trainingen','sessies','metingen','oefeningen_in_het_logboek'];
export function krimpOpgezocht(resultaten,max=OPZOEK_GRENZEN.maxTekens){
 const uit=structuredClone(Array.isArray(resultaten)?resultaten:[]),past=()=>JSON.stringify(uit).length<=max;
 for(let ronde=0;ronde<400&&!past();ronde++){
  let langste=null;
  for(const resultaat of uit)for(const sleutel of LIJSTEN){const lijst=resultaat?.[sleutel];if(Array.isArray(lijst)&&lijst.length>1&&(!langste||JSON.stringify(lijst).length>JSON.stringify(langste.resultaat[langste.sleutel]).length))langste={resultaat,sleutel};}
  if(!langste)break;
  const lijst=langste.resultaat[langste.sleutel];
  langste.resultaat[langste.sleutel]=lijst.slice(0,Math.max(1,Math.floor(lijst.length*0.8)));
  langste.resultaat.ingekort='De oudste regels zijn weggelaten omdat het te veel was. Vraag een kortere periode voor de rest.';
 }
 return past()?uit:[{fout:'Het resultaat was te groot. Vraag een kortere periode.'}];
}

// Sinds wanneer de klant logt, per soort: zo weet het model hoe ver terug er iets te vinden is. Extra bij de
// FEITEN; lukt het lezen niet, dan komt er niets en zoekt het model op goed geluk.
export async function logboekBereik(client,userId){
 const oudste=async tabel=>rijen(await client.from(tabel).select('log_date').eq('user_id',userId).order('log_date',{ascending:true}).limit(1))[0]?.log_date||null;
 const [checkins,voeding,trainingen,metingen]=await Promise.all(['daily_logs','nutrition_logs','workout_logs','body_metrics'].map(oudste));
 const bereik=schoon({checkins,voeding,trainingen,metingen});
 return Object.keys(bereik).length?bereik:null;
}
