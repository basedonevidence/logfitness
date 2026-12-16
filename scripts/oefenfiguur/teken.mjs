// Van een tafereel (vormen en lijnen in centimeters) naar inkt op het tekenvlak van 512 bij 512, en van die inkt
// naar de padgegevens die de app leest.
//
// Een tafereel is een lijst van onderdelen, van achter naar voor gesorteerd op `diepte`:
//   {soort:'vlak', vormen, binnen?}   gesloten vormen; samen krijgen ze één omtreklijn en ze verbergen wat erachter ligt.
//                                     binnen = lijnen die op het vlak getekend worden (een broekrand, een naad).
//   {soort:'draad', lijnen, dun?}     losse lijnen: een kabel, een band, de grond.
//   {soort:'wis', vormen}             verbergt wat erachter ligt, zonder zelf een lijn te krijgen.
// Een vlak met zonderRand: {vormen, alleenIn} krijgt op die plek (binnen alleenIn) geen omtreklijn.
//
// De eerste pose is in een vette lijn getekend, de tweede in een dunne dubbele lijn: zo doet Workout Guide het
// ook, en zo zien alle tekeningen in de app er hetzelfde uit.
import {createRequire} from 'node:module';
import {grenzen} from './meetkunde.mjs';
import {trekOver,alsSegmenten} from '../trek-over.mjs';
import {schrijfPad} from '../svg-pad.mjs';

export const VLAK=512;
export const STIJL=Object.freeze({
 vet:Object.freeze({soort:'vet',lijn:3,dun:2.2}),
 dubbel:Object.freeze({soort:'dubbel',buiten:4.8,tussen:1.5}),
});

const getal=v=>{const s=(Math.round(v*10)/10).toString();return s==='-0'?'0':s;};
const padVan=(punten,T,dicht)=>{
 let d='';
 for(let i=0;i<punten.length;i++){const x=T.ox+T.s*punten[i][0],y=T.oy-T.s*punten[i][1];d+=`${i?'L':'M'}${getal(x)} ${getal(y)}`;}
 return dicht?`${d}Z`:d;
};

// De inkt van één tafereel: wit = lijn, zwart = geen lijn.
let teller=0;
export function inkt(tafereel,stijl,T){
 const delen=[...tafereel].map((deel,i)=>[deel,i]).sort((a,b)=>(a[0].diepte??0)-(b[0].diepte??0)||a[1]-b[1]).map(([deel])=>deel);
 const uit=[];
 const draad=(lijnen,dun,dikte)=>{
  const d=lijnen.map(l=>padVan(l,T,false)).join('');if(!d)return;
  const kop='fill="none" stroke-linecap="round" stroke-linejoin="round"';
  if(stijl.soort==='vet'){uit.push(`<path ${kop} stroke="#fff" stroke-width="${dikte??(dun?stijl.dun:stijl.lijn)}" d="${d}"/>`);return;}
  const lijn=(stijl.buiten-stijl.tussen)/2;
  if(dun){uit.push(`<path ${kop} stroke="#fff" stroke-width="${getal(lijn)}" d="${d}"/>`);return;}
  uit.push(`<path ${kop} stroke="#fff" stroke-width="${stijl.buiten}" d="${d}"/><path ${kop} stroke="#000" stroke-width="${stijl.tussen}" d="${d}"/>`);
 };
 for(const deel of delen){
  if(deel.soort==='draad'){draad(deel.lijnen,deel.dun,deel.dikte);continue;}
  const paden=deel.vormen.map(v=>`<path d="${padVan(v,T,true)}"/>`).join('');
  const rand=(kleur,breedte)=>`<g fill="${kleur}" stroke="${kleur}" stroke-width="${getal(breedte)}" stroke-linejoin="round">${paden}</g>`;
  const vul=`<g fill="#000">${paden}</g>`;
  if(deel.soort==='wis'){uit.push(vul);continue;}
  const lijn=(stijl.buiten-stijl.tussen)/2;
  let omtrek=stijl.soort==='vet'?rand('#fff',2*stijl.lijn):rand('#fff',2*stijl.buiten)+rand('#000',2*(stijl.buiten-lijn))+rand('#fff',2*lijn);
  // zonderRand: waar een ledemaat aan de romp vastzit, krijgt het geen eigen lijn: het loopt over in de romp.
  if(deel.zonderRand){
   const id=`r${++teller}`,z=deel.zonderRand;
   const gat=z.vormen.map(v=>`<path d="${padVan(v,T,true)}"/>`).join(''),binnen=(z.alleenIn||[]).map(v=>`<path d="${padVan(v,T,true)}"/>`).join('');
   omtrek=`<clipPath id="${id}k">${binnen}</clipPath><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="${VLAK}" height="${VLAK}"><rect width="${VLAK}" height="${VLAK}" fill="#fff"/><g fill="#000"${binnen?` clip-path="url(#${id}k)"`:''}>${gat}</g></mask><g mask="url(#${id}m)">${omtrek}</g>`;
  }
  uit.push(omtrek,vul);
  if(deel.binnen?.length)draad(deel.binnen,true);
 }
 return uit.join('');
}

