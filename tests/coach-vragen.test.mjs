// De extra vragen per klant (22/12/2026, nr. 24): de schakelaars, en de doelenrij waar de keuze in komt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VRAGEN,isAan,zetVraag,zelfdeVragen,vragenTekst} from '../assets/features/coach/vragen-model.js';
import {DAGBOEK_VRAAG_IDS,metCoachVragen,coachVragenVan} from '../assets/services/dagboek-vragen.js';
import {parseTargetInput} from '../assets/features/coach/target-fields.js';
import {bewaarKeuze} from '../assets/services/beginscherm-doelen.js';
import {validateKompasTargets} from '../assets/features/client/kompas-targets-model.js';

test('elke extra vraag van het dagboek heeft precies één schakelaar',()=>{
 assert.deepEqual(VRAGEN.flatMap(vraag=>vraag.ids).sort(),[...DAGBOEK_VRAAG_IDS].sort());
 assert.equal(new Set(VRAGEN.map(vraag=>vraag.sleutel)).size,VRAGEN.length);
});
test('een schakelaar zet al haar vragen aan of uit, en laat de andere staan',()=>{
 const aan=zetVraag(['stress'],'slaap',true);
 assert.deepEqual(aan,['stress','inslapen','doorslapen','wakker','slaapScore']);
 assert.ok(isAan(aan,VRAGEN.find(v=>v.sleutel==='slaap')));
 assert.deepEqual(zetVraag(aan,'slaap',false),['stress']);
 assert.deepEqual(zetVraag(['stress'],'stress',true),['stress'],'nooit twee keer dezelfde');
 assert.deepEqual(zetVraag(['stress'],'bestaat-niet',true),['stress']);
 // Alles aan kan: er is geen grens.
 assert.equal(VRAGEN.reduce((ids,vraag)=>zetVraag(ids,vraag.sleutel,true),[]).length,DAGBOEK_VRAAG_IDS.length);
 assert.ok(zelfdeVragen(['water','stress'],['stress','water']));assert.ok(!zelfdeVragen(['water'],[]));
});
test('de regel onder Meer noemt de vragen',()=>{
 assert.equal(vragenTekst({}),'Geen extra vragen');
 assert.equal(vragenTekst({dagboek_vragen:['stress']}),'Stress');
 assert.equal(vragenTekst({dagboek_vragen:['hrv','water','rhr','stress']}),'Stress, water en hartslag');
});

// De doelen, het beginscherm, de vragen en Kompas schrijven alle vier in dezelfde rij. Wie bewaart, neemt de rest mee.
const VORIGE={target_kcal:2300,fase:'cut',doel_gewicht_kg:78.2,adherence:{workouts_per_week:3,checkins_per_week:5,nutrition_days_per_week:5},beginscherm:{hoofddoel:'gewicht',klein:['stappen']},dagboek_vragen:['stress','water']};
test('elke weg naar een nieuwe doelenversie houdt de vragen van de coach',()=>{
 const wegen={
  'Doelen en afspraken':parseTargetInput({valid_from:'2026-12-22',target_kcal:'2.200',fase:'cut'},VORIGE,{today:'2026-12-22'}).data,
  'Beginscherm':bewaarKeuze(VORIGE,{hoofddoel:'gewicht',klein:['voeding'],streefwaarde:'77,5'}),
  'Kompas':validateKompasTargets({target_kcal:2100},VORIGE),
 };
 for(const [naam,data] of Object.entries(wegen))assert.deepEqual(coachVragenVan(data),['stress','water'],naam);
});
test('de vragen bewaren laat de doelen, de afspraken en het beginscherm staan',()=>{
 const {dagboek_vragen,...rest}=metCoachVragen(VORIGE,['hrv']),{dagboek_vragen:oud,...verwacht}=VORIGE;
 assert.deepEqual(dagboek_vragen,['hrv']);assert.deepEqual(rest,verwacht);assert.deepEqual(oud,['stress','water'],'de vorige versie zelf verandert niet');
});
test('de drie blokken vertrekken bij het bewaren van de laatste versie op de server',()=>{
 for(const bestand of ['targets.js','beginscherm.js','vragen.js'])assert.match(readFileSync(new URL(`../assets/features/coach/${bestand}`,import.meta.url),'utf8'),/await nieuwste\(\)/,bestand);
});
