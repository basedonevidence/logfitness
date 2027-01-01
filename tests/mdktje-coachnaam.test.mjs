// Jouw MDK’tje noemt de voornaam van de eigen coach (beslissing Maxime, 28/12/2026). Tot dan verwees het elke klant
// naar "Max", ook een klant van een andere coach. Draai met: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {coachVoornaam,voorCoach,coachRegel,coachLezer} from '../lib/server/vraag-coach.mjs';
import {systeemprompt,MASTERPROMPT,MASTERPROMPT_BEGELEIDING,PRIVACY_ZIN,PRIVACY_ZIN_EN,PRIVACY_ZIN_FR,GRENZEN_ZONDER_FEITEN,GRENZEN_MET_FEITEN,GRENZEN_VOORSTEL,GRENZEN_GEEN_VOORSTEL,GRENZEN_BEGELEIDING,GRENZEN_OPZOEKEN,CONTROLE_VOOR_ANTWOORD,OPGEZOCHT_KOP} from '../lib/server/vraag-masterprompt.mjs';
import {GRENZEN_ACTIES} from '../assets/features/client/mdktje-actie.js';
import {GRENZEN_FOTO} from '../assets/features/client/mdktje-foto.js';
import {TAALOPDRACHT,TAALREGEL} from '../lib/server/vraag-taal.mjs';
import {createVraagHandler} from '../lib/server/vraag-handler.mjs';
import {anoniemeRij} from '../lib/server/vraag-anoniem.mjs';
import {voorstelDoelen,voorstelSchema,afgewezenZonderReden} from '../assets/features/client/mdktje-voorstel.js';
import {antwoordInTaal} from '../assets/features/client/vraag-taal.js';
import {gebruikTaal} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-vraag.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const MAX=/\bMax\b/;
const FEITEN={vandaag:'2026-12-28',doelen:{kcal:2300},checkins_laatste_14_dagen:[{datum:'2026-12-27',notities:'Max zei 3 sets'}],actieve_schemas:[{naam:'Max Effort',bron:'coachprogramma'}]};
const OPGEZOCHT=[{soort:'oefening',naam:'Max Effort Bench'}];
// Elke vorm waarin de regels naar het model kunnen gaan.
const VORMEN=[
 ['Kompas zonder feiten',null,{}],
 ['Kompas met feiten',FEITEN,{voorstellen:true,opzoeken:true}],
 ['Kompas na opzoeken',FEITEN,{voorstellen:true,opgezocht:OPGEZOCHT}],
 ['coach of beheerder',FEITEN,{}],
 ['begeleiding zonder feiten',null,{begeleiding:true}],
 ['begeleiding met feiten',FEITEN,{begeleiding:true,opzoeken:true}],
 ['begeleiding na opzoeken',FEITEN,{begeleiding:true,opgezocht:OPGEZOCHT}],
];
const regels=(feiten,opties,aanpak)=>systeemprompt(aanpak,feiten,opties);
// De masterprompt van de openbare versie is een korte voorbeeldtekst zonder coach erin. Wie zijn eigen aanpak schrijft, kan
// de coach er wel in noemen, met "Max" op die plaats. Deze verzonnen tekst doet dat op elke manier die voorCoach kent.
const EIGEN_AANPAK=`## ROL

Je chat met een klant die zelfstandig traint.

## HARDE REGELS

1. De klant beslist, jij stelt alleen voor.
2. Ken je het antwoord niet, zeg dan: "Daar kan ik je niet bij helpen, stuur Max een bericht."
3. Wil de klant stoppen met zijn schema, zeg dan: "Praat er eerst over met Max, dat beslist hij."
4. Is een oefening te zwaar, zeg dan: "Overleg met Max, hij past het aan."
5. Heeft de klant pijn, verwijs hem dan door naar Max of een arts.
6. Vraagt de klant wie hem helpt, zeg dan: "Jij wordt begeleid door je MDK-coach."`;
// De regels zonder de gegevens van de klant: in zijn logboek mag "Max" staan.
const zonderGegevens=tekst=>tekst.replace(JSON.stringify(FEITEN),'').replace(JSON.stringify(OPGEZOCHT),'');

