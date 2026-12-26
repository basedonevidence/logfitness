// "Stoppen zonder te bewaren?" (23/12/2026, wens van Maxime): wie teruggaat uit een scherm of venster waar nog iets staat
// wat niet bewaard is, krijgt eerst deze vraag. Midden op het scherm, zoals op de iPhone. Schema bouwen, Maaltijd
// samenstellen en Voedingsdoelen aanpassen gebruiken ze.
//
// Zolang er iets staat wat verloren kan gaan, zet de pagina `data-vraagt` op dat venster (of op main): een veeg naar rechts
// duwt het dan niet weg, maar veert terug en drukt op de knop terug of het kruisje, zodat deze vraag komt.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';

if(typeof document!=='undefined'&&!document.querySelector('link[href="/assets/features/client/stop-vraag.css"]')){
 const link=document.createElement('link');link.rel='stylesheet';link.href='/assets/features/client/stop-vraag.css';document.head.append(link);
}

const SOORTEN={
 blad:()=>[t('Wat je hier invulde, gaat verloren.'),t('Verder invullen')],
 schema:()=>[t('Wat je aan dit schema wijzigde, gaat verloren.'),t('Verder bouwen')],
};
export function stopVraagHtml(soort='blad'){
 const [uitleg,verder]=SOORTEN[soort]();
 return `<h2 id="stop-vraag-titel">${e(t('Stoppen zonder te bewaren?'))}</h2><p id="stop-vraag-uitleg">${e(uitleg)}</p><button type="button" class="knop knop--stil stop-vraag-stop" data-stop>${e(t('Niet bewaren'))}</button><button type="button" class="knop" data-verder>${e(verder)}</button>`;
}

let open=null;
// Geeft true als de klant stopt zonder te bewaren. Blijft hij, of sluit hij de vraag met Escape of de terugknop van zijn
// toestel, dan is het false en staat alles er nog.
export function vraagStoppen(soort='blad'){
 open??=new Promise(klaar=>{
  const venster=document.createElement('dialog');
  venster.className='stop-vraag';venster.setAttribute('role','alertdialog');
  venster.setAttribute('aria-labelledby','stop-vraag-titel');venster.setAttribute('aria-describedby','stop-vraag-uitleg');
  venster.innerHTML=stopVraagHtml(soort);
  venster.querySelector('[data-stop]').onclick=()=>venster.close('stop');
  const verder=venster.querySelector('[data-verder]');verder.onclick=()=>venster.close();
  venster.addEventListener('close',()=>{open=null;venster.remove();klaar(venster.returnValue==='stop');});
  document.body.append(venster);venster.showModal();
  // Enter houdt je hier. Op een aanraakscherm komt er geen rand rond die knop: Safari tekent ze anders ook na een tik.
  verder.focus({focusVisible:matchMedia('(hover:none)').matches?false:undefined});
 });
 return open;
}
