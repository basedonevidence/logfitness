#!/usr/bin/env node
// Maakt de eigen bewerkingen van oefentekeningen: tekeningen die Workout Guide niet heeft en die uit een bestaande
// tekening afgeleid zijn. Opdracht van Maxime (12/11/2026): "de verborgen oefeningen mogen ook zichtbaar zijn voor
// de klant, als er een animatie ontbreekt maak dan zelf 1".
//
//   node scripts/maak-eigen-oefenbeelden.mjs            schrijft data/exercise-art/<slug>.json voor elk recept
//   node scripts/maak-eigen-oefenbeelden.mjs <slug>     alleen dat recept
//
// Een recept neemt de twee poses van een bestaande tekening (data/exercise-art/<basis>.json), tekent ze als inkt op
// een zwart vlak, wist wat weg moet, tekent wat erbij moet en laat wat ervoor ligt weer bovenop komen. Dat beeld
// wordt naar beeldpunten omgezet (sharp) en opnieuw overgetrokken tot een pad (scripts/trek-over.mjs).
//
// De basistekeningen komen uit Workout Guide (Bryl Lim, naar Everkinetic) onder CC BY-SA 4.0. Een bewerking mag,
// met naamsvermelding en onder dezelfde licentie: de bestanden die dit script schrijft vallen dus ook onder
// CC BY-SA 4.0. Zie data/exercise-art/ATTRIBUTION.md.
//
// Elk recept rekent met vaste plaatsen in de basistekening. Verandert die tekening (een nieuwe versie van Workout
// Guide), dan klopt het recept niet meer: het script vergelijkt daarom eerst de vingerafdruk van de basis.
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {leesPad,schrijfPad} from './svg-pad.mjs';
import {trekOver,alsSegmenten} from './trek-over.mjs';
import {maakTekening,ART_MAP,VLAK} from './sync-oefenbeelden.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const SCHAAL=6;           // beeldpunten per eenheid van het tekenvlak
export const TOLERANTIE=0.07;    // zoveel mag de overgetrokken lijn afwijken, in eenheden

// --- bouwstenen van een beeld: alles is wit (inkt) of zwart (geen inkt) --------------------------------------
const inkt=d=>`<path fill="#fff" fill-rule="evenodd" d="${d}"/>`;
const wis=d=>`<path fill="#000" d="${d}"/>`;
const lijn=(d,dikte)=>`<path fill="none" stroke="#fff" stroke-width="${dikte}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
// Een dubbele dunne lijn, zoals de tweede pose van Workout Guide getekend is.
const dubbel=(d,buiten,binnen)=>lijn(d,buiten)+`<path fill="none" stroke="#000" stroke-width="${binnen}" stroke-linejoin="round" d="${d}"/>`;
const ellips=(cx,cy,rx,ry)=>`M${cx-rx} ${cy}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0z`;
const leeg=`<rect width="${VLAK}" height="${VLAK}" fill="#000"/>`;
const masker=(id,inhoud)=>`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${VLAK}" height="${VLAK}">${leeg}${inhoud}</mask>`;
// De deelpaden van een pose: het eerste is de buitenomtrek van de hele tekening, de andere zijn de witte vlakken erin.
export function deelpaden(d){const uit=[];for(const s of leesPad(d)){if(s.c==='M')uit.push([]);uit.at(-1).push(s);}return uit.map(deel=>schrijfPad(deel,2));}

