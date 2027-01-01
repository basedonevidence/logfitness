// Doorlogin van Loggen 2 naar het MDK-kookboek. Het kookboek is een apart Supabase-project met
// een eigen login (code per mail, sessie in cookies van het kookboek). Wie hier aangemeld is,
// hoeft daar geen code meer op te vragen: deze route maakt server-side een eenmalige
// inlogtoken aan in het kookboek-project (admin generate_link, verstuurt geen mail) en geeft
// het adres terug waar het kookboek die token inwisselt voor zijn eigen cookies.
//
// Afspraken:
//   - Het e-mailadres komt uit de bevestigde Loggen-sessie, nooit uit het verzoek.
//   - Het account wordt eerst aangemaakt (bestaat het al, dan zegt Supabase dat en gaan we door):
//     wie bij MDK gecoacht wordt, heeft het kookboek erbij. Er vertrekt daarbij geen mail.
//     Niet andersom (eerst de link): GoTrue maakt bij een onbekend adres zelf een account aan via
//     de inschrijfweg, zonder voornaam, met een inschrijftoken die het kookboek niet inwisselt.
//   - De servicesleutel van het kookboek blijft in dit proces; de browser ziet alleen een
//     adres met een token die één keer en kort geldig is.
//   - Zonder instellingen zegt de route dat eerlijk (503 met code), zodat de app terugvalt op
//     het gewone inlogscherm van het kookboek in plaats van te doen alsof het lukte.
//
// Dezelfde route deelt ook de receptenlijst uit waarmee een klant een kookboekrecept logt (actie
// `recepten`): titel, categorie en de waarden per portie, alleen voor wie aangemeld is. Die actie
// heeft de instellingen van het kookboek-project niet nodig.
import {KOOKBOEK_RECEPTEN,KOOKBOEK_RECEPTEN_VERSIE} from './kookboek-recepten.mjs';
import {tweedeFactorOk,MFA_BOODSCHAP} from './tweede-factor.mjs';

const result=r=>{if(r.error)throw Error('Database unavailable');return r.data;};
class KookboekError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const fail=(status,code,message)=>{throw new KookboekError(status,code,message);};
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}

/** Leest en controleert de instellingen. Geeft nooit de sleutel terug in `reden`. */
export function kookboekInstellingen(env=process.env,{eigenSupabaseUrl=''}={}){
 const url=String(env.MDK_KOOKBOEK_URL||'').trim().replace(/\/+$/,'');
 const supabaseUrl=String(env.MDK_KOOKBOEK_SUPABASE_URL||'').trim().replace(/\/+$/,'');
 const serviceKey=String(env.MDK_KOOKBOEK_SERVICE_ROLE_KEY||'').trim();
 const ontbreekt=[['MDK_KOOKBOEK_URL',url],['MDK_KOOKBOEK_SUPABASE_URL',supabaseUrl],['MDK_KOOKBOEK_SERVICE_ROLE_KEY',serviceKey]].filter(([,v])=>!v).map(([k])=>k);
 if(ontbreekt.length)return {klaar:false,ontbreekt,reden:`Ontbrekende omgevingsvariabelen: ${ontbreekt.join(', ')}.`};
 for(const [naam,waarde] of [['MDK_KOOKBOEK_URL',url],['MDK_KOOKBOEK_SUPABASE_URL',supabaseUrl]]){
  let u;try{u=new URL(waarde);}catch{return {klaar:false,ontbreekt:[],reden:`${naam} is geen geldig adres.`};}
  if(u.protocol!=='https:'||u.pathname!=='/'||u.search||u.hash||u.username||u.password)return {klaar:false,ontbreekt:[],reden:`${naam} moet een https-oorsprong zijn zonder pad.`};
 }
 if(eigenSupabaseUrl){try{if(new URL(supabaseUrl).host===new URL(eigenSupabaseUrl).host)return {klaar:false,ontbreekt:[],reden:'MDK_KOOKBOEK_SUPABASE_URL wijst naar de database van Loggen 2 zelf.'};}catch{/* eigen adres ongeldig: laat de gewone controle dat melden */}}
 return {klaar:true,ontbreekt:[],reden:null,url,supabaseUrl,serviceKey};
}

