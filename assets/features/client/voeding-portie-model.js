// De hoeveelheid van een voedingsmiddel wijzigen (22/12/2026, nrs. 2 en 25). Zuivere functies: geen scherm, geen
// netwerk. Het portieblad (iets nieuws toevoegen) en het wijzigblad (iets wat er al staat) rekenen hiermee.
//
// De regel (dezelfde als in meal-review-model.js): een andere hoeveelheid vertrekt altijd van de waarden van voor
// het typen, nooit van wat er net uit een tussenstap kwam. Wie van 120 naar 150 gaat, typt onderweg 1 en 15; reken
// je telkens verder op de vorige uitkomst, dan is 0,4 g vet bij "1" al nul en blijft het nul.
import {per100Van} from '../../services/voeding-rekenen.js';
import {komma} from './macro-tekst.js';
import {aantalVoor,gramVoor} from './voeding-maten.js';

export const VOEDING_VELDEN=Object.freeze(['kcal','eiwit','vet','kh','vezels']);
export const GRAM_MAX=2000,PORTIES_MAX=20;
const getal=waarde=>{const n=typeof waarde==='string'?Number(waarde.replace(',','.')):Number(waarde);return Number.isFinite(n)?n:0;};

// Een waarde na het omrekenen. Vanaf 10: kcal zonder decimaal en grammen op één decimaal, zoals overal in de app.
// Daaronder blijft er meer van over: 0,2 g vet per 100 g is bij 5 g 0,01 g. Zou daar 0 bewaard worden, dan is het
// bij een volgende wijziging voorgoed weg. Op het scherm wordt nog altijd gewoon afgerond.
export function rondWaarde(waarde,veld='kcal'){
 if(!Number.isFinite(waarde)||waarde<=0)return 0;
 if(waarde>=10)return veld==='kcal'?Math.round(waarde):Math.round(waarde*10)/10;
 if(waarde>=1)return Math.round(waarde*10)/10;
 return Math.max(0.001,Math.round(waarde*1000)/1000);
}

// Iets zonder gewicht (een recept, een eigen maaltijd zonder gram) telt in porties. Het aantal staat in de naam,
// "Kip wrap (Medium) × 1,5", zoals bij het toevoegen uit Mijn maaltijden: zo ziet ook de coach het.
const AANTAL_IN_NAAM=/\s*×\s*(\d+(?:[.,]\d+)?)\s*$/;
export function portiesUitNaam(naam){
 const voluit=String(naam||''),deel=AANTAL_IN_NAAM.exec(voluit),aantal=deel?getal(deel[1]):0;
 return aantal>0&&aantal<=1000?{naam:voluit.slice(0,deel.index),porties:aantal}:{naam:voluit,porties:1};
}

// Waar elke andere hoeveelheid van vertrekt: het item zoals het nu is, met zijn gewicht of zijn aantal porties.
export function basisVanItem(item){
 const gram=getal(item?.grams),waarden=Object.fromEntries(VOEDING_VELDEN.map(veld=>[veld,Math.max(0,getal(item?.[veld]))]));
 if(gram>0)return {item,soort:'gram',hoeveel:gram,waarden};
 const {naam,porties}=portiesUitNaam(item?.name);
 return {item,soort:'portie',naam,hoeveel:porties,waarden};
}
// Een product uit de lijst (of een merkproduct) als vertrekpunt voor iets nieuws: de exacte waarden per 100 gram,
// met het item zoals het bewaard wordt. `start` is het gewicht waarmee het blad opent.
export function basisVanProduct(product){
 const merk=product?.source==='off',per100=per100Van(product);
 const item={name:product.name,grams:100,kcal:0,eiwit:0,vet:0,kh:0,vezels:0,source:merk?'off':'mdk',
  // Een merkproduct is door gebruikers van Open Food Facts ingevuld: minder zeker dan de eigen lijst.
  confidence:merk?'medium':'high',edited:false,sourceId:merk?product.code:null};
 return {item,soort:'gram',hoeveel:100,waarden:Object.fromEntries(VOEDING_VELDEN.map(veld=>[veld,Math.max(0,getal(per100[veld]))])),start:getal(product?.portie?.grams)||100};
}

