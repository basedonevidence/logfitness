// De motor achter de eigen oefeningen van MDK: maakt uit een familie (een beweging, met haar materiaal en haar
// varianten) de oefeningen van die familie. De families zelf staan in scripts/eigen-oefeningen/families/.
//
// Dit is eigen werk van MDK Personal Coaching. De families zijn opgebouwd uit algemene trainingskennis (welke
// beweging met welk materiaal, in welke houding en met welke greep), niet uit de catalogus van een ander: geen
// bestand in deze map leest of vergelijkt met een oefenlijst van buiten.
//
// Een familie:  fam(sleutel, naam, groep, spieren, tekening, rijen, opties)
//  - naam: de beweging, zoals ze in de naam komt ("Bench Press"); [nl, en] als de twee verschillen.
//  - groep: de spiergroep van de oefenlijst (borst, rug, benen ...).
//  - spieren: "hoofdspier > hulpspier hulpspier" in de woorden van de spierkaart.
//  - tekening: de tekening die de familie draagt als een rij of een variant er geen eigen heeft.
//  - rijen: per materiaal de varianten: rij(materiaal, [[variant, variant], [variant]], opties). Elke binnenste
//    lijst is één keuze (bijvoorbeeld de hoek van de bank); '' betekent "geen". Alle keuzes worden gekruist.
// Een oefening krijgt een vaste sleutel (bron_id), bijvoorbeeld "mdk:bench-press/dumbbell/incline+neutral": daaraan
// hangt haar nummer, ook als er later families of varianten bijkomen.
export const BRON='mdk';
export const NOTITIE='Basisbeweging getoond; greep, houding of materiaal van deze variant kunnen anders zijn.';
export const NOTITIE_FAMILIE='Algemene beweging getoond; de precieze uitvoering van deze oefening kan anders zijn.';
export const BASIS_VOORVOEGSEL='mdk-basis-';

// Het materiaal: [woord in de oefenlijst (equipment), woord in de naam, woord in de Engelse naam als dat anders is].
// Een lege naam = niet in de naam gezet.
export const MATERIAAL=Object.freeze({
 bodyweight:['bodyweight',''],barbell:['barbell','Barbell'],dumbbell:['dumbbells','Dumbbell'],kettlebell:['kettlebell','Kettlebell'],
 cable:['cable machine','Cable'],machine:['machine','Machine'],smith:['smith machine','Smith Machine'],band:['resistance band','Band'],
 ez:['EZ-bar','EZ-bar'],trapbar:['trap bar','Trap Bar'],landmine:['landmine','Landmine'],trx:['TRX','TRX'],plate:['plate','Plate'],
 medball:['medicine ball','Medicine Ball'],ball:['fitnessbal','Stability Ball'],pullupbar:['pull-up bar',''],box:['box',''],bench:['bodyweight',''],
 roller:['foam roller','Foam Roller'],massagebal:['massagebal','Massage Ball'],abwheel:['ab wheel','Ab Wheel'],wall:['muur',''],towel:['handdoek','Towel'],
 chair:['stoel','Chair'],rings:['overig','Rings','Ring'],sandbag:['overig','Sandbag'],sled:['overig','Sled'],rope:['battle ropes','Battle Ropes'],
 safetybar:['barbell','Safety Bar'],weight:['overig','Weighted'],other:['overig',''],treadmill:['loopband',''],bike:['fiets',''],rower:['roeitoestel',''],
 crosstrainer:['crosstrainer',''],stairs:['stair climber',''],skierg:['SkiErg',''],airbike:['assault bike',''],jumprope:['springtouw',''],pool:['zwembad',''],
});

