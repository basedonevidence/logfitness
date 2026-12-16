// Beheer van zaken en coaches (bouwplan stap 1 en 3, 26/11/2026).
// - overzicht: de zaken en coaches die je beheert, met per coach het aantal klanten en of de code uit de app ingesteld is.
// - zaak-nieuw: een nieuwe zaak (alleen platformbeheer).
// - coach-nieuw: een coach toevoegen aan een zaak. Het account wordt meteen aangemaakt; de coach logt in met een
//   mailcode, kiest een wachtwoord en scant de QR-code.
// - coach-wijzig: titel, voornaam, "neemt klanten aan", zaakbeheerder, en (alleen platformbeheer) platformbeheerder.
// - code-wissen: de code-instelling van een coach wissen (telefoon kwijt). Je eigen code wist een ander.
// - klanten: de klanten die je beheert, met hun zaak, eigen coach en extra coaches (27/11/2026).
// - klanten-toewijzen: een selectie klanten in één keer een zaak, een eigen coach en extra coaches geven. Een klant
//   kan bij één coach horen of bij meerdere; alle coaches van een klant zitten in de zaak van die klant.
// Wie mag wat:
// - platformbeheer = rol admin, of een coach met platformbeheerder: alles, in alle zaken.
// - zaakbeheerder = een coach met zaakbeheerder: alleen de coaches van zijn eigen zaak, en nooit een platformbeheerder.
// Altijd met de code uit de app (aal2). De rol komt uit de databank, nooit uit het verzoek; de servicesleutel blijft op
// de server.
import {bouwCoachWelkom,verstuurMail,probeerMail} from './uitleg-mail.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG=/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAF=['coach','admin'];
const MAX_STAF=500,MAX_KLANTEN=10000,TEGELIJK=5;
const COACH_VELDEN='id,email,voornaam,role,zaak_id,titel,zaakbeheerder,platformbeheerder,neemt_klanten_aan';
const ACTIES=['overzicht','zaak-nieuw','coach-nieuw','coach-wijzig','code-wissen','klanten','klanten-toewijzen'];
const KLANT_VELDEN='id,email,voornaam,role,zaak_id,coach_id,geanonimiseerd_op';
const MAX_SELECTIE=200,MAX_EXTRA=20,PAGINA=1000;
const DATABANK_FOUT={LAST_ADMIN:'Er moet altijd minstens één platformbeheerder blijven.',SELF_ROLE_CHANGE:'Je eigen beheerrechten wijzigt een andere beheerder.',COACH_HAS_CLIENTS:'Deze coach heeft nog klanten. Draag ze eerst over.',ANDERE_ZAAK:'Een coach moet bij dezelfde zaak horen als de klant.',COACH_REQUIRED:'Kies een coach.',CLIENT_REQUIRED:'Dit kan alleen bij een klant.'};

export class BeheerFout extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const fail=(status,code,message)=>{throw new BeheerFout(status,code,message);};
function reply(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(body));
}
const uuids=(waarde,max,veld)=>{
 if(waarde===undefined||waarde===null)return [];
 if(!Array.isArray(waarde)||waarde.length>max||waarde.some(v=>typeof v!=='string'||!UUID.test(v)))fail(400,'VALIDATION',`${veld} klopt niet.`);
 return [...new Set(waarde.map(v=>v.toLowerCase()))];
};
async function leesBody(req,max=4096){
 const delen=[];let grootte=0;
 for await(const deel of req){grootte+=deel.length;if(grootte>max)fail(413,'REQUEST_TOO_LARGE','Het verzoek is te groot.');delen.push(Buffer.from(deel));}
 if(!delen.length)return {};
 try{return JSON.parse(Buffer.concat(delen).toString('utf8'));}catch{fail(400,'INVALID_JSON','Gebruik een JSON-verzoek.');}
}
// De inhoud van een token dat Supabase net goedkeurde (getUser). Alleen gelezen, nooit vertrouwd zonder die controle.
export function tokenInhoud(token){
 try{return JSON.parse(Buffer.from(String(token).split('.')[1],'base64url').toString('utf8'));}catch{return null;}
}
const heeftCode=factoren=>(Array.isArray(factoren)?factoren:[]).some(f=>f?.factor_type==='totp'&&f?.status==='verified');
export const isPlatform=p=>p?.role==='admin'||(p?.role==='coach'&&p?.platformbeheerder===true);
const isZaakbeheerder=p=>p?.role==='coach'&&p?.zaakbeheerder===true;
const tekst=(waarde,{min=2,max=80,veld})=>{
 if(waarde===null||waarde===undefined||waarde==='')return null;
 const t=String(waarde).replace(/\s+/g,' ').trim();
 if(t.length<min||t.length>max)fail(400,'VALIDATION',`${veld} moet tussen ${min} en ${max} tekens lang zijn.`);
 return t;
};
const janee=(waarde,veld)=>{if(typeof waarde!=='boolean')fail(400,'VALIDATION',`${veld} moet ja of nee zijn.`);return waarde;};

