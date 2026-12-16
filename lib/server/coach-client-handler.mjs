// Een coach voegt zelf een klant toe. Het account wordt stil aangemaakt met de servicesleutel
// en meteen aan de aanvragende coach gekoppeld; er vertrekt geen uitnodigingsmail. De klant kan
// pas inloggen zodra de coach hem de link stuurt en hij zelf een code aanvraagt.
import {validateNewClient,CoachClientError} from './coach-client-model.mjs';
import {bouwKlantUitleg,verstuurMail,probeerMail} from './uitleg-mail.mjs';
import {tweedeFactorOk,MFA_BOODSCHAP} from './tweede-factor.mjs';
// Sinds 26/11/2026 (bouwplan stap 4) krijgt de klant standaard een uitlegmail: welkom, hoe hij inlogt en hoe hij de app
// op zijn beginscherm zet. Met {actie:'uitlegmail', klantId} stuurt de coach die mail opnieuw naar een eigen klant.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const BODY_LIMIT=2048;
const fail=(status,code,message)=>{throw new CoachClientError(status,code,message);};
function reply(res,status,body){
 res.statusCode=status;
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.end(JSON.stringify(body));
}
const result=(response,message)=>{if(response?.error)fail(502,'SERVICE_ERROR',message);return response?.data;};
const publicClient=row=>({id:row.id,email:row.email,voornaam:row.voornaam??null});

export function createCoachClientHandler({userClientForToken,serverClient,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),stuurMail=verstuurMail,env=process.env}={}){
 if(typeof userClientForToken!=='function'||!serverClient)throw new Error('Coach client handler dependencies are required.');

 async function authenticate(req){
  const header=String(req.headers.authorization||''),match=header.match(/^Bearer ([^\s]{1,8192})$/);
  if(!match)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  const client=await userClientForToken(match[1]);
  const auth=await client.auth.getUser(match[1]);
  if(auth?.error||!auth?.data?.user?.id)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  // De rol komt uit het profiel van de aanvrager zelf, nooit uit het verzoek.
  const profile=result(await client.from('profiles').select('id,role,voornaam,email,zaak_id').eq('id',auth.data.user.id).maybeSingle(),'Je toegangsprofiel kon niet worden gecontroleerd.');
  if(!profile||!['coach','admin'].includes(profile.role))fail(403,'FORBIDDEN','Alleen een coach kan een klant toevoegen.');
  if(!await tweedeFactorOk({token:match[1],userId:profile.id,role:profile.role,serverClient}))fail(403,'MFA_REQUIRED',MFA_BOODSCHAP);
  return {profile,client};
 }

 async function readBody(req){
  if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))fail(415,'UNSUPPORTED_MEDIA_TYPE','Gebruik een JSON-verzoek.');
  const length=Number(req.headers['content-length']);
  if(Number.isFinite(length)&&length>BODY_LIMIT)fail(413,'REQUEST_TOO_LARGE','Het verzoek is te groot.');
  let size=0;const chunks=[];
  for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>BODY_LIMIT)fail(413,'REQUEST_TOO_LARGE','Het verzoek is te groot.');chunks.push(bytes);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'INVALID_JSON','Het verzoek bevat geen geldige JSON.');}
 }

 // Het profiel wordt door een databasetrigger aangemaakt; even wachten tot die rij er is.
 async function awaitProfile(id){
  for(let attempt=0;attempt<10;attempt+=1){
   const profile=result(await serverClient.from('profiles').select('id,email,voornaam,role,coach_id').eq('id',id).maybeSingle(),'Het nieuwe profiel kon niet worden gelezen.');
   if(profile)return profile;
   await wait(200);
  }
  fail(502,'PROFILE_PENDING','Het account is aangemaakt, maar het profiel is nog niet bevestigd. Ververs je klantenlijst.');
 }

 // De uitlegmail naar een klant. De mail noemt zijn eigen coach en zaak; antwoorden gaan naar die coach.
 async function stuurUitleg(klant){
  const coach=klant.coach_id?result(await serverClient.from('profiles').select('voornaam,email,zaak_id').eq('id',klant.coach_id).maybeSingle(),'De coach kon niet worden gelezen.'):null;
  const zaakId=coach?.zaak_id||null;
  const zaak=zaakId?result(await serverClient.from('zaken').select('naam').eq('id',zaakId).maybeSingle(),'De zaak kon niet worden gelezen.'):null;
  const bericht=bouwKlantUitleg({voornaam:klant.voornaam,coachNaam:coach?.voornaam,zaakNaam:zaak?.naam,env});
  return probeerMail(b=>stuurMail({...b,ontvanger:klant.email,antwoordAan:coach?.email||null}),bericht);
 }

 return async function handler(req,res){
  try{
   if(req.method!=='POST')fail(405,'METHOD_NOT_ALLOWED','Gebruik POST om een klant toe te voegen.');
   const {profile:coach,client:coachClient}=await authenticate(req);
   const body=await readBody(req);
   if(body&&typeof body==='object'&&body.actie==='uitlegmail'){
    const klantId=String(body.klantId||'');
    if(!UUID.test(klantId))fail(400,'VALIDATION','Kies een klant.');
    // Gelezen met de sessie van de coach: de databank geeft alleen een klant die hij mag beheren.
    const klant=result(await coachClient.from('profiles').select('id,email,voornaam,role,coach_id').eq('id',klantId).maybeSingle(),'Deze klant kon niet worden gelezen.');
    if(!klant||klant.role!=='client')fail(404,'NOT_FOUND','Deze klant bestaat niet of hoort niet bij jou.');
    return reply(res,200,{ok:true,data:{mail:await stuurUitleg(klant)}});
   }
   const {email,voornaam,uitlegmail}=validateNewClient(body);

   const existing=result(await serverClient.from('profiles').select('id,email,voornaam,role,coach_id').eq('email',email).maybeSingle(),'Bestaande accounts konden niet worden gecontroleerd.');
   if(existing){
    // Dezelfde klant nog eens toevoegen mag, zolang hij al van deze coach is.
    if(existing.role==='client'&&existing.coach_id===coach.id)return reply(res,200,{ok:true,data:{status:'bestond_al',client:publicClient(existing),mail:uitlegmail?await stuurUitleg(existing):'uit'}});
    fail(409,'CLIENT_EXISTS','Dit e-mailadres hoort al bij een account in Loggen 2.');
   }

   const created=await serverClient.auth.admin.createUser({email,email_confirm:true,user_metadata:{voornaam,added_by_coach:true}});
   if(created?.error||!created?.data?.user?.id){
    // Een adres dat al in de aanmelding bestaat maar geen profiel heeft, komt hier terecht.
    fail(409,'CLIENT_EXISTS','Dit e-mailadres kon niet worden aangemaakt. Mogelijk bestaat er al een account mee.');
   }
   const profile=await awaitProfile(created.data.user.id);
   const updated=result(await serverClient.from('profiles').update({role:'client',coach_id:coach.id,voornaam}).eq('id',profile.id).select('id,email,voornaam,role,coach_id').single(),'De klant is aangemaakt maar kon niet aan jou worden gekoppeld.');
   return reply(res,200,{ok:true,data:{status:'aangemaakt',client:publicClient(updated),mail:uitlegmail?await stuurUitleg(updated):'uit'}});
  }catch(error){
   const known=error instanceof CoachClientError;
   const status=known?error.status:500;
   reply(res,status,{ok:false,error:{
    code:known?error.code:'SERVER_ERROR',
    message:known?error.message:'Het toevoegen is niet gelukt. Probeer het zo opnieuw.',
    retryable:status>=500,
   }});
  }
 };
}