// De varianten. en = het woord in de Engelse naam; nl = het woord in de naam zoals de app ze toont (leeg = zelfde
// als en). voor: true = voor de beweging ("Incline Bench Press"); anders tussen haakjes na het materiaal.
// orde = de plaats in de Engelse naam: 1 zijde, 2 hoedanigheid, 3 houding en stand, 4 hoek, 5 greep, 7 hulpstuk
// (na het materiaal), 9 achter de beweging tussen haakjes.
const V=(orde,en,nl='',voor=false)=>Object.freeze({orde,en,nl:nl||en,voor});
export const VARIANT=Object.freeze({
 // zijde
 'single-arm':V(1,'Single-Arm','Single Arm'),'single-leg':V(1,'Single-Leg','Single Leg'),alternating:V(1,'Alternating'),
 // hoedanigheid
 weighted:V(2,'Weighted','',true),assisted:V(2,'Assisted','',true),banded:V(2,'Banded','',true),pause:V(2,'Pause','',true),deficit:V(2,'Deficit','',true),
 explosive:V(2,'Explosive','',true),isometric:V(2,'Isometric','',true),eccentric:V(2,'Eccentric','',true),tempo:V(2,'Tempo','',true),
 'feet-elevated':V(2,'Feet-Elevated','Feet Elevated'),'heels-elevated':V(2,'Heels-Elevated','Heels Elevated'),'hands-elevated':V(2,'Hands-Elevated','Hands Elevated'),
 'front-foot-elevated':V(2,'Front-Foot-Elevated','Front Foot Elevated'),'rear-foot-elevated':V(2,'Rear-Foot-Elevated','Rear Foot Elevated'),
 walking:V(2,'Walking','',true),jumping:V(2,'Jumping','',true),'bottoms-up':V(2,'Bottoms-Up','Bottoms Up'),double:V(2,'Double'),
 // houding en stand
 seated:V(3,'Seated','',true),standing:V(3,'Standing','',true),kneeling:V(3,'Kneeling','',true),'half-kneeling':V(3,'Half-Kneeling','',true),
 'tall-kneeling':V(3,'Tall-Kneeling','',true),lying:V(3,'Lying','',true),prone:V(3,'Prone','',true),'side-lying':V(3,'Side-Lying','',true),
 'bent-over':V(3,'Bent-Over','',true),'chest-supported':V(3,'Chest-Supported','Chest Supported'),hanging:V(3,'Hanging','',true),
 'split-stance':V(3,'Split-Stance','Split Stance'),staggered:V(3,'Staggered-Stance','Staggered Stance'),sumo:V(3,'Sumo','',true),
 'wide-stance':V(3,'Wide-Stance','Wide Stance'),'narrow-stance':V(3,'Narrow-Stance','Narrow Stance'),
 // hoek
 incline:V(4,'Incline','',true),decline:V(4,'Decline','',true),high:V(4,'High','',true),low:V(4,'Low','',true),
 'high-to-low':V(9,'High to Low'),'low-to-high':V(9,'Low to High'),
 // greep
 close:V(5,'Close-Grip','Close Grip'),wide:V(5,'Wide-Grip','Wide Grip'),neutral:V(5,'Neutral-Grip','Neutral Grip'),reverse:V(5,'Reverse-Grip','Reverse Grip'),
 supinated:V(5,'Underhand','Supinated'),pronated:V(5,'Overhand','Pronated'),mixed:V(5,'Mixed-Grip','Mixed Grip'),
 // hulpstuk aan de kabel
 rope:V(7,'Rope'),'straight-bar':V(7,'Straight-Bar','Straight Bar'),'v-bar':V(7,'V-Bar','V-bar'),'ez-grip':V(7,'EZ-Bar','EZ-bar'),handle:V(7,'Handle'),
});

// Het materiaal (de sleutel uit MATERIAAL) van elke oefening die de motor maakt: scripts/eigen-oefeningen/zelfde.mjs
// vergelijkt daarmee, zonder dat het in de oefening zelf staat.
export const MATERIAAL_VAN=new WeakMap();
const kruis=lijsten=>lijsten.reduce((voor,lijst)=>voor.flatMap(a=>lijst.map(b=>b?[...a,b]:a)),[[]]);
const lijstVan=waarde=>Array.isArray(waarde)?waarde:[waarde];
// "borst > triceps schouders" -> {spieren:['borst'], hulpspieren:['triceps','schouders']}
export function leesSpieren(tekst){
 const [hoofd='',hulp='']=String(tekst).split('>').map(deel=>deel.trim());
 return {spieren:hoofd?hoofd.split(/\s+/):[],hulpspieren:hulp?hulp.split(/\s+/):[]};
}
// Het woord voor de regel onder de naam (secundair): de buikspieren heten daar "core".
const SECUNDAIR=Object.freeze({buik:'core','schuine-buik':'core'});

export const rij=(materiaal,keuzes=[],opties={})=>({materiaal,keuzes,...opties});
// Eén oefening met een eigen naam binnen een familie ("Archer Push-up"): los(sleutel, naam of [nl, en], materiaal).
export const los=(sleutel,naam,materiaal='bodyweight',opties={})=>{const [nl,en]=lijstVan(naam);return rij(materiaal,[],{sleutel,nl,en:en||nl,...opties});};
export function fam(sleutel,naam,groep,spieren,tekening,rijen,opties={}){
 const [nl,en]=lijstVan(naam);
 return {sleutel,nl,en:en||nl,groep,spieren,tekening,rijen,...opties};
}

// De tekening van één oefening: de eerste variant uit de lijst `tekeningen` van de rij die de oefening draagt,
// anders de tekening van de rij, anders die van de familie.
function tekeningVan(familie,rij,varianten){
 for(const [variant,slug] of Object.entries(rij.tekeningen||{}))if(variant.split('+').every(deel=>varianten.includes(deel)))return slug;
 return rij.tekening||familie.tekening;
}

