// De bladen van het Dagboek (22/12/2026, nummer 15): één vraag per blad, van onderaan, en "Wat wil je bijhouden?".
// Een blad bewaart zelf niets: het zegt aan de pagina welk veld welke waarde krijgt (bewaar), en die legt het meteen op
// het toestel. Een tik telt direct; tekst en cijfers tellen na 0,8 seconde stilte, bij het verlaten van het vak en bij
// het sluiten. Er is dus nergens een knop Versturen.
import {t,getal} from '../../ui/taal.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {bladTitel,geldtVeld,leesGetal,leesSlaap,toonDatum,toonGetal,toonKeuze,waardeUitInvoer} from './dagboek-kaart-model.js';

export const STILTE_MS=800,TOON_KEUZE_MS=260;
const maak=(tag,klasse='',tekst='')=>{const el=document.createElement(tag);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};
const knop=(klasse,tekst)=>{const el=maak('button',klasse,tekst);el.type='button';return el;};
const leeg=waarde=>waarde===undefined||waarde===null||String(waarde).trim()==='';
// Zo breed als wat erin staat: dan staat het getal met zijn eenheid netjes in het midden van het vak.
export const pasMaat=invoer=>{invoer.style.width=invoer.value?`${Math.max(1.4,invoer.value.length+.3)}ch`:`${Math.max(2,invoer.placeholder.length*.68)}ch`;};
// Eén groot vak voor een getal, met zijn eenheid ernaast. Ook het blad Taille van een meting gebruikt het.
export function getalVak({waarde='',voorbeeld='',eenheid='',label,modus='decimal',lengte=9}){
 const om=maak('label','dk-vak'),invoer=maak('input');
 Object.assign(invoer,{type:'text',inputMode:modus,autocomplete:'off',enterKeyHint:'done',maxLength:lengte,placeholder:voorbeeld,value:waarde});
 invoer.setAttribute('aria-label',eenheid?`${label}, ${eenheid}`:label);
 pasMaat(invoer);invoer.addEventListener('input',()=>pasMaat(invoer));
 om.append(invoer);if(eenheid){const bij=maak('span','',eenheid);bij.setAttribute('aria-hidden','true');om.append(bij);}
 return {om,invoer};
}

/**
 * @param bewaar   ({veld: waarde}) → niets; null wist het veld
 * @param bijDicht (id) → de pagina zet de aandacht terug op de rij waar het blad van openging
 */