// Met welk gewicht een product begint, op zijn rij en in het blad: de portie van de vorige keer. At de klant het nog
// niet, dan de gewone portie uit de lijst. Heeft het product een maat, dan wordt dat het dichtste aantal halve maten:
// 150 g met een stuk van 130 g wordt "1 stuk". Wie liever in gram leest, houdt de 150 g.
export function startGram(product,{vorige=null,maat=null,inGram=false}={}){
 const laatst=getal(vorige?.grams);
 if(laatst>0)return Math.min(GRAM_MAX,laatst);
 const gewoon=getal(product?.portie?.grams)||100;
 return maat&&!inGram?gramVoor(Math.max(0.5,Math.round(aantalVoor(gewoon,maat)*2)/2),maat):gewoon;
}

// Een maaltijd met meer producten in één keer (uit "Vaak bij je lunch"): ze telt in porties en elk product schaalt
// mee, met zijn eigen gewicht of aantal.
export function basisVanMaaltijd(naam,items){
 const delen=items.map(basisVanItem);
 return {soort:'portie',naam,hoeveel:1,delen,waarden:Object.fromEntries(VOEDING_VELDEN.map(veld=>[veld,delen.reduce((som,deel)=>som+deel.waarden[veld],0)]))};
}
export const itemsMet=(basis,hoeveel)=>basis.delen.map(deel=>itemMet(deel,deel.hoeveel*hoeveel));

export const binnenGrenzen=(basis,hoeveel)=>basis.soort==='gram'?Math.min(GRAM_MAX,Math.max(1,hoeveel)):Math.min(PORTIES_MAX,Math.max(0.5,hoeveel));
// Een getypte hoeveelheid: een komma mag. Geen bruikbaar getal: null, dan blijft staan wat er stond.
export function leesHoeveel(tekst){
 const schoon=String(tekst??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(schoon))return null;
 const n=Number(schoon);return n>0?n:null;
}

// Het item bij een andere hoeveelheid. Zelfde hoeveelheid als het vertrekpunt: exact dezelfde waarden terug, ook
// al waren die ooit anders afgerond. Al de rest van het item (bron, zekerheid, code) blijft staan.
export function itemMet(basis,hoeveel){
 const factor=hoeveel/basis.hoeveel,zelfde=Math.abs(factor-1)<1e-9;
 const uit={...basis.item};
 for(const veld of VOEDING_VELDEN)uit[veld]=zelfde?basis.waarden[veld]:rondWaarde(basis.waarden[veld]*factor,veld);
 if(basis.soort==='gram')uit.grams=Math.round(hoeveel*10)/10;
 else uit.name=hoeveel===1?basis.naam:`${basis.naam} × ${komma(hoeveel)}`.slice(0,200);
 if(!zelfde)uit.edited=true;
 return uit;
}
// Iets nieuws uit de lijst: `edited` zegt of de klant van de gewone portie afweek, zoals altijd.
export function nieuwItem(basis,gram){
 const uit=itemMet(basis,gram);
 for(const veld of VOEDING_VELDEN)uit[veld]=rondWaarde(basis.waarden[veld]*gram/basis.hoeveel,veld);
 return {...uit,edited:Math.abs(gram-(basis.start??gram))>1e-9};
}

// De rij met één gewijzigd item; de andere items, de naam en een foto blijven zoals ze zijn. Staat op die plaats
// intussen iets anders (de dag is ververst), dan null: dan mag er niets overschreven worden.
export function rijMetItem(data,plaats,verwacht,item){
 const items=Array.isArray(data?.items)?data.items:[];
 if(!items[plaats]||JSON.stringify(items[plaats])!==JSON.stringify(verwacht))return null;
 return {...data,items:items.map((oud,i)=>i===plaats?item:oud)};
}
