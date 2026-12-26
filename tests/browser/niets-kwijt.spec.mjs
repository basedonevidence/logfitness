import {test,expect} from '@playwright/test';
import {klantServer} from '../helpers/klant-server.mjs';
import {RIJST,BOTERHAM,zoek,knop,balk,luisterFouten,openVoeding,plus,paginaVrij,metAi,houTegen,antwoordKwijt} from '../helpers/plus-blad.mjs';
import {today} from '../../assets/services/core.js';

// Niets kwijt, niets dubbel (23/12/2026). Een klant sluit een blad terwijl er nog iets bewaard wordt, gaat terug, opent iets
// anders, of het bewaren mislukt: wat hij typte blijft staan tot het bewaard is, wat bewaard is komt niet nog eens terug, en
// een fout leest hij ook als het blad al dicht is. Een half ingevuld venster stelt eerst de vraag of hij wil stoppen.
let bank;
const datum=today();
test.beforeAll(async()=>{bank=await klantServer('kwijt');});
test.afterAll(async()=>bank?.sluit());

const open=(page,actor)=>openVoeding(page,bank,actor);
const opServer=async actor=>(await bank.admin.from('nutrition_logs').select('id,data').eq('user_id',actor.user.id).eq('log_date',datum).order('id')).data.map(r=>`${r.data.maaltijd}: ${r.data.items.map(i=>`${i.name} ${i.grams}`).join(', ')}`);
const eigenMaaltijden=async actor=>(await bank.admin.from('personal_meals').select('data').eq('user_id',actor.user.id)).data.map(m=>m.data.name).sort();
const opruimen=actor=>bank.admin.from('personal_meals').delete().eq('user_id',actor.user.id);
const BEWAREN='**/api/v2/log/save',EIGEN='**/rest/v1/rpc/save_personal_meal';
// Een tik op de achtergrond boven het blad.
const ernaast=page=>page.mouse.click(195,12);
const beschrijving=page=>{const blad=page.locator('#meal-text-dialog');return {blad,titel:blad.locator('h2'),tekst:blad.locator('#meal-text-input'),verwerk:blad.locator('#meal-text-submit'),namen:blad.locator('.photo-ingredient strong'),bewaar:blad.locator('#meal-text-save'),kruis:blad.locator('[data-sluit]')};};
async function totKlopt(page,woorden){
 const b=beschrijving(page);await page.locator('#knop-beschrijf').click();await b.tekst.fill(woorden);await b.verwerk.click();
 await expect(b.titel).toHaveText('Klopt dit?');return b;
}

test('"Klopt dit?" sluiten terwijl het nog bewaart: terug kan niet, het kruisje wel, en daarna is alles leeg',async({page})=>{
 test.setTimeout(90000);
 const ada=await bank.account('Ada'),ai=await metAi(page),log=await houTegen(page,BEWAREN);
 const fouten=await open(page,ada);await plus(page);
 const b=await totKlopt(page,'een bord rijst met kip');await b.bewaar.click();
 // De knop terug, Escape en een tik ernaast doen even niets, en er valt niets meer te wijzigen.
 await expect(b.bewaar).toContainText('Bezig…');await expect(knop(b.blad)).toBeDisabled();
 await page.waitForTimeout(400);await page.keyboard.press('Escape');await ernaast(page);await page.waitForTimeout(300);
 await expect(b.titel).toHaveText('Klopt dit?');expect(await b.blad.locator('#meal-text-review').evaluate(f=>f.inert)).toBe(true);
 await b.kruis.click();await expect(b.blad).toBeHidden();await paginaVrij(page);
 // Bewaard: de balk staat op de pagina, en een nieuwe beschrijving begint leeg.
 log.los();await expect(balk(page)).toHaveText('Toegevoegd');await expect(page.locator('#kcal-groot')).toHaveText('385');
 await plus(page);await page.locator('#knop-beschrijf').click();await expect(b.titel).toHaveText('Wat heb je gegeten?');await expect(b.tekst).toHaveValue('');
 // Dezelfde woorden zijn een nieuwe maaltijd: opnieuw naar de AI, en een tweede rij in de dag.
 await b.tekst.fill('een bord rijst met kip');await b.verwerk.click();await expect(b.titel).toHaveText('Klopt dit?');expect(ai.n).toBe(2);
 await b.bewaar.click();await expect(b.blad).toBeHidden();await paginaVrij(page);
 await expect.poll(()=>opServer(ada),{timeout:15000}).toEqual(['lunch: Rijst 150, Kip 120','lunch: Rijst 150, Kip 120']);
 await opruimen(ada);expect(fouten).toEqual([]);
});

