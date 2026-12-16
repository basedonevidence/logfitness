import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {offProduct,offZoekopdrachten,rangschikOff} from '../lib/server/off-normalize.mjs';
import {createFoodHandler} from '../lib/server/food-handler.mjs';
import {schoneCode,geldigeStreepjescode} from '../assets/features/client/barcode.js';
import {LEES_OPTIES} from '../assets/features/client/barcode-scan.js';
import {canCacheRequest} from '../assets/ui/pwa-policy.js';
import {ean13Rgba} from './helpers/ean13.mjs';

const fixture=naam=>JSON.parse(readFileSync(new URL(`./fixtures/off/${naam}.json`,import.meta.url),'utf8'));
const belvita=fixture('product-belvita').product;
const product=(extra={})=>({code:'5400141367867',product_name:'Testproduct',brands:'Boni',nutriments:{'energy-kcal_100g':100,proteins_100g:10,carbohydrates_100g:10,fat_100g:2},...extra});

// --- streepjescode -----------------------------------------------------------
test('streepjescode: spaties en streepjes weg, controlecijfer volgens GS1',()=>{
 assert.equal(schoneCode(' 7622 2107-13780 '),'7622210713780');
 assert.equal(geldigeStreepjescode('7622210713780'),true);
 assert.equal(geldigeStreepjescode('7622210713781'),false,'fout controlecijfer');
 assert.equal(geldigeStreepjescode('96385074'),true,'EAN-8');
 assert.equal(geldigeStreepjescode('036000291452'),true,'UPC-A');
 for(const fout of ['','123','76222107137800000','762221071378a','12345678901'])assert.equal(geldigeStreepjescode(fout),false,fout);
});

test('de lezer haalt een EAN-13 uit beeldpunten met de opties van de app',async()=>{
 const {readBarcodes}=await import('zxing-wasm/reader');
 const r=await readBarcodes(ean13Rgba('7622210713780'),LEES_OPTIES);
 assert.deepEqual(r.filter(x=>x.isValid).map(x=>x.text),['7622210713780']);
});

// --- omzetting ---------------------------------------------------------------
test('Belvita: portie 12,5 g geeft 55 kcal, niet de 439 per 100 g (fout uit Loggen 1)',()=>{
 const it=offProduct(belvita);
 assert.equal(it.name,'Belvita Petit Déjeuner Chocolat · LU');
 assert.equal(it.source,'off');assert.equal(it.code,'7622210713780');assert.equal(it.id,'off_7622210713780');
 assert.deepEqual(it.portie,{grams:12.5,unit:'g',display:'12,5g portie'});
 assert.equal(it.macros.kcal,55);assert.equal(it.per100.kcal,439);
 assert.equal(it.macros.eiwit,1);assert.equal(it.macros.kh,8.3);assert.equal(it.macros.vet,1.8);
});

test('zonder bruikbare portie geldt 100 g, met de waarden per 100 g',()=>{
 for(const serving_quantity of [undefined,0,2,800,'abc']){
  const it=offProduct(product({serving_quantity}));
  assert.equal(it.portie.grams,100);assert.equal(it.portie.display,'100g');assert.equal(it.macros.kcal,100);
 }
});

test('naam: Nederlands eerst, merk erachter, maar niet dubbel',()=>{
 assert.equal(offProduct(product({product_name:'Houmous',product_name_nl:'Hummus'})).name,'Hummus · Boni');
 assert.equal(offProduct(product({product_name:'Boni hummus'})).name,'Boni hummus');
 assert.equal(offProduct(product({brands:['Milbona','Lidl']})).name,'Testproduct · Milbona');
 assert.equal(offProduct(product({brands:''})).name,'Testproduct');
});