// Alle oefeningen van één familie, zonder nummer.
export function oefeningenVan(familie){
 const uit=[];
 for(const rij of familie.rijen){
  const materiaal=MATERIAAL[rij.materiaal];
  if(!materiaal)throw new Error(`${familie.sleutel}: onbekend materiaal "${rij.materiaal}"`);
  for(const varianten of kruis(rij.keuzes.map(lijstVan))){
   for(const variant of varianten)if(!VARIANT[variant])throw new Error(`${familie.sleutel}: onbekende variant "${variant}"`);
   if(rij.niet?.some(combinatie=>combinatie.split('+').every(deel=>varianten.includes(deel))))continue;
   const delen=varianten.map(variant=>({variant,...VARIANT[variant]}));
   const materiaalNaam=rij.materiaalNaam??familie.materiaalNaam??materiaal[1];
   const basisNl=rij.nl||familie.nl,basisEn=rij.en||familie.en;
   // De naam in de app: wat voor de beweging hoort ervoor, de rest tussen haakjes.
   const voor=delen.filter(deel=>deel.voor).sort((a,b)=>a.orde-b.orde).map(deel=>deel.nl);
   const haak=[materiaalNaam,...delen.filter(deel=>!deel.voor).sort((a,b)=>(a.orde===7?0:a.orde)-(b.orde===7?0:b.orde)).map(deel=>deel.nl)].filter(Boolean);
   const name_nl=`${[...voor,basisNl].join(' ')}${haak.length?` (${haak.join(', ')})`:''}`;
   // De Engelse naam: alles in één rij, in een vaste volgorde.
   const voorEn=delen.filter(deel=>deel.orde<6).sort((a,b)=>a.orde-b.orde).map(deel=>deel.en),hulpstuk=delen.filter(deel=>deel.orde===7).map(deel=>deel.en),achter=delen.filter(deel=>deel.orde===9).map(deel=>deel.en);
   const materiaalEn=rij.materiaalNaam??familie.materiaalNaam??materiaal[2]??materiaal[1];
   const name_en=`${[...voorEn,materiaalEn,...hulpstuk,basisEn].filter(Boolean).join(' ')}${achter.length?` (${achter.join(', ')})`:''}`;
   const {spieren,hulpspieren}=leesSpieren(rij.spieren||familie.spieren),groep=rij.groep||familie.groep;
   const mobiliteit=groep==='mobiliteit',cardio=Boolean(rij.cardio??familie.cardio);
   const art=tekeningVan(familie,rij,varianten);
   if(!art)throw new Error(`${familie.sleutel}: geen tekening`);
   const exact=rij.exact??familie.exact;
   const notitie=exact?null:(rij.notitie||familie.notitie||(art.startsWith(BASIS_VOORVOEGSEL)?NOTITIE_FAMILIE:NOTITIE));
   // Rekken en losmaken kleurt geen spier op de kaart: de doelspier staat erbij als woord. Cardio ook niet.
   const secundair=[...new Set((mobiliteit?[...spieren,...hulpspieren]:hulpspieren).map(spier=>SECUNDAIR[spier]||spier))];
   const oefening={name_nl,name_en,spiergroep:groep,secundair,equipment:rij.equipment||familie.equipment||materiaal[0],art,
    spieren:mobiliteit||cardio?[]:spieren,hulpspieren:mobiliteit||cardio?[]:hulpspieren.filter(spier=>!spieren.includes(spier)),...(notitie?{image_note:notitie}:{}),...(cardio?{cardio:true}:{}),
    source:BRON,bron_id:`${BRON}:${familie.sleutel}/${rij.sleutel||rij.materiaal}${varianten.length?`/${varianten.join('+')}`:''}`};
   MATERIAAL_VAN.set(oefening,rij.materiaal);uit.push(oefening);
  }
 }
 return uit;
}

// Alle oefeningen van alle families. Stopt bij een sleutel of een naam die twee keer voorkomt: dan beschrijven twee
// regels dezelfde oefening.
export function alleOefeningen(families){
 const uit=[],sleutels=new Map(),namen=new Map(),families_=new Set();
 for(const familie of families){
  if(families_.has(familie.sleutel))throw new Error(`de familie "${familie.sleutel}" staat er twee keer`);
  families_.add(familie.sleutel);
  for(const o of oefeningenVan(familie)){
   if(sleutels.has(o.bron_id))throw new Error(`${o.bron_id} staat er twee keer`);
   sleutels.set(o.bron_id,o);
   for(const naam of new Set([o.name_nl,o.name_en])){
    const sleutel=naam.toLowerCase().replace(/[^a-z0-9]+/g,'');
    if(namen.has(sleutel)&&namen.get(sleutel)!==o.bron_id)throw new Error(`"${naam}" (${o.bron_id}) heet zoals ${namen.get(sleutel)}`);
    namen.set(sleutel,o.bron_id);
   }
   uit.push(o);
  }
 }
 return uit;
}
