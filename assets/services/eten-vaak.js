// Wat je vaak eet, en wat je gisteren at (22/12/2026, versie 1.1, werklijst nr. 10): eten toevoegen met één tik.
//
// Bij de maaltijd die de klant opent, geeft dit de producten die hij daar de laatste 60 dagen het vaakst logde, met
// de portie van de laatste keer, en alles van dezelfde maaltijd op de dag ervoor. Elke `data` is een volledige rij
// voor nutrition_logs op de gekozen dag: de app hoeft ze enkel te bewaren met een nieuw request_id.
//
// Zuiver: geen scherm, geen databank.
import {dagErbij} from './dagboek-kaart.js';
import {controleerLog} from './log-regels.js';
import {getal,itemsVan,maaltijdVan,somVan} from './voeding-rekenen.js';
import {getalTekst,kap,zeg} from './kaart-tekst.js';

export const ETEN_DAGEN=60,ETEN_HOOGSTENS=8;
// Met minder producten dan dit bij deze maaltijd komen er producten van andere maaltijden bij.
const TE_WEINIG=3;

const naamVan=item=>String(item?.name??'').replace(/\s+/g,' ').trim();
const bruikbaar=item=>item!==null&&typeof item==='object'&&!Array.isArray(item)&&naamVan(item)!=='';
// Een merkproduct is hetzelfde product als zijn code dezelfde is; al de rest als de naam dezelfde is.
const sleutelVan=item=>item.source==='off'&&item.sourceId?`off:${item.sourceId}`:naamVan(item).toLowerCase();

// ---- klaar om opnieuw te bewaren -----------------------------------------------------------------------------------
// Enkel de inhoud gaat mee. Een foto hoort bij die ene maaltijd van toen, en wie ze toen logde of uit welke app ze
// kwam, geldt niet voor deze. Ze hoeft ook niet nog eens in Mijn maaltijden.
const NIET_MEE=/^_|photo|foto|asset|url$/i;
const schoonItem=item=>Object.fromEntries(Object.entries(item).filter(([sleutel])=>!NIET_MEE.test(sleutel)));
function kopie({datum,maaltijd,items,naam}){
 const data={datum,maaltijd,items:items.map(schoonItem),photoUrl:null,remember:false,...(naam?{name:kap(naam,300)}:{})};
 // Een oude rij (een import) kan een waarde hebben die de server vandaag weigert. Dan bieden we ze niet aan.
 try{return controleerLog('nutrition_logs',data);}catch{return null;}
}

// ---- hoe het er staat ------------------------------------------------------------------------------------------------
// `maten` is `producten` uit data/voeding-maten.json: per product zijn maten, de gewone eerst ("sneetje", 30 g).
const maatVan=(item,maten)=>{const maat=Array.isArray(maten?.[item.name])?maten[item.name][0]:null;return maat?.nl&&Number(maat.g)>0?maat:null;};
// "4 sneetjes", "1½ stuk" of "200 g". De maat enkel als het gewicht op een halve maat uitkomt.
function portieTekst(item,{maten,inGram,taal}){
 const gram=getal(item.grams);
 if(!(gram>0))return (typeof item.portie==='string'&&kap(item.portie,40))||zeg(taal,'1 portie','1 portion');
 const maat=inGram?null:maatVan(item,maten),aantal=maat?Math.round(gram/maat.g*2)/2:0;
 if(aantal<0.5||Math.abs(aantal*maat.g-gram)>Math.min(0.5,maat.g/10)+1e-6)return `${getalTekst(gram,taal)} g`;
 const heel=Math.floor(aantal),hoeveel=heel===aantal?getalTekst(heel,taal):`${heel||''}½`;
 return `${hoeveel} ${zeg(taal,aantal<2?maat.nl:maat.nl_meer||maat.nl,aantal<=1?maat.en||maat.nl:maat.en_meer||maat.en||maat.nl)}`;
}
// "Volkoren brood (sneetje)" wordt "Volkoren brood": de maat staat al in de regel eronder. "(gebakken)" blijft staan.
function naamZonderMaat(item,maten){
 const naam=naamVan(item),deel=/\s*\(([^()]*)\)$/.exec(naam),maat=maatVan(item,maten);
 if(!deel||!(getal(item.grams)>0))return naam;
 const binnen=deel[1].trim().toLowerCase(),eigen=maat?[maat.nl,maat.nl_meer,maat.en,maat.en_meer].map(woord=>String(woord||'').toLowerCase()):[];
 return (/^(?:\d+|(?:1 )?portie)$/.test(binnen)||binnen.split(/[\s,]+/).some(woord=>woord&&eigen.includes(woord)))&&naam.slice(0,deel.index)||naam;
}
// "Volkoren brood, kipfilet" of "Pasta, sla en 3 meer". Gaf de klant de maaltijd zelf een naam, dan staat die er. De
// app vult zonder naam de namen van de producten in: dat is er geen.
function titelVan(rijen,taal){
 const kort=naam=>naam.replace(/\s*\([^()]*\)/g,'').split(',')[0].trim()||naam;
 const namenVan=({data:{name='',items}})=>{const alle=items.map(naamVan);return name&&name!==alle[0]&&name!==kap(alle.join(', ').slice(0,200),200)?[name]:alle.map(kort);};
 const namen=[...new Map(rijen.flatMap(namenVan).map(naam=>[naam.toLowerCase(),naam])).values()];
 const uit=[];
 for(const naam of namen){
  const volgende=uit.length?naam.charAt(0).toLowerCase()+naam.slice(1):naam.charAt(0).toUpperCase()+naam.slice(1);
  if(uit.length&&[...uit,volgende].join(', ').length>60)break;
  uit.push(kap(volgende,60));
 }
 const rest=namen.length-uit.length;
 return uit.join(', ')+(rest?zeg(taal,` en ${rest} meer`,` and ${rest} more`):'');
}