test('typte je intussen iets nieuws, dan blijft dat staan, en het blad dat je opende sluit niet vanzelf',async({page})=>{
 test.setTimeout(90000);
 const bas=await bank.account('Bas');await metAi(page,n=>n===1?RIJST:BOTERHAM);const log=await houTegen(page,BEWAREN);
 const fouten=await open(page,bas);await plus(page);
 const b=await totKlopt(page,'een bord rijst met kip');await b.bewaar.click();await b.kruis.click();await expect(b.blad).toBeHidden();
 // Opnieuw open, met een andere beschrijving. De eerste maaltijd raakt nu pas bewaard.
 await plus(page);await page.locator('#knop-beschrijf').click();await b.tekst.fill('een boterham met kaas');
 const klaar=page.waitForResponse(BEWAREN);log.los();await klaar;await page.waitForTimeout(500);
 await expect(b.blad).toBeVisible();await expect(b.titel).toHaveText('Wat heb je gegeten?');await expect(b.tekst).toHaveValue('een boterham met kaas');await expect(b.tekst).toBeFocused();
 await b.verwerk.click();await expect(b.namen).toHaveText(['Boterham']);
 // Achter het blad zou niemand de melding zien: ze komt zodra het dicht is.
 await expect(balk(page)).toHaveCount(0);await knop(b.blad).click();await knop(b.blad).click();await expect(b.blad).toBeHidden();
 await expect(zoek(page).locator('.terugzet-tekst')).toHaveText('Toegevoegd');
 expect(await opServer(bas)).toEqual(['lunch: Rijst 150, Kip 120']);
 await opruimen(bas);expect(fouten).toEqual([]);
});

test('mislukt het bewaren met het blad al dicht, dan staat dat op de pagina, en de lijst staat er nog',async({page})=>{
 test.setTimeout(90000);
 const cor=await bank.account('Cor'),ai=await metAi(page),log=await houTegen(page,BEWAREN);
 const fouten=await open(page,cor);await plus(page);
 const b=await totKlopt(page,'een bord rijst met kip');await b.bewaar.click();await b.kruis.click();await paginaVrij(page);
 log.faal();await expect(balk(page)).toHaveText(/^Nog niet opgeslagen: /);
 // Dezelfde beschrijving geeft dezelfde lijst, zonder de AI. Met een andere portie: enkel die komt in de dag.
 await plus(page);await page.locator('#knop-beschrijf').click();await expect(b.tekst).toHaveValue('een bord rijst met kip');
 await b.verwerk.click();await expect(b.namen).toHaveText(['Rijst','Kip']);expect(ai.n).toBe(1);
 await expect(b.blad.locator('#meal-text-message')).toHaveText('');await expect(knop(b.blad)).toBeEnabled();
 await b.blad.locator('[data-ingredient="0"] input[type="number"][data-field="grams"]').first().fill('200');
 // Nog eens een fout, nu met het blad open: ze staat in het blad, en alles is weer aan te tikken.
 log.hou();await b.bewaar.click();await expect(b.bewaar).toContainText('Bezig…');log.faal();
 await expect(b.blad.locator('#meal-text-message')).toHaveText(/^Nog niet opgeslagen: /);await expect(knop(b.blad)).toBeEnabled();await expect(b.bewaar).toBeEnabled();
 // Terug en weer verder: de oude melding is weg.
 await knop(b.blad).click();await expect(b.blad.locator('#meal-text-message')).toHaveText('');
 await b.verwerk.click();await expect(b.titel).toHaveText('Klopt dit?');await expect(b.blad.locator('#meal-text-message')).toHaveText('');
 log.hou();log.los();await b.bewaar.click();await expect(b.blad).toBeHidden();await expect(balk(page)).toHaveText('Toegevoegd');
 await expect.poll(()=>opServer(cor),{timeout:15000}).toEqual(['lunch: Rijst 200, Kip 120']);
 await opruimen(cor);expect(fouten).toEqual([]);
});