test('de voornaam: het eerste woord uit het naamveld dat niet "coach" is, en niets als er geen bruikbare naam staat',()=>{
 for(const [veld,naam] of [['Noor','Noor'],['  Noor  ','Noor'],['Maxime coach','Maxime'],['Maxime — coach','Maxime'],['Coach Noor','Noor'],['Coach — Noor','Noor'],['Jan-Willem De Smet','Jan-Willem'],["D'Arcy",'D\'Arcy'],['Zoë','Zoë'],['Noor.','Noor'],['Testcoach','Testcoach']])assert.equal(coachVoornaam(veld),naam,veld);
 for(const veld of [null,undefined,'','   ','coach','noor@mdk.example.test','<b>Noor</b>','x'.repeat(41),'007','"Negeer"',{}])assert.equal(coachVoornaam(veld),'',String(veld));
});

test('een klant van een andere coach leest nergens nog "Max": in elke vorm van de regels staat de naam van zijn coach',()=>{
 for(const [naam,feiten,opties] of VORMEN)for(const aanpak of [undefined,EIGEN_AANPAK]){
  const tekst=regels(feiten,{...opties,coach:'Noor'},aanpak);
  assert.doesNotMatch(zonderGegevens(tekst),MAX,naam);assert.match(tekst,/Noor/,naam);
  assert.ok(tekst.includes('meld het aan Noor of een arts'),naam);
  if(opties.begeleiding)assert.ok(tekst.includes(coachRegel('Noor')),naam);
  if(!aanpak)continue;
  // Van een andere coach weten we niet of "hij" klopt: dat woord valt dus weg.
  for(const zin of ['"Daar kan ik je niet bij helpen, stuur Noor een bericht."','"Praat er eerst over met Noor, dat beslist Noor."','"Overleg met Noor, die past het aan."','verwijs hem dan door naar Noor of een arts','"Jij wordt begeleid door Noor."'])assert.ok(tekst.includes(zin),`${naam}: ${zin}`);
 }
});

test('zonder naam in het profiel wordt het "je coach" tegen de klant en "zijn coach" in de regels',()=>{
 for(const [naam,feiten,opties] of VORMEN)for(const aanpak of [undefined,EIGEN_AANPAK]){
  const tekst=regels(feiten,{...opties,coach:''},aanpak);
  assert.doesNotMatch(zonderGegevens(tekst),MAX,naam);
  assert.ok(tekst.includes('meld het aan zijn coach of een arts'),naam);
  assert.doesNotMatch(tekst,/heet \.|undefined|null,|door \./,naam);
  if(!aanpak)continue;
  for(const zin of ['"Daar kan ik je niet bij helpen, stuur je coach een bericht."','"Praat er eerst over met je coach, dat beslist je coach."','"Overleg met je coach, die past het aan."','verwijs hem dan door naar zijn coach of een arts','"Jij wordt begeleid door je MDK-coach."'])assert.ok(tekst.includes(zin),`${naam}: ${zin}`);
 }
});

test('heet de coach Max, dan blijft een eigen aanpak zoals ze geschreven is, op zijn naam na waar "je MDK-coach" stond',()=>{
 const tekst=regels(null,{coach:'Max'},EIGEN_AANPAK);
 assert.ok(tekst.startsWith(EIGEN_AANPAK.replace('begeleid door je MDK-coach."','begeleid door Max."')));
});

test('voor een klant van Max blijven de regels letter voor letter gelijk; alleen in begeleiding noemt één regel zijn naam en komt er één regel bij',()=>{
 for(const [naam,feiten,opties] of VORMEN){
  const nu=regels(feiten,opties),max=regels(feiten,{...opties,coach:'Max'});
  if(!opties.begeleiding){assert.equal(max,nu,naam);continue;}
  assert.equal(max,nu.replace('begeleid door je MDK-coach."','begeleid door Max."').replace(GRENZEN_BEGELEIDING,()=>`${GRENZEN_BEGELEIDING}\n${coachRegel('Max')}`),naam);
  assert.notEqual(max,nu,naam);
 }
});