test('ongeloofwaardige of lege producten vallen weg',()=>{
 assert.equal(offProduct(product({product_name:'Boni'})),null,'naam is alleen het merk');
 assert.equal(offProduct(product({nutriments:{proteins_100g:10}})),null,'geen kcal');
 assert.equal(offProduct(product({nutriments:{'energy-kcal_100g':100}})),null,'geen macro');
 assert.equal(offProduct(product({nutriments:{'energy-kcal_100g':950,fat_100g:100}})),null,'meer dan 900 kcal');
 assert.equal(offProduct(product({nutriments:{'energy-kcal_100g':500,proteins_100g:10,carbohydrates_100g:10,fat_100g:2}})),null,'kcal past niet bij de macro’s');
 assert.equal(offProduct(product({nutriments:{'energy-kcal_100g':100,proteins_100g:60,carbohydrates_100g:60,fat_100g:2}})),null,'meer dan 100 g per 100 g');
 assert.equal(offProduct(product({code:'abc'})),null,'geen streepjescode');
 assert.equal(offProduct(null),null);
});

test('kJ wordt kcal als kcal ontbreekt, en dranken krijgen ml',()=>{
 const it=offProduct(product({nutriments:{'energy-kj_100g':418.4,proteins_100g:10,carbohydrates_100g:10,fat_100g:2}}));
 assert.equal(it.per100.kcal,100);
 assert.equal(offProduct(product({quantity:'33 cl'})).portie.unit,'ml');
 assert.equal(offProduct(product({serving_quantity:250,serving_quantity_unit:'ml'})).portie.display,'250ml portie');
 assert.equal(offProduct(product({quantity:'500 g'})).portie.unit,'g');
});

// --- zoekstrategie -----------------------------------------------------------
test('zoekopdrachten: eerst gewone tekst, dan met merkfilter',()=>{
 assert.deepEqual(offZoekopdrachten('Belvita'),['belvita']);
 assert.deepEqual(offZoekopdrachten('milbona high protein pudding'),['milbona high protein pudding','high protein pudding brands_tags:"milbona"']);
 assert.deepEqual(offZoekopdrachten('appelflap albert heijn'),['appelflap albert heijn','appelflap brands_tags:"albert-heijn"']);
 assert.deepEqual(offZoekopdrachten('AH appelflap'),['ah appelflap','appelflap brands_tags:"albert-heijn"']);
 assert.deepEqual(offZoekopdrachten('zespri sungold'),['zespri sungold','sungold brands_tags:"zespri"'],'onbekend merk: eerste woord');
});

test('rangschikken op echte OFF-antwoorden: elk woord moet passen, dubbels weg',()=>{
 const pudding=rangschikOff(fixture('search-milbona').hits.map(offProduct),'milbona high protein pudding');
 assert.ok(pudding.length>=3);
 for(const it of pudding)assert.match(`${it.name} ${it.brand}`.toLowerCase(),/milbona/);
 for(const it of pudding)assert.match(it.name.toLowerCase(),/pudding/);
 const skyr=rangschikOff(fixture('search-isey').hits.map(offProduct),'isey skyr vanille');
 assert.ok(skyr.length>=3);
 assert.equal(new Set(skyr.map(x=>`${x.name.toLowerCase()}|${x.per100.kcal}`)).size,skyr.length);
 assert.ok(skyr.every(x=>!('aliases' in x)&&!('_naam' in x)));
 assert.ok(rangschikOff(fixture('search-belvita').hits.map(offProduct),'belvita').length<=8);
});

// --- serverroute -------------------------------------------------------------
function nepSupabase(rol='client'){
 return token=>({
  auth:{getUser:async t=>t==='goed'?{data:{user:{id:'klant-1',email:'klant@mdk.example.test'}}}:{data:{user:null},error:{message:'bad'}}},
  from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:rol?{id:'klant-1',role:rol}:null})})})}),
 });
}
function nepOff(antwoorden){
 const verzoeken=[];
 const fetchImpl=async(url,opties)=>{
  verzoeken.push({url:String(url),opties});
  const volgende=antwoorden.shift();
  if(volgende instanceof Error)throw volgende;
  const {status=200,body={}}=volgende||{};
  return {ok:status>=200&&status<300,status,json:async()=>body};
 };
 return {fetchImpl,verzoeken};
}
async function vraag(handler,pad,{methode='GET',token='goed'}={}){
 const res={status:0,headers:{},body:null,setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h);},end(b){this.body=JSON.parse(b);}};
 await handler({method:methode,url:pad,headers:token?{authorization:`Bearer ${token}`}:{}},res);
 return res;
}

