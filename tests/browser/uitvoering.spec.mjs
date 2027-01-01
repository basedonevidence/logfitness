import {test,expect} from '@playwright/test';
import {klantServer} from '../helpers/klant-server.mjs';
import {luisterFouten} from '../helpers/plus-blad.mjs';
import {veeg,veegKlaar,allesTerug,tikRand} from '../helpers/vinger.mjs';
import {sleep,midden} from '../helpers/muis.mjs';

// Het venster van Uitvoering met de uitlegvideo (27/12/2026). De speler is van de browser: wat erin zit, ziet de pagina niet.
// Hier ligt vast dat de app en de speler elkaar niet in de weg zitten, met de vinger en met het toetsenbord.
let bank,ana;
test.beforeAll(async()=>{
 bank=await klantServer('uitvoering');
 ana=await bank.account('Ana',{rijen:{programs:[{data:{program_id:'p-uitvoering',program_name:'Testschema',description:'',status:'actief',workouts:[{workout_id:'w-uitvoering',workout_name:'Dag 1',workout_focus:'Kracht',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:3,reps_target:'8-10',weight_target_kg:null,rest_seconds:90,rpe_target:8,notes:''}]}]}}]}});
});
test.afterAll(async()=>bank?.sluit());

const venster=page=>page.locator('#modal-oefenbeeld'),speler=page=>venster(page).locator('video.oefenvideo--uitleg[controls]');
async function openUitleg(page){
 await bank.login(page,ana);await page.goto(`${bank.origin}/app/workout.html?program=p-uitvoering&workout=w-uitvoering`);await veegKlaar(page);
 await page.locator('[data-exercise-index="0"]').click();await page.locator('#knop-oefenbeeld').click();
 await expect(venster(page)).toHaveClass(/actief/);await expect(speler(page)).toBeVisible();await page.waitForTimeout(320);
}

test('op de tijdsbalk van de uitlegvideo is de vinger van de speler; hoger op de video gaat een veeg één stap terug',async({page})=>{
 const fouten=luisterFouten(page);await openUitleg(page);
 const vak=await speler(page).boundingBox(),x=vak.x+60,onder=vak.y+vak.height;
 for(const boven of [8,22,45]){
  expect(await veeg(page,{x,y:onder-boven}),`${boven} px boven de onderkant`).toEqual({neer:false,schuift:false});
  await page.waitForTimeout(420);await expect(venster(page)).toHaveClass(/actief/);await allesTerug(page);
 }
 expect(await veeg(page,{x,y:onder-90})).toEqual({neer:false,schuift:true});
 await expect(venster(page)).not.toHaveClass(/actief/);await expect(page.locator('#modal-oefening')).toHaveClass(/actief/);await allesTerug(page);
 expect(fouten).toEqual([]);
});

test('langs de linkerrand blijft het één stap terug, ook ter hoogte van de tijdsbalk',async({page})=>{
 // Een iPhone met de app op het beginscherm: de video vult de breedte van het blad, tot tegen de rand die de app zelf overneemt.
 await page.setViewportSize({width:393,height:852});
 const fouten=luisterFouten(page);await openUitleg(page);
 const vak=await speler(page).boundingBox(),punt={x:22,y:vak.y+vak.height-20};
 expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y).localName,punt)).toBe('video');
 expect(await veeg(page,punt)).toEqual({neer:true,schuift:true});
 await expect(venster(page)).not.toHaveClass(/actief/);await expect(page.locator('#modal-oefening')).toHaveClass(/actief/);await allesTerug(page);
 expect(fouten).toEqual([]);
});

// Op volledig scherm (de knop van de speler op Android) ligt de video boven alles, en komt de vinger nog altijd bij de pagina aan.
// Niet elke testbrowser kan dat zonder echt scherm: hier zegt het document dat het zo staat.
const volledigScherm=(page,aan)=>page.evaluate(aan=>{const video=document.querySelector('#modal-oefenbeeld video');Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>aan?video:null});},aan);

