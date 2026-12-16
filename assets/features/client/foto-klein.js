// Verkleint een gekozen foto in de browser tot een JPEG van hoogstens `langsteZijde` beeldpunten. Zo blijft het
// verzoek klein, en wordt ook een foto in een formaat dat de server niet kent (HEIC van een iPhone) een JPEG.
// Geeft {bestand, dataUrl} of gooit een fout met een melding voor de klant.
import {t} from '../../ui/taal.js';
const FOUT='Deze foto kan niet gelezen worden. Kies een andere foto.';
async function leesBeeld(file){
 if(typeof createImageBitmap==='function'){try{return await createImageBitmap(file,{imageOrientation:'from-image'});}catch{/* dan langs een gewoon beeld */}}
 const url=URL.createObjectURL(file);
 try{return await new Promise((klaar,mis)=>{const beeld=new Image();beeld.onload=()=>klaar(beeld);beeld.onerror=()=>mis(Error('onleesbaar'));beeld.src=url;});}
 finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export async function verkleinFoto(file,{langsteZijde=1600,kwaliteit=0.85}={}){
 if(!file||!/^image\//.test(file.type||'image/'))throw Error(t(FOUT));
 let beeld;try{beeld=await leesBeeld(file);}catch{throw Error(t(FOUT));}
 const breed=beeld.width||beeld.naturalWidth,hoog=beeld.height||beeld.naturalHeight;
 if(!breed||!hoog)throw Error(t(FOUT));
 const schaal=Math.min(1,langsteZijde/Math.max(breed,hoog)),doek=document.createElement('canvas');
 doek.width=Math.max(1,Math.round(breed*schaal));doek.height=Math.max(1,Math.round(hoog*schaal));
 doek.getContext('2d').drawImage(beeld,0,0,doek.width,doek.height);beeld.close?.();
 const blob=await new Promise(klaar=>doek.toBlob(klaar,'image/jpeg',kwaliteit));
 if(!blob||!blob.size)throw Error(t(FOUT));
 const dataUrl=await new Promise((klaar,mis)=>{const lezer=new FileReader();lezer.onload=()=>klaar(String(lezer.result));lezer.onerror=()=>mis(Error(t(FOUT)));lezer.readAsDataURL(blob);});
 return {bestand:new File([blob],'foto.jpg',{type:'image/jpeg',lastModified:Date.now()}),dataUrl};
}