test('route: alleen GET, gekende actie, aangemelde klant of coach',async()=>{
 const {fetchImpl,verzoeken}=nepOff([]);
 const h=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl});
 assert.equal((await vraag(h,'/api/v2/food/search?q=kaas',{methode:'POST'})).status,405);
 assert.equal((await vraag(h,'/api/v2/food/iets?q=kaas')).status,404);
 assert.equal((await vraag(h,'/api/v2/food/search?q=kaas',{token:null})).status,401);
 assert.equal((await vraag(h,'/api/v2/food/search?q=kaas',{token:'fout'})).status,401);
 assert.equal((await vraag(createFoodHandler({userClientForToken:nepSupabase('anon'),fetchImpl}),'/api/v2/food/search?q=kaas')).status,403);
 assert.equal((await vraag(createFoodHandler({userClientForToken:nepSupabase(null),fetchImpl}),'/api/v2/food/search?q=kaas')).status,403);
 assert.equal((await vraag(h,'/api/v2/food/search?q=k')).status,400);
 assert.equal((await vraag(h,`/api/v2/food/search?q=${'a'.repeat(81)}`)).status,400);
 const fout=await vraag(h,'/api/v2/food/product?code=7622210713781');
 assert.equal(fout.status,400);assert.match(fout.body.error.message,/klopt niet/);
 assert.equal(verzoeken.length,0,'geen enkel verzoek naar OFF bij een geweigerde vraag');
 const coach=createFoodHandler({userClientForToken:nepSupabase('coach'),fetchImpl:nepOff([{body:{hits:[]}}]).fetchImpl});
 assert.equal((await vraag(coach,'/api/v2/food/search?q=kaas')).status,200);
});

test('zoeken: alleen de zoekterm gaat naar OFF, met eigen User-Agent, en een tweede keer uit de cache',async()=>{
 const {fetchImpl,verzoeken}=nepOff([{body:fixture('search-isey')}]);
 const h=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl,userAgent:'MDK-Test/1.0 (test@mdk.example.test)'});
 const res=await vraag(h,'/api/v2/food/search?q=Isey%20skyr%20vanille');
 assert.equal(res.status,200);assert.equal(res.headers['Cache-Control'],'no-store');
 assert.equal(res.body.data.status,'ok');assert.ok(res.body.data.items.length>=3);
 assert.ok(res.body.data.items.every(x=>x.source==='off'&&x.per100&&x.portie&&!('aliases' in x)));
 assert.equal(verzoeken.length,1);
 const url=new URL(verzoeken[0].url);
 assert.equal(url.origin,'https://search.openfoodfacts.org');
 assert.equal(url.searchParams.get('q'),'isey skyr vanille');
 assert.ok(!verzoeken[0].url.includes('klant'),'geen gebruikersgegevens in het adres');
 assert.deepEqual(Object.keys(verzoeken[0].opties.headers).sort(),['Accept','User-Agent']);
 assert.equal(verzoeken[0].opties.headers['User-Agent'],'MDK-Test/1.0 (test@mdk.example.test)');
 assert.ok(verzoeken[0].opties.signal,'wachttijd begrensd');
 await vraag(h,'/api/v2/food/search?q=isey%20SKYR%20vanille');
 assert.equal(verzoeken.length,1,'cache');
});

test('zoeken: niets bruikbaar, dan één keer met merkfilter',async()=>{
 const hummus={hits:[{code:'5400141414202',product_name:'Hummus',brands:['Boni'],nutriments:{'energy-kcal_100g':249,proteins_100g:7,carbohydrates_100g:12,fat_100g:19}}]};
 const {fetchImpl,verzoeken}=nepOff([{body:{hits:[]}},{body:hummus}]);
 const h=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl});
 const res=await vraag(h,'/api/v2/food/search?q=boni%20hummus');
 assert.deepEqual(res.body.data.items.map(x=>x.name),['Hummus · Boni']);
 assert.equal(new URL(verzoeken[1].url).searchParams.get('q'),'hummus brands_tags:"boni"');
 const leeg=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl:nepOff([{body:{hits:[]}},{body:{hits:[]}}]).fetchImpl});
 assert.deepEqual((await vraag(leeg,'/api/v2/food/search?q=boni%20hummus')).body.data,{items:[],status:'none'});
});