test('de video op volledig scherm: een veeg of een tik is van de speler, en het venster eronder blijft open',async({page})=>{
 const fouten=luisterFouten(page);await openUitleg(page);
 const vak=await speler(page).boundingBox(),y=vak.y+vak.height/2;await volledigScherm(page,true);
 for(const x of [8,190]){
  expect(await veeg(page,{x,y}),`vanaf ${x} px`).toEqual({neer:false,schuift:false});
  await page.waitForTimeout(420);await expect(venster(page)).toHaveClass(/actief/);await allesTerug(page);
 }
 // Terug uit het volledige scherm is een veeg weer één stap terug.
 await volledigScherm(page,false);expect(await veeg(page,{y})).toEqual({neer:false,schuift:true});
 await expect(venster(page)).not.toHaveClass(/actief/);await expect(page.locator('#modal-oefening')).toHaveClass(/actief/);await allesTerug(page);
 expect(fouten).toEqual([]);
});

test('met de muis: wie in een blad indrukt en ernaast loslaat, blijft waar die is; een klik ernaast sluit het blad',async({page})=>{
 // Safari stuurt de klik na het slepen op de tijdsbalk naar de achtergrond. Hetzelfde gebeurt in elke browser vanaf de titel, of
 // vanaf een vak waarin iemand een getal selecteert.
 await page.setViewportSize({width:1280,height:800});
 const fouten=luisterFouten(page);await openUitleg(page);
 const oefenblad=page.locator('#modal-oefening'),blad=await venster(page).locator('.modal').boundingBox(),ernaast={x:blad.x+blad.width+60,y:blad.y+300};
 for(const plek of [venster(page).locator('h2'),speler(page)]){
  await sleep(page,await midden(plek),ernaast);await page.waitForTimeout(120);await expect(venster(page)).toHaveClass(/actief/);
 }
 await page.mouse.click(ernaast.x,ernaast.y);await expect(venster(page)).not.toHaveClass(/actief/);await expect(oefenblad).toHaveClass(/actief/);
 await sleep(page,await midden(oefenblad.locator('.set-rij input').first()),ernaast);await page.waitForTimeout(120);await expect(oefenblad).toHaveClass(/actief/);
 await page.mouse.click(ernaast.x,ernaast.y);await expect(oefenblad).not.toHaveClass(/actief/);
 expect(fouten).toEqual([]);
});

test('met de vinger langs de linkerrand: een tik naast het blad sluit het, ook al komt er geen muis aan te pas',async({page})=>{
 const fouten=luisterFouten(page);await openUitleg(page);
 const punt={x:8,y:12};expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y).id,punt)).toBe('modal-oefenbeeld');
 await tikRand(page,punt);await expect(venster(page)).not.toHaveClass(/actief/);await expect(page.locator('#modal-oefening')).toHaveClass(/actief/);
 expect(fouten).toEqual([]);
});

// Een filmpje dat elke browser kan spelen: twee seconden stilte. Niet elke testbrowser kent H.264, en een speler die niets kan
// laden, heeft geen knoppen om naar te gaan.
const stilte=()=>{const n=16000,kop=Buffer.alloc(44);
 kop.write('RIFF',0);kop.writeUInt32LE(36+n,4);kop.write('WAVEfmt ',8);kop.writeUInt32LE(16,16);kop.writeUInt16LE(1,20);kop.writeUInt16LE(1,22);
 kop.writeUInt32LE(8000,24);kop.writeUInt32LE(8000,28);kop.writeUInt16LE(1,32);kop.writeUInt16LE(8,34);kop.write('data',36);kop.writeUInt32LE(n,40);
 return Buffer.concat([kop,Buffer.alloc(n,128)]);};
const speelbaar=page=>page.route('**/data/exercise-video/uitleg*/*.mp4',route=>route.fulfill({contentType:'audio/wav',body:stilte()}));
const klaar=page=>page.waitForFunction(()=>{const v=document.querySelector('video[controls]');return v.readyState>0||v.error||v.networkState===3;});
// Waar de focus staat. Een knop in de speler ziet de pagina als de video zelf.
const druk=async(page,toets)=>{await page.keyboard.press(toets);return page.evaluate(()=>{const el=document.activeElement,blad=document.querySelector('#modal-oefenbeeld');return !blad||blad.contains(el)?el.localName:`buiten het venster: ${el.localName}`;});};
// Hoe vaak Tab in de speler blijft, vanaf wat ervoor staat: de video zelf en haar knoppen.
const inSpeler=async(page,ervoor)=>{await ervoor.focus();let n=0;while(n<20&&await druk(page,'Tab')==='video')n++;return n;};

