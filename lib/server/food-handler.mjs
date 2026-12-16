// Merkproducten uit Open Food Facts (OFF), alleen voor aangemelde gebruikers.
// OFF laat 10 zoekopdrachten en 15 productopvragingen per minuut per IP-adres toe, en alle klanten
// delen dezelfde Vercel-servers. Daarom: nooit zoeken tijdens het typen (de app vraagt pas na een tik),
// een cache in het geheugen, een eigen limiet onder die van OFF en een limiet per klant.
// Vercel cachet geen antwoorden op verzoeken met een Authorization-header, dus de CDN helpt hier niet.
// Naar OFF gaat alleen de zoekterm of de streepjescode: geen naam, e-mail, IP-adres of sessie.
import {OFF_VELDEN,offProduct,offZoekopdrachten,rangschikOff,zonderZoekvelden} from './off-normalize.mjs';
import {schoneCode,geldigeStreepjescode} from '../../assets/features/client/barcode.js';

export const OFF_ZOEK_URL='https://search.openfoodfacts.org/search';
export const OFF_PRODUCT_URL='https://world.openfoodfacts.org/api/v3/product/';
const STANDAARD_AGENT='MDK-Loggen2/1.0 (info@example.com)';
export const STANDAARD_LIMIETEN=Object.freeze({
 zoekenPerMinuut:8,productPerMinuut:12,         // naar OFF, voor alle klanten samen (per serverexemplaar)
 zoekenPerKlant:10,productPerKlant:20,klantVenster:5*60*1000,
 zoekCache:24*60*60*1000,productCache:7*24*60*60*1000,cacheMax:500,wachttijd:5000,
});

class FoodError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new FoodError(status,message);};
const result=r=>{if(r.error)throw Error('Database unavailable');return r.data;};
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}

// Cache met vervaldatum; de oudste sleutel valt weg als hij vol zit.
function cache(max,nu){
 const kaart=new Map();
 return {
  get(k){const v=kaart.get(k);if(!v)return undefined;if(v.tot<=nu()){kaart.delete(k);return undefined;}kaart.delete(k);kaart.set(k,v);return v.waarde;},
  set(k,waarde,duur){kaart.delete(k);kaart.set(k,{waarde,tot:nu()+duur});while(kaart.size>max)kaart.delete(kaart.keys().next().value);},
 };
}

// Telt verzoeken in een schuivend venster. neem() geeft false als het maximum bereikt is.
function teller(max,venster,nu){
 const stempels=new Map();
 return {
  neem(sleutel='alles'){
   const t=nu(),lijst=(stempels.get(sleutel)||[]).filter(s=>s>t-venster);
   if(lijst.length>=max){stempels.set(sleutel,lijst);return false;}
   lijst.push(t);stempels.set(sleutel,lijst);
   if(stempels.size>2000)for(const [k,v] of stempels)if(!v.some(s=>s>t-venster))stempels.delete(k);
   return true;
  },
 };
}

export function createFoodHandler({userClientForToken,fetchImpl=fetch,now=()=>Date.now(),userAgent=STANDAARD_AGENT,limieten={}}={}){
 const L={...STANDAARD_LIMIETEN,...limieten};
 const zoekCache=cache(L.cacheMax,now),productCache=cache(L.cacheMax,now);
 const offZoeken=teller(L.zoekenPerMinuut,60*1000,now),offProduct_=teller(L.productPerMinuut,60*1000,now);
 const klantZoeken=teller(L.zoekenPerKlant,L.klantVenster,now),klantProduct=teller(L.productPerKlant,L.klantVenster,now);

 async function haal(url){
  const response=await fetchImpl(url,{headers:{'User-Agent':userAgent,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(L.wachttijd)});
  if(response.status===404)return {status:404,body:null};
  if(!response.ok)throw Error(`OFF HTTP ${response.status}`);
  return {status:response.status,body:await response.json()};
 }

 async function zoek(q,userId){
  const sleutel=q.toLowerCase();
  const bewaard=zoekCache.get(sleutel);if(bewaard)return bewaard;
  if(!klantZoeken.neem(userId))return {items:[],status:'busy'};
  let gelukt=false;
  for(const opdracht of offZoekopdrachten(q)){
   if(!offZoeken.neem())return gelukt?{items:[],status:'none'}:{items:[],status:'busy'};
   const url=new URL(OFF_ZOEK_URL);
   url.searchParams.set('q',opdracht);url.searchParams.set('page_size','50');url.searchParams.set('langs','nl,fr,en');url.searchParams.set('fields',OFF_VELDEN);
   let antwoord;
   try{antwoord=await haal(url);}catch{return gelukt?{items:[],status:'none'}:{items:[],status:'down'};}
   gelukt=true;
   const hits=Array.isArray(antwoord.body?.hits)?antwoord.body.hits:[];
   const items=rangschikOff(hits.map(offProduct),q);
   if(items.length){const data={items,status:'ok'};zoekCache.set(sleutel,data,L.zoekCache);return data;}
  }
  const data={items:[],status:'none'};zoekCache.set(sleutel,data,L.zoekCache);return data;
 }

 async function product(code,userId){
  const bewaard=productCache.get(code);if(bewaard)return bewaard;
  if(!klantProduct.neem(userId)||!offProduct_.neem())return {item:null,status:'busy'};
  let antwoord;
  try{antwoord=await haal(`${OFF_PRODUCT_URL}${code}?fields=${OFF_VELDEN}`);}catch{return {item:null,status:'down'};}
  const p=antwoord.body?.product;
  const data=antwoord.status===404||!p?{item:null,status:'not_found'}:(()=>{const item=zonderZoekvelden(offProduct({...p,code:p.code||code}));return item?{item,status:'ok'}:{item:null,status:'incomplete'};})();
  productCache.set(code,data,data.status==='not_found'?L.zoekCache:L.productCache);
  return data;
 }

 return async function(req,res){
  try{
   if(req.method!=='GET'){res.setHeader('Allow','GET');fail(405,'Gebruik GET.');}
   const url=new URL(req.url,'http://localhost'),action=url.pathname.split('/').at(-1);
   if(!['search','product'].includes(action))fail(404,'Deze actie bestaat niet.');
   const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];if(!token)fail(401,'Log opnieuw in.');
   const client=await userClientForToken(token);const auth=await client.auth.getUser(token);if(auth.error||!auth.data?.user?.id)fail(401,'Log opnieuw in.');
   const user=auth.data.user;
   const profile=result(await client.from('profiles').select('id,role').eq('id',user.id).maybeSingle());if(!profile||!['client','coach','admin'].includes(profile.role))fail(403,'Je account heeft geen toegang.');
   if(action==='search'){
    const q=String(url.searchParams.get('q')||'').replace(/\s+/g,' ').trim();
    if(q.length<2||q.length>80)fail(400,'Zoek met 2 tot 80 tekens.');
    reply(res,200,{ok:true,data:await zoek(q,user.id)});return;
   }
   const code=schoneCode(url.searchParams.get('code'));
   if(!geldigeStreepjescode(code))fail(400,'Deze streepjescode klopt niet. Kijk de cijfers na.');
   reply(res,200,{ok:true,data:await product(code,user.id)});
  }catch(error){
   reply(res,error instanceof FoodError?error.status:503,{ok:false,error:{code:'FOOD_ERROR',message:error instanceof FoodError?error.message:'Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw.'}});
  }
 };
}