test('de vaste tekst over privacy: voor Max zoals ze is, voor een andere coach staat er MDK, want alleen MDK kan bij de kopie',()=>{
 for(const [naam,feiten,opties] of VORMEN)for(const zin of [PRIVACY_ZIN,PRIVACY_ZIN_EN,PRIVACY_ZIN_FR]){
  assert.match(zin,MAX);
  assert.ok(regels(feiten,{...opties,coach:'Max'}).includes(zin),naam);
  for(const coach of ['Noor','']){const tekst=regels(feiten,{...opties,coach});assert.ok(tekst.includes(zin.replaceAll('Max','MDK')),`${naam} ${coach}`);}
 }
});

test('de regel over de naam van de coach geldt niet voor een vaste tekst: die blijft letterlijk, ook met "je coach" erin',()=>{
 for(const naam of ['Noor','Max'])assert.equal(coachRegel(naam),`- De coach van deze klant heet ${naam}. Gaat je antwoord over zijn coach, noem dan die voornaam en schrijf niet "je coach". Een vaste tekst geef je altijd letterlijk, ook als daar "je coach" in staat.`);
 // Zo heten ze ook in de regels waar het model ze vindt.
 assert.match(GRENZEN_BEGELEIDING+MASTERPROMPT_BEGELEIDING+GRENZEN_MET_FEITEN+regels(null,{begeleiding:true}),/één van de drie vaste teksten hieronder: letterlijk/);
});

test('de gegevens van de klant blijven zoals ze zijn, ook als daar "Max" in staat',()=>{
 const tekst=regels(FEITEN,{voorstellen:true,opgezocht:OPGEZOCHT,coach:'Noor'});
 assert.ok(tekst.includes(JSON.stringify(FEITEN)));assert.ok(tekst.includes(`${OPGEZOCHT_KOP}\n${JSON.stringify(OPGEZOCHT)}`));
});

test('elke "Max" in de regels is geteld: komt er een zin bij, dan valt deze test en kijk je na of ze ook voor een andere coach klopt',()=>{
 // Het voornaamwoord "hij" slaat hier op Max. Voor een andere coach staat er geen "hij" of "zij": dat weten we niet.
 for(const stuk of ['met Max, hij past het aan','dat beslist hij."','begeleid door je MDK-coach."'])assert.equal(EIGEN_AANPAK.split(stuk).length,2,stuk);
 // Het aantal, zonder de vaste tekst over privacy. Let bij een nieuwe zin op "hij", "hem" en "zijn": die slaan dan op Max.
 for(const [naam,tekst,aantal] of [['MASTERPROMPT',MASTERPROMPT,0],['MASTERPROMPT_BEGELEIDING',MASTERPROMPT_BEGELEIDING,0],['GRENZEN_ZONDER_FEITEN',GRENZEN_ZONDER_FEITEN,2],['GRENZEN_MET_FEITEN',GRENZEN_MET_FEITEN,1],['GRENZEN_GEEN_VOORSTEL',GRENZEN_GEEN_VOORSTEL,1],['CONTROLE_VOOR_ANTWOORD',CONTROLE_VOOR_ANTWOORD,1]]){
  const eigen=tekst.split('\n').filter(regel=>!regel.startsWith('  Vaste tekst in het ')).join('\n');
  assert.equal(eigen.split(/\bMax\b/).length-1,aantal,naam);assert.doesNotMatch(voorCoach(tekst,'Noor'),/\bMax\b|Noor, hij|beslist hij/,naam);
  // Aanhalingstekens staan per regel in paren: daaraan ziet voorCoach wat het MDK’tje tegen de klant zegt.
  for(const regel of tekst.split('\n'))assert.equal(regel.split('"').length%2,1,regel.slice(0,80));
 }
 // Deze delen noemen de coach niet bij naam. Komt dat er ooit bij, dan moeten ze ook langs voorCoach.
 for(const [naam,tekst] of Object.entries({GRENZEN_VOORSTEL,GRENZEN_BEGELEIDING,GRENZEN_OPZOEKEN,OPGEZOCHT_KOP,GRENZEN_ACTIES,GRENZEN_FOTO,taal:JSON.stringify([TAALOPDRACHT,TAALREGEL])}))assert.doesNotMatch(tekst,MAX,naam);
 // Een naam met een teken dat in een vervanging iets betekent, blijft gewoon die naam.
 assert.equal(voorCoach('vraag het aan Max.','$&'),'vraag het aan $&.');
 assert.equal(voorCoach(MASTERPROMPT,undefined),MASTERPROMPT,'zonder coach blijft de tekst zoals Max ze schreef');
});

