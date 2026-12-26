// Komt in de plaats van assets/features/client/meer-model.js: dezelfde rijen op de pagina Meer, zonder die van de coach,
// en met twee rijen die enkel op de telefoon bestaan: de AI met je eigen sleutel, en de broncode (de licentie vraagt dat
// elke gebruiker die kan vinden). gsm/bouw.mjs vult het adres van de broncode in.
import { meerRijen as rijenVanDeApp } from '/assets/features/client/meer-model.js';
import { t } from '/assets/ui/taal.js';
import { aiSleutel } from '../scherm/sleutel.js';

export * from '/assets/features/client/meer-model.js';
export function meerRijen(gegevens) {
  const [hulp, jij, gegevensRijen] = rijenVanDeApp(gegevens);
  return [
    hulp.filter(rij => rij.sleutel !== 'coach'),
    [...jij, { sleutel: 'ai', naam: t('AI'), regel: aiSleutel() ? t('Staat aan met je eigen sleutel') : t('Aanzetten met je eigen sleutel'), adres: '/app/ai.html' }],
    [...gegevensRijen, { sleutel: 'broncode', naam: t('Broncode'), regel: t('LogFitness is open source'), adres: __BRONCODE__ }],
  ];
}
