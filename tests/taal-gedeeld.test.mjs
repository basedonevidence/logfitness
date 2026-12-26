import test from 'node:test';
import assert from 'node:assert/strict';
import woordenboek from '../assets/i18n/en-gedeeld.js';
import {gebruikTaal} from '../assets/ui/taal.js';
import {startFoutHtml} from '../assets/features/client/start.js';
import {stopVraagHtml} from '../assets/features/client/stop-vraag.js';
import {controleerDeel,controleerVertalingen} from './helpers/taal-sleutels.mjs';
// De gedeelde bestanden van de klant-app in het Engels (fase 2 van de taalkeuze): de start van een pagina.
test('gedeeld: elke tekst staat in het woordenboek, en het woordenboek bevat niets ongebruikts',()=>{
 controleerDeel({naam:'en-gedeeld.js',woordenboek,scripts:['assets/features/client/start.js','assets/ui/offline-balk.js','assets/features/client/stop-vraag.js'],minimum:10});
 controleerVertalingen('en-gedeeld.js',woordenboek);
});
test('de melding bij een mislukte start: Nederlands zoals het was, Engels na de keuze, een melding van de datalaag onvertaald',async()=>{
 const nl='<div class="error-state" role="alert">De pagina kon niet starten. Probeer het opnieuw.</div><button type="button" class="knop knop--stil" data-opnieuw>Opnieuw proberen</button>';
 assert.equal(startFoutHtml(''),nl);
 await gebruikTaal('en');
 try{
  assert.equal(startFoutHtml(''),'<div class="error-state" role="alert">The page could not start. Please try again.</div><button type="button" class="knop knop--stil" data-opnieuw>Try again</button>');
  assert.match(startFoutHtml('Je sessie kon niet worden bevestigd.'),/Je sessie kon niet worden bevestigd\.<\/div><button[^>]*>Try again</);
 }finally{await gebruikTaal('nl');}
 assert.equal(startFoutHtml(''),nl);
});
test('stoppen zonder te bewaren: de vraag van de iPhone, met de woorden van het scherm waar ze komt, in beide talen',async()=>{
 const tekst=html=>html.replace(/<[^>]+>/g,'|').split('|').filter(Boolean);
 assert.deepEqual(tekst(stopVraagHtml('blad')),['Stoppen zonder te bewaren?','Wat je hier invulde, gaat verloren.','Niet bewaren','Verder invullen']);
 assert.deepEqual(tekst(stopVraagHtml('schema')),['Stoppen zonder te bewaren?','Wat je aan dit schema wijzigde, gaat verloren.','Niet bewaren','Verder bouwen']);
 await gebruikTaal('en');
 try{
  assert.deepEqual(tekst(stopVraagHtml('blad')),['Stop without saving?','What you entered here will be lost.','Do not save','Keep editing']);
  assert.deepEqual(tekst(stopVraagHtml('schema')),['Stop without saving?','What you changed in this programme will be lost.','Do not save','Keep building']);
 }finally{await gebruikTaal('nl');}
});