export function createBeheerHandler({serverClient,userClientForToken,log=()=>{},wait=ms=>new Promise(ok=>setTimeout(ok,ms)),stuurMail=verstuurMail,env=process.env}={}){
 if(!serverClient||typeof userClientForToken!=='function')throw new Error('Beheer handler dependencies are required.');
 const db=()=>serverClient;
 const resultaat=(antwoord,bericht)=>{
  if(antwoord?.error){
   const code=String(antwoord.error.message||'');
   if(DATABANK_FOUT[code])fail(409,code,DATABANK_FOUT[code]);
   if(antwoord.error.code==='23505')fail(409,'BESTAAT_AL','Dit bestaat al.');
   fail(502,'SERVICE_ERROR',bericht);
  }
  return antwoord?.data;
 };

 async function wieIsHet(req){
  const token=String(req.headers.authorization||'').match(/^Bearer (\S{1,8192})$/)?.[1];
  if(!token)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  const client=await userClientForToken(token);
  const auth=await client.auth.getUser(token);
  const id=auth?.data?.user?.id;
  if(auth?.error||!id)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  const inhoud=tokenInhoud(token);
  if(inhoud?.sub!==id)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  if(inhoud?.aal!=='aal2')fail(403,'MFA_REQUIRED','Log opnieuw in met de code uit je app.');
  const profiel=resultaat(await db().from('profiles').select(COACH_VELDEN).eq('id',id).maybeSingle(),'Je toegang kon niet worden gecontroleerd.');
  if(!isPlatform(profiel)&&!isZaakbeheerder(profiel))fail(403,'FORBIDDEN','Alleen een beheerder kan dit.');
  return profiel;
 }
 // Een coach die deze beheerder mag beheren. Een zaakbeheerder: alleen in zijn eigen zaak, nooit een platformbeheerder.
 async function beheerbareCoach(actor,userId){
  if(!UUID.test(String(userId||'')))fail(400,'VALIDATION','Kies een coach.');
  const doel=resultaat(await db().from('profiles').select(COACH_VELDEN).eq('id',userId).maybeSingle(),'Dit account kon niet worden gelezen.');
  if(!doel||!STAF.includes(doel.role))fail(404,'NOT_FOUND','Dit is geen coach of beheerder.');
  if(!isPlatform(actor)&&(doel.zaak_id!==actor.zaak_id||isPlatform(doel)))fail(403,'FORBIDDEN','Deze coach hoort niet bij jouw zaak.');
  return doel;
 }
 async function factoren(userId){
  const uit=await db().auth.admin.mfa.listFactors({userId});
  if(uit?.error)return null;
  return uit?.data?.factors||[];
 }
 const spoor=(actie,actor,gegevens)=>log(JSON.stringify({beheer:actie,door:actor.id,...gegevens,op:new Date().toISOString()}));

 async function overzicht(actor){
  const platform=isPlatform(actor);
  let zakenVraag=db().from('zaken').select('id,naam,slug,actief').order('naam',{ascending:true});
  if(!platform)zakenVraag=zakenVraag.eq('id',actor.zaak_id);
  const zaken=resultaat(await zakenVraag,'De zaken konden niet worden geladen.')||[];
  let coachVraag=db().from('profiles').select(COACH_VELDEN).in('role',STAF);
  if(!platform)coachVraag=coachVraag.eq('zaak_id',actor.zaak_id);
  const rijen=resultaat(await coachVraag.order('voornaam',{ascending:true}).limit(MAX_STAF),'De coaches konden niet worden geladen.')||[];
  const ids=rijen.map(r=>r.id);
  const klanten=ids.length?(resultaat(await db().from('profiles').select('coach_id').eq('role','client').in('coach_id',ids).limit(MAX_KLANTEN),'De klanten konden niet worden geteld.')||[]):[];
  const aantal=new Map();for(const k of klanten)aantal.set(k.coach_id,(aantal.get(k.coach_id)||0)+1);
  const coaches=new Array(rijen.length);
  // Een handvol tegelijk: de dienst krijgt geen honderd verzoeken in dezelfde seconde.
  for(let i=0;i<rijen.length;i+=TEGELIJK){
   await Promise.all(rijen.slice(i,i+TEGELIJK).map(async(rij,j)=>{
    const f=await factoren(rij.id);
    coaches[i+j]={id:rij.id,email:rij.email,voornaam:rij.voornaam??null,role:rij.role,zaakId:rij.zaak_id,titel:rij.titel??null,
     zaakbeheerder:rij.zaakbeheerder===true,platformbeheerder:isPlatform(rij),neemtKlantenAan:rij.neemt_klanten_aan!==false,
     klanten:aantal.get(rij.id)||0,code:f===null?null:heeftCode(f),jij:rij.id===actor.id};
   }));
  }
  return {jij:{platform,zaakbeheerder:isZaakbeheerder(actor),zaakId:actor.zaak_id},zaken,coaches};
 }

 async function zaakNieuw(actor,body){
  if(!isPlatform(actor))fail(403,'FORBIDDEN','Alleen een platformbeheerder maakt een zaak aan.');
  const naam=tekst(body?.naam,{veld:'De naam'});
  if(!naam)fail(400,'VALIDATION','Geef de zaak een naam.');
  const slug=String(body?.slug||'').trim().toLowerCase();
  if(!SLUG.test(slug))fail(400,'VALIDATION','De korte link mag alleen kleine letters, cijfers en streepjes bevatten (max 40).');
  const zaak=resultaat(await db().from('zaken').insert({naam,slug}).select('id,naam,slug,actief').single(),'De zaak kon niet worden aangemaakt.');
  spoor('zaak-nieuw',actor,{zaak:zaak.id});
  return {zaak};
 }

 // Het profiel wordt door een databanktrigger aangemaakt; even wachten tot die rij er is.
 async function wachtOpProfiel(id){
  for(let poging=0;poging<10;poging++){
   const p=resultaat(await db().from('profiles').select(COACH_VELDEN).eq('id',id).maybeSingle(),'Het nieuwe profiel kon niet worden gelezen.');
   if(p)return p;
   await wait(200);
  }
  fail(502,'PROFILE_PENDING','Het account is aangemaakt, maar het profiel is nog niet bevestigd. Herlaad de pagina.');
 }
 async function coachNieuw(actor,body){
  const email=String(body?.email||'').trim().toLowerCase();
  if(email.length>254||!EMAIL.test(email))fail(400,'VALIDATION','Vul een geldig e-mailadres in.');
  const voornaam=tekst(body?.voornaam,{min:1,max:60,veld:'De voornaam'});
  if(!voornaam)fail(400,'VALIDATION','Vul de voornaam in.');
  const titel=tekst(body?.titel,{veld:'De titel'});
  const zaakId=isPlatform(actor)?String(body?.zaakId||actor.zaak_id):actor.zaak_id;
  if(!UUID.test(zaakId))fail(400,'VALIDATION','Kies een zaak.');
  const zaak=resultaat(await db().from('zaken').select('id,naam').eq('id',zaakId).maybeSingle(),'De zaak kon niet worden gelezen.');
  if(!zaak)fail(404,'NOT_FOUND','Deze zaak bestaat niet.');
  const zaakbeheerder=body?.zaakbeheerder===undefined?false:janee(body.zaakbeheerder,'Zaakbeheerder');
  const welkomstmail=body?.welkomstmail===undefined?true:janee(body.welkomstmail,'Welkomstmail');
  const bestaand=resultaat(await db().from('profiles').select('id').eq('email',email).maybeSingle(),'Bestaande accounts konden niet worden gecontroleerd.');
  if(bestaand)fail(409,'BESTAAT_AL','Dit e-mailadres hoort al bij een account in Loggen 2.');
  const nieuw=await db().auth.admin.createUser({email,email_confirm:true,user_metadata:{voornaam,added_by_beheer:true}});
  if(nieuw?.error||!nieuw?.data?.user?.id)fail(409,'BESTAAT_AL','Dit e-mailadres kon niet worden aangemaakt. Mogelijk bestaat er al een account mee.');
  await wachtOpProfiel(nieuw.data.user.id);
  const coach=resultaat(await db().from('profiles').update({role:'coach',voornaam,titel,zaak_id:zaakId,zaakbeheerder,neemt_klanten_aan:true}).eq('id',nieuw.data.user.id).select(COACH_VELDEN).single(),'Het account is aangemaakt, maar kon niet als coach worden ingesteld.');
  // De welkomstmail (stap 4): hoe de coach de eerste keer inlogt. Antwoorden gaan naar wie hem toevoegde.
  const mail=welkomstmail?await probeerMail(b=>stuurMail({...b,ontvanger:coach.email,antwoordAan:actor.email||null}),bouwCoachWelkom({voornaam:coach.voornaam,zaakNaam:zaak.naam,door:actor.voornaam,env})):'uit';
  spoor('coach-nieuw',actor,{coach:coach.id,zaak:zaakId,mail});
  return {coach:{id:coach.id,email:coach.email,voornaam:coach.voornaam,zaakId:coach.zaak_id,titel:coach.titel,zaakbeheerder:coach.zaakbeheerder},inloggen:'/coach/login.html',mail};
 }

 async function coachWijzig(actor,body){
  const doel=await beheerbareCoach(actor,body?.userId);
  const wijziging={};
  if(body?.voornaam!==undefined){const v=tekst(body.voornaam,{min:1,max:60,veld:'De voornaam'});if(!v)fail(400,'VALIDATION','Vul de voornaam in.');wijziging.voornaam=v;}
  if(body?.titel!==undefined)wijziging.titel=tekst(body.titel,{veld:'De titel'});
  if(body?.neemtKlantenAan!==undefined)wijziging.neemt_klanten_aan=janee(body.neemtKlantenAan,'Neemt klanten aan');
  if(body?.zaakbeheerder!==undefined){
   wijziging.zaakbeheerder=janee(body.zaakbeheerder,'Zaakbeheerder');
   if(doel.role!=='coach'&&wijziging.zaakbeheerder)fail(409,'COACH_REQUIRED','Alleen een coach kan zaakbeheerder zijn.');
   if(doel.id===actor.id&&!wijziging.zaakbeheerder&&!isPlatform(actor))fail(409,'SELF_ROLE_CHANGE',DATABANK_FOUT.SELF_ROLE_CHANGE);
  }
  if(body?.platformbeheerder!==undefined){
   if(!isPlatform(actor))fail(403,'FORBIDDEN','Alleen een platformbeheerder kan dit.');
   if(doel.role!=='coach')fail(409,'COACH_REQUIRED','Alleen een coach kan platformbeheerder worden.');
   wijziging.platformbeheerder=janee(body.platformbeheerder,'Platformbeheerder');
   if(doel.id===actor.id&&!wijziging.platformbeheerder)fail(409,'SELF_ROLE_CHANGE',DATABANK_FOUT.SELF_ROLE_CHANGE);
  }
  if(!Object.keys(wijziging).length)fail(400,'VALIDATION','Er is niets om te wijzigen.');
  const coach=resultaat(await db().from('profiles').update(wijziging).eq('id',doel.id).select(COACH_VELDEN).single(),'De wijziging kon niet worden bewaard.');
  spoor('coach-wijzig',actor,{coach:doel.id,velden:Object.keys(wijziging)});
  return {coach:{id:coach.id,voornaam:coach.voornaam,titel:coach.titel,zaakbeheerder:coach.zaakbeheerder,platformbeheerder:isPlatform(coach),neemtKlantenAan:coach.neemt_klanten_aan}};
 }

 async function codeWissen(actor,body){
  const userId=String(body?.userId||'');
  if(userId===actor.id)fail(409,'EIGEN_CODE','Je eigen code laat je wissen door een andere beheerder.');
  await beheerbareCoach(actor,userId);
  const f=await factoren(userId);
  if(f===null)fail(502,'SERVICE_ERROR','De code-instelling kon niet worden gelezen.');
  let gewist=0;
  for(const factor of f.filter(x=>x?.factor_type==='totp')){
   const weg=await db().auth.admin.mfa.deleteFactor({userId,id:factor.id});
   if(weg?.error)fail(502,'SERVICE_ERROR','De code kon niet volledig worden gewist. Probeer opnieuw.');
   gewist++;
  }
  // Spoor in de logboeken van Vercel: wie wiste wiens code, wanneer. Geen e-mailadressen, alleen id's.
  spoor('code-wissen',actor,{voor:userId,gewist});
  return {gewist};
 }

 // De klanten die deze beheerder beheert: een platformbeheerder alle, een zaakbeheerder die van zijn zaak.
 // Geanonimiseerde accounts horen er niet bij.
 async function klantRijen(actor,ids=null){
  const rijen=[];
  for(let begin=0;begin<MAX_KLANTEN;begin+=PAGINA){
   let v=db().from('profiles').select(KLANT_VELDEN).eq('role','client').is('geanonimiseerd_op',null);
   if(!isPlatform(actor))v=v.eq('zaak_id',actor.zaak_id);
   if(ids)v=v.in('id',ids);
   const pagina=resultaat(await v.order('voornaam',{ascending:true}).order('id',{ascending:true}).range(begin,begin+PAGINA-1),'De klanten konden niet worden geladen.')||[];
   rijen.push(...pagina);
   if(pagina.length<PAGINA)break;
  }
  return rijen;
 }
 async function klanten(actor){
  const rijen=await klantRijen(actor);
  const eigen=new Set(rijen.map(r=>r.id)),extra=new Map();
  for(let begin=0;begin<MAX_KLANTEN;begin+=PAGINA){
   const pagina=resultaat(await db().from('klant_coaches').select('klant_id,coach_id').order('klant_id',{ascending:true}).order('coach_id',{ascending:true}).range(begin,begin+PAGINA-1),'De extra coaches konden niet worden geladen.')||[];
   for(const k of pagina)if(eigen.has(k.klant_id))extra.set(k.klant_id,[...(extra.get(k.klant_id)||[]),k.coach_id]);
   if(pagina.length<PAGINA)break;
  }
  return {klanten:rijen.map(r=>({id:r.id,email:r.email,voornaam:r.voornaam??null,zaakId:r.zaak_id,coachId:r.coach_id??null,extraCoachIds:extra.get(r.id)||[]}))};
 }

 // Een selectie klanten in één keer toewijzen. Alles wordt eerst nagekeken; pas als alles klopt, wordt er geschreven.
 // - zaakId: de zaak waar de klanten naartoe gaan. Verhuist een klant, dan kies je ook zijn eigen coach in die zaak
 //   (of uitdrukkelijk geen): de vorige coach hoort bij de vorige zaak.
 // - hoofdcoach: de eigen coach. Niet meegegeven = blijft zoals hij is; null = geen coach.
 // - extraErbij / extraEraf: coaches die de klanten er als extra coach bij krijgen of verliezen.
 async function klantenToewijzen(actor,body){
  const ids=uuids(body?.userIds,MAX_SELECTIE,'De selectie');
  if(!ids.length)fail(400,'VALIDATION','Vink minstens één klant aan.');
  const platform=isPlatform(actor);
  const zaakId=body?.zaakId===undefined||body?.zaakId===null||body?.zaakId===''?null:String(body.zaakId).toLowerCase();
  if(zaakId&&!UUID.test(zaakId))fail(400,'VALIDATION','Kies een zaak.');
  const metHoofdcoach=body?.hoofdcoach!==undefined;
  const hoofdcoach=!metHoofdcoach||body.hoofdcoach===null||body.hoofdcoach===''?null:String(body.hoofdcoach).toLowerCase();
  if(hoofdcoach&&!UUID.test(hoofdcoach))fail(400,'VALIDATION','Kies een coach.');
  const erbij=uuids(body?.extraErbij,MAX_EXTRA,'De extra coaches'),eraf=uuids(body?.extraEraf,MAX_EXTRA,'De extra coaches');
  if(erbij.some(id=>eraf.includes(id)))fail(400,'VALIDATION','Een coach kan niet tegelijk erbij en eraf.');
  if(!zaakId&&!metHoofdcoach&&!erbij.length&&!eraf.length)fail(400,'VALIDATION','Er is niets om te wijzigen.');
  if(zaakId&&!platform&&zaakId!==actor.zaak_id)fail(403,'FORBIDDEN','Je wijst alleen toe binnen je eigen zaak.');
  const doelen=await klantRijen(actor,ids);
  if(doelen.length!==ids.length)fail(404,'NOT_FOUND','Niet elke aangevinkte klant kon worden gevonden. Herlaad de pagina.');
  if(zaakId){
   const zaak=resultaat(await db().from('zaken').select('id').eq('id',zaakId).maybeSingle(),'De zaak kon niet worden gelezen.');
   if(!zaak)fail(404,'NOT_FOUND','Deze zaak bestaat niet.');
  }
  const coachIds=[...new Set([...(hoofdcoach?[hoofdcoach]:[]),...erbij])];
  const coaches=new Map();
  if(coachIds.length){
   const rijen=resultaat(await db().from('profiles').select(COACH_VELDEN).in('id',coachIds),'De coaches konden niet worden gelezen.')||[];
   for(const c of rijen)if(c.role==='coach')coaches.set(c.id,c);
   if(coaches.size!==coachIds.length)fail(409,'COACH_REQUIRED','Kies alleen accounts met de rol coach.');
   if(!platform&&[...coaches.values()].some(c=>c.zaak_id!==actor.zaak_id))fail(403,'FORBIDDEN','Deze coach hoort niet bij jouw zaak.');
  }
  if(zaakId&&hoofdcoach&&coaches.get(hoofdcoach).zaak_id!==zaakId)fail(409,'ANDERE_ZAAK','De eigen coach hoort niet bij de gekozen zaak.');
  if(zaakId&&!metHoofdcoach&&doelen.some(k=>k.zaak_id!==zaakId))fail(409,'COACH_KIEZEN','Kies ook de eigen coach in de nieuwe zaak, of kies "geen coach".');
  // De zaak waar elke klant na de wijziging in zit: de gekozen zaak, anders die van de nieuwe eigen coach, anders de huidige.
  const eindzaak=k=>zaakId||(hoofdcoach?coaches.get(hoofdcoach).zaak_id:k.zaak_id);
  const eindcoach=k=>metHoofdcoach?hoofdcoach:k.coach_id;
  for(const k of doelen)for(const id of erbij)if(coaches.get(id).zaak_id!==eindzaak(k))fail(409,'ANDERE_ZAAK','Een extra coach moet bij dezelfde zaak horen als de klant. Kies klanten van één zaak.');
  const wijziging={};
  if(zaakId)wijziging.zaak_id=zaakId;
  if(metHoofdcoach)wijziging.coach_id=hoofdcoach;
  const teWijzigen=doelen.filter(k=>(zaakId&&k.zaak_id!==zaakId)||(metHoofdcoach&&(k.coach_id??null)!==hoofdcoach)).map(k=>k.id);
  if(teWijzigen.length)resultaat(await db().from('profiles').update(wijziging).in('id',teWijzigen).select('id'),'De toewijzing kon niet worden bewaard.');
  if(eraf.length)resultaat(await db().from('klant_coaches').delete().in('klant_id',ids).in('coach_id',eraf),'De extra coaches konden niet worden verwijderd.');
  const nieuw=[];
  for(const k of doelen)for(const id of erbij)if(id!==eindcoach(k))nieuw.push({klant_id:k.id,coach_id:id,created_by:actor.id});
  if(nieuw.length)resultaat(await db().from('klant_coaches').upsert(nieuw,{onConflict:'klant_id,coach_id',ignoreDuplicates:true}),'De extra coaches konden niet worden bewaard.');
  // Spoor in de logboeken van Vercel: wie wees wat toe. Alleen id's, geen namen of adressen.
  spoor('klanten-toewijzen',actor,{klanten:ids.length,zaak:zaakId,hoofdcoach:metHoofdcoach?hoofdcoach:undefined,erbij,eraf});
  return {gewijzigd:ids.length};
 }

 return async function handler(req,res){
  try{
   if(req.method!=='POST')fail(405,'METHOD_NOT_ALLOWED','Gebruik POST.');
   const actie=new URL(req.url,'http://localhost').pathname.split('/').at(-1);
   if(!ACTIES.includes(actie))fail(404,'NOT_FOUND','Deze actie bestaat niet.');
   const actor=await wieIsHet(req);
   const body=await leesBody(req,actie==='klanten-toewijzen'?32768:4096);
   const data=actie==='overzicht'?await overzicht(actor)
    :actie==='zaak-nieuw'?await zaakNieuw(actor,body)
    :actie==='coach-nieuw'?await coachNieuw(actor,body)
    :actie==='coach-wijzig'?await coachWijzig(actor,body)
    :actie==='klanten'?await klanten(actor)
    :actie==='klanten-toewijzen'?await klantenToewijzen(actor,body)
    :await codeWissen(actor,body);
   reply(res,200,{ok:true,data});
  }catch(error){
   const bekend=error instanceof BeheerFout,status=bekend?error.status:500;
   if(!bekend)log(JSON.stringify({beheer:'fout',bericht:String(error?.message||error).slice(0,200)}));
   reply(res,status,{ok:false,error:{code:bekend?error.code:'SERVER_ERROR',message:bekend?error.message:'Dit lukte nu niet. Probeer opnieuw.',retryable:status>=500}});
  }
 };
}