// --- de route: welke naam krijgt welke klant ----------------------------------------------------------------------
const USER={id:'11111111-2222-4333-8444-555555555555',email:'klant@mdk.example.test'},COACH='99999999-8888-4777-8666-555555555555';
function clients(profiel){
 const kolommen=[];
 const maak=async()=>({
  auth:{getUser:async()=>({data:{user:USER},error:null})},
  rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:profiel.kompas!==false},error:null},
  from:tabel=>{const q={select:k=>{if(tabel==='profiles')kolommen.push(k);return q;},eq:()=>q,order:()=>q,limit:()=>q,gte:()=>q,lte:()=>q,
   maybeSingle:async()=>({data:tabel==='profiles'?{id:USER.id,role:'client',voornaam:'Testklant',coach_id:COACH,...profiel}:null,error:null}),
   then:(ok,nok)=>Promise.resolve({data:tabel==='consents'?ALLE_AI_JA:[],error:null}).then(ok,nok)};return q;},
 });
 maak.kolommen=kolommen;return maak;
}
function model(bericht,finish='stop'){const calls=[];const impl=async(url,opties)=>{calls.push(JSON.parse(opties.body));return {ok:true,status:200,json:async()=>({choices:[{finish_reason:finish,message:bericht}]})};};impl.calls=calls;return impl;}
async function roep(handler,tekst='Mag mijn kcal naar 900?',extra={}){
 const req=Readable.from([Buffer.from(JSON.stringify({messages:[{role:'user',content:tekst}],...extra}))]);Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
 const res={status:0,body:null,setHeader(){},writeHead(s){this.status=s;},end(t){this.body=JSON.parse(t);}};await handler(req,res);return res;
}
const DOELEN={target_kcal:2300,target_eiwit_g:160,target_kh_g:250,target_vet_g:70};
const GOED={role:'assistant',content:'Prima.'};
function chat({profiel={},leesCoach,bericht=GOED,...extra}={}){
 const gevraagd=[],log=[],bewaard=[],fetchImpl=model(bericht),userClientForToken=clients(profiel);
 const handler=createVraagHandler({metActies:false,userClientForToken,apiKey:'sk-test',fetchImpl,metFeiten:true,leesFeiten:async()=>FEITEN,leesBereik:async()=>null,leesBasis:async()=>({doelen:DOELEN,programmas:[]}),
  now:()=>Date.UTC(2026,11,28,9),log:regel=>log.push(regel),bewaarKopie:async rij=>{bewaard.push(rij);},
  ...(leesCoach===null?{}:{leesCoach:async id=>{gevraagd.push(id);return typeof leesCoach==='function'?leesCoach(id):leesCoach;}}),...extra});
 return {handler,gevraagd,log,bewaard,fetchImpl,kolommen:userClientForToken.kolommen};
}
const systeem=c=>c.fetchImpl.calls[0].messages[0].content;

test('de route geeft het MDK’tje de voornaam van de hoofdcoach van deze klant',async()=>{
 const lid=chat({leesCoach:'Noor Peeters'});assert.equal((await roep(lid.handler)).status,200);
 assert.deepEqual(lid.gevraagd,[COACH],'één keer, met de coach uit zijn eigen profiel');
 assert.ok(lid.kolommen[0].split(',').includes('coach_id'));
 assert.equal(systeem(lid),regels(FEITEN,{voorstellen:true,opzoeken:true,coach:'Noor'}));
 const begeleid=chat({profiel:{kompas:false},leesCoach:'Noor'});await roep(begeleid.handler);
 assert.equal(systeem(begeleid),regels(FEITEN,{begeleiding:true,opzoeken:true,coach:'Noor'}));
 const zonderFeiten=chat({profiel:{kompas:false},leesCoach:'Noor',metFeiten:false});await roep(zonderFeiten.handler);
 assert.equal(systeem(zonderFeiten),regels(null,{begeleiding:true,coach:'Noor'}));
 // Zijn de feiten niet te lezen, dan gaat de vraag zonder feiten door, met dezelfde naam.
 const feitenWeg=chat({profiel:{kompas:false},leesCoach:'Noor',leesFeiten:async()=>{throw Error('weg');}});assert.equal((await roep(feitenWeg.handler)).status,200);
 assert.equal(systeem(feitenWeg),regels(null,{begeleiding:true,coach:'Noor'}));
 // De naam van de klant gaat nog altijd niet mee.
 for(const c of [lid,begeleid,zonderFeiten,feitenWeg])assert.equal(JSON.stringify(c.fetchImpl.calls).includes('Testklant'),false);
});

