// Het blad "Beschrijf het" (meal-text-flow.js) zonder browser, om het inspreken na te kijken. De code van het blad is de echte; het
// venster en de microfoon zijn nagebootst. Na stop() komen de laatste woorden nog, en dan pas `end`. Na abort() komt er geen tekst meer, enkel
// de fout `aborted` en dan `end`, zoals in Chrome (nagemeten op 29/12/2026). Start er een tweede, dan breekt Chrome de eerste af. De standaard
// zegt daar niets over, dus hier luistert de eerste gewoon verder tot de app hem afbreekt.
class Stuk extends EventTarget{
 constructor(html,id){
  super();const regel=new RegExp(`<(\\w+)[^>]*id="${id}"[^>]*>([^<]*)`).exec(html);
  this.id=id;this.disabled=/ disabled/.test(regel[0]);this.textContent=regel[2].trim();this.tekst=regel[2];this.selectionStart=0;
 }
 // Zet een script er andere tekst in, dan springt de cursor in een browser naar achter.
 get value(){return this.tekst;}
 set value(tekst){if(tekst!==this.tekst)this.selectionStart=tekst.length;this.tekst=tekst;}
 focus(){document.activeElement=this;}
 setSelectionRange(van){this.selectionStart=van;}
}
class Blad extends EventTarget{
 localName='dialog';classList={toggle(){},remove(){}};html='';stukken=new Map();open=false;
 set innerHTML(html){this.html=html;this.stukken=new Map();document.activeElement=null;}
 querySelector(kies){
  if(!kies.startsWith('#'))return this.los??=new EventTarget();
  const id=kies.slice(1);if(!this.html.includes(`id="${id}"`))return null;
  if(!this.stukken.has(id))this.stukken.set(id,new Stuk(this.html,id));
  return this.stukken.get(id);
 }
 querySelectorAll(){return [];}
 setAttribute(){}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
}
export class Microfoon{
 static alle=[];static stuk=false;static get aan(){return this.alle.filter(m=>m.neemtOp).length;}
 start(){if(Microfoon.stuk)throw Error('InvalidStateError');Microfoon.alle.push(this);this.neemtOp=true;}
 stop(){this.neemtOp=false;}
 // Zoals in een echte browser komt het bericht pas als het script van de pagina klaar is: in een test na `await null`.
 abort(){if(this.klaar)return;this.klaar=true;this.neemtOp=false;queueMicrotask(()=>{this.onerror({error:'aborted'});this.onend();});}
 mislukt(error){if(this.klaar)return;this.onerror({error});this.eindig();}
 zegt(tekst){if(!this.klaar)this.onresult({results:[[{transcript:tekst}]]});}
 eindig(){if(this.klaar)return;this.klaar=true;this.neemtOp=false;this.onend();}
}
const opslag=new Map();
Object.assign(globalThis,{
 window:globalThis,SpeechRecognition:Microfoon,__mdkConfig:{mode:'staging',configured:false,supabaseUrl:'https://voorbeeld.supabase.co'},
 document:{createElement:()=>new Blad(),head:{append(){}},body:{append(){},style:{}},activeElement:null,addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]},
 localStorage:{getItem:k=>opslag.get(k)??null,setItem:(k,v)=>opslag.set(k,String(v)),removeItem:k=>opslag.delete(k)},
});
const {createMealTextFlow}=await import('../../assets/features/client/meal-text-flow.js');
// Een vers blad, open. tik() doet wat een klant kan: een knop die uit staat, doet niets.
export function openSpreekblad(tekst=''){
 opslag.clear();Microfoon.alle=[];Microfoon.stuk=false;
 let blad;const maak=document.createElement;document.createElement=()=>blad=new Blad();
 const flow=createMealTextFlow({session:{user:{id:'testklant'}}});document.createElement=maak;flow.open();
 const $=id=>blad.querySelector(`#meal-text-${id}`),typ=waarde=>{$('input').focus();$('input').value=waarde;$('input').dispatchEvent(new Event('input'));};
 if(tekst)typ(tekst);
 return {flow,typ,tik:id=>{const knop=$(id);if(!knop||knop.disabled)return false;(id==='submit'?$('form'):knop).dispatchEvent(new Event(id==='submit'?'submit':'click',{cancelable:true}));return true;},
  get mic(){return Microfoon.alle.at(-1);},get knop(){return `${$('mic').textContent}${$('mic').disabled?' (uit)':''}`;},get verwerken(){return !$('submit').disabled;},
  get veld(){return $('input').value;},get cursor(){return document.activeElement===$('input')?$('input').selectionStart:null;},set cursor(plek){$('input').focus();$('input').setSelectionRange(plek);},get melding(){return $('message').textContent;}};
}
