// Het blad achter de plus van een maaltijd (22/12/2026, nr. 10): de rij waarin elk product staat, en het deel onder
// de vier knoppen met "Zelfde als gisteren" en "Vaak bij je lunch". Zoekresultaten, Mijn maaltijden en wat de klant
// vaak eet gebruiken dezelfde rij: een tik op de naam opent het portieblad, een tik op de plus voegt meteen toe.
//
// Hier staat alleen het tekenen. Welke producten er staan komt uit eten-vaak-model.js; wat een tik doet, geeft de
// pagina mee.
import {t} from '../../ui/taal.js';

const maak=(soort,klasse,tekst='')=>{const el=document.createElement(soort);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};

// De ronde plus. Een tweede tik terwijl de eerste nog bezig is, telt niet: anders staat het er twee keer. De knop
// blijft aan (geen disabled), want een knop die uitgaat verliest de focus van een toetsenbord of schermlezer.
// Lukte het (opTik geeft true), dan staat er even een vinkje: het blad blijft open, en zo ziet de klant welke rij hij
// net aantikte. Een tik op het vinkje voegt nog een portie toe.
export const VINKJE_MS=1600;
export function plusKnop(naam,opTik){
 const knop=maak('button','eten-plus','+');
 knop.type='button';knop.setAttribute('aria-label',naam);
 let bezig=false,klok=0;
 const toon=klaar=>{knop.classList.toggle('eten-plus--klaar',klaar);knop.textContent=klaar?'✓':'+';};
 knop.addEventListener('click',async()=>{
  if(bezig)return;
  bezig=true;knop.setAttribute('aria-disabled','true');clearTimeout(klok);toon(false);
  try{if(await opTik()===true){toon(true);klok=setTimeout(()=>toon(false),VINKJE_MS);}}
  finally{bezig=false;knop.removeAttribute('aria-disabled');}
 });
 return knop;
}
// naam: hoe het product heet. onder: "4 sneetjes, 280 kcal". opNaam: het portieblad openen (zonder opNaam is de naam
// gewone tekst). opPlus: meteen toevoegen.
export function etenRij({naam,onder,opNaam=null,opPlus}){
 const rij=maak('div','zoek-rij'),wat=maak(opNaam?'button':'div','eten-naam');
 wat.append(maak('span','zoek-naam',naam),maak('span','zoek-meta',onder));
 if(opNaam){
  wat.type='button';wat.setAttribute('aria-label',t('{naam}, {onder}. Hoeveelheid kiezen',{naam,onder}));
  wat.addEventListener('click',opNaam);
 }
 rij.append(wat,plusKnop(t('{naam} toevoegen, {onder}',{naam,onder}),opPlus));
 return rij;
}

// Het deel dat de klant ziet voor hij typt. `stand` is {gisteren,vaak}; `noem(een)` geeft {naam,onder} van een
// registratie op het scherm (taal, maat of gram). kopGisteren: "Zelfde als gisteren", of "Zelfde als vandaag" op morgen.
// Logde de klant bij deze maaltijd nog weinig, dan staan er ook producten van andere maaltijden: onder hun eigen kop
// (kopElders), want "Vaak bij je lunch" klopt daar niet.
export function tekenSnel(vak,stand,{kopGisteren,kopVaak,kopElders,leeg,noem,noemAlles,opAlles,opPlus,opNaam}){
 const delen=[];
 if(stand.gisteren){
  const kaart=etenRij({...noemAlles(stand.gisteren),opPlus:()=>opAlles(stand.gisteren)});
  kaart.classList.add('eten-gisteren');
  delen.push(maak('h3','eten-kop',kopGisteren),kaart);
 }
 for(const [kop,deel] of [[kopVaak,stand.vaak.filter(een=>!een.andere)],[kopElders,stand.vaak.filter(een=>een.andere)]]){
  if(!deel.length)continue;
  const lijst=maak('div','eten-vaak');
  for(const een of deel)lijst.append(etenRij({...noem(een),opPlus:()=>opPlus(een),opNaam:()=>opNaam(een)}));
  delen.push(maak('h3','eten-kop',kop),lijst);
 }
 if(!delen.length)delen.push(maak('p','zoek-leeg',leeg));
 vak.replaceChildren(...delen);
}