test('nooit de lijst van een vorige beschrijving, ook niet als de nieuwe mislukt en je nog eens tikt',async({page})=>{
 test.setTimeout(60000);
 const dee=await bank.account('Dee');await metAi(page,n=>n===2?{ok:false,error:{code:'AI_RESTART',message:'Dat lukte even niet.'}}:n===1?RIJST:BOTERHAM);
 const fouten=await open(page,dee);await plus(page);
 const b=await totKlopt(page,'een bord rijst met kip');
 await knop(b.blad).click();await b.tekst.fill('een boterham met kaas');await b.verwerk.click();
 await expect(b.blad.locator('#meal-text-message')).toHaveClass(/error-state/);await expect(b.titel).toHaveText('Wat heb je gegeten?');
 await b.verwerk.click();await expect(b.titel).toHaveText('Klopt dit?');await expect(b.namen).toHaveText(['Boterham']);
 expect(fouten).toEqual([]);
});

test('Eigen maaltijd: wat je invulde blijft staan tot het bewaard is, en bewaren terwijl je sluit maakt er geen twee',async({page})=>{
 test.setTimeout(90000);
 const eva=await bank.account('Eva'),bewaar=await houTegen(page,EIGEN);
 const fouten=await open(page,eva);await plus(page);
 const eigen=page.locator('#modal-eigen'),maaltijden=page.locator('#modal-maaltijden'),veld=naam=>eigen.locator(`#eigen-${naam}`),melding=eigen.locator('#eigen-melding');
 const naarEigen=async()=>{await page.locator('#knop-maaltijden').click();await maaltijden.locator('#maaltijden-eigen').click();await expect(eigen).toBeVisible();};
 // De andere weg: "Zelf een maaltijd invoeren" staat onder de zoekresultaten.
 const viaZoeken=async()=>{await plus(page);await page.locator('#zoek-invoer').fill('soep');await page.locator('#knop-eigen-maaltijd').click();await expect(eigen).toBeVisible();};
 await naarEigen();await veld('naam').fill('Soep');await veld('gram').fill('250');await veld('kcal').fill('180');
 // Een fout in het formulier, terug, en weer binnen: de velden staan er nog, de melding niet.
 await eigen.locator('#eigen-bewaar').click();await expect(melding).toHaveClass(/melding--fout/);
 await knop(eigen).click();await expect(eigen).toBeHidden();await maaltijden.locator('#maaltijden-eigen').click();
 await expect(veld('naam')).toHaveValue('Soep');await expect(veld('kcal')).toHaveValue('180');await expect(melding).toHaveText('');
 // Ook na het kruisje, en via "Zelf een maaltijd invoeren" onder de zoekresultaten.
 await eigen.locator('[data-sluit]').click();await paginaVrij(page);await viaZoeken();await expect(veld('naam')).toHaveValue('Soep');
 for(const [naam,waarde] of [['eiwit','9.5'],['kh','22'],['vet','5']])await veld(naam).fill(waarde);
 // Bewaren mislukt: gewoon opnieuw.
 await eigen.locator('#eigen-bewaar').click();await expect(melding).toHaveText('Bewaren…');await expect(knop(eigen)).toBeDisabled();
 await page.keyboard.press('Escape');await page.waitForTimeout(300);await expect(eigen).toBeVisible();
 bewaar.faal();await expect(melding).toHaveClass(/melding--fout/);await expect(knop(eigen)).toBeEnabled();await expect(veld('naam')).toHaveValue('Soep');
 // Sluiten terwijl het bewaart, en meteen weer openen: nog eens tikken is dezelfde maaltijd.
 bewaar.hou();const n=bewaar.n;await eigen.locator('#eigen-bewaar').click();await eigen.locator('[data-sluit]').click();await paginaVrij(page);
 await viaZoeken();await expect(veld('naam')).toHaveValue('Soep');await expect(melding).toHaveText('');await expect(knop(eigen)).toBeEnabled();
 await eigen.locator('#eigen-bewaar').click();await expect(melding).toHaveText('Bewaren…');expect(bewaar.n).toBe(n+1);
 bewaar.los();await paginaVrij(page);await expect(balk(page)).toHaveText('Soep staat nu in Mijn maaltijden.');
 expect(await eigenMaaltijden(eva)).toEqual(['Soep']);
 // Bewaard: de volgende keer begint het formulier leeg.
 await viaZoeken();await expect(veld('naam')).toHaveValue('');await expect(veld('kcal')).toHaveValue('');await expect(veld('naam')).toBeFocused();
 await opruimen(eva);expect(fouten).toEqual([]);
});

