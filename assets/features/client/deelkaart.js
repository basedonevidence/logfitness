// Tekent een deelkaart op een canvas, in de stijl van de klant-app: zwart, geel, Bebas Neue voor de grote
// cijfers en Hanken Grotesk voor de rest. Het logo is altijd de afbeelding, nooit tekst; lukt het laden niet,
// dan staat er geen logo. De gegevens komen uit deelkaart-model.js.
// Taalkeuze (fase 2, 18/11/2026): de vaste tekst op de kaart volgt de taal van de klant; het merk blijft wat het is.
import {t,meervoud} from '../../ui/taal.js';
import {setsTekst} from './spieren-model.js';
export const FORMAAT=Object.freeze({breedte:1080,hoogte:1350});
export const KLEUR=Object.freeze({achtergrond:'#0f0f0f',vlak:'#181818',lijn:'#2b2b2b',tekst:'#f4f4f4',dim:'#a3a3a3',accent:'#f9d441',spier:'#343434',omtrek:'#1e1e1e'});
const RAND=84,GROOT="'Bebas Neue',Impact,sans-serif",GEWOON="'Hanken Grotesk',system-ui,sans-serif";
const LOGO='/assets/icons/logo-mdk.png';

// De lettertypes moeten geladen zijn voor het canvas ze kan gebruiken.
export async function laadLettertypes(doc=document){
 try{await Promise.all([doc.fonts.load(`400 120px ${GROOT}`),doc.fonts.load(`400 40px ${GEWOON}`),doc.fonts.load(`600 40px ${GEWOON}`)]);}catch{/* dan tekent de browser met zijn vervanglettertype */}
}
export function laadLogo(){
 return new Promise(klaar=>{const beeld=new Image();beeld.onload=()=>klaar(beeld);beeld.onerror=()=>klaar(null);beeld.src=LOGO;});
}

// Tekst die past: het lettertype krimpt tot de regel binnen de breedte valt.
function passend(ctx,tekst,breedte,grootte,lettertype,{gewicht=400,minimum=0.5}={}){
 let maat=grootte;
 do{ctx.font=`${gewicht} ${maat}px ${lettertype}`;if(ctx.measureText(tekst).width<=breedte)break;maat-=2;}while(maat>grootte*minimum);
 return maat;
}
function spatiering(ctx,waarde){try{ctx.letterSpacing=waarde;}catch{/* oudere browser: gewone spatiëring */}}

function kop(ctx,gegevens,logo){
 const {breedte}=FORMAAT;
 ctx.fillStyle=KLEUR.achtergrond;ctx.fillRect(0,0,breedte,FORMAAT.hoogte);
 // Een smalle gele streep bovenaan, zoals het accent in de app.
 ctx.fillStyle=KLEUR.accent;ctx.fillRect(0,0,breedte,10);
 let x=RAND;
 if(logo){const hoogte=92,w=hoogte*logo.naturalWidth/logo.naturalHeight;ctx.drawImage(logo,x,70,w,hoogte);x+=w+26;}
 ctx.fillStyle=KLEUR.tekst;ctx.textBaseline='alphabetic';ctx.textAlign='left';
 spatiering(ctx,'7px');ctx.font=`600 25px ${GEWOON}`;ctx.fillText('PERSONAL',x,108);ctx.fillText('COACHING',x,142);spatiering(ctx,'0px');
 // Titel en periode.
 const titel=String(gegevens.titel).toUpperCase();
 passend(ctx,titel,breedte-2*RAND,196,GROOT);ctx.fillStyle=KLEUR.tekst;ctx.fillText(titel,RAND,400);
 ctx.font=`400 36px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.fillText(gegevens.periode,RAND,462);
}
function voet(ctx){
 ctx.fillStyle=KLEUR.lijn;ctx.fillRect(RAND,FORMAAT.hoogte-128,FORMAAT.breedte-2*RAND,2);
 ctx.font=`400 32px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.textAlign='left';ctx.fillText(t('Kleine stappen. Blijvend resultaat.'),RAND,FORMAAT.hoogte-70);
}
function rijen(ctx,lijst,y,{stap=92,kopje=null}={}){
 const breed=FORMAAT.breedte-2*RAND;
 if(kopje){spatiering(ctx,'5px');ctx.font=`600 24px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.textAlign='left';ctx.fillText(kopje.toUpperCase(),RAND,y);spatiering(ctx,'0px');y+=74;}
 for(const rij of lijst){
  const rechts=rij.rechts||'';
  ctx.font=`400 38px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.textAlign='right';ctx.fillText(rechts,FORMAAT.breedte-RAND,y);
  const ruimte=breed-ctx.measureText(rechts).width-36;
  passend(ctx,rij.naam,ruimte,44,GEWOON,{gewicht:600,minimum:0.6});ctx.fillStyle=KLEUR.tekst;ctx.textAlign='left';ctx.fillText(rij.naam,RAND,y);
  y+=stap;
 }
 return y;
}

