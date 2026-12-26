// De meting (22/12/2026, nummer 21): eerst enkel je gewicht. De rest van de weegschaal en je taille zitten elk achter een
// tik, en alles mag leeg blijven, ook je gewicht. Hier staan de regels, zonder pagina en zonder netwerk.
//
// Bewaard wordt wat het altijd was: één rij per dag in `body_metrics`, met getallen. Velden in die rij die deze pagina niet
// kent (de huidplooien van je coach, een import) blijven staan.
import {t,getal,taal} from '../../ui/taal.js';
import {leesGetal,toonGetal,waardeUitInvoer} from './dagboek-kaart-model.js';

// veld  de naam in `data`, met de grenzen van de server (log-regels.js); oud = onder welke namen dezelfde waarde in
//       oudere rijen en imports staat
// op    het woord dat op de weegschaal zelf staat, als dat een ander is
// fout  wat er staat als het niet klopt: dat zegt wat je moet typen
export const GEWICHT=Object.freeze({veld:'weight',oud:['weight_kg','gewicht_kg','gewicht','tanitaGewicht'],min:20,max:400,naam:'Gewicht',eenheid:'kg',voorbeeld:'bv. 76,5',fout:'Typ je gewicht in kg, bijvoorbeeld 81,3.'});
export const TAILLE=Object.freeze({veld:'waist_cm',oud:[],min:30,max:250,naam:'Taille',eenheid:'cm',voorbeeld:'bv. 88',fout:'Typ je taille in cm, bijvoorbeeld 88.'});
export const WEEGSCHAAL=Object.freeze([
 {veld:'fat_pct',oud:['fat_percentage','vet_pct','tanitaVet'],min:1,max:75,naam:'Vetpercentage',kort:'Vet',eenheid:'%',voorbeeld:'bv. 18,5',fout:'Typ je vetpercentage, bijvoorbeeld 18,5.'},
 {veld:'muscle',oud:['muscle_kg','spiermassa_kg','tanitaSpier'],min:5,max:150,naam:'Spiermassa',eenheid:'kg',voorbeeld:'bv. 38,2',fout:'Typ je spiermassa in kg, bijvoorbeeld 38,2.'},
 {veld:'water_pct',oud:['tanitaWater'],min:10,max:90,naam:'Lichaamswater',kort:'Water',eenheid:'%',voorbeeld:'bv. 55',fout:'Typ je lichaamswater in procent, bijvoorbeeld 55.'},
 {veld:'visceral',oud:['tanitaVisceraal'],min:0,max:60,naam:'Vet rond je organen',op:'Op je weegschaal: visceraal vet',eenheid:'',voorbeeld:'bv. 6',fout:'Typ het cijfer van je weegschaal, bijvoorbeeld 6.'},
 {veld:'bmr',oud:[],min:300,max:10000,naam:'Verbruik in rust',op:'Op je weegschaal: BMR',eenheid:'kcal',voorbeeld:'bv. 1750',fout:'Typ het aantal kcal van je weegschaal, bijvoorbeeld 1750.'},
 {veld:'metabolic_age',oud:[],min:5,max:120,naam:'Leeftijd volgens je weegschaal',eenheid:'jaar',voorbeeld:'bv. 35',fout:'Typ de leeftijd van je weegschaal, bijvoorbeeld 35.'},
 {veld:'bone_mass',oud:[],min:.5,max:10,naam:'Botmassa',eenheid:'kg',voorbeeld:'bv. 3,1',fout:'Typ je botmassa in kg, bijvoorbeeld 3,1.'},
]);
export const VELDEN=Object.freeze([GEWICHT,TAILLE,...WEEGSCHAAL]);