test('een portie bewaren: het venster staat vast, het kruisje werkt, en een fout komt op de pagina',async({page})=>{
 test.setTimeout(90000);
 const fay=await bank.account('Fay'),log=await houTegen(page,BEWAREN);
 expect((await bank.admin.from('personal_meals').insert({user_id:fay.user.id,data:{name:'Rijst van thuis',items:[{name:'Rijst',grams:200,kcal:260,eiwit:5,vet:1,kh:56,vezels:1}]}})).error).toBeNull();
 const fouten=await open(page,fay);await plus(page);
 const portie=page.locator('#modal-portie'),maaltijden=page.locator('#modal-maaltijden');
 await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-naam').first().click();await expect(portie).toBeVisible();
 await page.locator('#portie-opslaan').click();await expect(page.locator('#portie-opslaan')).toHaveText('Bezig…');await expect(knop(portie)).toBeDisabled();
 await page.keyboard.press('Escape');await ernaast(page);await page.waitForTimeout(300);await expect(portie).toBeVisible();
 // Lukt het niet, dan staat dat in het venster en werkt alles weer.
 log.faal();await expect(page.locator('#portie-melding')).toHaveText(/^Toevoegen lukt niet: /);await expect(knop(portie)).toBeEnabled();
 // Het kruisje terwijl het bezig is: dicht, en een fout staat op de pagina. Ook als er dan al een ander venster ligt.
 log.hou();await page.locator('#portie-opslaan').click();await portie.locator('[data-sluit]').click();await expect(portie).toBeHidden();await paginaVrij(page);
 await plus(page);await page.locator('#knop-maaltijden').click();await maaltijden.locator('.eten-naam').first().click();await expect(maaltijden.locator('#maaltijden-aantal')).toHaveText('1 portie');
 await expect(knop(maaltijden)).toBeEnabled();log.faal();await expect(balk(page)).toHaveText(/^Toevoegen lukt niet: /);await expect(maaltijden).toBeVisible();
 // Een bewaarde maaltijd toevoegen: dezelfde regel, en daarna is de knop terug weer vrij voor de volgende.
 log.hou();await maaltijden.locator('.knop').click();await expect(knop(maaltijden)).toBeDisabled();await maaltijden.locator('[data-sluit]').click();await paginaVrij(page);
 await plus(page);await page.locator('#knop-maaltijden').click();await maaltijden.locator('.eten-naam').first().click();await expect(knop(maaltijden)).toBeEnabled();
 await knop(maaltijden).click();await expect(maaltijden.locator('.zoek-naam')).toHaveCount(1);
 log.los();await expect(balk(page)).toHaveText('Toegevoegd');await expect(maaltijden).toBeVisible();
 await opruimen(fay);expect(fouten).toEqual([]);
});

