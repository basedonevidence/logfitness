#!/usr/bin/env node
// Zet de lichaamstekening van MuscleMap om naar de spierkaart van de app.
//
//   node scripts/sync-spierkaart.mjs "<map met een kopie van github.com/melihcolpan/MuscleMap>"
//
// MuscleMap (Melih Colpan, MIT-licentie) bewaart zijn tekening als padgegevens in Swift-bronbestanden: per lichaam
// (man, vrouw) en per kant (voor, achter) een reeks vlakken. Dit script schrijft data/spierkaart/man.json en
// vrouw.json: per kant het kader en per spier van Loggen 2 één pad. Vlakken zonder spier (hoofd, handen, knieën,
// voeten ...) vormen samen de omtrek. De deelgroepen van MuscleMap overlappen hun hoofdgroep en doen niet mee.
// De licentie staat in data/spierkaart/LICENSE.md en in elk bestand zelf.
import {readFileSync,writeFileSync,mkdirSync,realpathSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compactPad} from './svg-pad.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const KAART_MAP=join(root,'data/spierkaart');
// Welk vlak van MuscleMap welke spier van Loggen 2 kleurt (de sleutels van SPIEREN in spieren-model.js).
export const VLAK_SPIER=Object.freeze({chest:'borst',abs:'buik',obliques:'schuine-buik',serratus:'schuine-buik',biceps:'biceps',triceps:'triceps',deltoids:'schouders',forearm:'onderarmen',quadriceps:'quadriceps',adductors:'adductoren',calves:'kuiten',trapezius:'trapezius',upperBack:'lats',rhomboids:'bovenrug',rotatorCuff:'bovenrug',lowerBack:'onderrug',gluteal:'billen',hamstring:'hamstrings'});
export const OMTREK=Object.freeze(['head','hair','neck','hands','knees','tibialis','ankles','feet']);
export const DEELGROEPEN=Object.freeze(['upperChest','lowerChest','innerQuad','outerQuad','hipFlexors','upperAbs','lowerAbs','frontDeltoid','rearDeltoid','upperTrapezius','lowerTrapezius']);
// Bestand en kader per lichaam en kant (de kaders komen uit BodyPathData.swift van MuscleMap).
export const MODELLEN=Object.freeze({
 man:{voor:['MaleFrontPaths.swift',[0,95,727,1280]],achter:['MaleBackPaths.swift',[718,95,727,1280]]},
 vrouw:{voor:['FemaleFrontPaths.swift',[0,0,650,1450]],achter:['FemaleBackPaths.swift',[823,0,650,1450]]},
});
export const BRONVERMELDING='Lichaamstekening: MuscleMap, Copyright (c) 2026 Melih Colpan, MIT License, https://github.com/melihcolpan/MuscleMap';

// De vlakken uit een Swift-bestand van MuscleMap: [{slug, paden}].
export function leesSwiftPaden(tekst){
 return String(tekst).split('BodyPartPathData(').slice(1).map(blok=>{
  const slug=/slug:\s*\.(\w+)/.exec(blok)?.[1];
  if(!slug)throw new Error('vlak zonder naam');
  const paden=[];
  for(const kant of ['left','right','common']){const m=new RegExp(`\\b${kant}:\\s*\\[([\\s\\S]*?)\\]`).exec(blok);if(m)paden.push(...[...m[1].matchAll(/"([^"]+)"/g)].map(x=>x[1]));}
  return {slug,paden};
 });
}
// Eén kant van een lichaam: het kader, één pad per spier en één pad voor de omtrek.
export function maakKant(vlakken,kader){
 const spieren={},omtrek=[];
 for(const {slug,paden} of vlakken){
  if(DEELGROEPEN.includes(slug))continue;
  const compact=paden.map(d=>compactPad(d,1));
  if(OMTREK.includes(slug)){omtrek.push(...compact);continue;}
  const spier=VLAK_SPIER[slug];
  if(!spier)throw new Error(`onbekend vlak: ${slug}`);
  (spieren[spier]??=[]).push(...compact);
 }
 return {vb:kader,omtrek:omtrek.join(''),spieren:Object.fromEntries(Object.entries(spieren).map(([spier,paden])=>[spier,paden.join('')]))};
}

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const bron=process.argv[2];
 if(!bron){console.error('Gebruik: node scripts/sync-spierkaart.mjs "<map met een kopie van github.com/melihcolpan/MuscleMap>"');process.exit(1);}
 const gegevens=join(resolve(bron),'Sources/MuscleMap/Data');
 mkdirSync(KAART_MAP,{recursive:true});
 for(const [model,kanten] of Object.entries(MODELLEN)){
  const uit={bron:BRONVERMELDING,kanten:{}};
  for(const [kant,[bestand,kader]] of Object.entries(kanten))uit.kanten[kant]=maakKant(leesSwiftPaden(readFileSync(join(gegevens,bestand),'utf8')),kader);
  const tekst=JSON.stringify(uit);
  writeFileSync(join(KAART_MAP,`${model}.json`),tekst);
  console.log(`${model}.json: ${(tekst.length/1000).toFixed(0)} kB; voor ${Object.keys(uit.kanten.voor.spieren).join(', ')}; achter ${Object.keys(uit.kanten.achter.spieren).join(', ')}`);
 }
 const licentie=readFileSync(join(resolve(bron),'LICENSE'),'utf8').trim();
 writeFileSync(join(KAART_MAP,'LICENSE.md'),`# Lichaamstekening van de spierkaart: herkomst en licentie\n\nDe vlakken in \`man.json\` en \`vrouw.json\` komen uit **MuscleMap** van Melih Colpan\n(https://github.com/melihcolpan/MuscleMap), onder de MIT-licentie hieronder.\n\nWat er veranderd is: de padgegevens zijn uit de Swift-bronbestanden gehaald, afgerond op één decimaal en per\nspier van Loggen 2 samengevoegd; de deelgroepen van MuscleMap (zoals bovenste en onderste borst) zijn weggelaten.\nBijwerken: \`node scripts/sync-spierkaart.mjs "<map met een kopie van MuscleMap>"\`.\n\n\`\`\`\n${licentie}\n\`\`\`\n`);
}
