// Het blok "Beginscherm van de klant" in het klantprofiel (16/12/2026, ontwerp van Maxime): de coach kiest welk
// hoofddoel groot bovenaan staat, met de streefwaarde, en welke kleine doelen eronder komen. Bewaren maakt een
// nieuwe doelversie; al de rest van de doelen blijft staan. De regels staan in assets/services/beginscherm-doelen.js.
import { saveRecord, today } from '../../services/index.js';
import { escapeHtml as e, toast } from '../../ui/shell.js';
import { HOOFDDOELEN, KLEINE_DOELEN, KLEIN_MAX, keuzeVan, bewaarKeuze } from '../../services/beginscherm-doelen.js';
import { DOEL_SOORTEN, DOEL_OEFENING, DOEL_OEFENING_MAX } from '../../services/doelen-rekenen.js';

const HOOFD = { gewicht: 'Gewicht', vet: 'Vetpercentage', spier: 'Spiermassa', oefening: 'Kracht op een oefening' };
const KLEIN = { stappen: 'Stappen vandaag', voeding: 'Voeding vandaag (kcal)', workouts: 'Workouts deze week', checkin: 'Check-ins deze week' };
const soortVan = soort => DOEL_SOORTEN.find(d => d.soort === soort);
const getal = v => Number(v).toLocaleString('nl-BE');

// Welk doel er nu bij een klein doel hoort, zodat de coach ziet of er een balk zal staan.
function kleinDoel(soort, data) {
  const afspraak = data?.adherence || {};
  if (soort === 'stappen') return data?.target_stappen > 0 ? `doel ${getal(data.target_stappen)}` : 'nog geen doel';
  if (soort === 'voeding') return data?.target_kcal > 0 ? `doel ${getal(data.target_kcal)} kcal` : 'nog geen doel';
  if (soort === 'workouts') return afspraak.workouts_per_week > 0 ? `doel ${afspraak.workouts_per_week}` : afspraak.workouts_per_week === 0 ? 'niet verwacht' : 'volgt het programma';
  return afspraak.checkins_per_week > 0 ? `doel ${afspraak.checkins_per_week}` : 'nog geen afspraak';
}
const beginInvoer = data => {
  const keuze = keuzeVan(data);
  return { hoofddoel: keuze.hoofddoel || '', klein: keuze.klein, oefening: data?.[DOEL_OEFENING] || '', waarden: Object.fromEntries(HOOFDDOELEN.map(soort => [soort, data?.[soortVan(soort).sleutel] ?? ''])) };
};

