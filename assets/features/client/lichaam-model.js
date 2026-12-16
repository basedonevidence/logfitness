// Welk lichaam de spierfiguur van de klant toont: man of vrouw (19/11/2026). Wens van Maxime: "als een klant man
// of vrouw is en ze completen hun workout dat de juiste figuur te zien is voor man of vrouw". Eén regel voor het
// blad na een workout, de spierkaart van Progressie en de deelkaart, zodat ze altijd hetzelfde lichaam tonen:
//   (a) de keuze die de klant zelf op een figuur maakte en die bij zijn account bewaard is (voorkeur `lichaam`);
//   (b) het geslacht dat hij invulde bij "Over jou", als dat man of vrouw is ("anders" of leeg valt door);
//   (c) een oude keuze in de opslag van dit toestel, zodat wie al koos niets verliest;
//   (d) man.
// Een keuze op een figuur schrijft nooit naar "Over jou" (klant_kenmerken): dat geslacht gaat mee in de kopie
// zonder naam van gesprekken en wijzigt alleen als de klant het daar zelf invult.
// Dit bestand is pure logica, zonder browser: de opslag en de diensten worden meegegeven.
export const LICHAAM_SLEUTEL='mdk2-spierkaart-lichaam';
// Staat deze sleutel er, dan koos de klant op dit toestel een lichaam dat nog niet bij zijn account raakte (geen
// verbinding op dat moment). Die keuze is dan zijn recentste eigen keuze: ze geldt hier en gaat bij de volgende
// gelegenheid alsnog mee.
export const LICHAAM_WACHT_SLEUTEL='mdk2-spierkaart-lichaam-wacht';
export const LICHAMEN=Object.freeze(['man','vrouw']);
export const geldigLichaam=waarde=>LICHAMEN.includes(waarde);

// De regel zelf. `wacht`: de lokale keuze is nog niet bij het account bewaard en gaat dus voor op wat daar staat.
export function kiesLichaam({voorkeur,geslacht,lokaal,wacht=false}={}){
 if(wacht&&geldigLichaam(lokaal))return lokaal;
 for(const waarde of [voorkeur,geslacht,lokaal])if(geldigLichaam(waarde))return waarde;
 return 'man';
}

// Lezen en bewaren rond die regel. opslag: localStorage (of niets); leesVoorkeuren, bewaarVoorkeur en getKenmerken:
// de diensten uit assets/services. Niets hiervan gooit: elke fout valt terug op de volgende stap van de regel.
export function lichaamBeheer({opslag=null,leesVoorkeuren,bewaarVoorkeur,getKenmerken,wachtMs=2500}={}){
 const haal=sleutel=>{try{return opslag?.getItem(sleutel)??null;}catch{return null;}};
 const zet=(sleutel,waarde)=>{try{if(waarde===null)opslag?.removeItem(sleutel);else opslag?.setItem(sleutel,waarde);}catch{/* zonder opslag geldt de keuze alleen nu */}};
 const stand=()=>({lokaal:haal(LICHAAM_SLEUTEL),wacht:haal(LICHAAM_WACHT_SLEUTEL)==='1'});
 const stuur=async waarde=>{
  try{await bewaarVoorkeur('lichaam',waarde);}catch{return false;}
  // Koos de klant intussen iets anders, dan wacht die nieuwere keuze nog.
  if(haal(LICHAAM_SLEUTEL)===waarde)zet(LICHAAM_WACHT_SLEUTEL,null);
  return true;
 };
 // Meteen, zonder verzoek: wat dit toestel al weet. Voor de eerste tekening, tot `lees` klaar is.
 const lokaal=()=>kiesLichaam(stand());
 // De volledige regel. De voorkeur komt uit de sessie die de browser al heeft; het geslacht kost één verzoek en
 // wordt alleen gevraagd als de klant nog geen eigen keuze heeft. Duurt dat te lang, dan geldt de volgende stap.
 async function lees(){
  const begin=stand();
  // Een keuze die nog niet bij het account raakte: ze geldt, en gaat nu alsnog mee (zonder erop te wachten).
  if(begin.wacht&&geldigLichaam(begin.lokaal)){stuur(begin.lokaal);return begin.lokaal;}
  let voorkeur=null,geslacht=null;
  try{voorkeur=(await leesVoorkeuren())?.lichaam??null;}catch{voorkeur=null;}
  if(geldigLichaam(voorkeur)){
   // De opslag van dit toestel is de snelle kopie van de keuze bij het account (bv. gekozen op een ander toestel).
   const nu=stand();
   if(!nu.wacht&&nu.lokaal!==voorkeur)zet(LICHAAM_SLEUTEL,voorkeur);
   return kiesLichaam({voorkeur,...nu});
  }
  try{
   let klok;
   const kenmerken=await Promise.race([getKenmerken(),new Promise(klaar=>{klok=setTimeout(()=>klaar(null),wachtMs);})]).finally(()=>clearTimeout(klok));
   geslacht=kenmerken?.geslacht??null;
  }catch{geslacht=null;}
  return kiesLichaam({voorkeur,geslacht,...stand()});
 }
 // De klant kiest zelf een lichaam op een figuur: meteen in de opslag van dit toestel, en bij zijn account zodat
 // de keuze uitloggen overleeft en op elk toestel geldt. Geeft terug of het bij het account bewaard is.
 async function bewaar(waarde){
  if(!geldigLichaam(waarde))return false;
  zet(LICHAAM_SLEUTEL,waarde);zet(LICHAAM_WACHT_SLEUTEL,'1');
  return stuur(waarde);
 }
 return {lokaal,lees,bewaar};
}
