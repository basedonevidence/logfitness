import {serverDependencies} from './runtime.mjs';
import {createVraagHandler,STANDAARD_MODEL,leesIdLijst} from './vraag-handler.mjs';
import {ANONIEM_TABEL} from './vraag-anoniem.mjs';
import {coachLezer} from './vraag-coach.mjs';
import {createCoachMdktjeHandler} from './coach-mdktje.mjs';
import {claudeFetch} from './claude-vertaling.mjs';
const claude=()=>claudeFetch({apiKey:process.env.ANTHROPIC_API_KEY,log:regel=>console.error(regel)});
// Eén handler per serverexemplaar. De telling per klant staat in de databank; alleen de grens voor alle klanten
// samen (per minuut) en het vangnet zonder databank leven zolang het exemplaar warm blijft.
// AI-dienst: Claude van Anthropic (sinds 26/11/2026), via claude-vertaling.mjs. Eén sleutel: ANTHROPIC_API_KEY.
// Zonder die sleutel werkt de statusvraag wel en zegt de app dat Jouw MDK’tje nog uit staat.
// MDK_VRAAG_FEITEN=aan stuurt de doelen en recente logs van de klant mee; standaard uit (zie vraag-handler.mjs).
// MDK_VRAAG_OPZOEKEN=uit: het model kan dan niet verder terugzoeken in het logboek dan de feiten reiken (vraag-opzoeken.mjs).
// Een foto die de klant doorstuurt, bekijkt Claude Sonnet 5.5 met dezelfde sleutel (vraag-foto.mjs).
// MDK_VRAAG_ZONDER_LIMIET: gebruikers-id's (komma's) zonder limiet per uur en per dag, voor een testaccount.
// De kopie zonder naam van elk gesprek (vraag-anoniem.mjs) schrijft de server met de servicesleutel: de klant heeft
// geen rechten op die tabel. MDK_VRAAG_KOPIE=uit zet de kopie uit.
// Met dezelfde sleutel leest de server de voornaam van de eigen coach van de klant (vraag-coach.mjs), en niets anders
// uit dat profiel.
// Het MDK’tje van de coach (coach-mdktje.mjs) hangt aan dezelfde route: de acties `coach` en `coach-overzicht`.
// Het leest alleen met de sessie van de coach en gebruikt de servicesleutel niet.
let handler,coachHandler;
const COACH_ACTIES=['coach','coach-overzicht'];
export async function vraagRoute(req,res){
 if(COACH_ACTIES.includes(new URL(req.url,'http://localhost').pathname.split('/').at(-1))){
  try{coachHandler??=createCoachMdktjeHandler({userClientForToken:serverDependencies().userClientForToken,apiKey:process.env.ANTHROPIC_API_KEY,model:STANDAARD_MODEL,fetchImpl:claude(),log:regel=>console.error(regel)});}
  catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{message:'Het MDK’tje is nog niet beschikbaar.'}}));return;}
  await coachHandler(req,res);return;
 }
 try{
  if(!handler){
   const deps=serverDependencies();
   const bewaarKopie=process.env.MDK_VRAAG_KOPIE==='uit'?null:async rij=>{const uit=await deps.serverClient.from(ANONIEM_TABEL).insert(rij);if(uit.error)throw Error('kopie niet bewaard');};
   handler=createVraagHandler({userClientForToken:deps.userClientForToken,leesCoach:coachLezer(deps.serverClient),bewaarKopie,apiKey:process.env.ANTHROPIC_API_KEY,beeldSleutel:process.env.ANTHROPIC_API_KEY,model:STANDAARD_MODEL,fetchImpl:claude(),metFeiten:process.env.MDK_VRAAG_FEITEN==='aan',metOpzoeken:process.env.MDK_VRAAG_OPZOEKEN!=='uit',zonderLimiet:leesIdLijst(process.env.MDK_VRAAG_ZONDER_LIMIET),log:regel=>console.error(regel)});
  }
 }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{message:'Jouw MDK’tje is nog niet beschikbaar.'}}));return;}
 await handler(req,res);
}
