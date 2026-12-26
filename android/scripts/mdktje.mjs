// Tekent de stilstaande MDK'tjes van de Android-app uit dezelfde bron als de web-app (assets/ui/mdktje.js): de vijf
// standen op de kaart van het Dagboek en het aapje met de ster op een lege Progressie. Zo blijft het één aapje.
// Elke stand wordt een vectortekening in res/drawable. De beweging van de web-app komt niet mee: wat daar in mdktje.css
// vast staat (liggen, omhoog kijken, de kleuren) staat hieronder nog eens.
// Opnieuw maken na een wijziging aan het aapje: node android/scripts/mdktje.mjs
import {writeFileSync} from 'node:fs';
import {mdktjeHtml} from '../../assets/ui/mdktje.js';

const FIGUREN={
 mdktje_uitgeput:{stand:'laat'},
 mdktje_moe:{stand:'tussen-geeuw'},
 mdktje_gaat_wel:{stand:'kalm'},
 mdktje_goed:{stand:'checkin-knik'},
 mdktje_topfit:{stand:'record-dans'},
 mdktje_ster:{stand:'checkin-ster',boven:20},
 mdktje_puf:{stand:'workout-puf'},
};
// Een vectortekening knipt af aan haar rand, een SVG op web niet: rondom is er daarom wat plaats bij.
const RAND=3;

const WIT='#F4F1EA',INKT='#0F0F0F';
const VUL={'mdktje-vel':'#F9D441','mdktje-wit':WIT,'mdktje-grijs':'#AAA497','mdktje-licht':'#FFF1A6','mdktje-oog':INKT};
const LIJN={'mdktje-lijn':[WIT,1.5],'mdktje-inkt':[INKT,1.2],'mdktje-boog':[INKT,2.3]};
// De drie z'jes van wie slaapt: op web stijgen ze een voor een op, hier staan ze stil op drie plaatsen van die weg.
const ZJES=[[0,2.4,.62],[5.2,-1.2,.86],[11,-5.4,1.1]];

const n=x=>String(Math.round(x*1000)/1000);
const groep=o=>`<group${Object.entries(o).filter(([k,v])=>v!==(k.startsWith('scale')?1:0)).map(([k,v])=>` android:${k}="${n(v)}"`).join('')}>`;
const eigen=(tekst,naam)=>(tekst.match(new RegExp(`(?:^|\\s)${naam}="([^"]*)"`))||[])[1];
const getal=(tekst,naam)=>Number(eigen(tekst,naam)||0);

function vorm(tag,a){
 if(tag==='path')return eigen(a,'d');
 if(tag==='rect'){
  const x=getal(a,'x'),y=getal(a,'y'),b=getal(a,'width'),h=getal(a,'height'),r=Math.min(getal(a,'rx'),b/2,h/2),A=(ex,ey)=>`A${n(r)} ${n(r)} 0 0 1 ${n(ex)} ${n(ey)}`;
  return `M${n(x+r)} ${n(y)}H${n(x+b-r)}${A(x+b,y+r)}V${n(y+h-r)}${A(x+b-r,y+h)}H${n(x+r)}${A(x,y+h-r)}V${n(y+r)}${A(x+r,y)}Z`;
 }
 if(tag==='circle'||tag==='ellipse'){
  const x=getal(a,'cx'),y=getal(a,'cy'),rx=getal(a,tag==='circle'?'r':'rx'),ry=getal(a,tag==='circle'?'r':'ry');
  return `M${n(x-rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2*rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2*rx)} 0Z`;
 }
 throw new Error(`Onbekende vorm: ${tag}`);
}

function teken({stand,boven=RAND}){
 const svg=mdktjeHtml({grootte:64,stand,draagt:null}).match(/<svg[^>]*>(.*)<\/svg>/s)[1];
 const uit=[],stapel=[];let stijl={},zje=0;
 for(const [,dicht,tag,rauw] of svg.matchAll(/<(\/?)(\w+)((?:\s[^>]*?)?)\/?>/g)){
  if(tag==='g'&&dicht){const {open,vorig}=stapel.pop();if(open)uit.push('</group>');stijl=vorig;continue;}
  if(dicht)continue;
  const klassen=(eigen(rauw,'class')||'').split(' '),nieuw={...stijl};
  if(eigen(rauw,'style'))throw new Error(`Een stijl in de tekening van ${stand}: die komt hier niet mee.`);
  for(const k of klassen){if(VUL[k])Object.assign(nieuw,{vul:VUL[k],lijn:null});if(LIJN[k])Object.assign(nieuw,{vul:null,lijn:LIJN[k][0],dik:LIJN[k][1]});}
  if(klassen.includes('mdktje-dik'))nieuw.dik=1.9;
  if(tag==='g'){
   const g={};
   for(const [,wat,w] of (eigen(rauw,'transform')||'').matchAll(/(\w+)\(([^)]*)\)/g)){
    const [a,b]=w.split(/[ ,]+/).map(Number);
    if(wat==='translate')Object.assign(g,{translateX:a,translateY:b||0});else if(wat==='scale')Object.assign(g,{scaleX:a,scaleY:b??a});else throw new Error(`Onbekend: ${wat}`);
   }
   if(klassen.includes('mdktje-h-lig'))Object.assign(g,{pivotX:33,pivotY:36,rotation:90,scaleX:.92,scaleY:.92,translateX:-1,translateY:4});
   if(klassen.includes('mdktje-o-omhoog'))g.translateY=-2.2;
   const open=Object.keys(g).length>0;
   if(open)uit.push(groep(g));
   stapel.push({open,vorig:stijl});stijl=nieuw;continue;
  }
  const verf=nieuw.lijn?`android:strokeColor="${nieuw.lijn}" android:strokeWidth="${nieuw.dik}" android:strokeLineCap="round" android:strokeLineJoin="round"`:`android:fillColor="${nieuw.vul}"`;
  const pad=`<path android:pathData="${vorm(tag,rauw)}" ${verf} />`;
  if(klassen.includes('mdktje-z')){const [x,y,s]=ZJES[zje++];uit.push(groep({pivotX:48.7,pivotY:5.8,scaleX:s,scaleY:s,translateX:x,translateY:y}),pad,'</group>');}
  else uit.push(pad);
 }
 const breed=64+2*RAND,hoog=64+boven+RAND;
 return `<?xml version="1.0" encoding="utf-8"?>
<!-- Gemaakt door android/scripts/mdktje.mjs uit assets/ui/mdktje.js (stand ${stand}). Niet met de hand aanpassen. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${breed}dp" android:height="${hoog}dp" android:viewportWidth="${breed}" android:viewportHeight="${hoog}">
  <group android:translateX="${RAND}" android:translateY="${boven}">
    ${uit.join('\n    ')}
  </group>
</vector>
`;
}

for(const [naam,figuur] of Object.entries(FIGUREN))writeFileSync(new URL(`../app/src/main/res/drawable/${naam}.xml`,import.meta.url),teken(figuur));
console.log(`${Object.keys(FIGUREN).length} MDK'tjes getekend.`);
