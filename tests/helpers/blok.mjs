// Een stukje pagina zonder browser: genoeg voor code die elementen maakt, zet en terugzoekt. Zoeken kan op één klasse (.vraag-set), op een
// data-merk ([data-verder="volgende"]) of op een soort (input).
export class Blok{
 // `actief`: het element dat de focus heeft. `weg`: ging dit ooit van de pagina, ook al kwam het meteen terug? Een browser neemt dan de
 // focus en het toetsenbord weg.
 static actief=null;
 constructor(soort){Object.assign(this,{soort,className:'',value:'',disabled:false,weg:false,ouder:null,dataset:{},childNodes:[],classList:{toggle(){}}});}
 setAttribute(){}
 addEventListener(){}
 remove(){
  const {ouder}=this;if(!ouder)return;
  if(this.isConnected)for(const blok of [this,...this.alle])blok.weg=true;
  ouder.childNodes=ouder.childNodes.filter(deel=>deel!==this);this.ouder=null;
 }
 insertBefore(deel,voor){
  if(deel instanceof Blok){deel.remove();deel.ouder=this;}
  this.childNodes.splice(voor?this.childNodes.indexOf(voor):this.childNodes.length,0,deel);
 }
 append(...delen){for(const deel of delen)this.insertBefore(deel,null);}
 replaceChildren(...delen){for(const deel of [...this.childNodes])if(deel instanceof Blok)deel.remove();this.childNodes=[];this.append(...delen);}
 replaceWith(nieuw){const {ouder}=this;ouder?.replaceChildren(...ouder.childNodes.map(deel=>deel===this?nieuw:deel));}
 get isConnected(){return this.soort==='body'||Boolean(this.ouder?.isConnected);}
 get alle(){return this.childNodes.flatMap(deel=>deel instanceof Blok?[deel,...deel.alle]:[]);}
 querySelectorAll(kies){const [,klasse,naam,waarde]=/^(?:\.([\w-]+)$|\[data-(\w+)="(\w+)"\]$)?/.exec(kies);return this.alle.filter(blok=>klasse?blok.className.split(' ').includes(klasse):naam?blok.dataset[naam]===waarde:blok.soort===kies);}
 querySelector(kies){return this.querySelectorAll(kies)[0]??null;}
 get textContent(){return this.childNodes.map(deel=>deel.textContent??deel).join(' ');}
 set textContent(tekst){this.replaceChildren(String(tekst));}
 click(){if(!this.disabled)this.onclick?.();}
 focus(){Blok.actief=this;}
 showModal(){this.open=true;}
 close(){this.open=false;}
}