test('Streepjescode: wie terugkomt terwijl er nog gezocht wordt, begint opnieuw, en er springt niets open',async({page})=>{
 test.setTimeout(60000);
 const gil=await bank.account('Gil');let los;const wacht=new Promise(r=>{los=r;});
 await page.route('**/api/v2/food/product**',async route=>{await wacht;await route.fulfill({json:{ok:true,data:{status:'ok',item:{name:'Speculaas',source:'off',portie:{grams:100,unit:'g'},macros:{kcal:480,eiwit:6,vet:20,kh:68,vezels:2}}}}}).catch(()=>{});});
 const fouten=await open(page,gil);await plus(page);
 const streepjes=page.locator('#modal-streepjescode'),melding=page.locator('#streepjescode-melding');
 await page.locator('#knop-streepjescode').click();await page.locator('#streepjescode-invoer').fill('5400000000003');await page.locator('#streepjescode-zoek').click();
 await expect(melding).toHaveText('Product opzoeken…');await knop(streepjes).click();await expect(streepjes).toBeHidden();
 await page.locator('#knop-streepjescode').click();await expect(melding).toHaveText('');await expect(page.locator('#streepjescode-zoek')).toBeEnabled();await expect(page.locator('#streepjescode-invoer')).toHaveValue('');
 los();await page.waitForTimeout(700);await expect(page.locator('#modal-portie')).toBeHidden();await expect(streepjes).toBeVisible();await expect(melding).toHaveText('');
 expect(fouten).toEqual([]);
});

test('Voedingsdoelen aanpassen: eerst de vraag als er iets gewijzigd is, bij het kruisje, Escape en een tik ernaast',async({page})=>{
 test.setTimeout(90000);
 const han=await bank.account('Han',{kompas:true});const bewaar=await houTegen(page,'**/rest/v1/targets**');
 const fouten=await open(page,han);const doelen=page.locator('#modal-doelen'),kcal=doelen.locator('input[name=target_kcal]'),vraag=page.locator('dialog.stop-vraag');
 await page.locator('#doelen-boven').click();await expect(doelen).toBeVisible();await expect(doelen).not.toHaveAttribute('data-vraagt',/.*/);
 // Niets gewijzigd: gewoon dicht.
 await doelen.locator('[data-sluit]').click();await expect(doelen).toBeHidden();await expect(vraag).toHaveCount(0);
 await page.locator('#doelen-boven').click();await kcal.fill('2150');await expect(doelen).toHaveAttribute('data-vraagt','');
 for(const [naam,doe] of [['kruisje',()=>doelen.locator('[data-sluit]').click()],['Escape',()=>page.keyboard.press('Escape')],['ernaast',()=>ernaast(page)]])await test.step(naam,async()=>{
  await page.waitForTimeout(350);await doe();await expect(vraag).toBeVisible();
  await expect(vraag.locator('h2')).toHaveText('Stoppen zonder te bewaren?');await expect(vraag.locator('p')).toHaveText('Wat je hier invulde, gaat verloren.');
  await expect(vraag.locator('button')).toHaveText(['Niet bewaren','Verder invullen']);
  await vraag.getByRole('button',{name:'Verder invullen'}).click();await expect(vraag).toHaveCount(0);
  await expect(doelen).toBeVisible();await expect(kcal).toHaveValue('2150');
 });
 // Weer zoals het was: dan valt er niets te verliezen.
 await kcal.fill('');await expect(doelen).not.toHaveAttribute('data-vraagt',/.*/);await kcal.fill('2150');
 await doelen.locator('[data-sluit]').click();await vraag.getByRole('button',{name:'Niet bewaren'}).click();await expect(doelen).toBeHidden();
 expect(await page.evaluate(()=>getComputedStyle(document.body).overflowY)).not.toBe('hidden');
 await page.locator('#doelen-boven').click();await expect(kcal).toHaveValue('');await kcal.fill('2200');
 // Mislukt het bewaren, dan staat de vraag er weer; lukt het, dan sluit het venster zonder vraag.
 await page.locator('#kompas-targets-save').click();await expect(page.locator('#kompas-targets-status')).toHaveText('Doelen opslaan…');await expect(doelen).not.toHaveAttribute('data-vraagt',/.*/);
 bewaar.faal();await expect(page.locator('#kompas-targets-status')).toHaveAttribute('data-error','true');await expect(doelen).toHaveAttribute('data-vraagt','');
 bewaar.hou();bewaar.los();await page.locator('#kompas-targets-save').click();await expect(doelen).toBeHidden();await expect(vraag).toHaveCount(0);await expect(page.locator('#kcal-doel')).toHaveText('2.200');
 // Vanaf Progressie: het venster staat meteen open, ook als je al op Voeding was, en het adres is weer schoon.
 await page.evaluate(()=>{location.hash='#doelen';});await expect(doelen).toBeVisible();await expect(kcal).toHaveValue('2200');expect(new URL(page.url()).hash).toBe('');
 await doelen.locator('[data-sluit]').click();await expect(doelen).toBeHidden();
 await page.goto(`${bank.origin}/app/meer.html`);await page.goto(`${bank.origin}/app/voeding.html#doelen`);await expect(doelen).toBeVisible({timeout:15000});expect(new URL(page.url()).hash).toBe('');
 expect(fouten).toEqual([]);
});