test('OFF plat of traag: status down, nooit een foutcode naar de klant, en niet bewaard',async()=>{
 const {fetchImpl,verzoeken}=nepOff([{status:503},Object.assign(Error('timeout'),{name:'TimeoutError'}),{body:fixture('search-belvita')}]);
 const h=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl});
 for(let i=0;i<2;i++){const res=await vraag(h,'/api/v2/food/search?q=belvita');assert.equal(res.status,200);assert.deepEqual(res.body.data,{items:[],status:'down'});}
 assert.equal((await vraag(h,'/api/v2/food/search?q=belvita')).body.data.status,'ok');
 assert.equal(verzoeken.length,3);
});

test('limieten: onder die van OFF voor iedereen samen, en per klant',async()=>{
 const samen=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl:nepOff([{body:{hits:[]}}]).fetchImpl,limieten:{zoekenPerMinuut:1}});
 assert.equal((await vraag(samen,'/api/v2/food/search?q=kaas')).body.data.status,'none');
 assert.equal((await vraag(samen,'/api/v2/food/search?q=melk')).body.data.status,'busy');
 let t=0;const {fetchImpl,verzoeken}=nepOff([{body:{hits:[]}},{body:{hits:[]}},{body:{hits:[]}}]);
 const perKlant=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl,now:()=>t,limieten:{zoekenPerKlant:2,klantVenster:1000}});
 assert.equal((await vraag(perKlant,'/api/v2/food/search?q=kaas')).body.data.status,'none');
 assert.equal((await vraag(perKlant,'/api/v2/food/search?q=melk')).body.data.status,'none');
 assert.equal((await vraag(perKlant,'/api/v2/food/search?q=brood')).body.data.status,'busy');
 t=1001;
 assert.equal((await vraag(perKlant,'/api/v2/food/search?q=brood')).body.data.status,'none');
 assert.equal(verzoeken.length,3);
});

test('product per streepjescode: gevonden, onbekend, onvolledig, plat',async()=>{
 const {fetchImpl,verzoeken}=nepOff([{body:fixture('product-belvita')},{status:404,body:fixture('product-none')},{body:{product:{code:'5400000000010',product_name:'Leeg',nutriments:{}}}},new Error('plat')]);
 const h=createFoodHandler({userClientForToken:nepSupabase(),fetchImpl});
 const ok=await vraag(h,'/api/v2/food/product?code=7622%202107%2013780');
 assert.equal(ok.body.data.status,'ok');assert.equal(ok.body.data.item.macros.kcal,55);assert.equal(ok.body.data.item.portie.grams,12.5);
 assert.ok(!('aliases' in ok.body.data.item));
 assert.match(verzoeken[0].url,/^https:\/\/world\.openfoodfacts\.org\/api\/v3\/product\/7622210713780\?fields=/);
 assert.deepEqual((await vraag(h,'/api/v2/food/product?code=5400000000003')).body.data,{item:null,status:'not_found'});
 assert.deepEqual((await vraag(h,'/api/v2/food/product?code=5400000000010')).body.data,{item:null,status:'incomplete'});
 assert.deepEqual((await vraag(h,'/api/v2/food/product?code=5400000000027')).body.data,{item:null,status:'down'});
 await vraag(h,'/api/v2/food/product?code=7622210713780');
 assert.equal(verzoeken.length,4,'gevonden product uit de cache');
});

test('de service worker bewaart nooit antwoorden van de merkproductenroute',()=>{
 const origin='https://app.example.com';
 const req=(pad,auth=true)=>({method:'GET',url:origin+pad,headers:new Headers(auth?{authorization:'Bearer x'}:{})});
 assert.equal(canCacheRequest(req('/api/v2/food/search?q=kaas'),origin),false);
 assert.equal(canCacheRequest(req('/api/v2/food/product',false),origin),false);
});