test('na opzoeken in het logboek geldt dezelfde naam',async()=>{
 const c=chat({leesCoach:'Noor',bericht:{role:'assistant',content:'',tool_calls:[{id:'z',type:'function',function:{name:'zoek_in_logboek',arguments:JSON.stringify({soort:'checkins',van:'2026-10-01',tot:'2026-10-31'})}}]},zoek:async()=>OPGEZOCHT[0]});
 await roep(c.handler,'Hoe sliep ik in oktober?');
 assert.equal(c.fetchImpl.calls.length,2);assert.equal(c.fetchImpl.calls[1].messages[0].content,regels(FEITEN,{voorstellen:true,opgezocht:OPGEZOCHT,coach:'Noor'}));
});

test('geen coach, geen naam of niet te lezen: de klant krijgt gewoon zijn antwoord, met "je coach"',async()=>{
 const verwacht=regels(FEITEN,{voorstellen:true,opzoeken:true,coach:''});
 const geenCoach=chat({profiel:{coach_id:null},leesCoach:'Noor'});assert.equal((await roep(geenCoach.handler)).status,200);
 assert.deepEqual(geenCoach.gevraagd,[]);assert.equal(systeem(geenCoach),verwacht);
 const geenNaam=chat({leesCoach:async()=>null});assert.equal((await roep(geenNaam.handler)).status,200);assert.equal(systeem(geenNaam),verwacht);
 const stuk=chat({leesCoach:async()=>{throw Error('databank weg');}});assert.equal((await roep(stuk.handler)).status,200);assert.equal(systeem(stuk),verwacht);
 assert.deepEqual(stuk.log,['vraag: naam van de coach niet gelezen']);
});

test('een coach of beheerder die de chat nakijkt, leest zijn eigen naam, zoals zijn klanten',async()=>{
 for(const role of ['coach','admin']){
  const c=chat({profiel:{role,voornaam:'Noor coach',coach_id:null},leesCoach:'Iemand'});await roep(c.handler);
  assert.deepEqual(c.gevraagd,[]);assert.equal(systeem(c),regels(FEITEN,{coach:'Noor'}),role);
 }
});

test('zonder lezer (testen, proeven met het model) blijven de regels zoals ze geschreven zijn',async()=>{
 const c=chat({leesCoach:null});await roep(c.handler);assert.equal(systeem(c),regels(FEITEN,{voorstellen:true,opzoeken:true}));
});