// --- Svend Press: de Pallof press zonder kabel en toestel, met een schijf tussen de handen ------------------
// De beweging is dezelfde: handen voor de borst, dan recht vooruit duwen. De schijf ligt achter de handen en de
// onderarm, en voor de romp.
function schijf(cx,cy,dik){
 const rx=30,ry=36;
 return wis(ellips(cx,cy,rx,ry))+lijn(ellips(cx,cy,rx-dik/2,ry-dik/2),dik)+lijn(ellips(cx,cy,rx*0.78,ry*0.78),dik*0.8);
}
// Zonder het toestel staat het figuur links op het tekenvlak; het schuift naar het midden.
export const SVEND_VERSCHUIVING=75;
function svendPress([start,eind]){
 const toestel=wis('M262 0H512V512H262Z'),verschuif=[SVEND_VERSCHUIVING,0];
 // Pose 1, handen voor de borst. De arm die voor de schijf ligt, is het witte vlak van arm en vuist (deelpad 22)
 // met de knokkel van de andere hand (32); met een rand eromheen komt ook hun eigen lijn terug.
 const sub=deelpaden(start);
 const eerste={
  defs:masker('arm',`<path d="${sub[22]}${sub[32]}" fill="#fff" stroke="#fff" stroke-width="5.6" stroke-linejoin="round"/>`),
  inhoud:[inkt(start),toestel,wis('M227.9 185.5H263V201H227.9Z'),
   // de elleboog, waar de kabel vastzat, krijgt een ronde punt
   lijn('M226.3 187.2C229.2 187.6 230.3 189.4 230 190.6C229.7 192.2 228.2 192.9 226.2 192.8',2.6),
   schijf(133,186,3.1),
   `<g mask="url(#arm)">${leeg}${inkt(start)}</g>`].join(''),
  verschuif,
 };
 // Pose 2, armen gestrekt. Alles van het figuur links van x = 121 is vuist en onderarm en ligt voor de schijf.
 const tweede={
  defs:`<clipPath id="figuur"><path d="${deelpaden(eind)[0]}"/></clipPath><clipPath id="links"><path d="M0 0H121V512H0Z"/></clipPath>`,
  inhoud:[inkt(eind),toestel,wis('M226.7 180.4H231V176H263V200H226.7Z'),
   lijn('M225.4 181.9C228.6 182.8 229 187.6 225.9 189.2',1.9),
   schijf(86,173,1.9),
   `<g clip-path="url(#links)"><g clip-path="url(#figuur)">${leeg}${inkt(eind)}</g></g>`].join(''),
  verschuif,
 };
 return [eerste,tweede];
}

// --- Sit-up (Ab-mat): de weighted crunch zonder schijf, met het matje onder de onderrug ----------------------
// De schijf en de hand erachter gaan weg; de hand vooraan blijft op de borst liggen. Wat de schijf verborg (de
// lijn van hals en buik) is erbij getekend. Het matje ligt op de grond, achter het lichaam.
function abMatSitUp([omhoog,liggend]){
 const subOmhoog=deelpaden(omhoog),subLiggend=deelpaden(liggend);
 const eerste={
  // Wat voor de schijf lag en terugkomt: hoofd, bovenarm, onderarm en hand (het witte vlak van deelpad 1 met zijn
  // rand), zonder de rand van de schijf die er links tegenaan lag.
  defs:masker('voor',`<path d="${subOmhoog[1]}" fill="#fff" stroke="#fff" stroke-width="8.4" stroke-linejoin="round"/>`)
   +'<clipPath id="voorvlak"><path d="M336 205L341 203L345.5 196.2L351 191.2L357 189.6L362 190.8L366.2 193.8L364.8 190L363.4 181L360.8 172L357.8 166L355.3 162.2L352.7 157.6L351.5 153L351.5 140L512 140L512 340L336 340Z"/></clipPath>',
  inhoud:[
   // het matje, en het lichaam ervoor
   lijn('M337 379.5C345 360.5 394 360.5 402 384Z',3),wis(subOmhoog[0]),
   inkt(omhoog),
   // schijf, naaf, achterste hand en onderarm; de onderrand loopt net boven de lijn van de dij
   wis('M262 148L351.5 148L351.5 153L352.7 157.6L355.3 162.2L357.8 166L360.8 172L363.4 181L364.8 190L366.2 193.8L372 200L372 232L353 243L353 249L341 257L328 262.5L319 264.5L313 263.5L308 259.5L303.5 259L300 258.2L295 254.2L290 250L285 246.2L280 242.4L275 239L270 235.7L262 230.8Z'),
   // hals en buik
   lijn('M357.5 165.5C356.5 174 354.2 186 351.4 198.5',3),lijn('M342 226C336 238 322 251 307.5 260.6',3),
   `<g clip-path="url(#voorvlak)"><g mask="url(#voor)">${leeg}${inkt(omhoog)}</g></g>`,
   // drie restjes van de schijf: onder de hand, bij de lies en aan de kin
   wis('M351.8 242.2L354.6 242.2L355.4 246.8L351.8 246.8ZM313.6 262.4L321.2 262.4L321.2 265.2L317.4 268.2L315.4 266.6L313.8 265.2ZM353.6 160.2L356.9 161.9L356.2 164.9L354 163.5Z'),
  ].join(''),
 };
 const tweede={
  defs:'',
  inhoud:[
   dubbel('M335 388.5C343 369 393 369 401 392.5Z',4.8,1.5),wis(subLiggend[0]),
   inkt(liggend),
   // schijf, naaf en achterste hand; de rand volgt de dij, de bovenkant van de hand vooraan en haar onderarm
   wis('M293 250.4L294.5 244L299 236L304 229L312 224L322 214L335 209L365 208L385 214L396 226L400.5 238L399.8 253L398.2 253L394.6 250.8L391.6 249.9L388.3 248L384.2 246L380 246.3L375.8 247.6L371.7 250L368.6 253.4L365.4 257.2L363.4 262L360.9 264.5L360.5 270L360.9 275.5L363 280L366 281.6L368.6 284L370.6 289.5L371.2 293.5L372.6 297.5L374.2 301L360 304L348 305L338 301.5L334 298.5L331.5 294.5L329.6 290.6L328.5 287.5L322.5 281L316.5 274.5L310.5 268L304.5 262L300.4 257.6L296.3 253.6Z'),
   // de buik, en de hoek van de hand waar de schijf tegenaan lag
   dubbel('M365.8 282.2C356 286.5 343.5 289.4 331.6 289.4',4.8,1.5),lijn('M390.8 250.4C393.5 250.6 396 251.8 397.3 254.2',1.7),
  ].join(''),
 };
 return [eerste,tweede];
}

