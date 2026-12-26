// "Zelfde als gisteren" en "Vaak bij je lunch" (22/12/2026, nr. 10). Zuivere functies: geen scherm, geen netwerk.
//
// De server rekent uit wat de klant vaak eet (adres eten-vaak). Antwoordt die niet, dan kijkt de app in de dagen die
// al op het toestel staan (de voedingspagina bewaart de laatste zeven): minder ver terug, wel meteen bruikbaar.
import {VOEDING_VELDEN} from './voeding-portie-model.js';

export const VAAK_HOOGSTENS=8;
const DAG=/^\d{4}-\d{2}-\d{2}$/;
const itemsVan=data=>(Array.isArray(data?.items)?data.items:[]).filter(item=>item&&typeof item==='object'&&typeof item.name==='string'&&item.name.trim());
export const kcalVan=items=>Math.round(items.reduce((som,item)=>som+(Number(item.kcal)||0),0));

// Een bestaande registratie klaarmaken om opnieuw te bewaren: zelfde inhoud, op de gekozen dag en bij de gekozen
// maaltijd. Alleen wat bij de inhoud hoort gaat mee: een foto hoort bij die ene maaltijd van toen, en wie ze logde
// (de coach, een import) is nu iemand anders. Ze hoeft niet nog eens in Mijn maaltijden.
export function klaarOmTeBewaren(data,{dag,maaltijd}){
 const uit={datum:dag,maaltijd,items:itemsVan(data).map(item=>({...item})),photoUrl:null,remember:false};
 if(typeof data?.name==='string'&&data.name.trim())uit.name=data.name;
 return uit;
}

// Het antwoord van de server, nagekeken. Wat niet klopt valt weg; de rest blijft bruikbaar.
export function leesEtenVaak(antwoord){
 const g=antwoord?.gisteren,rijen=(Array.isArray(g?.rijen)?g.rijen:[]).filter(data=>itemsVan(data).length);
 const gisteren=rijen.length?{datum:DAG.test(g.datum||'')?g.datum:null,titel:typeof g.titel==='string'?g.titel:'',kcal:kcalVan(rijen.flatMap(itemsVan)),rijen}:null;
 const vaak=(Array.isArray(antwoord?.vaak)?antwoord.vaak:[]).filter(entry=>itemsVan(entry?.data).length).slice(0,VAAK_HOOGSTENS)
  .map(entry=>({naam:typeof entry.naam==='string'?entry.naam:'',onder:typeof entry.onder==='string'?entry.onder:'',kcal:kcalVan(itemsVan(entry.data)),data:entry.data,andere:entry.andere_maaltijd===true}));
 return {gisteren,vaak};
}

// --- Uit de dagen op het toestel ------------------------------------------------------------------------------
// `dagen`: [{datum,rijen}], nieuwste dag eerst; `rijen` zijn de rijen van nutrition_logs van die dag, oudste eerst.
const maaltijdVan=rij=>['ontbijt','lunch','diner','snack'].includes(rij?.data?.maaltijd)?rij.data.maaltijd:'snack';
export function gisterenVanToestel(dagen,datum,maaltijd){
 const dag=(dagen||[]).find(een=>een.datum===datum);
 const rijen=(dag?.rijen||[]).filter(rij=>maaltijdVan(rij)===maaltijd&&itemsVan(rij.data).length).map(rij=>rij.data);
 return rijen.length?{datum,titel:'',kcal:kcalVan(rijen.flatMap(itemsVan)),rijen}:null;
}
// Waaruit de titel van "Zelfde als gisteren" bestaat, voor als de app hem zelf moet schrijven (uit de dagen op het
// toestel, of in het Engels). Gaf de klant de maaltijd een naam, dan staat die er in haar geheel. Zonder naam zet de
// app er de namen van de producten in: dat is er geen, en dan staan de producten er zelf.
export function delenVanTitel(rijen){
 return (rijen||[]).flatMap(data=>{
  const items=itemsVan(data),namen=items.map(item=>item.name),naam=typeof data?.name==='string'?data.name.trim():'';
  return naam&&naam!==namen[0]&&naam!==namen.join(', ').slice(0,200)?[{naam,heel:true}]:items.map(item=>({naam:item.name,bron:item.source}));
 });
}
// Welk product het is: een merkproduct of een recept op zijn code, al de rest op zijn naam.
const sleutelVan=item=>item.source==='off'&&item.sourceId?`off:${item.sourceId}`:`naam:${item.name.trim().toLowerCase()}`;
// Met minder producten dan dit bij deze maaltijd komen er producten van andere maaltijden bij, zoals op de server.
const TE_WEINIG=3;
function geteld(dagen,welke){
 const telling=new Map();
 (dagen||[]).forEach(({rijen},dagNummer)=>{
  for(const rij of rijen||[]){
   if(!welke(maaltijdVan(rij)))continue;
   for(const item of itemsVan(rij.data)){
    const sleutel=sleutelVan(item),een=telling.get(sleutel);
    // De portie van de laatste keer: de eerste dag die we tegenkomen is de nieuwste; binnen die dag de laatste rij.
    if(!een)telling.set(sleutel,{aantal:1,dagNummer,item});
    else{een.aantal++;if(een.dagNummer===dagNummer)een.item=item;}
   }
  }
 });
 return [...telling].map(([sleutel,een])=>({...een,sleutel})).sort((a,b)=>b.aantal-a.aantal||a.dagNummer-b.dagNummer);
}
export function vaakVanToestel(dagen,maaltijd,hoogstens=VAAK_HOOGSTENS){
 const hier=geteld(dagen,een=>een===maaltijd),al=new Set(hier.map(een=>een.sleutel));
 const elders=hier.length<TE_WEINIG?geteld(dagen,een=>een!==maaltijd).filter(een=>!al.has(een.sleutel)).map(een=>({...een,andere:true})):[];
 return [...hier,...elders].slice(0,hoogstens)
  .map(({item,andere=false})=>({naam:'',onder:'',kcal:kcalVan([item]),data:{maaltijd,items:[item]},andere}));
}