test('met het toetsenbord: Tab gaat van het kruisje door de hele speler en begint dan weer vooraan, en Shift+Tab gaat van de laatste knop terug naar het kruisje',async({page})=>{
 const fouten=luisterFouten(page);await speelbaar(page);await openUitleg(page);await klaar(page);
 const kruis=venster(page).locator('.modal-sluit'),adres=await speler(page).getAttribute('src'),{width,height}=await speler(page).boundingBox();
 // Een speler zet haar knoppen pas een ogenblik na de video klaar: tel tot het twee keer hetzelfde is.
 let stappen=0;await expect(kruis).toBeFocused();
 await expect.poll(async()=>{const vorige=stappen;stappen=await inSpeler(page,kruis);return stappen>0&&stappen===vorige;}).toBe(true);
 await expect(kruis).toBeFocused();await expect(kruis).toBeInViewport();
 // Achteruit vanaf de laatste knop: Chrome gaat knop voor knop terug, Safari in één keer. Het eindigt altijd op het kruisje.
 for(let i=0;i<stappen;i++)expect(await druk(page,'Tab')).toBe('video');
 let waar='video';for(let i=0;i<stappen&&waar==='video';i++)waar=await druk(page,'Shift+Tab');
 expect(waar).toBe('button');await expect(kruis).toBeFocused();
 // Ook wie al naar de tekst onder de video geschoven was, ziet het kruisje waar hij dan op staat.
 await venster(page).locator('.modal').evaluate(el=>{el.scrollTop=el.scrollHeight;});await expect(kruis).not.toBeInViewport();
 await venster(page).locator('[data-wachter]').evaluate(el=>el.focus());await expect(kruis).toBeFocused();await expect(kruis).toBeInViewport();
 expect(fouten).toEqual([]);
 // Hoeveel knoppen een speler heeft, verschilt per browser: op een kale pagina, even groot, zijn het er evenveel.
 await page.setContent(`<button>voor</button><video controls width="${width}" height="${height}" src="${adres}"></video><button>na</button>`);await klaar(page);
 await expect.poll(()=>inSpeler(page,page.locator('button').first())).toBe(stappen);
});

test('met het toetsenbord: Shift+Tab gaat van de video terug naar het kruisje, ook waar Tab knoppen overslaat zoals in Safari',async({page})=>{
 const fouten=luisterFouten(page);await openUitleg(page);const kruis=venster(page).locator('.modal-sluit');
 for(const overgeslagen of [false,true]){
  if(overgeslagen)await kruis.evaluate(el=>{el.tabIndex=-1;});
  await kruis.focus();expect(await druk(page,'Shift+Tab')).toBe('video');
  expect(await druk(page,'Shift+Tab')).toBe('button');await expect(kruis).toBeFocused();
 }
 expect(fouten).toEqual([]);
});

test('het kleine filmpje op het oefenblad is geen speler: daar laat de pagina Tab en Shift+Tab aan de browser',async({page})=>{
 const fouten=luisterFouten(page);await openUitleg(page);await venster(page).locator('.modal-sluit').click();await expect(venster(page)).not.toHaveClass(/actief/);
 // Het filmpje zelf krijgt geen Tab, maar wie erop klikt, kan er wel op staan. Waar de browser dan naartoe gaat, verschilt
 // (Safari slaat knoppen over): hier telt dat de pagina de toets niet zelf neemt.
 const klein=page.locator('#knop-oefenbeeld video');
 for(const shiftKey of [false,true]){
  await klein.evaluate(el=>el.focus());await expect(klein).toBeFocused();
  expect(await klein.evaluate((el,shiftKey)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true})),shiftKey),shiftKey?'Shift+Tab':'Tab').toBe(true);
  await expect(klein).toBeFocused();
 }
 expect(fouten).toEqual([]);
});
