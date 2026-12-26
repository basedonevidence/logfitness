import {test,expect} from '@playwright/test';
import {klantServer} from '../helpers/klant-server.mjs';
import {RIJST,BOTERHAM,zoek,knop,balk,openVoeding,plus,paginaVrij,metAi} from '../helpers/plus-blad.mjs';
import {today} from '../../assets/services/core.js';
import {randomUUID} from 'node:crypto';

// Het blad achter de plus van een maaltijd is één blad met een pad van stappen (23/12/2026, wens van Maxime). Wat hier
// vastligt: uit elke keuze (Beschrijf het, Foto, Streepjescode, Mijn maaltijden, Eigen maaltijd en het portieblad) kom je
// met "‹ Lunch" weer bij de vier keuzes en niet op de pagina, met wat je al typte er nog in; pas vandaar sluit het blad.
// "Klopt dit?" is een eigen stap boven je beschrijving. Een veeg naar rechts drukt dezelfde knop in: terugveeg.spec.mjs.
let bank;
const datum=today(),dagen=n=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const BANAAN={name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:27,vezels:3,source:'mdk'};
const rij=(dag,maaltijd,...items)=>({log_date:dag,request_id:randomUUID(),data:{datum:dag,maaltijd,items,photoUrl:null,remember:false}});

test.beforeAll(async()=>{bank=await klantServer('plus');});
test.afterAll(async()=>bank?.sluit());

const keuzes=page=>page.locator('#modal-zoek .acties button'),open=(page,actor)=>openVoeding(page,bank,actor);
// De klant staat weer bij de vier keuzes, en wat hij in het zoekveld typte, staat er nog.
async function bijDeKeuzes(page,term){
 await expect(zoek(page)).toHaveClass(/actief/);await expect(keuzes(page)).toHaveCount(4);
 for(const een of await keuzes(page).all())await expect(een).toBeVisible();
 await expect(page.locator('#zoek-invoer')).toHaveValue(term);await expect(page.locator('#zoek-titel')).toHaveText('Lunch');
 await expect(knop(zoek(page))).toBeHidden();
 expect(await page.evaluate(()=>document.body.style.overflow)).toBe('hidden');
}
const opServer=async actor=>(await bank.admin.from('nutrition_logs').select('id,request_id,data').eq('user_id',actor.user.id).eq('log_date',datum).order('id')).data;

test('elke keuze achter de plus gaat met "‹ Lunch" terug naar de vier keuzes, en wat je al typte staat er nog',async({page})=>{
 test.setTimeout(90000);
 const ada=await bank.account('Ada',{rijen:{nutrition_logs:[rij(dagen(-1),'lunch',BANAAN)]}});
 const fouten=await open(page,ada);await plus(page);
 // Bij de vier keuzes zelf is er niets om naar terug te gaan: enkel het kruisje.
 await expect(knop(zoek(page))).toBeHidden();
 await page.locator('#zoek-invoer').fill('k');await page.waitForTimeout(500);
 const blad=await page.locator('#modal-zoek .modal').boundingBox();
 const stappen=[
  ['Beschrijf het','#knop-beschrijf','#meal-text-dialog','Wat heb je gegeten?',l=>l],
  ['Streepjescode','#knop-streepjescode','#modal-streepjescode','Streepjescode',l=>l.locator('.modal')],
  ['Mijn maaltijden','#knop-maaltijden','#modal-maaltijden','Mijn maaltijden',l=>l.locator('.modal')],
 ];
 for(const [naam,keuze,laag,titel,vak] of stappen)await test.step(naam,async()=>{
  const stap=page.locator(laag);
  // Met de knop bovenaan.
  await page.locator(keuze).click();
  await expect(stap).toBeVisible();await expect(stap.locator('h2')).toHaveText(titel);
  await expect(knop(stap)).toHaveText('Lunch');await expect(knop(stap)).toHaveAttribute('aria-label','Terug naar Lunch');
  await expect(knop(stap)).toHaveAttribute('data-onder','modal-zoek');
  // Het blijft één blad: de stap ligt er precies op, even hoog en even breed.
  await page.waitForTimeout(400);
  const nu=await vak(stap).boundingBox(),hoog=(await knop(stap).boundingBox()).height;
  for(const maat of ['x','y','width','height'])expect(Math.abs(nu[maat]-blad[maat]),`${naam}: ${maat}`).toBeLessThanOrEqual(1);
  expect(hoog,'een knop van minstens 44 px').toBeGreaterThanOrEqual(43.5);
  await knop(stap).click();await expect(stap).toBeHidden();await bijDeKeuzes(page,'k');
  // Met Escape (en op Android de terugknop van een venster): dezelfde stap.
  await page.locator(keuze).click();await expect(stap).toBeVisible();await page.waitForTimeout(350);
  await page.keyboard.press('Escape');await expect(stap).toBeHidden();await bijDeKeuzes(page,'k');
 });
 await test.step('Foto',async()=>{
  // Een bestand dat niet kan: het fotoblad met de melding is genoeg om de stap te zien.
  const stap=page.locator('#photo-dialog'),kies=()=>page.locator('#photo-file').setInputFiles({name:'foto.heic',mimeType:'image/heic',buffer:Buffer.from('x')});
  await kies();await expect(stap).toBeVisible();await expect(knop(stap)).toHaveText('Lunch');
  await page.waitForTimeout(400);const nu=await stap.boundingBox();
  for(const maat of ['x','y','width','height'])expect(Math.abs(nu[maat]-blad[maat]),`Foto: ${maat}`).toBeLessThanOrEqual(1);
  await knop(stap).click();await expect(stap).toBeHidden();await bijDeKeuzes(page,'k');
 });
 // Vanaf de vier keuzes sluit dezelfde stap het blad, en dan pas staat de klant weer op Voeding.
 await page.keyboard.press('Escape');await paginaVrij(page);
 expect(fouten).toEqual([]);
});

