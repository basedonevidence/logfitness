// De eigen sleutel voor de AI invullen of weer weghalen.
import '/assets/supabase.js';
import { t, taalKlaar, vertaalPagina } from '/assets/ui/taal.js';
import { aiSleutel, zetAiSleutel } from './sleutel.js';

await taalKlaar(); vertaalPagina(document);
const $ = id => document.getElementById(id);
const meld = (tekst, fout = false) => { const vak = $('melding'); vak.hidden = !tekst; vak.textContent = tekst; vak.className = `melding${fout ? ' melding--fout' : ''}`; };
const toon = () => { const aan = Boolean(aiSleutel()); $('ai-form').hidden = aan; $('ai-staat').hidden = !aan; };
const FOUTEN = { fout: 'Deze sleutel werkt niet. Kopieer ze opnieuw.', 'geen-verbinding': 'Geen verbinding met Claude. Probeer het straks opnieuw.' };
toon();
$('ai-form').onsubmit = async gebeurtenis => {
  gebeurtenis.preventDefault();
  const knop = $('ai-aan'), sleutel = $('ai-sleutel').value.trim(); if (knop.disabled || !sleutel) return;
  knop.disabled = true; meld(t('Sleutel nakijken…'));
  try {
    const { PROBLEMEN, proefSleutel } = await import('./ai.js'), uitslag = await proefSleutel(sleutel);
    if (uitslag !== 'goed') { meld(t(FOUTEN[uitslag] || PROBLEMEN[uitslag]), true); return; }
    zetAiSleutel(sleutel); $('ai-sleutel').value = ''; meld(''); toon();
  } catch { meld(t(FOUTEN['geen-verbinding']), true); }
  finally { knop.disabled = false; }
};
$('ai-uit').onclick = () => { zetAiSleutel(''); toon(); };
