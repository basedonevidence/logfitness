// Het venster van set-vraag.js, voor testen zonder browser: een stuk van het blad bestaat zodra de code ernaar vraagt.
import '../../assets/features/client/set-vraag.js';   // eerst laden: met een document erbij zoekt ze haar stijlbladen
class Venster extends EventTarget{
 stukken=new Map();dicht=false;classList={toggle(){}};
 set innerHTML(html){
  this.stukken.clear();this.titel=/<h2[^>]*>([^<]*)/.exec(html)[1];this.regel=/class="set-vraag-regel">([^<]*)/.exec(html)[1];
  this.querySelector('[type="submit"]').textContent=/<button type="submit"[^>]*>([^<]*)/.exec(html)[1];
 }
 querySelector(kies){if(!this.stukken.has(kies))this.stukken.set(kies,{value:'',setAttribute(){},removeAttribute(){},focus(){}});return this.stukken.get(kies);}
 setAttribute(){}
 showModal(){}
 remove(){}
 close(){if(this.dicht)return;this.dicht=true;queueMicrotask(()=>this.dispatchEvent(new Event('close')));}
 get knop(){return this.querySelector('[type="submit"]').textContent;}
 typ(getal){this.querySelector('input').value=getal;}
 antwoord(getal){this.typ(getal);this.querySelector('form').onsubmit({preventDefault(){}});}
 laatWeg(){this.querySelector('.set-vraag-weg').onclick();}
 sluit(){this.querySelector('[data-sluit]').onclick();}
}
// Zolang `doe` loopt, kan set-vraag.js haar venster openen. `open()` geeft de vraag die openstaat, of null.
export async function metVragen(doe){
 let laatste=null;
 Object.assign(globalThis,{window:{innerHeight:800},document:{createElement:()=>new Venster(),body:{append(nieuw){laatste=nieuw;}}}});
 try{return await doe({open:()=>laatste?.dicht?null:laatste});}
 finally{delete globalThis.window;delete globalThis.document;}
}