const gewoon=waarde=>waarde!==null&&typeof waarde==='object'&&!Array.isArray(waarde);
// Wat er in een rij staat, onder de naam van nu of een van vroeger.
export function waardeVan(data,veld){
 for(const naam of [veld.veld,...veld.oud]){const n=leesGetal(data?.[naam]);if(n!==null)return n;}
 return null;
}
export const heeftMeting=data=>VELDEN.some(veld=>waardeVan(data,veld)!==null);
// Zoals je het zelf zou typen: "81,3", zonder punt tussen de duizendtallen.
export const inVak=n=>n===null||n===undefined?'':getal(n,{useGrouping:false,maximumFractionDigits:2});
// Procent met een spatie in het Nederlands ("18,5 %", zoals op Progressie), zonder in het Engels.
export const toonWaarde=(n,veld)=>`${toonGetal(n)}${veld.eenheid==='%'?(taal()==='en'?'%':' %'):veld.eenheid?` ${t(veld.eenheid)}`:''}`;
// "Vet 18,5 %, spiermassa 38,2 kg": wat er van de weegschaal al staat, op één regel.
export function weegschaalZin(data){
 const zin=WEEGSCHAAL.map(veld=>[veld,waardeVan(data,veld)]).filter(([,n])=>n!==null).map(([veld,n])=>`${t(veld.kort||veld.naam)} ${toonWaarde(n,veld)}`.toLowerCase()).join(', ');
 return zin.charAt(0).toUpperCase()+zin.slice(1);
}
// De laatste waarde voor deze dag. rijen: nieuwste eerst. Geeft {datum, waarde} of null.
export function vorigeKeer(rijen,veld,datum){
 for(const rij of Array.isArray(rijen)?rijen:[]){
  if(!rij?.log_date||rij.log_date>=datum)continue;
  const waarde=waardeVan(rij.data,veld);
  if(waarde!==null)return {datum:rij.log_date,waarde};
 }
 return null;
}
// Van twee vorige keren (een meting, en je gewicht in het Dagboek) telt de laatste.
export const laatsteVan=(a,b)=>!a?b||null:!b||a.datum>=b.datum?a:b;

/**
 * Maakt de rij van een dag: wat er al stond, met de getypte velden erin.
 * @param bestaand  de `data` die er voor die dag al staat, of null
 * @param getypt    {veld: tekst}; enkel wat de klant aanraakte, en een leeg vak wist het veld
 * @returns {{data: object}|{fouten: Object<string, string>}|{leeg: true}}  leeg = er blijft niets over om te bewaren
 */
export function metingMet(bestaand,getypt,datum){
 const fouten={},data=gewoon(bestaand)?{...bestaand}:{};
 for(const veld of VELDEN){
  if(!(veld.veld in getypt))continue;
  const {waarde,fout}=waardeUitInvoer({...veld,soort:'getal'},getypt[veld.veld]);
  if(fout){fouten[veld.veld]=t(fout);continue;}
  // Zonder de namen van vroeger: er mag nooit nog een tweede, oudere waarde naast staan.
  for(const naam of [veld.veld,...veld.oud])delete data[naam];
  if(waarde!==null)data[veld.veld]=Number(waarde);
 }
 if(Object.keys(fouten).length)return {fouten};
 if(!heeftMeting(data))return {leeg:true};
 return {data:{...data,type:'tanita',datum}};
}

// --- wat je typte en nog niet bewaarde ----------------------------------------------------------------------------
// Blijft per dag op het toestel: wie even naar de app van zijn weegschaal gaat, begint niet opnieuw. Tot 22/12/2026 stond
// er de tekst van alle vakken onder hun namen van toen; die vorm wordt nog gelezen.
const OUDE_VAKKEN=Object.freeze({gewicht:'weight',vet:'fat_pct',spier:'muscle',water:'water_pct',visceraal:'visceral',bmr:'bmr',metleeftijd:'metabolic_age',botmassa:'bone_mass'});
const NAMEN=new Set(VELDEN.map(veld=>veld.veld));
export const conceptTekst=(getypt,op)=>JSON.stringify({op,getypt});
// bewaardOp: wanneer de rij van die dag laatst veranderde (`updated_at`), of null als er geen is. Is er na het typen nog
// bewaard, op dit toestel of op een ander, dan telt dat en is het concept voorbij.
export function leesConcept(tekst,bewaardOp=null){
 let bron;
 try{bron=JSON.parse(tekst||'null');}catch{return {};}
 if(!gewoon(bron))return {};
 const nieuw=gewoon(bron.getypt),op=nieuw?Number(bron.op)||0:0,bewaard=bewaardOp?Date.parse(bewaardOp):NaN;
 if(bewaardOp&&!(op>bewaard))return {};
 if(nieuw)return Object.fromEntries(Object.entries(bron.getypt).filter(([veld,waarde])=>NAMEN.has(veld)&&typeof waarde==='string').map(([veld,waarde])=>[veld,waarde.slice(0,20)]));
 return Object.fromEntries(Object.entries(OUDE_VAKKEN).filter(([oud])=>typeof bron[oud]==='string'&&bron[oud].trim()).map(([oud,veld])=>[veld,bron[oud].trim().slice(0,20)]));
}