// Per eigen tekening staan de naam, de tekening waar ze van afgeleid is, de vingerafdruk van dat bestand en wat er
// veranderd is in scripts/eigen-oefenbeelden.json (ook gelezen door sync-oefenbeelden.mjs). Hier staat het recept.
const MAAK={'svend-press':svendPress,'ab-mat-sit-up':abMatSitUp};
const beschrijving=JSON.parse(readFileSync(join(root,'scripts/eigen-oefenbeelden.json'),'utf8')).tekeningen;
for(const slug of Object.keys(beschrijving))if(!MAAK[slug])throw new Error(`eigen-oefenbeelden.json noemt ${slug}, maar er is geen recept voor`);
for(const slug of Object.keys(MAAK))if(!beschrijving[slug])throw new Error(`er is een recept voor ${slug}, maar eigen-oefenbeelden.json noemt het niet`);
export const RECEPTEN=Object.freeze(Object.fromEntries(Object.entries(beschrijving).map(([slug,b])=>[slug,Object.freeze({...b,maak:MAAK[slug]})])));

export const vingerafdruk=tekst=>createHash('sha256').update(tekst).digest('hex').slice(0,16);

// Zet één samengesteld beeld om naar een pad. verschuif = het hele beeld zoveel eenheden opzij en omlaag.
export async function trekBeeld({defs='',inhoud,verschuif=[0,0]},{schaal=SCHAAL,tolerantie=TOLERANTIE}={}){
 const sharp=createRequire(import.meta.url)('sharp'),n=VLAK*schaal;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VLAK} ${VLAK}" width="${n}" height="${n}"><defs>${defs}</defs>${leeg}<g transform="translate(${verschuif[0]} ${verschuif[1]})">${inhoud}</g></svg>`;
 const {data,info}=await sharp(Buffer.from(svg),{limitInputPixels:false}).flatten({background:'#000'}).greyscale().raw().toBuffer({resolveWithObject:true});
 return schrijfPad(alsSegmenten(trekOver({data,breedte:info.width,hoogte:info.height,schaal,tolerantie})),1);
}

// Maakt één eigen tekening uit haar basis: {vb, f} zoals de app ze leest.
export async function maakEigenTekening(slug,{map=ART_MAP,opties}={}){
 const recept=RECEPTEN[slug];if(!recept)throw new Error(`geen recept voor ${slug}`);
 const tekst=readFileSync(join(map,`${recept.basis}.json`),'utf8');
 if(recept.vingerafdruk&&vingerafdruk(tekst)!==recept.vingerafdruk)throw new Error(`${slug}: de basistekening ${recept.basis} is veranderd (${vingerafdruk(tekst)}); kijk het recept na voor je het opnieuw draait`);
 const beelden=recept.maak(JSON.parse(tekst).f);
 const paden=[];for(const beeld of beelden)paden.push(await trekBeeld(beeld,opties));
 return maakTekening(paden);
}

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const gevraagd=process.argv.slice(2),slugs=gevraagd.length?gevraagd:Object.keys(RECEPTEN);
 for(const slug of slugs){
  const tekening=await maakEigenTekening(slug),tekst=JSON.stringify(tekening);
  writeFileSync(join(ART_MAP,`${slug}.json`),tekst);
  console.log(`${slug}: ${tekst.length} tekens, kader ${tekening.vb.join(' ')}, naar ${RECEPTEN[slug].basis} (${vingerafdruk(readFileSync(join(ART_MAP,`${RECEPTEN[slug].basis}.json`),'utf8'))})`);
 }
}
