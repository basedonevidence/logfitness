// Open Food Facts naar de vorm van een item uit /data/voedingsmiddelen.json, zonder netwerk of DOM.
// De macro's gelden altijd voor de getoonde portie; per100 rijdt mee zodat het portievenster exact herrekent.
// In Loggen 1 stond een portie van 12,5 g met de waarden per 100 g: dat mag hier niet meer kunnen.
import {normaliseer,bereidVoor,zoekVoeding} from '../../assets/features/client/food-search.js';

export const OFF_VELDEN='code,product_name,product_name_nl,product_name_fr,product_name_en,brands,nutriments,serving_quantity,serving_quantity_unit,serving_size,quantity';

const getal=v=>{
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 if(typeof v==='string'&&v.trim()!==''){const n=Number(v.replace(',','.'));return Number.isFinite(n)?n:null;}
 return null;
};
const rond1=n=>Math.round(n*10)/10;
const tekst=v=>String(v||'').replace(/\s+/g,' ').trim();
const merkenVan=b=>(Array.isArray(b)?b:String(b||'').split(',')).map(tekst).filter(Boolean);
const komma=n=>String(rond1(n)).replace('.',',');

// kcal per 100: eerst kcal, anders kJ omgerekend.
function kcalPer100(n){
 const kcal=getal(n['energy-kcal_100g']);if(kcal!==null)return kcal;
 const kj=getal(n['energy-kj_100g'])??getal(n.energy_100g);return kj===null?null:kj/4.184;
}

// Naam zoals in Loggen 1: Nederlandse naam eerst, merk erachter tenzij de naam er al mee begint.
function naamMetMerk(p,merken){
 const naam=tekst(p.product_name_nl||p.product_name_fr||p.product_name||p.product_name_en).slice(0,120);
 const merk=merken[0];
 if(!naam||!merk||normaliseer(naam).startsWith(normaliseer(merk)))return naam;
 return `${naam} · ${merk}`;
}

// Eén product, of null als het niet bruikbaar of niet geloofwaardig is.
export function offProduct(p){
 if(!p||typeof p!=='object')return null;
 const code=String(p.code||'').replace(/\D/g,'');if(!/^\d{8,14}$/.test(code))return null;
 const merken=merkenVan(p.brands);
 const naamAlleen=normaliseer(p.product_name_nl||p.product_name_fr||p.product_name||p.product_name_en);
 // "Boni" of "Milbona" als productnaam zegt niets over wat er in het pakje zit.
 if(naamAlleen.length<2||merken.some(m=>normaliseer(m)===naamAlleen))return null;
 const n=p.nutriments&&typeof p.nutriments==='object'?p.nutriments:{};
 const kcal=kcalPer100(n);
 const eiwit=getal(n.proteins_100g),kh=getal(n.carbohydrates_100g),vet=getal(n.fat_100g),vezels=getal(n.fiber_100g)??0;
 if(kcal===null||kcal<0||kcal>900)return null;
 if([eiwit,kh,vet].every(v=>v===null))return null;
 const e=eiwit??0,k=kh??0,v=vet??0;
 if([e,k,v,vezels].some(x=>x<0||x>100)||e+k+v>105)return null;
 // kcal moet ongeveer kloppen met 4/4/9. Ruim genoeg voor polyolen en afrondingen, streng genoeg voor tikfouten.
 const berekend=4*e+4*k+9*v,verschil=Math.abs(berekend-kcal);
 if(verschil>30&&verschil>0.35*Math.max(kcal,berekend))return null;
 const name=naamMetMerk(p,merken);if(!name)return null;
 const eenheid=String(p.serving_quantity_unit||'').toLowerCase()==='ml'||(!p.serving_quantity_unit&&/\d\s*(ml|cl|l)\b/i.test(String(p.quantity||'')))?'ml':'g';
 const portie=getal(p.serving_quantity),grams=portie!==null&&portie>=5&&portie<=500?rond1(portie):100;
 const per100={kcal:rond1(kcal),eiwit:rond1(e),vet:rond1(v),kh:rond1(k),vezels:rond1(vezels)};
 const f=grams/100;
 return {
  id:`off_${code}`,code,name,brand:merken[0]||null,source:'off',
  portie:{grams,unit:eenheid,display:grams===100?`100${eenheid}`:`${komma(grams)}${eenheid} portie`},
  macros:{kcal:Math.round(kcal*f),eiwit:rond1(e*f),vet:rond1(v*f),kh:rond1(k*f),vezels:rond1(vezels*f)},
  per100,
  aliases:merken,
 };
}

// Gekende merken in de winkels van onze klanten, met hun OFF-merkcode. Twee woorden eerst, zodat "albert heijn" wint van "albert".
const MERKEN=new Map([
 ['albert heijn','albert-heijn'],['boni selection','boni-selection'],['body & fit','body-fit'],['body&fit','body-fit'],['ah','albert-heijn'],
 ['boni','boni'],['everyday','everyday'],['delhaize','delhaize'],['colruyt','colruyt'],['carrefour','carrefour'],['lidl','lidl'],['aldi','aldi'],
 ['milbona','milbona'],['milsani','milsani'],['isey','isey'],['upfront','upfront'],['lotus','lotus'],['lu','lu'],['belvita','belvita'],
 ['danone','danone'],['alpro','alpro'],['oikos','oikos'],['arla','arla'],['ehrmann','ehrmann'],['nestle','nestle'],['kellogg\'s','kellogg-s'],
]);

// Zoekopdrachten naar OFF, hoogstens twee: eerst gewone tekst (zonder landfilter, dat maakte de resultaten slechter),
// dan met een merkfilter. Het merk is een gekend merk uit de zoekterm, anders het eerste woord.
export function offZoekopdrachten(q){
 const volledig=normaliseer(q),woorden=volledig.split(' ').filter(Boolean);
 const opdrachten=[volledig];
 if(woorden.length<2)return opdrachten;
 let merk=null,rest=woorden;
 for(const [naam,tag] of MERKEN){
  const delen=naam.split(' ');
  for(let i=0;i+delen.length<=woorden.length;i++){
   if(delen.every((d,j)=>woorden[i+j]===d)){merk=tag;rest=[...woorden.slice(0,i),...woorden.slice(i+delen.length)];break;}
  }
  if(merk)break;
 }
 if(!merk){merk=woorden[0].replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');rest=woorden.slice(1);}
 if(merk&&rest.length)opdrachten.push(`${rest.join(' ')} brands_tags:"${merk}"`);
 return opdrachten;
}

// Dezelfde regel als in de eigen databank: elk woord moet in naam of merk staan. Dubbels (zelfde naam en kcal) vallen weg.
export function rangschikOff(items,q,limiet=8){
 const gezien=new Set(),uniek=[];
 for(const it of items){
  if(!it)continue;const sleutel=`${normaliseer(it.name)}|${it.per100.kcal}`;
  if(gezien.has(it.code)||gezien.has(sleutel))continue;gezien.add(it.code);gezien.add(sleutel);uniek.push(it);
 }
 return zoekVoeding(bereidVoor(uniek),q,limiet).map(({_naam,_aliases,aliases,...it})=>it);
}

// Klaar voor de klant: geen zoekhulpvelden.
export function zonderZoekvelden(it){if(!it)return null;const {aliases,...rest}=it;return rest;}