/**
 * `rijen` = nutrition_logs van de laatste 60 dagen, `dagErvoor` = die van de dag voor `datum`. `maaltijd` is een
 * van MAALTIJDEN (voeding-rekenen.js). `inGram` = de klant heeft liever gram (eigen keuze porties_in_gram).
 */
export function etenVaak({rijen=[],dagErvoor=[]},{datum,maaltijd,maten=null,inGram=false,taal='nl'}){
 const hoe={maten,inGram,taal},kcalVan=items=>Math.round(somVan(items).kcal);
 // Per product: op hoeveel dagen het gelogd is, en de laatste keer. Eén tel per dag: twee sneetjes apart gelogd is
 // niet vaker dan twee sneetjes ineens.
 function geteld(welke){
  const producten=new Map(),opVolgorde=[...rijen].sort((a,b)=>String(a.log_date).localeCompare(String(b.log_date))||Number(a.id)-Number(b.id));
  opVolgorde.forEach((rij,beurt)=>{
   if(!welke(rij))return;
   for(const item of itemsVan(rij).filter(bruikbaar)){
    const sleutel=sleutelVan(item),een=producten.get(sleutel)||{dagen:new Set()};
    een.dagen.add(rij.log_date);producten.set(sleutel,Object.assign(een,{sleutel,item,beurt}));
   }
  });
  return [...producten.values()].sort((a,b)=>b.dagen.size-a.dagen.size||b.beurt-a.beurt);
 }
 const kaart=({item},extra={})=>{const data=kopie({datum,maaltijd,items:[item]});return data&&{naam:naamZonderMaat(item,maten),onder:`${portieTekst(item,hoe)}, ${getalTekst(kcalVan([item]),taal,0)} kcal`,kcal:kcalVan([item]),data,...extra};};
 const hier=geteld(rij=>maaltijdVan(rij)===maaltijd),vaak=hier.map(een=>kaart(een)).filter(Boolean);
 if(vaak.length<TE_WEINIG){
  const al=new Set(hier.map(een=>een.sleutel));
  vaak.push(...geteld(rij=>maaltijdVan(rij)!==maaltijd).filter(een=>!al.has(een.sleutel)).map(een=>kaart(een,{andere_maaltijd:true})).filter(Boolean));
 }
 const toen=dagErvoor.filter(rij=>maaltijdVan(rij)===maaltijd).map(rij=>({rij,data:kopie({datum,maaltijd,items:itemsVan(rij).filter(bruikbaar),naam:rij.data.name})})).filter(({data})=>data?.items.length);
 return {
  gisteren:toen.length?{datum:toen[0].rij.log_date,titel:titelVan(toen,taal),kcal:kcalVan(toen.flatMap(({data})=>data.items)),rijen:toen.map(({data})=>data)}:null,
  vaak:vaak.slice(0,ETEN_HOOGSTENS),
 };
}

// Zonder verbinding: het laatste antwoord voor deze maaltijd, op de dag die de klant nu open heeft. Wat hij gisteren at,
// weten we dan enkel als dat antwoord van die dag is.
export function etenVoorDag(antwoord,datum){
 const opDag=data=>({...data,datum});
 return {
  gisteren:antwoord.gisteren&&dagErbij(antwoord.gisteren.datum,1)===datum?{...antwoord.gisteren,rijen:antwoord.gisteren.rijen.map(opDag)}:null,
  vaak:antwoord.vaak.map(een=>({...een,data:opDag(een.data)})),
 };
}
