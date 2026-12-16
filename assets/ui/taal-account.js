// De taal bij het account (19/11/2026). Tot nu stond de taalkeuze alleen in de browser: uitloggen wiste ze en een
// ander toestel kende ze niet. Nu staat ze ook bij het account van de klant (assets/services/voorkeuren.js).
// Welke taal wint, staat in taal-besluit.js; dit bestand voert dat besluit uit.
//
// Wordt alleen achteraf ingeladen (door de schil van een klantpagina en door het inlogscherm na het aanmelden),
// nooit aan de coach-kant. Lezen kost geen verzoek: de voorkeuren komen uit de sessie die de browser al heeft.
// Lukt bewaren niet (geen verbinding), dan blijft het merkteken staan en probeert de volgende pagina opnieuw; de
// keuze zelf werkt intussen gewoon in deze browser.
import {taal,opgeslagenTaal,wachtendeTaal,wisWachtendeTaal,neemTaalOver} from './taal.js';
import {taalBesluit} from './taal-besluit.js';

// diensten: {leesVoorkeuren, bewaarVoorkeur} (standaard assets/services/index.js). magHerladen=false op het
// inlogscherm: daar volgt toch al een nieuwe pagina. Geeft het besluit terug, met wat er gedaan is.
export async function volgAccountTaal({diensten=null,herlaad=()=>location.reload(),magHerladen=true}={}){
 const d=diensten||await import('../services/index.js');
 const voorkeuren=await d.leesVoorkeuren();
 const besluit=taalBesluit({browser:opgeslagenTaal(),wacht:wachtendeTaal(),account:voorkeuren?.taal,actief:taal()});
 const gedaan={...besluit,overgenomen:false,bewaard:false,herladen:false};
 if(besluit.wisWacht)wisWachtendeTaal();
 if(besluit.zetBrowser){
  // Lukt het overnemen niet (de browser bewaart niets), dan ook niet herladen: anders blijft de pagina herladen.
  gedaan.overgenomen=neemTaalOver(besluit.zetBrowser);
  if(gedaan.overgenomen&&besluit.herladen&&magHerladen){gedaan.herladen=true;herlaad();}
  return gedaan;
 }
 if(besluit.bewaarAccount){
  const code=besluit.bewaarAccount;
  await d.bewaarVoorkeur('taal',code);
  gedaan.bewaard=true;
  // Koos de klant intussen iets anders, dan blijft dat nieuwe merkteken staan.
  if(wachtendeTaal()===code)wisWachtendeTaal();
 }
 return gedaan;
}
// Staat de klant al in een invulveld (de sessie moest eerst vernieuwd worden en dat duurde), dan herlaadt de pagina
// niet onder zijn handen: de taal staat in de browser en geldt vanaf de volgende pagina.
const VELD='input,textarea,select,[contenteditable]:not([contenteditable="false"])';
export const inVeld=(doc=typeof document!=='undefined'?document:null)=>{try{return Boolean(doc?.activeElement?.matches?.(VELD));}catch{return false;}};
// Eén keer per pagina, voor de schil: mislukt het (geen verbinding), dan blijft de taal van de browser gewoon gelden.
let gevolgd=null;
export const volgAccountTaalEens=()=>gevolgd||(gevolgd=volgAccountTaal({herlaad:()=>{if(!inVeld())location.reload();}}).catch(()=>null));
