// Het venster van set-vraag.js, voor testen zonder browser: een stuk van het blad bestaat zodra de code ernaar vraagt.
import '../../assets/features/client/set-vraag.js';   // eerst laden: met een document erbij zoekt ze haar stijlbladen
let klok=0;                                             // wat performance.now() zegt zolang metVragen loopt
class Venster extends EventTarget{
 stukken=new Map();dicht=false;classList={toggle(){}};vangers=new EventTarget();
 // Wie een tik vangt (true), krijgt hem voor de knop. Wie gewoon luistert, pas daarna.
 addEventListener(soort,doe,vang){if(vang===true)this.vangers.addEventListener(soort,doe);else super.addEventListener(soort,doe);}
 set innerHTML(html){
  this.stukken.clear();this.titel=/<h2[^>]*>([^<]*)/.exec(html)[1];this.regel=/class="set-vraag-regel">([^<]*)/.exec(html)[1];
  this.querySelector('[type="submit"]').textContent=/<button type="submit"[^>]*>([^<]*)/.exec(html)[1];
 }
 querySelector(kies){if(!this.stukken.has(kies))this.stukken.set(kies,{value:'',setAttribute(){},removeAttribute(){},focus(){}});return this.stukken.get(kies);}
 setAttribute(){}
 localName='dialog';
 getBoundingClientRect(){return {left:0,right:390,top:300,bottom:800};}
 showModal(){}
 remove(){}
 close(){if(this.dicht)return;this.dicht=true;queueMicrotask(()=>this.dispatchEvent(new Event('close')));}
 get knop(){return this.querySelector('[type="submit"]').textContent;}
 typ(getal){const vak=this.querySelector('input');if(vak.value===getal)return;vak.value=getal;vak.oninput?.();}
 // Zoals in de browser: wie vangt, de knop zelf, wie luistert, en dan pas verzenden als niemand dat tegenhield. `meteen`: de tweede tik
 // van een dubbele tik, op een vraag die er net staat.
 #tik(doel,{op,verzend},{meteen=false}={}){
  klok+=meteen?100:1000;
  let gestopt=false;const tik=Object.defineProperties(new Event('click',{cancelable:true}),{target:{value:doel},clientX:{value:100},clientY:{value:50},stopImmediatePropagation:{value(){gestopt=true;}}});
  this.vangers.dispatchEvent(tik);
  if(!gestopt){op?.();this.dispatchEvent(tik);}
  if(!tik.defaultPrevented)verzend?.();
 }
 antwoord(getal,hoe){this.typ(getal);this.#tik('knop',{verzend:()=>this.querySelector('form').onsubmit({preventDefault(){}})},hoe);}
 laatWeg(hoe){this.#tik('weg',{op:()=>this.querySelector('.set-vraag-weg').onclick()},hoe);}
 // Ernaast telt enkel als ook het indrukken daar was (assets/ui/tik-naast.js).
 naast(hoe){this.dispatchEvent(Object.assign(new Event('pointerdown'),{clientX:100,clientY:50}));this.#tik(this,{},hoe);}
 sluit(){this.querySelector('[data-sluit]').onclick();}
 get fout(){return this.querySelector('.set-vraag-fout').textContent||'';}
}
// Zolang `doe` loopt, kan set-vraag.js haar venster openen. `open()` geeft de vraag die openstaat, of null.
export async function metVragen(doe){
 let laatste=null;
 Object.assign(globalThis,{window:{innerHeight:800},document:{createElement:()=>new Venster(),body:{append(nieuw){laatste=nieuw;}}}});
 Object.defineProperty(performance,'now',{value:()=>klok,configurable:true});
 try{return await doe({open:()=>laatste?.dicht?null:laatste});}
 finally{delete globalThis.window;delete globalThis.document;delete performance.now;}
}