test('Maaltijd samenstellen: eerst de vraag als er iets staat, en wat niet bewaard raakte staat er de volgende keer nog',async({page})=>{
 test.setTimeout(90000);
 const ian=await bank.account('Ian'),bewaar=await houTegen(page,EIGEN),fouten=luisterFouten(page);
 await bank.login(page,ian);await page.goto(`${bank.origin}/app/maaltijden.html`);await expect(page.locator('#meal-library .empty-state')).toBeVisible();
 const venster=page.locator('#meal-dialog'),vraag=page.locator('dialog.stop-vraag'),naam=page.locator('#compose-name'),gekozen=page.locator('.compose-item-naam'),samenstellen=page.locator('#meal-compose');
 await samenstellen.click();await expect(venster).toBeVisible();await expect(venster).not.toHaveAttribute('data-vraagt',/.*/);
 await page.keyboard.press('Escape');await expect(venster).toBeHidden();await expect(vraag).toHaveCount(0);
 // Een naam is genoeg om iets te verliezen.
 await samenstellen.click();await naam.fill('Kwark met banaan');await expect(venster).toHaveAttribute('data-vraagt','');
 await venster.locator('.meal-close').click();await expect(vraag.locator('p')).toHaveText('Wat je hier invulde, gaat verloren.');await page.keyboard.press('Escape');
 await expect(vraag).toHaveCount(0);await expect(venster).toBeVisible();await expect(naam).toHaveValue('Kwark met banaan');
 await naam.fill('');await expect(venster).not.toHaveAttribute('data-vraagt',/.*/);
 // Een ingrediënt ook.
 await page.locator('#compose-search').fill('banaan');await page.locator('.compose-result').first().click();await expect(gekozen).toHaveCount(1);await expect(venster).toHaveAttribute('data-vraagt','');
 await page.mouse.click(4,4);await expect(vraag).toBeVisible();await vraag.getByRole('button',{name:'Niet bewaren'}).click();await expect(venster).toBeHidden();
 await samenstellen.click();await expect(gekozen).toHaveCount(0);await expect(naam).toHaveValue('');
 // Bewaren terwijl je sluit, en het mislukt: het staat op de pagina, en je maaltijd staat er nog.
 await naam.fill('Kwark met banaan');await page.locator('#compose-search').fill('banaan');await page.locator('.compose-result').first().click();
 await page.locator('#compose-save').click();await venster.locator('.meal-close').click();await expect(vraag).toHaveCount(0);await expect(venster).toBeHidden();
 bewaar.faal();await expect(balk(page)).toBeVisible();
 await samenstellen.click();await expect(naam).toHaveValue('Kwark met banaan');await expect(gekozen).toHaveCount(1);await expect(venster).toHaveAttribute('data-vraagt','');
 bewaar.hou();bewaar.los();await page.locator('#compose-save').click();await expect(venster).toBeHidden();await expect(balk(page)).toHaveText('Maaltijd bewaard in je bibliotheek.');
 expect(await eigenMaaltijden(ian)).toEqual(['Kwark met banaan']);
 await opruimen(ian);expect(fouten).toEqual([]);
});