function tekenMaand(ctx,g){
 const kolom=(FORMAAT.breedte-2*RAND)/3;
 g.cijfers.forEach(([waarde,label],i)=>{
  const x=RAND+i*kolom;
  passend(ctx,waarde,kolom-24,150,GROOT);ctx.fillStyle=KLEUR.accent;ctx.textAlign='left';ctx.fillText(waarde,x,690);
  ctx.font=`400 34px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.fillText(label,x,742);
 });
 ctx.fillStyle=KLEUR.lijn;ctx.fillRect(RAND,800,FORMAAT.breedte-2*RAND,2);
 rijen(ctx,g.top.map(o=>({naam:o.naam,rechts:`${o.sets} ${o.sets===1?'set':'sets'}`})),880,{kopje:t('Meest getraind'),stap:84});
 // Het aantal nieuwe records als gele pil, rechts op de regel van het kopje.
 if(g.records>0){
  const tekst=meervoud(g.records,'{n} NIEUW RECORD','{n} NIEUWE RECORDS');
  ctx.font=`400 40px ${GROOT}`;const hoogte=58,w=ctx.measureText(tekst).width+44,x=FORMAAT.breedte-RAND-w,top=838;
  ctx.fillStyle=KLEUR.accent;ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,top,w,hoogte,hoogte/2);else ctx.rect(x,top,w,hoogte);ctx.fill();
  ctx.fillStyle='#0f0f0f';ctx.textAlign='left';ctx.fillText(tekst,x+22,top+43);
 }
}
function tekenRecords(ctx,g){
 // Bij vier records is elk cijfer iets kleiner: zo hoort het duidelijk bij de naam erboven en plakt het niet aan de volgende.
 // Bij minder krijgt elk record meer ruimte.
 const vol=g.records.length>=4,stap=vol?166:190,maat=vol?82:96;
 let y=vol?572:585;
 for(const r of g.records){
  passend(ctx,r.naam,FORMAAT.breedte-2*RAND,44,GEWOON,{gewicht:600,minimum:0.6});ctx.fillStyle=KLEUR.tekst;ctx.textAlign='left';ctx.fillText(r.naam,RAND,y);
  passend(ctx,r.waarde,FORMAAT.breedte-2*RAND-330,maat,GROOT);ctx.fillStyle=KLEUR.accent;ctx.fillText(r.waarde,RAND,y+maat);
  // Rechts wat voor record het is en wanneer, iets boven de voet van het cijfer.
  ctx.font=`400 28px ${GEWOON}`;ctx.fillStyle=KLEUR.dim;ctx.textAlign='right';ctx.fillText(`${r.label}, ${r.datum}`,FORMAAT.breedte-RAND,y+maat-6);
  y+=stap;
 }
}
// Eén kant van het lichaam binnen een vak, gekleurd naar het niveau van elke spier.
export function tekenLichaam(ctx,kant,niveaus,{x,y,breedte,hoogte}){
 const [vx,vy,vw,vh]=kant.vb,schaal=Math.min(breedte/vw,hoogte/vh),dx=x+(breedte-vw*schaal)/2,dy=y+(hoogte-vh*schaal)/2;
 ctx.save();ctx.translate(dx-vx*schaal,dy-vy*schaal);ctx.scale(schaal,schaal);
 ctx.globalAlpha=1;ctx.fillStyle=KLEUR.omtrek;ctx.fill(new Path2D(kant.omtrek));
 for(const [spier,d] of Object.entries(kant.spieren)){
  const n=niveaus[spier]||0;
  ctx.globalAlpha=n===0?1:n===1?0.3:n===2?0.62:1;ctx.fillStyle=n===0?KLEUR.spier:KLEUR.accent;ctx.fill(new Path2D(d));
 }
 ctx.restore();ctx.globalAlpha=1;
}
function tekenSpieren(ctx,g,kaart){
 const vak={y:520,breedte:(FORMAAT.breedte-2*RAND-40)/2,hoogte:470};
 if(kaart){tekenLichaam(ctx,kaart.kanten.voor,g.niveaus,{...vak,x:RAND});tekenLichaam(ctx,kaart.kanten.achter,g.niveaus,{...vak,x:RAND+vak.breedte+40});}
 rijen(ctx,g.top.slice(0,3).map(s=>({naam:s.naam,rechts:setsTekst(s.sets)})),1056,{stap:62});
}

// Tekent de kaart. kaart = de lichaamstekening (alleen nodig voor de spierenkaart).
export function tekenDeelkaart(canvas,gegevens,{logo=null,kaart=null}={}){
 canvas.width=FORMAAT.breedte;canvas.height=FORMAAT.hoogte;
 const ctx=canvas.getContext('2d');
 kop(ctx,gegevens,logo);
 if(gegevens.soort==='maand')tekenMaand(ctx,gegevens);
 else if(gegevens.soort==='records')tekenRecords(ctx,gegevens);
 else if(gegevens.soort==='spieren')tekenSpieren(ctx,gegevens,kaart);
 voet(ctx);
 return canvas;
}

export const alsBlob=canvas=>new Promise((klaar,fout)=>canvas.toBlob(blob=>blob?klaar(blob):fout(new Error('De afbeelding kon niet gemaakt worden.')),'image/png'));
// Delen via het deelmenu van het toestel als dat een bestand aankan; anders bewaren. Geeft terug wat er gebeurde.
export async function deelKaart(canvas,naam,{nav=navigator,doc=document}={}){
 const blob=await alsBlob(canvas),bestand=new File([blob],naam,{type:'image/png'});
 if(typeof nav.canShare==='function'&&nav.canShare({files:[bestand]})){
  try{await nav.share({files:[bestand]});return 'gedeeld';}
  catch(fout){if(fout?.name==='AbortError')return 'geannuleerd';}
 }
 bewaarKaart(blob,naam,doc);return 'bewaard';
}
export function bewaarKaart(blob,naam,doc=document){
 const link=doc.createElement('a'),adres=URL.createObjectURL(blob);
 link.href=adres;link.download=naam;doc.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(adres),30000);
}