test('zoeken, een product aantikken en terug: dezelfde zoekterm, dezelfde resultaten en dezelfde plaats in de lijst',async({page})=>{
 test.setTimeout(60000);
 const bas=await bank.account('Bas');const fouten=await open(page,bas);await plus(page);
 await page.locator('#zoek-invoer').fill('brood');
 const namen=page.locator('#zoek-resultaten .zoek-naam');await expect(namen.nth(5)).toBeVisible();
 const eerst=await namen.allInnerTexts();
 await page.locator('#zoek-lijst').evaluate(el=>{el.scrollTop=160;});
 const derde=page.locator('#zoek-resultaten .eten-naam').nth(4),plaats=await page.locator('#zoek-lijst').evaluate(el=>el.scrollTop);
 expect(plaats).toBeGreaterThan(0);await derde.click();
 const portie=page.locator('#modal-portie');await expect(portie).toBeVisible();await expect(knop(portie)).toHaveText('Lunch');
 await knop(portie).click();await expect(portie).toBeHidden();
 await expect(page.locator('#zoek-invoer')).toHaveValue('brood');expect(await namen.allInnerTexts()).toEqual(eerst);
 expect(await page.locator('#zoek-lijst').evaluate(el=>el.scrollTop)).toBe(plaats);
 // Het kruisje op een stap sluit het hele blad.
 await derde.click();await expect(portie).toBeVisible();await portie.locator('[data-sluit]').click();
 await expect(portie).toBeHidden();await paginaVrij(page);
 // En een volgende keer begint het blad leeg.
 await plus(page);await expect(page.locator('#zoek-invoer')).toHaveValue('');
 expect(fouten).toEqual([]);
});