/** Alleen een pad binnen het kookboek. Browsers lezen '/\\host' als '//host' en laten tab en
 *  regeleinden weg voor ze een adres lezen; daarna nog de URL-parser als tweede slot. */
export function veiligPad(waarde){
 const s=String(waarde||'');
 if(!s.startsWith('/')||s.startsWith('//')||/[\x00-\x20\x7f\\]/.test(s))return '/';
 try{const u=new URL(s,'https://kookboek.invalid');if(u.origin!=='https://kookboek.invalid'||u.pathname.startsWith('//'))return '/';return u.pathname+u.search+u.hash;}catch{return '/';}
}

/** Het adres waar het kookboek de token inwisselt. `next` blijft een pad binnen het kookboek. */
export function handoffAdres(kookboekUrl,hash,next='/'){
 return `${kookboekUrl}/api/auth?op=handoff&token_hash=${encodeURIComponent(hash)}&next=${encodeURIComponent(veiligPad(next))}`;
}

export function createKookboekHandler({userClientForToken,serverClient,kookboek=null,instellingen=null,fetchImpl=fetch,now=()=>Date.now(),limiet={}}={}){
 const L={perGebruiker:6,venster:5*60*1000,wachttijd:10000,...limiet};
 const stempels=new Map();
 function neem(id){
  const t=now(),lijst=(stempels.get(id)||[]).filter(s=>s>t-L.venster);
  if(lijst.length>=L.perGebruiker){stempels.set(id,lijst);return false;}
  lijst.push(t);stempels.set(id,lijst);
  if(stempels.size>2000)for(const [k,v] of stempels)if(!v.some(s=>s>t-L.venster))stempels.delete(k);
  return true;
 }

 async function wie(req){
  const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();
  if(!token)fail(401,'AUTH_REQUIRED','Log opnieuw in.');
  const {data,error}=await userClientForToken(token).auth.getUser();
  if(error||!data?.user?.id)fail(401,'AUTH_REQUIRED','Log opnieuw in.');
  const user=data.user,email=String(user.email||'').trim().toLowerCase();
  const profiel=result(await serverClient.from('profiles').select('id,role,voornaam').eq('id',user.id).maybeSingle());
  const rol=profiel?.role==='klant'?'client':profiel?.role;
  if(!profiel||!['client','coach','admin'].includes(rol))fail(403,'FORBIDDEN','Je account heeft geen toegang tot het kookboek.');
  if(!email||!email.includes('@'))fail(403,'EMAIL_REQUIRED','Je account heeft geen e-mailadres; zonder adres kan het kookboek je niet herkennen.');
  return {id:user.id,token,email,rol,voornaam:String(profiel.voornaam||user.user_metadata?.voornaam||'').trim().slice(0,80)};
 }

 // Admin-oproepen naar het kookboek-project. Alleen de servicesleutel van dat project gaat mee.
 async function admin(pad,body){
  let antwoord;
  try{antwoord=await fetchImpl(`${kookboek.supabaseUrl}/auth/v1${pad}`,{method:'POST',headers:{apikey:kookboek.serviceKey,Authorization:`Bearer ${kookboek.serviceKey}`,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(L.wachttijd)});}
  catch{fail(502,'KOOKBOEK_UNAVAILABLE','Het kookboek antwoordt niet. Probeer straks opnieuw.');}
  const tekst=await antwoord.text();let json=null;try{json=tekst?JSON.parse(tekst):null;}catch{/* geen JSON */}
  return {ok:antwoord.ok,status:antwoord.status,json};
 }
 const melding=a=>String(a.json?.error_code||a.json?.msg||a.json?.message||a.json?.error||'');
 const bestaatAl=a=>a.status===422||/exist|already|registered/i.test(melding(a));
 const link=email=>admin('/admin/generate_link',{type:'magiclink',email});

 async function handoff(req,res){
  const persoon=await wie(req);
  if(!neem(persoon.id))fail(429,'RATE_LIMITED','Even wachten; probeer zo meteen opnieuw.');
  if(!kookboek)fail(503,'KOOKBOEK_NOT_CONFIGURED','De doorlogin naar het kookboek is nog niet ingesteld.');
  // Eerst het account (bestaat het al: 422 email_exists, dat is goed), dan pas de token. Zo is de
  // token altijd een magiclink-token voor een bevestigd account met voornaam.
  const c=await admin('/admin/users',{email:persoon.email,email_confirm:true,user_metadata:{voornaam:persoon.voornaam,bron:'loggen2'}});
  if(!c.ok&&!bestaatAl(c))fail(502,'KOOKBOEK_UNAVAILABLE','Het kookboek kon je account niet aanmaken. Probeer straks opnieuw.');
  const a=await link(persoon.email);
  if(!a.ok)fail(502,'KOOKBOEK_UNAVAILABLE','Het kookboek antwoordt niet. Probeer straks opnieuw.');
  const hash=a.json?.hashed_token||a.json?.properties?.hashed_token;
  const soort=String(a.json?.verification_type||a.json?.properties?.verification_type||'');
  if(typeof hash!=='string'||!hash)fail(502,'KOOKBOEK_UNAVAILABLE','Het kookboek gaf geen inlogtoken terug.');
  // Een inschrijf- of uitnodigingstoken kan het kookboek niet inwisselen; die gaat nooit naar de browser.
  if(soort!=='magiclink')fail(502,'KOOKBOEK_UNAVAILABLE','Het kookboek gaf een verkeerd soort inlogtoken terug.');
  return reply(res,200,{ok:true,data:{url:handoffAdres(kookboek.url,hash,'/'),geldigSeconden:600}});
 }

 // Alleen voor de coach: staat de doorlogin ingesteld, en zo niet, wat ontbreekt. Nooit de sleutel.
 async function status(req,res){
  const persoon=await wie(req);
  if(!['coach','admin'].includes(persoon.rol))fail(403,'FORBIDDEN','Alleen een coach kan dit opvragen.');
  // Zelfde tweede-factorregel als de andere coachroutes (tweede-factor.mjs): heeft de coach een code uit de app
  // ingesteld, dan alleen met een sessie die met die code bevestigd is (aal2).
  if(!await tweedeFactorOk({token:persoon.token,userId:persoon.id,role:persoon.rol,serverClient}))fail(403,'MFA_REQUIRED',MFA_BOODSCHAP);
  const inst=instellingen||(kookboek?{klaar:true,reden:null,ontbreekt:[]}:{klaar:false,reden:'Niet ingesteld.',ontbreekt:[]});
  return reply(res,200,{ok:true,data:{klaar:Boolean(inst.klaar),reden:inst.reden||null,ontbreekt:inst.ontbreekt||[],kookboek:kookboek?.url||null}});
 }

 // De lijst om een kookboekrecept te loggen. Zelfde toegang als de doorlogin: elke aangemelde gebruiker
 // met een profiel. Ingrediënten, bereiding en foto's zitten er niet in; die blijven in het kookboek.
 async function recepten(req,res){
  await wie(req);
  return reply(res,200,{ok:true,data:{versie:KOOKBOEK_RECEPTEN_VERSIE,recepten:KOOKBOEK_RECEPTEN}});
 }

 return async function handler(req,res){
  try{
   const actie=new URL(req.url,'http://localhost').pathname.split('/').filter(Boolean).pop();
   if(req.method==='POST'&&actie==='handoff')return await handoff(req,res);
   if(req.method==='GET'&&actie==='status')return await status(req,res);
   if(req.method==='GET'&&actie==='recepten')return await recepten(req,res);
   fail(404,'NOT_FOUND','Onbekende route.');
  }catch(e){
   if(e instanceof KookboekError)return reply(res,e.status,{ok:false,error:{code:e.code,message:e.message}});
   // Geen adressen of tokens in het logboek: alleen het soort fout.
   console.error('kookboek handoff error',e?.code||e?.name||'unknown');
   return reply(res,500,{ok:false,error:{code:'SERVER_ERROR',message:'Er ging iets mis. Probeer opnieuw.'}});
  }
 };
}