export function maakBladen({bewaar,bijDicht=()=>{}}){
 const dialoog=maak('dialog','dk-blad'),formulier=maak('form'),titel=maak('h2'),inhoud=maak('div'),stand=maak('p','dk-blad-stand'),voet=maak('div','dk-blad-voet'),klaar=maak('button','dk-knop',t('Klaar'));
 dialoog.id='dagboek-blad';dialoog.setAttribute('aria-labelledby','dagboek-blad-titel');titel.id='dagboek-blad-titel';titel.tabIndex=-1;formulier.noValidate=true;klaar.type='submit';stand.setAttribute('role','status');
 // "Sluiten" staat niet in beeld: ze is er voor een schermlezer en voor een veeg naar rechts, en doet wat ernaast tikken doet.
 const sluiten=knop('dk-sluiten',t('Sluiten'));sluiten.dataset.sluit='';sluiten.onclick=()=>probeerDicht({dring:false});
 voet.append(klaar);formulier.append(sluiten,titel,inhoud,stand,voet);dialoog.append(formulier);document.body.append(dialoog);volgToetsenbord(dialoog);

 // Wat er nu openstaat: vakken met nog niet bewaarde invoer, en van wie het blad is.
 let vakken=[],id=null,aangedrongen=false,sluitTimer=null;
 const meld=(tekst='',{fout=false}={})=>{stand.textContent=tekst;stand.classList.toggle('is-fout',fout);};
 // Bewaart wat er nog in een vak staat. Geeft false als iets niet klopt; het vak zegt dan zelf wat je moet typen.
 const spoel=()=>vakken.map(vak=>vak.bewaarNu()).every(Boolean);
 const dicht=()=>{clearTimeout(sluitTimer);sluitTimer=null;if(dialoog.open)dialoog.close();};
 // "Klaar" sluit pas als alles klopt. Ernaast tikken of Escape doet dat ook, maar wie het twee keer doet, mag weg.
 const probeerDicht=({dring=true}={})=>{if(spoel()||(!dring&&aangedrongen)){dicht();return;}aangedrongen=true;vakken.find(vak=>vak.fout)?.focus();};
 formulier.addEventListener('submit',gebeurtenis=>{gebeurtenis.preventDefault();probeerDicht();});
 dialoog.addEventListener('cancel',gebeurtenis=>{gebeurtenis.preventDefault();probeerDicht({dring:false});});
 dialoog.addEventListener('click',gebeurtenis=>{
  if(gebeurtenis.target!==dialoog)return;
  const vlak=dialoog.getBoundingClientRect();
  if(gebeurtenis.clientX<vlak.left||gebeurtenis.clientX>vlak.right||gebeurtenis.clientY<vlak.top||gebeurtenis.clientY>vlak.bottom)probeerDicht({dring:false});
 });
 dialoog.addEventListener('close',()=>{const van=id;vakken=[];id=null;inhoud.replaceChildren();meld();bijDicht(van);});

 function open(naam,kop){
  if(dialoog.open)dicht();
  vakken=[];id=naam;aangedrongen=false;titel.textContent=kop;inhoud.replaceChildren();meld();
 }
 // De aandacht gaat naar de titel: een schermlezer zegt dan eerst waarover het gaat, en geen enkel antwoord lijkt al gekozen.
 const toon=()=>{if(!dialoog.open)dialoog.showModal();dialoog.scrollTop=0;titel.focus({preventScroll:true});};

 // Een vak dat je typt. bron(): wat er nu staat. Tikte de klant niets, dan wordt er ook niets bewaard.
 function volg(veld,invoeren,bron,foutregel,omhulsels=[]){
  let vuil=false,timer=null;
  const vak={fout:'',focus:()=>invoeren[0].focus(),bewaarNu({stil=false}={}){
   clearTimeout(timer);timer=null;
   if(!vuil)return !vak.fout;
   const uit=waardeUitInvoer(veld,bron());
   if(uit.fout){if(!stil)zetFout(uit.fout);return false;}
   zetFout('');vuil=false;bewaar({[veld.veld]:uit.waarde});return true;
  }};
  const zetFout=tekst=>{vak.fout=tekst;if(foutregel.textContent!==tekst)foutregel.textContent=tekst;foutregel.hidden=!tekst;for(const om of omhulsels)om.classList.toggle('is-fout',!!tekst);for(const invoer of invoeren)if(tekst)invoer.setAttribute('aria-invalid','true');else invoer.removeAttribute('aria-invalid');};
  for(const invoer of invoeren){
   invoer.addEventListener('input',()=>{vuil=true;aangedrongen=false;zetFout('');clearTimeout(timer);timer=setTimeout(()=>vak.bewaarNu({stil:true}),STILTE_MS);});
   // Van uren naar minuten springen is nog bezig zijn: pas buiten de vakken wordt er nagekeken.
   invoer.addEventListener('blur',gebeurtenis=>{if(!invoeren.includes(gebeurtenis.relatedTarget))vak.bewaarNu();});
  }
  vakken.push(vak);
 }
 const maakFoutregel=()=>{const regel=maak('p','dk-blad-stand is-fout');regel.setAttribute('role','alert');regel.hidden=true;return regel;};
 const voorInvoer=waarde=>{const n=leesGetal(waarde);return n===null?'':getal(n,{useGrouping:false,maximumFractionDigits:2});};

 // Eén onderdeel van een vraag. Geeft het element en, voor een vak, het invoerveld dat de aandacht krijgt.
 function onderdeel(vraag,veld,dag,{alleen,vorigGewicht,vandaag}){
  const deel=maak('div','dk-deel');deel.dataset.veld=veld.veld;
  if(veld.kop)deel.append(maak('h3','',t(veld.kop)));
  if(veld.uitleg)deel.append(maak('p','dk-uitleg',t(veld.uitleg)));
  const nu=dag[veld.veld];
  if(veld.soort==='slaap'){
   const minuten=leesSlaap(nu),rij=maak('div','dk-vakken');
   const uur=getalVak({waarde:minuten===null?'':String(Math.floor(minuten/60)),voorbeeld:'7',eenheid:t('uur'),label:t('Slaap'),modus:'numeric',lengte:4});
   const min=getalVak({waarde:minuten===null?'':String(minuten%60).padStart(2,'0'),voorbeeld:'10',eenheid:t('min'),label:t('Slaap'),modus:'numeric',lengte:2});
   uur.invoer.id='blad-slaap-uur';min.invoer.id='blad-slaap-min';uur.invoer.enterKeyHint='next';
   rij.append(uur.om,min.om);deel.append(rij);
   if(minuten===null&&!leeg(nu))deel.append(maak('p','dk-bij',t('Nu staat er: {tekst}',{tekst:String(nu).trim()})));
   const fout=maakFoutregel();deel.append(fout);volg(veld,[uur.invoer,min.invoer],()=>({uur:uur.invoer.value,min:min.invoer.value}),fout,[uur.om,min.om]);
   const app=maak('a','dk-bijlink',t('Staat het in een app? Stuur een schermafbeelding naar je MDK’tje.'));app.href='/app/vraag.html';deel.append(app);
   return {deel,invoer:uur.invoer};
  }
  if(veld.soort==='getal'||veld.soort==='geheel'){
   const {om,invoer}=getalVak({waarde:voorInvoer(nu),voorbeeld:t(veld.voorbeeld),eenheid:veld.eenheid?t(veld.eenheid):'',label:t(veld.label),modus:veld.soort==='geheel'?'numeric':'decimal'});
   invoer.id=`blad-${veld.veld}`;deel.append(om);
   if(veld.veld==='gewicht'&&vorigGewicht)deel.append(maak('p','dk-bij',t('Vorige keer, {datum}: {kg} kg',{datum:toonDatum(vorigGewicht.datum,vandaag),kg:toonGetal(vorigGewicht.kg)})));
   if(!leeg(nu)&&!invoer.value)deel.append(maak('p','dk-bij',t('Nu staat er: {tekst}',{tekst:String(nu).trim()})));
   const fout=maakFoutregel();deel.append(fout);volg(veld,[invoer],()=>invoer.value,fout,[om]);
   return {deel,invoer};
  }
  if(veld.soort==='tekst'){
   const invoer=maak(veld.lang?'textarea':'input','dk-tekst');
   if(!veld.lang)invoer.type='text';
   invoer.id=`blad-${veld.veld}`;invoer.maxLength=2000;invoer.value=leeg(nu)?'':String(nu);invoer.setAttribute('aria-label',t(veld.label));if(veld.voorbeeld)invoer.placeholder=t(veld.voorbeeld);
   const fout=maakFoutregel();deel.append(invoer,fout);volg(veld,[invoer],()=>invoer.value,fout);
   return {deel,invoer};
  }
  // Een schaal of vaste antwoorden: één tik. Nog eens tikken haalt het antwoord weg.
  const schaal=veld.soort==='schaal',groep=maak('div',schaal?'dk-schaal':'dk-keuzes'),keuzes=schaal?Array.from({length:10},(_,i)=>String(i+1)):veld.keuzes;
  groep.setAttribute('role','group');groep.setAttribute('aria-label',t(veld.kop||vraag.rij||vraag.naam));
  const gekozen=schaal?(leesGetal(nu)===null?null:String(Math.round(leesGetal(nu)))):leeg(nu)?null:String(nu).trim();
  for(const keuze of keuzes){
   const el=knop('',schaal?keuze:toonKeuze(keuze));el.dataset.waarde=keuze;el.setAttribute('aria-pressed',String(keuze===gekozen));
   if(schaal)el.setAttribute('aria-label',t('{naam}: {n} van 10',{naam:t(vraag.rij||vraag.naam),n:keuze}));
   el.onclick=()=>{
    const aan=el.getAttribute('aria-pressed')!=='true';
    for(const ander of groep.children)ander.setAttribute('aria-pressed',String(ander===el&&aan));
    dag[veld.veld]=aan?keuze:null;bewaar({[veld.veld]:aan?keuze:null});
    for(const ander of vraag.velden)if(ander.als){const blok=inhoud.querySelector(`[data-veld="${ander.veld}"]`);if(blok)blok.hidden=!geldtVeld(ander,dag);}
    clearTimeout(sluitTimer);if(alleen&&aan)sluitTimer=setTimeout(dicht,TOON_KEUZE_MS);
   };
   groep.append(el);
  }
  deel.append(groep);
  if(schaal){const uitleg=maak('p','dk-schaal-uitleg');uitleg.append(maak('span','',`1 = ${t(veld.laag)}`),maak('span','',`10 = ${t(veld.hoog)}`));deel.append(uitleg);}
  if(!schaal&&gekozen&&!keuzes.includes(gekozen))deel.append(maak('p','dk-bij',t('Nu staat er: {tekst}',{tekst:gekozen})));
  return {deel,invoer:null};
 }

 return {
  // Opent de vraag van een rij. dag = wat er nu staat; vorigGewicht = null als het niet gekend is of niet getoond mag.
  vraag(vraag,{dag,vorigGewicht=null,vandaag}){
   open(vraag.id,bladTitel(vraag));
   const kopie={...dag},alleen=vraag.velden.length===1;let eerste=null;
   if(vraag.uitleg)inhoud.append(maak('p','dk-uitleg',t(vraag.uitleg)));
   for(const veld of vraag.velden){const {deel,invoer}=onderdeel(vraag,veld,kopie,{alleen,vorigGewicht,vandaag});deel.hidden=!geldtVeld(veld,kopie);inhoud.append(deel);if(!eerste&&invoer&&!deel.hidden)eerste=invoer;}
   toon();
   // Het toetsenbord meteen open, met wat er al staat geselecteerd: overtypen is dan genoeg.
   if(eerste&&vraag.velden[0].soort!=='keuze'&&vraag.velden[0].soort!=='schaal'){eerste.focus();if(eerste.tagName==='INPUT')eerste.select();}
  },
  // "Wat wil je bijhouden?". groepen: [{groep, vragen}], stand(): {gekozen: Set, coach: Set}, tik(id) → belofte.
  keuzes({groepen,stand:lees,tik}){
   open('toevoegen',t('Wat wil je bijhouden?'));
   const knoppen=[];
   const ververs=()=>{const {gekozen,coach}=lees();for(const el of knoppen)el.setAttribute('aria-pressed',String(gekozen.has(el.dataset.vraag)||coach.has(el.dataset.vraag)));};
   for(const {groep,vragen} of groepen){
    const rij=maak('div','dk-chips'),kop=maak('h3','',t(groep));kop.id=`blad-groep-${groep.toLowerCase()}`;rij.setAttribute('role','group');rij.setAttribute('aria-labelledby',kop.id);
    for(const vraag of vragen){
     const el=knop('',t(vraag.naam));el.dataset.vraag=vraag.id;
     el.onclick=async()=>{
      if(lees().coach.has(vraag.id)){meld(t('Je coach vraagt dit. Het blijft op je kaart staan.'));return;}
      meld();const belofte=tik(vraag.id);ververs();
      try{await belofte;}catch(fout){if(id==='toevoegen')meld(fout.message,{fout:true});}
      ververs();
     };
     knoppen.push(el);rij.append(el);
    }
    inhoud.append(kop,rij);
   }
   ververs();toon();
  },
  meld,
  // Voor het verlaten van de pagina: wat getypt is en klopt, gaat nog op het toestel.
  spoel:()=>{for(const vak of vakken)vak.bewaarNu({stil:true});},
  isOpen:()=>dialoog.open,
  sluit:dicht,
 };
}
