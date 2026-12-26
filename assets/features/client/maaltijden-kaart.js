// Een kaart op de pagina Mijn maaltijden (22/12/2026, nr. 27 van de werklijst): de naam, de kcal en één knop,
// "Toevoegen aan dag". De bestanddelen, delen met een QR-code en verwijderen staan erachter, na een tik op de kaart.
// Geeft HTML als tekst terug en kent geen scherm; meals.js zet ze op de pagina en luistert naar de knoppen.
//
// De naam van een maaltijd is van de klant en gaat nooit door t(). Een voedingsmiddel uit de lijst staat in het Engels
// met zijn Engelse naam (voedingslijst-taal.js); wat bewaard en gedeeld wordt, verandert niet.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {maaltijdTotalen} from './mijn-maaltijden-model.js';
import {macroTekst,kcalTekst} from './macro-tekst.js';
import {gramTekst} from './voeding-maten.js';
import {lijstNaam,maaltijdNaam} from './voedingslijst-taal.js';

// Wat erin zit: de macro's in één zin en elk ingrediënt met zijn gewicht. Een recept uit het kookboek heeft geen gewicht.
export function inhoudVan(meal){
 const lijst=meal.items.map(item=>`<li><span>${e(lijstNaam(item.name))}</span>${item.grams?`<span>${e(gramTekst(item.grams))}</span>`:''}</li>`).join('');
 return `<p>${e(macroTekst(maaltijdTotalen(meal)))}</p><ul>${lijst}</ul>`;
}

// meal: {id,naam,items} uit leesMaaltijden(). uit: staat de kaart open? Wat dicht is, staat er al (hidden): een tik toont
// het zonder de lijst opnieuw te tekenen, zodat de focus en de plaats op de pagina blijven waar ze zijn.
export function maaltijdKaart(meal,{uit=false}={}){
 const id=e(meal.id),naam=e(maaltijdNaam(meal.naam)),dicht=uit?'':' hidden';
 return `<article class="meal-library-card">
  <h2><button type="button" class="meal-kop" data-open="${id}" aria-expanded="${uit}"><span class="meal-naam">${naam}</span> <span class="meal-kcal">${kcalTekst(maaltijdTotalen(meal).kcal)}</span></button></h2>
  <div class="meal-components" data-achter="${id}"${dicht}>${inhoudVan(meal)}</div>
  <button type="button" class="knop knop--stil" data-use="${id}" aria-label="${t('Toevoegen aan dag')}: ${naam}">${t('Toevoegen aan dag')}</button>
  <div class="meal-buttons" data-achter="${id}"${dicht}><button type="button" data-share="${id}">${t('Deel met een QR-code')}</button><button type="button" data-remove="${id}">${t('Verwijderen')}</button></div>
 </article>`;
}
