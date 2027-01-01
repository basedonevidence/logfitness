import {test,expect} from '@playwright/test';
import {klantServer} from '../helpers/klant-server.mjs';
import {luisterFouten,plus} from '../helpers/plus-blad.mjs';
import {veegKlaar,tikRand} from '../helpers/vinger.mjs';
import {sleep,midden} from '../helpers/muis.mjs';

// Een klik naast een blad sluit het, maar enkel als ook het indrukken daar begon (28/12/2026). Wie in het blad een getal selecteert
// of iets versleept en ernaast loslaat, blijft waar die is. De regel zelf staat in assets/ui/tik-naast.js; hier ligt vast dat elk
// blad ze volgt. Het oefenblad en het venster van Uitvoering staan in uitvoering.spec.mjs.
let bank,ana;
const oefening={exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:1,reps_target:'8-10',weight_target_kg:null,rest_seconds:90,rpe_target:8,notes:''};
test.beforeAll(async()=>{
 bank=await klantServer('ernaast');
 ana=await bank.account('Ana',{kompas:true,rijen:{programs:[{data:{program_id:'p-ernaast',program_name:'Testschema',description:'',status:'actief',workouts:[{workout_id:'w-ernaast',workout_name:'Dag 1',workout_focus:'Kracht',exercises:[oefening]}]}}]}});
});
test.afterAll(async()=>bank?.sluit());

// Elk blad: de pagina, het blad als het openstaat, wat erin ligt om vanaf te slepen, en hoe het opengaat (ook een tweede keer).
const achterPlus=async page=>{if(!await page.locator('#modal-zoek.actief').count())await plus(page);};
const BLADEN=[
 {naam:'Voeding, een product zoeken',pad:'voeding.html',blad:'#modal-zoek.actief',vakken:['h2','#zoek-invoer'],toon:plus},
 {naam:'Voeding, beschrijven wat je at',pad:'voeding.html',blad:'#meal-text-dialog[open]',vakken:['h2','#meal-text-input'],toon:async page=>{await achterPlus(page);await page.locator('#knop-beschrijf').click();}},
 // Een bestand dat niet kan: het blad met de melding is genoeg.
 {naam:'Voeding, een foto',pad:'voeding.html',blad:'#photo-dialog[open]',vakken:['h2'],toon:async page=>{await achterPlus(page);await page.locator('#photo-file').setInputFiles({name:'foto.heic',mimeType:'image/heic',buffer:Buffer.from('x')});}},
 {naam:'Mijn maaltijden, een maaltijd samenstellen',pad:'maaltijden.html',blad:'#meal-dialog[open]',vakken:['h2','#compose-name'],toon:page=>page.locator('#meal-compose').click()},
 {naam:'het dagboek',pad:'daglog.html',blad:'#dagboek-blad[open]',vakken:['h2','#blad-slaap-uur'],toon:page=>page.locator('#rijen [data-vraag=slaap]').click()},
 {naam:'een meting',pad:'metingen.html',blad:'#blad-taille[open]',vakken:['h2','input'],toon:page=>page.locator('#rij-taille').click()},
 {naam:'Progressie, je doelen',pad:'progressie.html?deel=doelen',blad:'#oefening-venster[open]',vakken:['h2','input'],toon:page=>page.locator('#doelen-aanpassen').click()},
 {naam:'de vraag naar een gewicht bij het afronden',pad:'workout.html?program=p-ernaast&workout=w-ernaast',blad:'dialog.set-vraag[open]',vakken:['h2','input'],toon:async page=>{
  if(!await page.locator('[data-exercise-index="0"][data-begonnen]').count()){
   await page.locator('[data-exercise-index="0"]').click();await page.locator('#modal-oefening input[data-veld="reps"]').first().fill('8');await page.locator('#modal-oefening [data-sluit]').first().click();
  }
  await page.locator('#knop-afronden').click();
 }},
 {naam:'het blad na een training in de chat',pad:'vraag.html',blad:'#mdktje-klaar[open]',vakken:['h2','.klaar-volume'],toon:async page=>{
  // Na de eerste keer blijft het venster in de pagina staan.
  if(await page.locator('#mdktje-klaar').count())return page.locator('#mdktje-klaar').evaluate(blad=>blad.showModal());
  await page.locator('[data-snel="training"]').click();const kaart=page.locator('.vraag-training').last();await kaart.locator('.vraag-actie-keuze').first().click();
  await kaart.locator('[data-veld="kg"]').first().fill('60');await kaart.locator('[data-veld="reps"]').first().fill('8');await kaart.getByRole('button',{name:'Training afronden'}).click();
 }},
 // De bouwer van Kompas heeft dit blad enkel tot 820 px breed. Hij deelt het met het coachportaal, en daar blijft het zoals het was.
 {naam:'Kompas, de naam van je schema',pad:'kompas.html',blad:'dialog.bouw-blad[open]',vakken:['h2','#bouw-program_name'],scherm:{width:800,height:800},ernaast:{x:760,y:300},toon:async page=>{
  await page.locator('#new-program,.bouw-titel').first().waitFor();
  if(await page.locator('#new-program').count()){await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('beginner');await page.locator('input[name="equipment"][value="dumbbells"]').check();await page.locator('#intake-manual').click();}
  if(!await page.locator('dialog.bouw-blad[open]').count())await page.locator('[data-extra="0"]').click();
 }},
];
// Rechts van elk blad op een computer, en boven elk blad op een telefoon.
const ERNAAST={x:1200,y:400},RAND={x:8,y:12};

for(const {naam,pad,blad,vakken,toon,scherm={width:1280,height:800},ernaast=ERNAAST} of BLADEN)test(`${naam}: ernaast loslaten sluit het blad niet, een klik ernaast wel`,async({page})=>{
 const fouten=luisterFouten(page),open=page.locator(blad);
 await page.route('**/api/v2/vraag/status',route=>route.fulfill({json:{ok:true,data:{beschikbaar:true,rest:20,voorstellen:false,foto:false,toestemming:true}}}));
 const toonStil=async()=>{await toon(page);await expect(open).toHaveCount(1);await page.waitForTimeout(400);};
 const isErnaast=punt=>open.evaluate((el,{x,y})=>document.elementFromPoint(x,y)===el,punt);
 await page.setViewportSize(scherm);
 await bank.login(page,ana);await page.goto(`${bank.origin}/app/${pad}`);await veegKlaar(page);await toonStil();
 expect(await isErnaast(ernaast)).toBe(true);
 for(const vak of vakken){
  await sleep(page,await midden(open.locator(vak).first()),ernaast);await page.waitForTimeout(120);
  await expect(open,`gesleept vanaf ${vak}`).toHaveCount(1);
 }
 await page.mouse.click(ernaast.x,ernaast.y);await expect(open).toHaveCount(0);
 // Op een telefoon, met de vinger langs de linkerrand: daar komt geen muis aan te pas.
 await page.setViewportSize({width:390,height:844});await toonStil();
 expect(await isErnaast(RAND)).toBe(true);
 await tikRand(page,RAND);await expect(open).toHaveCount(0);
 expect(fouten).toEqual([]);
});
