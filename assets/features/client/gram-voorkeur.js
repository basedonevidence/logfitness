// "Liever in gram" (22/12/2026, nr. 25): leest de klant zijn porties in maten ("1 stuk") of in gram? De keuze hoort bij
// zijn account (porties_in_gram), zodat ze ook op zijn telefoon en in de iPhone-app geldt.
//
// Bewaren mag niet in de weg zitten: op het scherm wisselt het meteen. Lukt het bewaren niet (geen verbinding), dan
// onthoudt dit toestel de keuze en probeert het bij het volgende openen opnieuw.
//
// uitAccount: wat het account nu zegt. bewaar(waarde): schrijft de keuze bij het account.
export function maakGramVoorkeur({userId,uitAccount,bewaar,opslag=globalThis.localStorage}){
 const sleutel=`mdk2-porties-in-gram-${userId}`;
 const open=(()=>{try{const tekst=opslag.getItem(sleutel);return tekst==='1'?true:tekst==='0'?false:null;}catch{return null;}})();
 let waarde=open??(uitAccount===true);
 async function stuur(){
  const dit=waarde;
  try{await bewaar(dit);}catch{return;}
  // Wisselde de klant intussen terug, dan is er nog iets open.
  if(dit===waarde)try{opslag.removeItem(sleutel);}catch{/* geen opslag */}
 }
 if(open!==null)stuur();
 return {
  get inGram(){return waarde;},
  zet(nieuw){
   if(nieuw===waarde)return Promise.resolve();
   waarde=nieuw;
   try{opslag.setItem(sleutel,nieuw?'1':'0');}catch{/* geen opslag: dan geldt de keuze tot de pagina herlaadt */}
   return stuur();
  },
 };
}
