// Streepjescode uit een foto halen. Safari op iPhone heeft geen ingebouwde lezer, dus gebruiken we zxing-wasm
// uit assets/vendor (ongeveer 1 MB). Die laadt pas bij de eerste scan, en altijd van onze eigen server:
// zonder locateFile zou de bibliotheek haar wasm-bestand bij een CDN gaan halen.
export const LEES_OPTIES=Object.freeze({formats:['EAN13','EAN8','UPCA'],tryHarder:true,tryRotate:true,maxNumberOfSymbols:1});
const WASM='/assets/vendor/zxing_reader.wasm';
let lezer=null;

function laadLezer(){
 lezer??=import('/assets/vendor/zxing-reader.mjs').then(async module=>{
  await module.prepareZXingModule({overrides:{locateFile:(pad,voorvoegsel)=>pad.endsWith('.wasm')?WASM:voorvoegsel+pad},fireImmediately:true});
  return module;
 }).catch(error=>{lezer=null;throw error;});
 return lezer;
}

// Een telefoonfoto van 12 MP eerst verkleinen: sneller, zuiniger, en de streepjes blijven ruim leesbaar.
async function beeldpunten(bestand,max=1600){
 const beeld=await createImageBitmap(bestand);
 const schaal=Math.min(1,max/Math.max(beeld.width,beeld.height));
 const breed=Math.max(1,Math.round(beeld.width*schaal)),hoog=Math.max(1,Math.round(beeld.height*schaal));
 const doek=document.createElement('canvas');doek.width=breed;doek.height=hoog;
 const ctx=doek.getContext('2d',{willReadFrequently:true});ctx.drawImage(beeld,0,0,breed,hoog);beeld.close?.();
 return ctx.getImageData(0,0,breed,hoog);
}

// Geeft de cijfers van de eerste geldige streepjescode, of null als er geen leesbare op de foto staat.
export async function leesStreepjescode(bestand){
 const [module,beeld]=await Promise.all([laadLezer(),beeldpunten(bestand)]);
 const resultaten=await module.readBarcodes(beeld,LEES_OPTIES);
 return resultaten.find(r=>r.isValid&&/^\d{8,14}$/.test(r.text))?.text||null;
}