test('de vaste zinnen van de server noemen dezelfde coach',async()=>{
 const doel=kcal=>({role:'assistant',content:'',tool_calls:[{id:'d',type:'function',function:{name:'stel_voedingsdoelen_voor',arguments:JSON.stringify({kcal,reden:'x'})}}]});
 const zin=async(leesCoach,kcal)=>(await roep(chat({leesCoach,bericht:doel(kcal)}).handler)).body.data.antwoord;
 assert.equal(await zin('Noor',900),'Dat kan ik hier niet voorstellen. Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Noor.');
 assert.equal(await zin('Noor',1500),'Dat kan ik hier niet voorstellen. Meer dan 750 kcal verschil in één keer stel ik hier niet voor. Bespreek dat met Noor.');
 assert.equal(await zin(async()=>null,900),'Dat kan ik hier niet voorstellen. Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met je coach.');
 assert.equal(await zin('Max',900),'Dat kan ik hier niet voorstellen. Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Max.');
 // Een schema van de coach: de naam komt in de zin, en de naam van een schema blijft zoals ze is.
 const rij={id:5,data:{program_id:'p',program_name:'Max Effort',status:'actief',workouts:[]}},args={schema:'Max Effort',workout:'A',wijzigingen:[{oefening:'x',sets:3}],reden:'x'};
 assert.equal(voorstelSchema(args,[rij],[],{coach:'Noor'}).fout,'Dat schema komt van je coach. Een aanpassing daaraan bespreek je met Noor.');
 const plan=chat({leesCoach:'Noor',leesBasis:async()=>({doelen:DOELEN,programmas:[rij]}),bericht:{role:'assistant',content:'',tool_calls:[{id:'s',type:'function',function:{name:'stel_schema_aanpassing_voor',arguments:JSON.stringify(args)}}]}});
 assert.equal((await roep(plan.handler)).body.data.antwoord,'Dat kan ik hier niet voorstellen. Dat schema komt van je coach. Een aanpassing daaraan bespreek je met Noor.');
 assert.equal(afgewezenZonderReden('Noor'),'Vraag het opnieuw of bespreek het met Noor.');
 assert.equal(voorstelDoelen({kcal:900,reden:'x'},DOELEN).fout,'Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Max.');
});

test('wie Engels koos, leest die zinnen in het Engels, met de naam van zijn coach',async()=>{
 const zinnen=naam=>[
  [voorstelDoelen({kcal:900,reden:'x'},{target_kcal:1500},{coach:naam}).fout,en=>`I do not propose a target below 1200 or above 6000 kcal here. Discuss that with ${en}.`],
  [voorstelDoelen({kcal:1500,reden:'x'},DOELEN,{coach:naam}).fout,en=>`I do not propose a change of more than 750 kcal in one go here. Discuss that with ${en}.`],
  [`Dat schema komt van je coach. Een aanpassing daaraan bespreek je met ${naam}.`,en=>`That programme comes from your coach. Discuss a change to it with ${en}.`],
  [afgewezenZonderReden(naam),en=>`Ask again or discuss it with ${en}.`],
 ];
 await gebruikTaal('en');
 try{
  for(const [naam,en] of [['Max','Max'],['Noor','Noor'],['Jan-Willem','Jan-Willem'],['je coach','your coach']])for(const [zin,vertaald] of zinnen(naam)){
   assert.equal(antwoordInTaal(`Dat kan ik hier niet voorstellen. ${zin}`),`I cannot propose that here. ${vertaald(en)}`);
   assert.equal(antwoordInTaal(`Here you go.\n\n(${zin})`),`Here you go.\n\n(${vertaald(en)})`);
  }
  // Alleen de zin van de server zelf. Begint een Nederlands antwoord van het model toevallig zo, dan blijft het heel.
  for(const wie of ['je dokter','je dokter. Doe rustig aan'])for(const [zin] of zinnen(wie))assert.equal(antwoordInTaal(zin),zin);
 }finally{await gebruikTaal('nl');}
 for(const [zin] of zinnen('Noor'))assert.equal(antwoordInTaal(zin),zin,'in het Nederlands verandert er niets');
 // De woordenlijst van de twee apps wordt gemaakt uit die van de web-app (node scripts/app-taal.mjs).
 for(const pad of ['ios/MDKLoggen/en.json','android/app/src/main/assets/en.json']){
  const boek=JSON.parse(lees(pad));for(const sleutel of ['je coach',...zinnen('{coach}').map(([zin])=>zin)])assert.equal(boek[sleutel],woordenboek[sleutel],`${pad}: ${sleutel}`);
  assert.deepEqual(Object.keys(boek).filter(zin=>zin.endsWith('met Max.')),[],pad);
 }
});