// --- Waar het blad zijn lijst haalt ---------------------------------------------------------------------------------
// Een blad dat opengaat, mag niet leeg blijven en niet verspringen terwijl de klant erop tikt. Daarom: wat de server
// deze keer al gaf, staat er meteen; anders wacht het blad kort op de server en neemt het daarna de dagen op het toestel.
// Staan daar enkel producten van andere maaltijden, dan wacht het blad eerst wat langer: de server weet het beter.
// Komt het antwoord van de server later, dan is het voor de volgende keer, tenzij er nog niets stond (`opLater`).
// `haal(dag, maaltijd)` geeft het antwoord van het adres eten-vaak; `vanToestel(dag, maaltijd)` rekent het zelf uit.
export function maakVaakBron({haal,vanToestel,wachtMs=400,langerMs=2100,straks=(werk,ms)=>setTimeout(werk,ms)}){
 const geheugen=new Map(),onderweg=new Map(),sleutel=(dag,maaltijd)=>`${dag}|${maaltijd}`;
 const leeg=stand=>!stand.gisteren&&!stand.vaak.length,vanDezeMaaltijd=stand=>!!stand.gisteren||stand.vaak.some(een=>!een.andere);
 const opTijd=(vraag,ms)=>Promise.race([vraag,new Promise(klaar=>straks(()=>klaar(undefined),ms))]);
 function vers(dag,maaltijd){
  const plaats=sleutel(dag,maaltijd);
  if(!onderweg.has(plaats)){
   const vraag=Promise.resolve().then(()=>haal(dag,maaltijd)).then(antwoord=>{const stand=leesEtenVaak(antwoord);geheugen.set(plaats,stand);return stand;}).catch(()=>null).finally(()=>onderweg.delete(plaats));
   onderweg.set(plaats,vraag);
  }
  return onderweg.get(plaats);
 }
 return {
  // Alvast vragen, zodat het blad straks meteen vol staat.
  haalAlvast(dag,maaltijd){if(!geheugen.has(sleutel(dag,maaltijd)))vers(dag,maaltijd);},
  async lees(dag,maaltijd,opLater=()=>{}){
   const bekend=geheugen.get(sleutel(dag,maaltijd)),vraag=vers(dag,maaltijd);
   if(bekend)return bekend;
   let eerst=await opTijd(vraag,wachtMs);
   if(eerst)return eerst;
   const toestel=vanToestel(dag,maaltijd);
   if(eerst===undefined&&!leeg(toestel)&&!vanDezeMaaltijd(toestel)){eerst=await opTijd(vraag,langerMs);if(eerst)return eerst;}
   if(eerst===undefined&&leeg(toestel))vraag.then(stand=>{if(stand&&!leeg(stand))opLater(stand);});
   return toestel;
  },
  // De klant wijzigde iets in een dag: "Zelfde als gisteren" van de dag erna klopt niet meer. Zonder dag: alles
  // (hij leest zijn porties voortaan in gram, en de teksten van de server volgen die keuze).
  vergeet(dag=null){for(const plaats of [...geheugen.keys()])if(dag===null||plaats.startsWith(`${dag}|`))geheugen.delete(plaats);},
  // Alles wat al binnen is bij deze maaltijd, voor de portie van vorige keer.
  vaak(dag,maaltijd){return geheugen.get(sleutel(dag,maaltijd))?.vaak||[];},
 };
}

// --- De portie van vorige keer --------------------------------------------------------------------------------
// Wat de klant de laatste keer van dit product logde, bij om het even welke maaltijd: eerst de dagen op het toestel
// (nieuwste eerst), dan wat de server als "vaak" gaf. `product` is een zoekresultaat. Niets gevonden: null.
export function zelfdeProduct(product,item){
 if(!product||!item)return false;
 if(product.source==='kookboek')return item.source==='kookboek'&&String(item.sourceId||'').startsWith(`${product.recept?.id}:`);
 if(product.source==='off')return item.source==='off'&&!!product.code&&item.sourceId===product.code;
 return item.source!=='off'&&item.source!=='kookboek'&&item.name===product.name;
}
export function vorigeKeer(product,{dagen=[],vaak=[]}={}){
 for(const {rijen} of dagen)for(const rij of [...(rijen||[])].reverse())for(const item of itemsVan(rij?.data).reverse())if(zelfdeProduct(product,item))return item;
 for(const entry of vaak)for(const item of itemsVan(entry?.data))if(zelfdeProduct(product,item))return item;
 return null;
}

// Een gelogd item als product voor het portieblad: zijn waarden per 100 gram, met zijn eigen bron. Iets zonder
// gewicht kan niet per gram; dan null en opent het blad in porties.
export function productUitItem(item){
 const gram=Number(item?.grams);
 if(!(gram>0))return null;
 return {name:item.name,source:item.source||'mdk',code:item.sourceId??null,portie:{grams:gram,unit:'g'},per100:Object.fromEntries(VOEDING_VELDEN.map(veld=>[veld,(Number(item[veld])||0)*100/gram])),macros:Object.fromEntries(VOEDING_VELDEN.map(veld=>[veld,Number(item[veld])||0])),gelogd:item};
}
