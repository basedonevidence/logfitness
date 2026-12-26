// Het blad achter de plus van een maaltijd, voor de browsertesten (23/12/2026): de voedingspagina openen, de plus aantikken,
// en een antwoord van de AI of van de server ophouden tot de test het loslaat.
import {expect} from '@playwright/test';

export const RIJST={ok:true,data:{name:'Rijst met kip',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}],note:'',confidence:'medium'}};
export const BOTERHAM={ok:true,data:{name:'Boterham met kaas',items:[{name:'Boterham',grams:70,kcal:165,eiwit:7,vet:1.8,kh:29,vezels:4.6}],note:'',confidence:'medium'}};

export const zoek=page=>page.locator('#modal-zoek'),knop=laag=>laag.locator('.blad-terug'),balk=page=>page.locator('.terugzet-tekst');
export function luisterFouten(page){
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks|ResizeObserver/.test(x.message))fouten.push(x.message);});
 return fouten;
}
export async function openVoeding(page,bank,actor){
 const fouten=luisterFouten(page);
 await bank.login(page,actor);await page.goto(`${bank.origin}/app/voeding.html`);
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);await expect(page.locator('#knop-beschrijf')).toBeEnabled();
 return fouten;
}
// De plus van een maaltijd: 0 ontbijt, 1 lunch, 2 diner, 3 snack.
export async function plus(page,n=1){
 const el=page.locator('.maaltijd-plus').nth(n);await el.evaluate(k=>k.scrollIntoView({block:'center'}));await el.click();
 await expect(page.locator('#zoek-titel')).toBeVisible();
}
export const paginaVrij=async page=>{await expect(zoek(page)).toBeHidden();expect(await page.evaluate(()=>getComputedStyle(document.body).overflowY)).not.toBe('hidden');};
// Aantal aanvragen naar de AI, en wat ze antwoordt. `wacht`: een belofte waar het antwoord op wacht.
export async function metAi(page,antwoord=()=>RIJST){
 const stand={n:0,wacht:null};
 await page.route('**/api/v2/ai/meal',async route=>{const n=++stand.n,wacht=stand.wacht;if(wacht)await wacht;await route.fulfill({json:antwoord(n)}).catch(()=>{});});
 return stand;
}
// Houdt een aanvraag tegen tot los() of faal(). Na los() gaat alles gewoon door, tot hou() opnieuw tegenhoudt.
export async function houTegen(page,url,methode='POST'){
 let dicht=null,uitslag='door';const stand={n:0};
 stand.hou=()=>{let open;dicht=new Promise(r=>{open=r;});stand.open=open;uitslag='door';};
 stand.los=()=>{stand.open?.();dicht=null;};
 stand.faal=()=>{uitslag='fout';stand.open?.();dicht=null;};
 await page.route(url,async route=>{
  if(route.request().method()!==methode)return route.fallback();
  stand.n++;if(dicht)await dicht;
  if(uitslag==='fout')return route.fulfill({status:500,json:{ok:false,message:'storing',error:{message:'storing'}}}).catch(()=>{});
  return route.continue().catch(()=>{});
 });
 stand.hou();
 return stand;
}
// De server doet zijn werk, maar het antwoord komt niet aan: zo gaat het als de verbinding net dan even wegvalt. Dat gebeurt
// de eerste `keer` aanvragen; daarna gaat alles gewoon door.
export async function antwoordKwijt(page,url,keer=1){
 const stand={n:0,kwijt:keer};
 await page.route(url,async route=>{
  if(route.request().method()!=='POST'||stand.n++>=stand.kwijt)return route.fallback();
  await route.fetch();return route.abort('connectionfailed');
 });
 return stand;
}