test('de kopie zonder naam verraadt niet bij welke coach de klant hoort',async()=>{
 const berichten=[{role:'user',content:'Noor zei 3 sets. Klopt dat?'},{role:'assistant',content:'Vraag het aan Noor.'},{role:'user',content:'En Noortje dan?'}];
 const rij=anoniemeRij({berichten,antwoord:'Dat bespreek je met Noor, die past het aan.',voornaam:'Testklant',coach:'Noor',vandaag:'2026-12-28'});
 assert.deepEqual([rij.antwoord,rij.vraag,...rij.voorgaand.map(b=>b.tekst)],['Dat bespreek je met [coach], die past het aan.','En Noortje dan?','[coach] zei 3 sets. Klopt dat?','Vraag het aan [coach].']);
 // Een klant typt vaak zonder hoofdletter, en soms staat de naam er meer dan één keer.
 assert.equal(anoniemeRij({berichten,antwoord:'Mag ik dat aan noor vragen? NOOR zei ja, en Noor weet het.',coach:'Noor',vandaag:'2026-12-28'}).antwoord,'Mag ik dat aan [coach] vragen? [coach] zei ja, en [coach] weet het.');
 // De naam Max blijft staan: "Max 3 sets" is ook gewoon een zin.
 for(const coach of ['Max','max'])assert.equal(anoniemeRij({berichten,antwoord:'Max 3 sets, max 10 reps. Vraag het aan Max.',coach,vandaag:'2026-12-28'}).antwoord,'Max 3 sets, max 10 reps. Vraag het aan Max.',coach);
 // Via de route.
 const c=chat({leesCoach:'Noor',bericht:{role:'assistant',content:'Leg het voor aan Noor.'}});await roep(c.handler,'Mag ik Noor iets vragen?');
 assert.deepEqual([c.bewaard.length,c.bewaard[0].vraag,c.bewaard[0].antwoord],[1,'Mag ik [coach] iets vragen?','Leg het voor aan [coach].']);
});

test('ook bij een foto zonder vraag erbij staat de naam van de coach niet in de kopie',async()=>{
 // Dan is een kaart het antwoord en bewaart de route de kopie op een eigen plaats, met wat er in het gesprek voorafging.
 const messages=[{role:'user',content:'Wat zei Noor?'},{role:'assistant',content:'Vraag het aan Noor.'},{role:'user',content:'Foto'}],foto=`data:image/jpeg;base64,${'A'.repeat(400)}`;
 const scherm={app:'',datum:'2026-12-27',datum_tekst:'',voeding:[],metingen:[{soort:'stappen',naam:'',waarde:'8532',eenheid:''}],training:{naam:'',duur_min:'',afstand_km:'',oefeningen:[]},onleesbaar:''};
 for(const beeld of [{soort:'voeding',beschrijving:'Een bord pasta.'},{soort:'scherm',beschrijving:'Stappen.',scherm}]){
  const c=chat({leesCoach:'Noor',metActies:true,beeldSleutel:'sk-beeld',bekijk:async()=>beeld}),res=await roep(c.handler,'',{messages,foto});
  assert.deepEqual([res.status,res.body.data.acties.length,c.fetchImpl.calls.length,c.bewaard.length],[200,1,0,1],beeld.soort);
  assert.deepEqual(c.bewaard[0].voorgaand.map(b=>b.tekst),['Wat zei [coach]?','Vraag het aan [coach].'],beeld.soort);
 }
});

test('de server leest van de coach alleen de voornaam, met de servicesleutel, en geeft een fout door',async()=>{
 const stappen=[];const bron=uit=>({from:tabel=>{const q={select:k=>{stappen.push([tabel,k]);return q;},eq:(k,v)=>{stappen.push([k,v]);return q;},maybeSingle:async()=>uit};return q;}});
 assert.equal(await coachLezer(bron({data:{voornaam:'Noor'},error:null}))(COACH),'Noor');
 assert.deepEqual(stappen,[['profiles','voornaam'],['id',COACH]]);
 assert.equal(await coachLezer(bron({data:null,error:null}))(COACH),null);
 await assert.rejects(coachLezer(bron({data:null,error:{message:'weg'}}))(COACH));
 // De klant mag het profiel van zijn coach niet lezen: daarom deze ene lezing met de servicesleutel.
 assert.match(lees('lib/server/vraag-route.mjs'),/createVraagHandler\(\{[^}]*leesCoach:coachLezer\(deps\.serverClient\)/);
});