// Eén schaal en één plaats voor alle poses van een tekening: het geheel past op het tekenvlak.
// Zonder bovengrens op de schaal vult elke tekening het vlak, zoals die van Workout Guide: de lijn is dan overal
// even dik ten opzichte van het kader.
export function pasOpVlak(taferelen,{marge=16,maxSchaal=6}={}){
 const lijsten=[];
 for(const tafereel of taferelen)for(const deel of tafereel){for(const v of deel.vormen||[])lijsten.push(v);for(const l of deel.lijnen||[])lijsten.push(l);for(const l of deel.binnen||[])lijsten.push(l);}
 const g=grenzen(lijsten),b=g.maxX-g.minX,h=g.maxY-g.minY;
 const s=Math.min(maxSchaal,(VLAK-2*marge)/Math.max(b,h,1));
 return {s,ox:VLAK/2-s*(g.minX+g.maxX)/2,oy:VLAK/2+s*(g.minY+g.maxY)/2};
}

export const svgVan=(inhoud,maat=VLAK)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VLAK} ${VLAK}" width="${maat}" height="${maat}"><rect width="${VLAK}" height="${VLAK}" fill="#000"/>${inhoud}</svg>`;

// Inkt naar een pad: het beeld wordt naar beeldpunten omgezet en overgetrokken (scripts/trek-over.mjs).
export async function trek(inhoud,{schaal=5,tolerantie=0.08}={}){
 const sharp=createRequire(import.meta.url)('sharp');
 const {data,info}=await sharp(Buffer.from(svgVan(inhoud,VLAK*schaal)),{limitInputPixels:false}).flatten({background:'#000'}).greyscale().raw().toBuffer({resolveWithObject:true});
 return schrijfPad(alsSegmenten(trekOver({data,breedte:info.width,hoogte:info.height,schaal,tolerantie})),1);
}

// Een overzichtsblad als png: per cel een naam en de inkt van een of meer poses naast elkaar.
export async function blad(cellen,uit,{kolommen=6,maat=170}={}){
 const sharp=createRequire(import.meta.url)('sharp');
 const tussen=6,kop=16,perCel=Math.max(...cellen.map(c=>c.beelden.length));
 const celB=perCel*maat+(perCel-1)*3+8,celH=maat+kop+8;
 const rijen=Math.ceil(cellen.length/kolommen),B=kolommen*(celB+tussen)+tussen,H=rijen*(celH+tussen)+tussen;
 const veilig=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${H}"><rect width="${B}" height="${H}" fill="#161616"/>`;
 cellen.forEach((cel,i)=>{
  const x=tussen+(i%kolommen)*(celB+tussen),y=tussen+Math.floor(i/kolommen)*(celH+tussen);
  svg+=`<rect x="${x}" y="${y}" width="${celB}" height="${celH}" rx="6" fill="#222"/><text x="${x+5}" y="${y+12}" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#ddd">${veilig(cel.naam).slice(0,Math.floor(celB/6))}</text>`;
  cel.beelden.forEach((beeld,k)=>{svg+=`<svg x="${x+4+k*(maat+3)}" y="${y+kop+4}" width="${maat}" height="${maat}" viewBox="0 0 ${VLAK} ${VLAK}"><rect width="${VLAK}" height="${VLAK}" fill="#000"/>${beeld}</svg>`;});
 });
 svg+='</svg>';
 await sharp(Buffer.from(svg),{limitInputPixels:false}).png().toFile(uit);
 return uit;
}
