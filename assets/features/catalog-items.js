// Eigen catalogusitems (coach): invoer lezen, valideren en samenvoegen met de vaste
// lijsten uit /data. Zonder DOM, zodat de pagina's en de unittests dezelfde code draaien.
// De gevalideerde items volgen exact de vorm van voedingsmiddelen.json en exercises.json.

export function leesGetal(waarde){
 const tekst=String(waarde??'').trim().replace(',','.');
 if(!tekst)return null;
 const n=Number(tekst);
 return Number.isFinite(n)?n:NaN;
}

export function leesLijst(waarde){
 return String(waarde??'').split(',').map(s=>s.trim()).filter(Boolean);
}

const EENHEDEN=['g','ml','stuk'];

function geldigeNaam(naam,bestaandeNamen,fouten,wat){
 if(!naam)fouten.push(`Vul een naam in voor ${wat}.`);
 else if(naam.length>120)fouten.push('Houd de naam korter dan 120 tekens.');
 else if(bestaandeNamen?.has(naam.toLowerCase()))fouten.push(`"${naam}" staat al in de lijst.`);
}

function macroWaarde(waarde,label,fouten,{verplicht=true}={}){
 const n=leesGetal(waarde);
 if(n===null){if(verplicht)fouten.push(`Vul ${label} in.`);return 0;}
 if(Number.isNaN(n)||n<0||n>10000){fouten.push(`${label} moet een getal van 0 of meer zijn.`);return 0;}
 return n;
}

// bestaandeNamen: Set van namen in kleine letters (vaste lijst + eigen items), voor de dubbelcheck.
export function valideerVoeding(invoer,bestaandeNamen){
 const fouten=[];
 const naam=String(invoer.naam??'').trim();
 geldigeNaam(naam,bestaandeNamen,fouten,'het voedingsmiddel');
 const eenheid=EENHEDEN.includes(invoer.eenheid)?invoer.eenheid:'g';
 const gram=leesGetal(invoer.portieGram);
 if(gram===null)fouten.push('Vul in hoeveel gram één portie weegt.');
 else if(Number.isNaN(gram)||gram<=0||gram>5000)fouten.push('De portie moet tussen 0 en 5000 gram liggen.');
 const kcal=macroWaarde(invoer.kcal,'de kcal per portie',fouten);
 const eiwit=macroWaarde(invoer.eiwit,'het eiwit per portie',fouten);
 const vet=macroWaarde(invoer.vet,'het vet per portie',fouten);
 const kh=macroWaarde(invoer.kh,'de koolhydraten per portie',fouten);
 const vezels=macroWaarde(invoer.vezels,'de vezels',fouten,{verplicht:false});
 if(fouten.length)return {fouten,item:null};
 const weergave=String(invoer.portieWeergave??'').trim()||(eenheid==='stuk'?`1 stuk (${gram}g)`:`${gram}${eenheid}`);
 return {fouten,item:{
  name:naam,
  aliases:leesLijst(invoer.aliassen),
  category:String(invoer.categorie??'').trim()||null,
  subcategory:null,
  portie:{display:weergave,grams:gram,unit:eenheid},
  macros:{kcal,eiwit,vet,kh,vezels},
  micros:[],
 }};
}

export function valideerOefening(invoer,bestaandeNamen){
 const fouten=[];
 const naam=String(invoer.naam??'').trim();
 geldigeNaam(naam,bestaandeNamen,fouten,'de oefening');
 const spiergroep=String(invoer.spiergroep??'').trim().toLowerCase();
 if(!spiergroep)fouten.push('Vul de spiergroep in.');
 const demoUrl=String(invoer.demoUrl??'').trim();
 if(demoUrl&&!/^https?:\/\/\S+$/.test(demoUrl))fouten.push('De demolink moet een volledig webadres zijn (https://...).');
 if(fouten.length)return {fouten,item:null};
 return {fouten,item:{
  // id zet de databank zelf (cx_<uuid>), ook bij een latere bewerking.
  id:null,
  name_nl:naam,
  name_en:String(invoer.naamEn??'').trim()||null,
  spiergroep,
  secundair:leesLijst(invoer.secundair).map(s=>s.toLowerCase()),
  equipment:String(invoer.materiaal??'').trim()||'',
  wger_id:null,
  demo_url:demoUrl||null,
  image_url:null,
 }};
}

// Vaste lijst + eigen rijen uit de databank ({id,data}) in één catalogus. Vorm-agnostisch,
// dus dezelfde functie dient voor voedingsmiddelen en oefeningen. Een lege of mislukte
// databanklezing (rijen=null) laat de vaste lijst ongemoeid.
export function voegCatalogusSamen(vast,eigenRijen){
 const eigen=(Array.isArray(eigenRijen)?eigenRijen:[]).map(rij=>rij?.data).filter(d=>d&&typeof d==='object');
 return [...(Array.isArray(vast)?vast:[]),...eigen];
}