// `editorOpen`: het gewone doelenformulier staat open. Dat bewaart vanaf de versie waarmee het openging, dus zou
// het een keuze die hier intussen gemaakt is, overschrijven. Daarom één van de twee tegelijk.
export function createBeginschermBlok({ userId, onSaved, onDirty, editorOpen }) {
  let invoer = null, bezig = false;
  return {
    isDirty: () => invoer !== null,
    render(row, error) {
      if (error) return `<p class="coach-load-error" role="alert">${e(error)}</p>`;
      const data = row?.data || {}, nu = invoer || beginInvoer(data);
      return `<form id="beginscherm-form" class="coach-form" novalidate><p class="coach-help">Dit ziet je klant bovenaan in de iPhone-app. De andere doelen blijven zichtbaar op Progressie.</p>`
        + `<fieldset class="beginscherm-vak"><legend>Hoofddoel</legend><div class="beginscherm-keuzes">${HOOFDDOELEN.map(soort => { const d = soortVan(soort), aan = nu.hoofddoel === soort;
          return `<div class="beginscherm-keuze"><label class="beginscherm-vink"><input type="radio" name="hoofddoel" value="${soort}"${aan ? ' checked' : ''}><span>${HOOFD[soort]}</span></label><span class="beginscherm-waarden">${soort === 'oefening' ? `<input type="text" name="oefening" maxlength="${DOEL_OEFENING_MAX}" value="${e(nu.oefening)}" placeholder="Bv. Back Squat" aria-label="Naam van de oefening"${aan ? '' : ' disabled'}>` : ''}<input type="number" inputmode="decimal" name="waarde_${soort}" min="${d.min}" max="${d.max}" step="${d.stap}" value="${e(nu.waarden[soort])}" placeholder="Doel" aria-label="Streefwaarde ${HOOFD[soort].toLowerCase()} (${d.eenheid})"${aan ? '' : ' disabled'}><span aria-hidden="true">${d.eenheid}</span></span></div>`; }).join('')}</div></fieldset>`
        + `<fieldset class="beginscherm-vak"><legend>Kleine doelen eronder, hoogstens ${KLEIN_MAX}</legend><div class="beginscherm-keuzes">${KLEINE_DOELEN.map(soort => { const aan = nu.klein.includes(soort);
          return `<div class="beginscherm-keuze"><label class="beginscherm-vink"><input type="checkbox" name="klein" value="${soort}"${aan ? ' checked' : ''}${!aan && nu.klein.length >= KLEIN_MAX ? ' disabled' : ''}><span>${KLEIN[soort]}</span></label><span class="beginscherm-doel">${e(kleinDoel(soort, data))}</span></div>`; }).join('')}</div><p class="coach-help">De getallen hiervan zet je bij Doelen en afspraken.</p></fieldset>`
        + `<div class="coach-actions"><button type="submit" class="knop">Beginscherm opslaan</button></div><p id="beginscherm-status" class="coach-status" role="status"></p></form>`;
    },
    wire(row) {
      const form = document.getElementById('beginscherm-form');
      if (!form) return;
      const lees = () => {
        const vorig = invoer || beginInvoer(row?.data || {});
        invoer = {
          hoofddoel: form.querySelector('[name=hoofddoel]:checked')?.value || '',
          klein: [...form.querySelectorAll('[name=klein]:checked')].map(el => el.value),
          oefening: form.elements.oefening.value,
          waarden: Object.fromEntries(HOOFDDOELEN.map(soort => [soort, form.elements[`waarde_${soort}`]?.value ?? vorig.waarden[soort]])),
        };
      };
      // Alleen de streefwaarde van het gekozen hoofddoel is in te vullen, en na drie vinkjes kan er geen vierde bij.
      const toon = () => {
        for (const soort of HOOFDDOELEN) form.elements[`waarde_${soort}`].disabled = bezig || invoer.hoofddoel !== soort;
        form.elements.oefening.disabled = bezig || invoer.hoofddoel !== 'oefening';
        form.querySelectorAll('[name=klein]').forEach(el => { el.disabled = bezig || (!el.checked && invoer.klein.length >= KLEIN_MAX); });
        form.querySelectorAll('[name=hoofddoel],button').forEach(el => { el.disabled = bezig; });
      };
      form.oninput = () => { lees(); toon(); onDirty(true); };
      form.onsubmit = async event => {
        event.preventDefault();
        if (bezig) return;
        lees();
        const status = document.getElementById('beginscherm-status');
        try {
          if (editorOpen()) throw new Error('Bewaar of annuleer eerst het formulier bij Doelen en afspraken.');
          const data = bewaarKeuze(row?.data, { hoofddoel: invoer.hoofddoel, klein: invoer.klein, streefwaarde: invoer.waarden[invoer.hoofddoel] ?? '', oefening: invoer.oefening });
          bezig = true; toon(); status.textContent = 'Beginscherm opslaan…'; status.dataset.error = 'false';
          const bewaard = await saveRecord('targets', { user_id: userId, valid_from: today(), data });
          bezig = false; invoer = null; onDirty(false); onSaved(bewaard); toast('Het beginscherm van je klant is aangepast.');
        } catch (error) { bezig = false; toon(); status.textContent = error.message; status.dataset.error = 'true'; }
      };
    },
  };
}