test('Mijn maaltijden en Eigen maaltijd: elke stap gaat terug naar de vorige, tot bij de vier keuzes',async({page})=>{
 test.setTimeout(90000);
 const cor=await bank.account('Cor');
 for(const naam of ['Havermout met banaan','Rijst van thuis'])expect((await bank.admin.from('personal_meals').insert({user_id:cor.user.id,data:{name:naam,items:[{name:'Havermout',grams:80,kcal:300,eiwit:10.5,vet:6,kh:50,vezels:8}]}})).error).toBeNull();
 const fouten=await open(page,cor);await plus(page);
 await page.locator('#zoek-invoer').fill('r');await page.locator('#knop-maaltijden').click();
 const maaltijden=page.locator('#modal-maaltijden'),eigen=page.locator('#modal-eigen'),portie=page.locator('#modal-portie');
 await expect(maaltijden.locator('.zoek-naam')).toHaveCount(2);await expect(knop(maaltijden)).toHaveText('Lunch');
 // Onder de lijst: beheren of delen (geel) en dan zelf invoeren, zoals in de app.
 await expect(maaltijden.locator('#maaltijden-beheren')).toBeVisible();await expect(maaltijden.locator('#maaltijden-eigen')).toHaveText('Zelf een maaltijd invoeren');
 // Een maaltijd aantikken: hoeveel porties. Terug naar de lijst, en niet naar de pagina.
 await maaltijden.locator('.eten-naam').first().click();
 await expect(maaltijden.locator('#maaltijden-aantal')).toHaveText('1 portie');await expect(knop(maaltijden)).toHaveText('Mijn maaltijden');
 await expect(knop(maaltijden)).not.toHaveAttribute('data-onder',/./);
 await knop(maaltijden).click();await expect(maaltijden.locator('.zoek-naam')).toHaveCount(2);await expect(knop(maaltijden)).toHaveText('Lunch');
 // Eigen maaltijd ligt een stap dieper.
 await maaltijden.locator('#maaltijden-eigen').click();await expect(eigen).toBeVisible();await expect(knop(eigen)).toHaveText('Mijn maaltijden');
 await eigen.locator('#eigen-naam').fill('Soep');
 for(const [veld,waarde] of [['gram','250'],['kcal','180'],['eiwit','9.5'],['kh','22'],['vet','5']])await eigen.locator(`#eigen-${veld}`).fill(waarde);
 await eigen.locator('#eigen-bewaar-log').click();
 // Bewaard, en nu nog hoeveel: "‹ Eigen maaltijd". Terug en nog eens bewaren maakt er geen tweede van.
 await expect(portie).toBeVisible();await expect(knop(portie)).toHaveText('Eigen maaltijd');
 await knop(portie).click();await expect(portie).toBeHidden();await expect(eigen.locator('#eigen-naam')).toHaveValue('Soep');
 await eigen.locator('#eigen-bewaar-log').click();await expect(portie).toBeVisible();
 const bewaard=(await bank.admin.from('personal_meals').select('data').eq('user_id',cor.user.id)).data.map(m=>m.data.name).sort();
 expect(bewaard).toEqual(['Havermout met banaan','Rijst van thuis','Soep']);
 // En zo stap voor stap terug: eigen maaltijd, Mijn maaltijden (met de nieuwe erbij), de vier keuzes, de pagina.
 await knop(portie).click();await expect(portie).toBeHidden();await knop(eigen).click();await expect(eigen).toBeHidden();
 await expect(maaltijden.locator('.zoek-naam')).toHaveCount(3);await expect(knop(maaltijden)).toHaveText('Lunch');
 await knop(maaltijden).click();await expect(maaltijden).toBeHidden();await bijDeKeuzes(page,'r');
 await zoek(page).locator('[data-sluit]').click();await paginaVrij(page);
 expect(await opServer(cor)).toEqual([]);expect(fouten).toEqual([]);
 await bank.admin.from('personal_meals').delete().eq('user_id',cor.user.id);
});

test('"Klopt dit?" is een stap boven je beschrijving: terug houdt de tekst en de lijst, en dezelfde tekst vraagt de AI niet opnieuw',async({page})=>{
 test.setTimeout(120000);
 const dee=await bank.account('Dee');const ai=await metAi(page,n=>n===1?RIJST:BOTERHAM);
 const fouten=await open(page,dee);await plus(page);await page.locator('#zoek-invoer').fill('r');
 const blad=page.locator('#meal-text-dialog'),titel=blad.locator('h2'),tekst=blad.locator('#meal-text-input'),namen=blad.locator('.photo-ingredient strong'),gram=blad.locator('[data-ingredient="0"] input[type="number"][data-field="grams"]').first();
 await page.locator('#knop-beschrijf').click();await tekst.fill('een bord rijst met kip');await blad.locator('#meal-text-submit').click();
 await expect(titel).toHaveText('Klopt dit?');await expect(knop(blad)).toHaveText('Wat heb je gegeten?');await expect(knop(blad)).toHaveAttribute('aria-label','Terug naar Wat heb je gegeten?');
 await expect(blad.locator('.blad-uitleg')).toHaveText('2 producten herkend');await expect(namen).toHaveText(['Rijst','Kip']);
 // Een portie aanpassen, terug naar de beschrijving, terug naar de vier keuzes.
 await gram.fill('200');await expect(blad.locator('#meal-text-save')).toHaveText('Toevoegen aan dag 450 kcal');
 await knop(blad).click();await expect(titel).toHaveText('Wat heb je gegeten?');await expect(tekst).toHaveValue('een bord rijst met kip');await expect(knop(blad)).toHaveText('Lunch');
 await knop(blad).click();await expect(blad).toBeHidden();await bijDeKeuzes(page,'r');
 // Opnieuw openen: de tekst staat er nog. Dezelfde tekst geeft meteen dezelfde lijst, met zijn portie, zonder nieuwe aanvraag.
 await page.locator('#knop-beschrijf').click();await expect(tekst).toHaveValue('een bord rijst met kip');
 await blad.locator('#meal-text-submit').click();await expect(titel).toHaveText('Klopt dit?');await expect(gram).toHaveValue('200');expect(ai.n).toBe(1);
 // "Beschrijving aanpassen" doet hetzelfde als de knop terug.
 await blad.locator('#meal-text-back').click();await expect(titel).toHaveText('Wat heb je gegeten?');
 // Een ingrediënt erbij: het zoekblad gaat terug naar "Klopt dit?", met de lijst intact.
 await blad.locator('#meal-text-submit').click();await expect(namen).toHaveText(['Rijst','Kip']);
 await blad.getByRole('button',{name:'Ingrediënt toevoegen'}).click();
 await expect(blad).toBeHidden();await expect(page.locator('#zoek-titel')).toHaveText('Ingrediënt toevoegen');await expect(knop(zoek(page))).toHaveText('Klopt dit?');
 await knop(zoek(page)).click();await expect(blad).toBeVisible();await expect(titel).toHaveText('Klopt dit?');await expect(namen).toHaveText(['Rijst','Kip']);await expect(gram).toHaveValue('200');
 // Andere tekst is een nieuwe vraag.
 await page.waitForTimeout(400);await knop(blad).click();await tekst.fill('een boterham met kaas');await blad.locator('#meal-text-submit').click();
 await expect(namen).toHaveText(['Boterham']);expect(ai.n).toBe(2);
 // Stap voor stap naar de pagina.
 await knop(blad).click();await expect(titel).toHaveText('Wat heb je gegeten?');await knop(blad).click();await expect(blad).toBeHidden();await bijDeKeuzes(page,'r');
 await page.keyboard.press('Escape');await paginaVrij(page);
 expect(await opServer(dee)).toEqual([]);expect(fouten).toEqual([]);
});

