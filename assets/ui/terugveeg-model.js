// De regels van de veeg naar rechts in de web-app (23/12/2026), zonder scherm erbij, zodat ze los te testen zijn
// (tests/terugveeg.test.mjs). Het zijn dezelfde regels als in de twee apps (TerugVegen.swift en TerugVegen.kt): één veeg is
// altijd één stap terug, tot bij Vandaag. Wat er op het scherm gebeurt, staat in terugveeg.js.
import {plek,ZONDER} from './overgang.js';

export const VEEG=Object.freeze({
 rand:24,      // px langs de linkerrand: daar begint de eigen terugveeg van de telefoon
 beslis:7,     // px voor vastligt wat de vinger doet; Safari begint rond 10 px zelf te schuiven
 schuin:1.4,   // opzij moet zo veel keer meer zijn dan op en neer
 deel:.32,     // voorbij dit deel van de breedte gaat het scherm weg
 breedst:640,  // op een breed scherm telt hoogstens deze breedte
 snel:650,     // px per seconde: een korte, snelle veeg telt ook
 minst:24,     // dan moet de vinger wel minstens zo ver geweest zijn
 terug:-200,   // px per seconde: wie op het einde terugduwt, blijft waar hij is
 onder:.28,    // zo ver naar links staat het vorige scherm als de veeg begint
 donker:.45,   // en zo donker is het dan
 venster:100,  // ms waarover de snelheid gemeten wordt
 meteen:150,   // ms: wie in een tekst waarin hij typt later begint te schuiven, versleept het streepje
 speler:60,    // px onderaan een video met bediening: daar ligt de tijdsbalk (op een iPhone van 6 tot 37 px boven de onderkant)
});

// Wat doet de vinger? 'wacht' = nog te weinig om te weten, 'veeg' = naar rechts, 'anders' = schuiven of iets anders.
export function richting(dx,dy){
 if(Math.hypot(dx,dy)<VEEG.beslis)return 'wacht';
 return dx>0&&dx>VEEG.schuin*Math.abs(dy)?'veeg':'anders';
}
// Begint de vinger op de tijdsbalk van een video? onderkant = de onderkant van die video op het scherm.
export const opSpelerbalk=(y,onderkant)=>y>=onderkant-VEEG.speler;
// Snelheid in px per seconde over het laatste stukje. punten: [tijd in ms, x]. Hield de vinger stil voor hij losliet, dan 0.
export function snelheid(punten,nu=punten.at(-1)?.[0]??0){
 const laatste=punten.filter(([tijd])=>nu-tijd<=VEEG.venster);
 if(laatste.length<2)return 0;
 const [t0,x0]=laatste[0],[t1,x1]=laatste.at(-1);
 return t1>t0?(x1-x0)/(t1-t0)*1000:0;
}
// Losgelaten: gaat het scherm weg, of veert het terug?
export function gaatWeg(dx,tempo,breedte){
 if(tempo>VEEG.snel)return dx>VEEG.minst;
 return dx>Math.min(breedte,VEEG.breedst)*VEEG.deel&&tempo>VEEG.terug;
}
// Hoe lang het wegschuiven nog duurt, in ms: sneller als de vinger sneller was.
export const duur=(dx,tempo,einde)=>Math.min(300,Math.max(140,(einde-dx)/Math.max(1100,tempo)*1000));
// Hoe ver het weg is (0 tot 1), en waar het vorige scherm dan staat (px, van links komend naar 0).
export const hoever=(dx,breedte)=>breedte>0?Math.min(1,Math.max(0,dx/breedte)):1;
export const vorigeX=(dx,breedte)=>Math.min(0,dx-breedte)*VEEG.onder;

// De tabbladen waar de klant vandaan kwam: {nu, eerder}. Vandaag is het begin: daar houdt het op.
export const VANDAAG='/app/';
export function naarTab(stand,tab,{terug=false}={}){
 const nu=typeof stand?.nu==='string'?stand.nu:'',eerder=(Array.isArray(stand?.eerder)?stand.eerder:[]).filter(x=>typeof x==='string');
 if(tab===VANDAAG)return {nu:tab,eerder:[]};
 // Terug met de browser zelf: wat erna kwam, telt niet meer mee.
 if(terug&&eerder.includes(tab))return {nu:tab,eerder:eerder.slice(0,eerder.lastIndexOf(tab))};
 return {nu:tab,eerder:!nu||nu===tab?eerder.filter(x=>x!==tab):[...eerder.filter(x=>x!==nu&&x!==tab),nu]};
}
export const vorigeTab=stand=>(Array.isArray(stand?.eerder)&&stand.eerder.at(-1))||VANDAAG;

// Welk scherm een adres is. De datum in een adres telt niet; welk schema of welk deel wel.
export function scherm(adres){
 const van=plek(adres);
 return /\?(?:id|deel)$/.test(van)?`${van}=${/[?&](?:id|deel)=([^&#]*)/.exec(String(adres))?.[1]||''}`:van;
}
export const zelfdeScherm=(a,b)=>scherm(a)!==''&&scherm(a)===scherm(b);
// De pagina waar de klant vandaan kwam, als dat een scherm is om naar terug te gaan: van de app, en niet het inlogscherm.
export function vorigScherm(van,hier){
 const adres=String(van||'');
 return adres.startsWith('/app/')&&!ZONDER.includes(plek(adres))&&!zelfdeScherm(adres,hier)?adres:'';
}
