// Een oefening uit een schema herkennen, ook als de coach haar naam intypte in plaats van ze te kiezen (22/12/2026,
// nr. 36 van de werklijst). Zonder id toonde de app geen video en geen uitleg, en bij "Vorige keer" soms de cijfers van
// een andere oefening. Zonder DOM; de trainingspagina en Jouw MDK'tje gebruiken dezelfde regels.
//
// Volgorde: een bekend id, dan de naam in `namen` van data/oefening-extra.json, dan exact dezelfde naam in de oefenlijst.
// Het schema zelf verandert nooit. Dat bestand is er niet altijd (nog niet gepubliceerd, geen verbinding): dan werkt
// alles verder zonder gelijkaardige oefeningen en zonder de vraag over lichaamsgewicht.
import {normaalNaam} from './training-helpers.js';
export {normaalNaam};

export const EXTRA_URL='/data/oefening-extra.json';
const heeft=(object,sleutel)=>Object.prototype.hasOwnProperty.call(object,sleutel);
const alsObject=waarde=>waarde&&typeof waarde==='object'&&!Array.isArray(waarde)?waarde:{};
// Het bestand ophalen; lukt dat niet, dan null.
export async function laadOefeningExtra(fetchImpl=(...args)=>fetch(...args)){
 try{const antwoord=await fetchImpl(EXTRA_URL);return antwoord.ok?await antwoord.json():null;}catch{return null;}
}
// Altijd een bruikbare vorm, ook als het bestand ontbreekt of niet klopt.
export function leesOefeningExtra(ruw){
 const bron=alsObject(ruw);
 return {namen:alsObject(bron.namen),lichaamsgewicht:Array.isArray(bron.lichaamsgewicht)?bron.lichaamsgewicht:[],gelijk:alsObject(bron.gelijk)};
}

// `catalogus` is de volledige oefenlijst met de eigen oefeningen erbij; `extra` de inhoud van data/oefening-extra.json.
// `zonderLijst`: de vaste lijst laadde niet, en dan staan er hooguit eigen oefeningen in.
export function maakOefenzoeker(catalogus,extra,{zonderLijst=!catalogus?.length}={}){
 const lijst=(Array.isArray(catalogus)?catalogus:[]).filter(o=>o&&String(o.id??'')!==''),{namen,lichaamsgewicht,gelijk}=leesOefeningExtra(extra);
 const perId=new Map(),perNaam=new Map();
 for(const o of lijst)if(!perId.has(String(o.id)))perId.set(String(o.id),o);
 // De Nederlandse namen gaan voor; de Engelse vullen aan. Bij twee dezelfde namen wint de eerste in de lijst.
 for(const veld of ['name_nl','name_en'])for(const o of lijst){const naam=normaalNaam(o[veld]);if(naam&&!perNaam.has(naam))perNaam.set(naam,o);}
 const opEigen=new Set(lichaamsgewicht.map(String));
 const opId=id=>perId.get(String(id??'').trim())||null;
 // Een id uit de vaste lijst (ex_...) dat nu niet te vinden is omdat die lijst niet laadde. Op naam zoeken mag dan niet: een eigen
 // oefening die ook zo heet, is een andere.
 const vastZonderLijst=id=>zonderLijst&&String(id??'').trim().startsWith('ex_');
 const opNaam=naam=>{
  const sleutel=normaalNaam(naam);if(!sleutel)return null;
  return (heeft(namen,sleutel)?opId(namen[sleutel]):null)||perNaam.get(sleutel)||null;
 };
 return {
  opId,opNaam,vastZonderLijst,
  // De oefening van een plaats in het schema, of null als niemand ze kent. Op naam gevonden: `sleutelId` is het id zoals
  // het in het schema staat (de sets op het toestel blijven daaronder staan) en `naamInSchema` de getypte naam.
  // Zonder de vaste lijst weet de app niet of een andere oefening gekend is: dan geldt ze zoals ze in het schema staat. Of het cardio
  // is, weet ze dan evenmin: dat zegt `zonderLijst` (isCardioOefening in mdktje-actie.js). Een getypte oefening kan met de lijst onder een
  // ander nummer gelogd zijn: ook dan draagt ze `naamInSchema`, zodat "Vorige keer" vindt wat onder die naam gelogd is.
  vind(slot){
   const id=String(slot?.exercise_id??'').trim(),naam=String(slot?.exercise_name||id).trim(),bekend=opId(id);if(bekend)return bekend;
   const gevonden=vastZonderLijst(id)?null:opNaam(naam);
   if(gevonden)return {...gevonden,sleutelId:slot?.exercise_id,naamInSchema:naam};
   return zonderLijst&&naam?{id:slot.exercise_id,name_nl:naam,spiergroep:slot.spiergroep||'overig',cardio:false,zonderLijst,...(!id?{onbekend:true}:/^[ec]x_/.test(id)?{}:{naamInSchema:naam})}:null;
  },
  gelijkaardige:(id,max=5)=>(Array.isArray(gelijk[String(id??'')])?gelijk[String(id??'')]:[]).map(opId).filter(Boolean).slice(0,max),
  isLichaamsgewicht:id=>opEigen.has(String(id??'')),
 };
}

// Waarmee "Vorige keer" en de historiek zoeken: het id en de naam waaronder vroeger gelogd is. Kent niemand de oefening,
// dan enkel exact dezelfde naam.
export const vorigeVan=oefening=>oefening?.onbekend?{naam:oefening.name_nl}:{id:oefening?.id,naam:oefening?.naamInSchema||''};

// Een kopie van de historie waarin een set zonder bekend id, maar met een herkende naam, het gevonden id draagt. Zo telt
// wat onder de getypte naam gelogd is mee voor de records. De bewaarde trainingen zelf blijven zoals ze zijn.
export function metBekendeIds(rijen,zoeker){
 return (Array.isArray(rijen)?rijen:[]).map(rij=>{
  const sets=rij?.data?.sets;if(!Array.isArray(sets))return rij;
  let anders=false;
  const nieuw=sets.map(set=>{
   if(!set||zoeker.opId(set.exercise_id)||zoeker.vastZonderLijst(set.exercise_id))return set;
   const gevonden=zoeker.opNaam(set.exercise_name);if(!gevonden)return set;
   anders=true;return {...set,exercise_id:String(gevonden.id)};
  });
  return anders?{...rij,data:{...rij.data,sets:nieuw}}:rij;
 });
}