test('ging je al terug terwijl de AI nog bezig was, dan springt het scherm niet vooruit; de lijst wacht achter dezelfde beschrijving',async({page})=>{
 test.setTimeout(60000);
 const eli=await bank.account('Eli');const ai=await metAi(page);let los;ai.wacht=new Promise(r=>{los=r;});
 const fouten=await open(page,eli);await plus(page);
 const blad=page.locator('#meal-text-dialog'),titel=blad.locator('h2');
 await page.locator('#knop-beschrijf').click();await blad.locator('#meal-text-input').fill('een bord rijst met kip');await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-submit')).toHaveText('Bezig met verwerken…');
 await knop(blad).click();await expect(blad).toBeHidden();await bijDeKeuzes(page,'');
 const klaar=page.waitForResponse('**/api/v2/ai/meal');los();await klaar;await page.waitForTimeout(500);
 await expect(blad).toBeHidden();await bijDeKeuzes(page,'');
 await page.locator('#knop-beschrijf').click();await expect(titel).toHaveText('Wat heb je gegeten?');await expect(blad.locator('#meal-text-input')).toHaveValue('een bord rijst met kip');
 await blad.locator('#meal-text-submit').click();await expect(titel).toHaveText('Klopt dit?');expect(ai.n).toBe(1);
 expect(fouten).toEqual([]);
});

test('na "Toevoegen aan dag" is alles leeg, en dezelfde beschrijving een tweede keer is een nieuwe maaltijd',async({page})=>{
 test.setTimeout(90000);
 const fen=await bank.account('Fen');const ai=await metAi(page);
 const fouten=await open(page,fen);const blad=page.locator('#meal-text-dialog'),tekst=blad.locator('#meal-text-input');
 for(const keer of [1,2]){
  await expect(page.locator('.terugzet')).toHaveCount(0,{timeout:9000});await plus(page);
  await page.locator('#knop-beschrijf').click();await expect(tekst).toHaveValue('');
  await tekst.fill('een bord rijst met kip');await blad.locator('#meal-text-submit').click();
  await expect(blad.locator('h2')).toHaveText('Klopt dit?');expect(ai.n).toBe(keer);
  await blad.locator('#meal-text-save').click();
  await expect(balk(page)).toHaveText('Toegevoegd');await expect(blad).toBeHidden();await paginaVrij(page);
  await expect.poll(async()=>(await opServer(fen)).length,{timeout:15000}).toBe(keer);
  await page.mouse.move(1,1);
 }
 const rijen=await opServer(fen);expect(new Set(rijen.map(r=>r.request_id)).size).toBe(2);expect(rijen.map(r=>r.data.maaltijd)).toEqual(['lunch','lunch']);
 await expect(page.locator('#kcal-groot')).toHaveText('770');
 await bank.admin.from('personal_meals').delete().eq('user_id',fen.user.id);
 expect(fouten).toEqual([]);
});