test('de maaltijd kwam aan maar het antwoord niet: opnieuw bewaren, ook met een andere hoeveelheid, geeft er altijd één',async({page})=>{
 test.setTimeout(90000);
 const gus=await bank.account('Gus'),fouten=await open(page,gus),portie=page.locator('#modal-portie'),melding=page.locator('#portie-melding'),bewaar=page.locator('#portie-opslaan');
 const kies=async()=>{await plus(page);await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-naam').first().click();await expect(portie).toBeVisible();};
 const leeg=()=>bank.admin.from('nutrition_logs').delete().eq('user_id',gus.user.id);
 // De klant ziet een fout, maakt er anderhalve van en bewaart opnieuw: enkel die anderhalve telt.
 const kwijt=await antwoordKwijt(page,BEWAREN);await kies();
 await bewaar.click();await expect(melding).toHaveText(/^Toevoegen lukt niet: /);expect(await opServer(gus)).toEqual(['lunch: Banaan 120']);
 await portie.locator('[data-stap="1"]').click();
 // Kan de app niet nakijken wat er al staat, dan verstuurt ze niets nieuws, en zegt ze dat het niet lukte.
 let dicht=true;await page.route(/\/rest\/v1\/nutrition_logs\?/,route=>dicht&&route.request().method()==='GET'?route.fulfill({status:500,json:{message:'storing'}}):route.fallback());
 await bewaar.click();await expect(melding).toHaveText(/^Toevoegen lukt niet: /);await expect(bewaar).toBeEnabled();expect(kwijt.n).toBe(1);expect(await opServer(gus)).toEqual(['lunch: Banaan 120']);
 dicht=false;await bewaar.click();await expect(portie).toBeHidden();await expect(balk(page)).toHaveText('Toegevoegd');await expect(page.locator('#kcal-groot')).toHaveText('158');
 expect(await opServer(gus)).toEqual(['lunch: Banaan 180']);
 // Niets gewijzigd: gewoon nog eens bewaren. Er komt niets bij.
 await leeg();await page.reload();await expect(page.locator('#knop-beschrijf')).toBeEnabled();kwijt.n=0;await kies();
 await bewaar.click();await expect(melding).toHaveText(/^Toevoegen lukt niet: /);await bewaar.click();await expect(portie).toBeHidden();await expect(page.locator('#kcal-groot')).toHaveText('105');expect(await opServer(gus)).toEqual(['lunch: Banaan 120']);
 // Een tik op een plus, en dan "Opnieuw proberen" in de balk: ook één.
 await leeg();await page.reload();await expect(page.locator('#knop-beschrijf')).toBeEnabled();kwijt.n=0;await plus(page);await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-plus').first().click();
 await expect(balk(page)).toHaveText(/^Toevoegen lukt niet: /);await page.locator('.terugzet-knop').click();await expect(balk(page)).toHaveText('Toegevoegd');expect(await opServer(gus)).toEqual(['lunch: Banaan 120']);
 expect(fouten).toEqual([]);
});
