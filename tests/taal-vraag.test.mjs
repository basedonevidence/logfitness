import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {Readable} from 'node:stream';
import {gebruikTaal,t,taal,locale} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-vraag.js';
import basis from '../assets/i18n/en.js';
import {controleerDeel,controleerVertalingen,sleutelsUitScript,lees} from './helpers/taal-sleutels.mjs';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {VASTE_ATTRIBUTEN} from '../assets/features/client/vaste-tekst.js';
import {antwoordInTaal} from '../assets/features/client/vraag-taal.js';
import {VRAAG_GRENZEN,WELKOM_ZINNEN,ANTWOORD_GEFILTERD,INGEKORT_NOTITIE,welkomBericht,restTekst,gesprekDatum,leesVraag,geldigGesprek,knipGesprek} from '../assets/features/client/vraag-model.js';
import {VOORSTEL_SLOT,VOORSTEL_ZONDER_TEKST,VOORSTEL_AFGEWEZEN,VOORSTEL_NIET_GELEZEN,VOORSTEL_GRENZEN,afgewezenZonderReden,voorstelDoelen,voorstelSchema,zoekOefening,voorstelRegel} from '../assets/features/client/mdktje-voorstel.js';
import {createVraagHandler,zinBijVoorstel} from '../lib/server/vraag-handler.mjs';
import {ACTIE_ZIN} from '../assets/features/client/mdktje-actie.js';
import {FOTO_TEKST} from '../assets/features/client/mdktje-foto.js';
import {SCHERM_VELDEN} from '../assets/features/client/mdktje-scherm.js';

// Taalkeuze Nederlands/Engels, fase 3 (19/11/2026): Jouw MDK’tje, de chat. De harde eis blijft: met Nederlands
// verandert er niets. Niet vertaald: wat de klant typte, de titel van een gesprek, wat het model antwoordt, de reden
// op een voorstel en de namen van schema's, workouts en oefeningen. Wat naar het model gaat (de notitie over een
// voorstel) blijft in elke taal Nederlands.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const C='assets/features/client/';
const SCRIPTS=[`${C}vraag.js`,`${C}vraag-taal.js`,`${C}mdktje-training.js`,`${C}mdktje-overname.js`];

// --- Alle redenen waarom een voorstel niet kan, zoals mdktje-voorstel.js ze echt schrijft --------------------------
const CATALOGUS=[
 {id:'ex_001',name_nl:'Bench Press (Barbell)',name_en:'Barbell Bench Press',spiergroep:'borst',equipment:'barbell + bench'},
 {id:'ex_002',name_nl:'Incline Bench Press (Dumbbell)',name_en:'Incline Dumbbell Press',spiergroep:'borst',equipment:'dumbbells'},
 {id:'ex_003',name_nl:'Incline Bench Press (Barbell)',name_en:'Incline Barbell Press',spiergroep:'borst',equipment:'barbell'},
 {id:'ex_004',name_nl:'Lat Pulldown',name_en:'Lat Pulldown',spiergroep:'rug',equipment:'kabel'},
 {id:'ex_c01',name_nl:'Lopen',name_en:'Running',cardio:true},
];
const oef=(id,naam,extra={})=>({exercise_id:id,exercise_name:naam,spiergroep:'',equipment:'',sets:3,reps_target:'8–12',weight_target_kg:null,notes:'',rest_seconds:null,rpe_target:null,...extra});
const schema=(extra={})=>({program_id:'p-eigen',program_name:'Upper Lower',description:'',status:'actief',source:'kompas',workouts:[
 {workout_id:'w1',workout_name:'Upper A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oef('ex_001','Bench Press (Barbell)',{weight_target_kg:60}),oef('ex_004','Lat Pulldown')]},
 {workout_id:'w2',workout_name:'Upper B',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oef('ex_004','Lat Pulldown')]}],...extra});
const RIJEN=[{id:12,data:schema()},{id:11,data:schema({program_id:'p-twee',program_name:'Upper Lower Plus'})},{id:5,data:{program_id:'p-coach',program_name:'Push Pull Legs',status:'actief',workouts:[{workout_id:'c1',workout_name:'Push',exercises:[oef('ex_001','Bench Press (Barbell)')]}]}}];
const DOELEN={target_kcal:2300,target_eiwit_g:160,target_kh_g:250,target_vet_g:70};
const w=[{oefening:'Bench Press (Barbell)',sets:4}];
// Vier zinnen noemen de coach. Met deze invulplaats als naam zijn ze letter voor letter de sleutel in het woordenboek.
const COACH={coach:'{coach}'};
function redenen(){
 const fout=uit=>{assert.equal(uit.ok,false,JSON.stringify(uit));return uit.fout;};
 const S=(args)=>fout(voorstelSchema({reden:'x',schema:'Upper Lower Plus',workout:'Upper A',wijzigingen:w,...args},RIJEN,CATALOGUS,COACH));
 return {
  vast:[
   fout(voorstelDoelen(null,DOELEN)),
   ...[['kcal'],['eiwit_g'],['koolhydraten_g'],['vet_g'],['vezels_g']].map(([veld])=>fout(voorstelDoelen({[veld]:-5,reden:'x'},DOELEN))),
   fout(voorstelDoelen({kcal:2300,reden:'x'},DOELEN)),
   fout(voorstelDoelen({kcal:900,reden:'x'},{target_kcal:1500},COACH)),
   fout(voorstelDoelen({kcal:1500,reden:'x'},DOELEN,COACH)),
   fout(voorstelDoelen({kcal:2200,eiwit_g:300,koolhydraten_g:400,vet_g:150,reden:'x'},DOELEN)),
   fout(zoekOefening(CATALOGUS,'  ')),
   S({wijzigingen:[]}),
   S({schema:'Full Body'}),
   S({schema:'Upper'}),
   S({schema:'Push Pull Legs',workout:'Push'}),
   S({workout:'Lower Z'}),
   S({workout:'Upper'}),
   S({wijzigingen:[{oefening:'Bench Press (Barbell)',vervang_door:'lopen'}]}),
   S({wijzigingen:[{oefening:'Bench Press (Barbell)',sets:25}]}),
   S({wijzigingen:[{oefening:'Bench Press (Barbell)',herhalingen:'<script>'}]}),
   S({wijzigingen:[{oefening:'Bench Press (Barbell)',gewicht_kg:900}]}),
   S({wijzigingen:[{oefening:'Bench Press (Barbell)',sets:3}]}),
  ],
  // Met een wisselend stuk: de naam die het model of de coach schreef.
  wisselend:[
   [fout(zoekOefening(CATALOGUS,'burpee')),'"burpee" is not in the exercise list.'],
   [fout(zoekOefening(CATALOGUS,'incline bench')),'"incline bench" matches several exercises, for example Incline Bench Press (Dumbbell), Incline Bench Press (Barbell). Say which one you mean.'],
   [S({wijzigingen:[{oefening:'Deadlift',sets:4}]}),'"Deadlift" is not in Upper A.'],
  ],
 };
}

// De vaste tekst van de pagina: van <main> tot het script van de pagina, plus de titel van het tabblad.
function vasteTekst(html){
 const begin=html.indexOf('<main '),eind=html.indexOf('<script type="module" src="/assets/features/client/vraag.js">',begin);
 assert.ok(begin>0&&eind>begin,'main en het script van de pagina zijn gevonden');
 const vast=html.slice(begin,eind),uit=new Set();
 for(const m of vast.matchAll(/>([^<]+)</g)){const tekst=m[1].trim();if(tekst)uit.add(tekst);}
 for(const m of vast.matchAll(new RegExp(`\\s(?:${VASTE_ATTRIBUTEN.join('|')})="([^"]*)"`,'g'))){const tekst=m[1].trim();if(tekst)uit.add(tekst);}
 const titel=html.match(/<title>([^<]*)<\/title>/);assert.ok(titel);uit.add(titel[1]);
 return [...uit];
}
// De meldingen van de chatroute die een klant in de app kan zien. Elke tekst staat letterlijk in haar bron.
const MELDINGEN={
 'assets/services/vraag.js':['Log opnieuw in.','Je vraag is niet verstuurd. Controleer je verbinding en probeer opnieuw.','Je vraag is niet beantwoord. Probeer het zo opnieuw.','Je gesprekken laden niet. Probeer het zo opnieuw.'],
 'lib/server/vraag-handler.mjs':['Jouw MDK’tje staat uit. Zet het aan om je vraag te stellen.','Log opnieuw in.','Je account heeft geen toegang.','Jouw MDK’tje is nog niet beschikbaar.','Jouw MDK’tje is even niet beschikbaar. Stel je vraag gerust aan je coach.','Het verzoek is niet geldig.','Dit gesprek is te lang geworden. Begin een nieuw gesprek.','Het is even druk. Probeer het over een minuut opnieuw.','Het is even druk. Probeer het zo opnieuw.','Je hebt het voorbije uur veel vragen gesteld. Probeer het straks opnieuw, of stel je vraag aan je coach.','Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder, of stel je vraag aan je coach.','Het antwoord laat te lang op zich wachten. Probeer het zo opnieuw.','Het antwoord kwam niet goed door. Probeer het zo opnieuw.','Er kwam geen antwoord terug. Probeer het zo opnieuw.','Je vraag is niet beantwoord. Probeer het zo opnieuw.',
  // Een foto doorsturen (24/11/2026).
  'Deze foto kan niet gelezen worden. Kies een andere foto.','Een foto bekijken kan nog niet. Beschrijf in woorden wat je wilt weten.','Je foto is niet bekeken. Probeer het zo opnieuw.','Je foto is niet bekeken. Probeer het opnieuw of beschrijf in woorden wat je wilt weten.','AI-herkenning van foto’s staat uit. Zet ze aan op de pagina Meer.'],
 'assets/features/client/foto-klein.js':['Deze foto kan niet gelezen worden. Kies een andere foto.'],
 'lib/server/vraag-route.mjs':['Jouw MDK’tje is nog niet beschikbaar.'],
 'assets/features/client/vraag-model.js':['Typ eerst je vraag.','Dit gesprek is te lang geworden. Begin een nieuw gesprek.','Het verzoek is niet geldig.'],
};
// Meldingen van de route die de app nooit uitlokt (een verkeerd adres, een verkeerde methode, een vreemd verzoek):
// alleen wie de route zelf aanspreekt, krijgt ze te zien. Ze staan niet in het woordenboek.
// De app stuurt als taal alleen 'en' of niets: de melding over een andere taal ziet ze dus nooit.
const NOOIT_IN_DE_APP=['Gebruik een JSON-verzoek.','Deze actie bestaat niet.','Het verzoek bevat onbekende velden.','Deze taal wordt niet ondersteund. Kies Nederlands of Engels.'];

function dynamischeSleutels(){
 const uit=[];
 // De vaste HTML: de titel met het botje, de twee knoppen naast de titel en de laadregel.
 const vast=vasteTekst(lees('app/vraag.html'));
 assert.deepEqual(vast.sort(),['Gesprekken','Jouw MDK’tje','Jouw MDK’tje | MDK','Laden…','Nieuw gesprek']);
 uit.push(...vast);
 // Het eerste bericht, de teller, de datum in de lijst en de meldingen bij een lege of te lange vraag.
 uit.push(...Object.values(WELKOM_ZINNEN),INGEKORT_NOTITIE,ANTWOORD_GEFILTERD);
 // De vaste zinnen bij een actie (voeding klaargezet, training gestart): de server en de snelle keuzes schrijven ze.
 uit.push(...Object.values(ACTIE_ZIN));
 // De vraag die er staat als de klant alleen een foto stuurt.
 uit.push(FOTO_TEKST);
 // De namen van de waarden op de kaart van een schermafbeelding (gewicht, stappen, slaap ...).
 uit.push(...Object.values(SCHERM_VELDEN).flatMap(velden=>Object.values(velden).map(veld=>veld.label)));
 const gevraagd=[],noteer=(tekst)=>{gevraagd.push(tekst);return tekst;};
 for(const n of [0,1,3])restTekst(n,{vertaal:noteer});
 const nu=Date.UTC(2026,10,19,15,0);
 for(const iso of ['2026-11-19T13:05:00Z','2026-11-18T10:00:00Z','2026-11-12T10:00:00Z'])gesprekDatum(iso,nu,{vertaal:noteer});
 assert.deepEqual(gevraagd,['Je vragen van vandaag zijn op. Morgen kan je weer verder.','Nog 1 vraag vandaag.','Nog {n} vragen vandaag.','vandaag {tijd}','gisteren']);
 uit.push(...gevraagd,leesVraag('  ').fout,leesVraag('a'.repeat(VRAAG_GRENZEN.vraagTekens+1)).fout);
 // Een voorstel: de namen van de doelen op de kaart, de vaste zinnen van de server en elke reden waarom het niet kan.
 const kaart=voorstelDoelen({kcal:2200,eiwit_g:170,koolhydraten_g:240,vet_g:62,vezels_g:30,reden:'x'},DOELEN);assert.equal(kaart.ok,true);
 assert.deepEqual(kaart.voorstel.regels.map(r=>r.label),['Energie','Eiwit','Koolhydraten','Vet','Vezels']);
 uit.push(...kaart.voorstel.regels.map(r=>r.label));
 uit.push(VOORSTEL_SLOT,VOORSTEL_ZONDER_TEKST,VOORSTEL_AFGEWEZEN,VOORSTEL_NIET_GELEZEN,afgewezenZonderReden(COACH.coach));
 uit.push(...redenen().vast);
 // De meldingen van de chatroute.
 for(const [pad,teksten] of Object.entries(MELDINGEN)){const bron=lees(pad);for(const tekst of teksten){assert.ok(bron.includes(`'${tekst}'`),`${pad} bevat niet meer: ${tekst}`);uit.push(tekst);}}
 return uit;
}

test('volledigheid: elke tekst van de chat staat in en-vraag.js, en dat woordenboek bevat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-vraag.js',woordenboek,scripts:SCRIPTS,dynamisch:dynamischeSleutels(),minimum:90});
 assert.equal(gebruikt.size,Object.keys(woordenboek).length);
 // De pagina zelf draagt geen data-t (tests/taal.test.mjs eist dat): vaste-tekst.js vertaalt haar vaste tekst.
 assert.doesNotMatch(lees('app/vraag.html'),/\sdata-t[\s>=-]/);
 // Wat de server ook laadt, blijft los van taal.js: de app geeft haar vertaalfunctie mee.
 for(const naam of ['vraag-model','mdktje-voorstel'])assert.doesNotMatch(lees(`${C}${naam}.js`),/taal\.js'/,naam);
 assert.equal(sleutelsUitScript(lees(`${C}vraag-model.js`)).length,0);
});

test('volledigheid van de server: elke melding die de route kan sturen staat in het woordenboek of komt in de app nooit voor, en elke reden van een voorstel is gedekt',()=>{
 // Elke letterlijke melding in fail(...) van de route.
 const route=lees('lib/server/vraag-handler.mjs');
 const meldingen=[...route.matchAll(/\bfail\(\d+,'([^']+)'/g)].map(m=>m[1]);
 assert.ok(meldingen.length>=15,`slechts ${meldingen.length} meldingen gevonden`);
 for(const tekst of meldingen)assert.ok(Object.hasOwn(woordenboek,tekst)||NOOIT_IN_DE_APP.includes(tekst),`niet vertaald: ${tekst}`);
 for(const tekst of NOOIT_IN_DE_APP){assert.ok(meldingen.includes(tekst),tekst);assert.equal(Object.hasOwn(woordenboek,tekst),false,tekst);}
 // De overige fail(...) dragen een variabele: de melding van een ongeldig gesprek (vraag-model.js) en "Gebruik POST.".
 assert.equal((route.match(/\bfail\(/g)||[]).length-meldingen.length,2,'een nieuwe melding met een variabele: zet haar in het woordenboek');
 assert.match(route,/fail\(400,gesprek\.fout\)/);assert.match(route,/fail\(405,`Gebruik \$\{methode\}\.`\)/);
 assert.match(route,/message:bekend\?error\.message:'Je vraag is niet beantwoord\. Probeer het zo opnieuw\.'/);
 for(const tekst of [...lees('assets/services/vraag.js').matchAll(/Error\((?:result\.error\?\.message\|\|)?'([^']+)'\)/g)].map(m=>m[1]))assert.ok(Object.hasOwn(woordenboek,tekst),tekst);
 for(const fout of [geldigGesprek([]).fout,geldigGesprek([{role:'system',content:'x'}]).fout,geldigGesprek(Array.from({length:VRAAG_GRENZEN.berichten+1},()=>({role:'user',content:'x'}))).fout,geldigGesprek([{role:'user',content:'x'.repeat(VRAAG_GRENZEN.vraagTekens+1)}]).fout])assert.ok(Object.hasOwn(woordenboek,fout),fout);
 // Elke reden in mdktje-voorstel.js: de vaste staan in het woordenboek, die met een wisselend stuk herkent
 // vraag-taal.js aan hun patroon. Komt er een reden bij, dan faalt deze telling tot de test en het woordenboek volgen.
 const voorstel=lees(`${C}mdktje-voorstel.js`),letterlijk=[...voorstel.matchAll(/\bfout\('([^']+)'\)/g)].map(m=>m[1]),sjabloon=[...voorstel.matchAll(/\bfout\(`([^`]+)`\)/g)].map(m=>m[1]);
 assert.equal(new Set(letterlijk).size,11);assert.equal(sjabloon.length,10);
 assert.equal((voorstel.match(/\bfout\(/g)||[]).length,letterlijk.length+sjabloon.length+1,'elke fout(...) is een letterlijke tekst of een sjabloon (plus de fout van het schema zelf)');
 const {vast,wisselend}=redenen();
 for(const tekst of new Set(letterlijk))assert.ok(vast.includes(tekst),`niet in de test: ${tekst}`);
 // Een sjabloon met alleen een grens of de naam van een doel is in de praktijk een vaste tekst.
 for(const s of sjabloon){
  const kop=s.split('${')[0];
  assert.ok([...vast,...wisselend.map(([nl])=>nl)].some(tekst=>kop?tekst.startsWith(kop):tekst.startsWith('"')||/: dat getal kan niet\.$/.test(tekst)),`niet in de test: ${s}`);
 }
 for(const tekst of vast)assert.ok(Object.hasOwn(woordenboek,tekst),`niet vertaald: ${tekst}`);
 // De grenzen staan als getal in de tekst: wijzigt een grens, dan faalt het woordenboek hier.
 assert.deepEqual([VOORSTEL_GRENZEN.kcalMin,VOORSTEL_GRENZEN.kcalMax,VOORSTEL_GRENZEN.kcalStap,VOORSTEL_GRENZEN.setsMax,VOORSTEL_GRENZEN.gewichtMax,VOORSTEL_GRENZEN.wijzigingen,VRAAG_GRENZEN.vraagTekens],[1200,6000,750,10,500,6,1200]);
});

test('het woordenboek: gewone tekst, zelfde plaatshouders en opmaak, Brits Engels, zelfde slotteken, en gelijk aan en.js waar een tekst in beide staat',()=>{
 controleerVertalingen('en-vraag.js',woordenboek);
 const bron=lees('assets/i18n/en-vraag.js');
 // Geen sleutel staat er twee keer (een object slikt dat stil in).
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>m[2].replace(/\\(['"\\])/g,'$1'));
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 assert.equal(new Set(sleutels).size,sleutels.length);
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(en,en.trim(),nl);
  assert.doesNotMatch(en,/\b(?:program|programs|recognize|recognizes|color|favorite|canceled|center|fiber)\b/i,en);
  // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
  assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nl),`slotteken: ${nl}`);
  // Geen verwijt en geen schaamte (regel van MDK), ook niet bij de limiet of een voorstel dat niet kan.
  assert.doesNotMatch(en,/\btoo many\b|\btoo much\b|\byou failed\b|\bwrong\b|\bbad\b|\bsorry\b|\bunfortunately\b|\bnot allowed\b|\blimit\b/i,en);
  assert.doesNotMatch(en,/don.?t die/i,en);
  if(Object.hasOwn(basis,nl))assert.equal(en,basis[nl],`"${nl}" staat ook in en.js, met een andere vertaling`);
 }
 // De naam: "Jouw MDK’tje" heet zoals in fase 1 "Your MDK’tje", en het figuurtje blijft overal het MDK’tje.
 assert.equal(woordenboek['Jouw MDK’tje'],'Your MDK’tje');assert.equal(basis['Jouw MDK’tje'],'Your MDK’tje');
 for(const [nl,en] of Object.entries(woordenboek))assert.equal(/MDK’tje/.test(en),/MDK’tje/.test(nl),nl);
 // De laadregel blijft in het Engels een laadtekst voor de vloeiende overgang (vloei.js).
 assert.equal(woordenboek['Laden…'],'Loading…');assert.equal(isLaadtekst({textContent:woordenboek['Laden…']}),true);
 // De zin bij een voorstel noemt de knop zoals hij in het Engels heet.
 assert.equal(woordenboek.Toepassen,'Apply');assert.match(woordenboek[VOORSTEL_SLOT],/ tap Apply /);assert.match(woordenboek[VOORSTEL_ZONDER_TEKST],/ tap Apply /);
});

test('het eerste bericht, de teller en de lijst van gesprekken: Nederlands exact zoals het was, Engels met de vertaalfunctie van de app',async()=>{
 const nu=Date.UTC(2026,10,19,15,0);
 // Met t() in het Nederlands komt er exact hetzelfde uit als zonder vertaalfunctie.
 for(const naam of ['Sofie','',null])for(const voorstellen of [true,false])assert.equal(welkomBericht(naam,{voorstellen,vertaal:t}),welkomBericht(naam,{voorstellen}));
 assert.equal(welkomBericht('Sofie',{vertaal:t}),'Hey Sofie, ik ben jouw MDK’tje. Stel me je vraag over voeding of training. Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij.');
 for(const n of [0,1,2,5,6,null])assert.equal(restTekst(n,{vertaal:t}),restTekst(n));
 assert.equal(restTekst(5,{vertaal:t}),'Nog 5 vragen vandaag.');
 for(const iso of ['2026-11-19T13:05:00Z','2026-11-18T10:00:00Z','2026-11-12T10:00:00Z','x'])assert.equal(gesprekDatum(iso,nu,{vertaal:t,locale:locale()}),gesprekDatum(iso,nu));
 assert.equal(antwoordInTaal(VOORSTEL_ZONDER_TEKST),VOORSTEL_ZONDER_TEKST);
 await inEngels(()=>{
  assert.equal(taal(),'en');
  assert.equal(welkomBericht('Sofie',{voorstellen:true,vertaal:t}),'Hey Sofie, I am your MDK’tje. Ask me your question about nutrition or training. Want to change your targets or your programme? Then I make a proposal and you decide.');
  // Een klant in begeleiding: geen woord over aanpassen, ook niet in het Engels.
  assert.equal(welkomBericht('Sofie',{voorstellen:false,vertaal:t}),'Hey Sofie, I am your MDK’tje. Ask me your question about nutrition or training.');
  assert.equal(welkomBericht('',{voorstellen:false,vertaal:t}),'Hey, I am your MDK’tje. Ask me your question about nutrition or training.');
  // De voornaam is van de klant en wordt niet vertaald, ook als ze een woord uit het woordenboek is.
  assert.match(welkomBericht('Terug',{vertaal:t}),/^Hey Terug, I am/);
  assert.equal(restTekst(5,{vertaal:t}),'5 questions left today.');assert.equal(restTekst(1,{vertaal:t}),'1 question left today.');
  assert.equal(restTekst(0,{vertaal:t}),'You have used your questions for today. You can continue tomorrow.');assert.equal(restTekst(6,{vertaal:t}),'');
  assert.equal(gesprekDatum('2026-11-19T13:05:00Z',nu,{vertaal:t,locale:locale()}),'today 14:05','het uur blijft dat van België');
  assert.equal(gesprekDatum('2026-11-18T10:00:00Z',nu,{vertaal:t,locale:locale()}),'yesterday');
  assert.equal(gesprekDatum('2026-11-12T10:00:00Z',nu,{vertaal:t,locale:locale()}),'12 November');
  assert.equal(t(leesVraag('').fout),'Type your question first.');
  assert.equal(t(leesVraag('a'.repeat(1201)).fout),'Your question is too long. Keep it under 1200 characters.');
  assert.equal(t(INGEKORT_NOTITIE),'(The answer was shortened. Feel free to ask more.)');
  // De meldingen van de route op hun exacte Nederlandse tekst; een onbekende melding blijft zoals ze binnenkomt.
  assert.equal(t('Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder, of stel je vraag aan je coach.'),'You have asked a lot of questions today. You can continue tomorrow, or ask your coach your question.');
  assert.equal(t('Het is even druk. Probeer het zo opnieuw.'),'It is busy right now. Please try again in a moment.');
  assert.equal(t('Een melding die niemand kent.'),'Een melding die niemand kent.');
 });
 assert.equal(restTekst(5,{vertaal:t}),'Nog 5 vragen vandaag.','terug in het Nederlands');
});

// --- De zinnen die de server zelf in een antwoord schrijft ---------------------------------------------------------
const USER={id:'11111111-2222-4333-8444-555555555555'};
const clients=()=>async()=>({
 auth:{getUser:async()=>({data:{user:USER},error:null})},
 rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:true},error:null},
 from:tabel=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:USER.id,role:'client'},error:null}),then:(ok,nok)=>Promise.resolve({data:tabel==='consents'?ALLE_AI_JA:[],error:null}).then(ok,nok)};return q;},
});
async function serverAntwoord(bericht,extra={}){
 const handler=createVraagHandler({metActies:false,userClientForToken:clients(),apiKey:'sk-test',metFeiten:true,leesFeiten:async()=>({vandaag:'2026-11-19',doelen:{kcal:2300}}),leesBasis:async()=>({doelen:DOELEN,programmas:RIJEN}),catalogus:CATALOGUS,now:()=>Date.UTC(2026,10,19,9),
  fetchImpl:async()=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:extra.finish||'tool_calls',message:bericht}]})}),...extra.handler});
 const req=Readable.from([Buffer.from(JSON.stringify({messages:[{role:'user',content:'Can you lower my calories?'}]}))]);
 Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
 const res={body:null,setHeader(){},writeHead(){},end(tekst){this.body=JSON.parse(tekst);}};
 await handler(req,res);assert.equal(res.body.ok,true,JSON.stringify(res.body));return res.body.data;
}
const hulp=(name,args)=>({id:'call_1',type:'function',function:{name,arguments:JSON.stringify(args)}});
const doel=(args)=>hulp('stel_voedingsdoelen_voor',args),plan=(args)=>hulp('stel_schema_aanpassing_voor',{schema:'Upper Lower Plus',workout:'Upper A',wijzigingen:w,reden:'x',...args});

test('de vaste zinnen van de server bij een voorstel: in het Nederlands onaangeroerd, in het Engels vertaald, en wat het model schreef blijft staan',async()=>{
 // Wat de server echt terugstuurt, in elk van zijn vormen.
 const zonderTekst=await serverAntwoord({role:'assistant',content:'',tool_calls:[doel({kcal:2150,reden:'  '})]});
 const metReden=await serverAntwoord({role:'assistant',content:null,tool_calls:[doel({kcal:2150,reden:'A small step down'})]});
 const vanModel=await serverAntwoord({role:'assistant',content:'I suggest 2150 kcal.',tool_calls:[doel({kcal:2150,reden:'x'})]});
 const afgewezen=await serverAntwoord({role:'assistant',content:'I will set you to 900 kcal.',tool_calls:[doel({kcal:900,reden:'x'})]});
 const half=await serverAntwoord({role:'assistant',content:'Two proposals.',tool_calls:[doel({kcal:2150,reden:'x'}),plan({schema:'Full Body'})]});
 const halfStil=await serverAntwoord({role:'assistant',content:'',tool_calls:[doel({kcal:2150,reden:'More protein helps'}),plan({wijzigingen:[{oefening:'Deadlift',sets:4}]})]});
 const nietGelezen=await serverAntwoord({role:'assistant',content:'',tool_calls:[doel({kcal:2150,reden:'x'})]},{handler:{leesBasis:async()=>{throw new Error('weg');}}});
 const gefilterd=await serverAntwoord({role:'assistant',content:''},{finish:'content_filter'});
 assert.equal(zonderTekst.antwoord,VOORSTEL_ZONDER_TEKST);assert.equal(zonderTekst.voorstellen.length,1);
 assert.equal(metReden.antwoord,`A small step down. ${VOORSTEL_SLOT}`);assert.equal(metReden.antwoord,zinBijVoorstel([{reden:'A small step down'}]));
 assert.equal(vanModel.antwoord,'I suggest 2150 kcal.');
 assert.equal(afgewezen.antwoord,`${VOORSTEL_AFGEWEZEN} Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Max.`);
 assert.equal(half.antwoord,'Two proposals.\n\n(Dat schema vind ik niet bij je actieve schema’s.)');
 assert.equal(halfStil.antwoord,`More protein helps. ${VOORSTEL_SLOT}\n\n("Deadlift" staat niet in Upper A.)`);
 assert.equal(nietGelezen.antwoord,`${VOORSTEL_AFGEWEZEN} ${VOORSTEL_NIET_GELEZEN}`);
 assert.equal(gefilterd.antwoord,ANTWOORD_GEFILTERD);
 const alle=[zonderTekst,metReden,vanModel,afgewezen,half,halfStil,nietGelezen,gefilterd].map(d=>d.antwoord);
 // Nederlands: exact wat de server stuurde.
 for(const tekst of alle)assert.equal(antwoordInTaal(tekst),tekst);
 const {vast,wisselend}=redenen();
 await inEngels(()=>{
  assert.equal(antwoordInTaal(zonderTekst.antwoord),'This is my proposal. Check it and tap Apply if it is right.');
  assert.equal(antwoordInTaal(metReden.antwoord),'A small step down. Check it and tap Apply if it is right.','de reden is van het model en blijft staan');
  assert.equal(antwoordInTaal(vanModel.antwoord),'I suggest 2150 kcal.','een antwoord van het model blijft zoals het is');
  assert.equal(antwoordInTaal(afgewezen.antwoord),'I cannot propose that here. I do not propose a target below 1200 or above 6000 kcal here. Discuss that with Max.');
  assert.equal(antwoordInTaal(half.antwoord),'Two proposals.\n\n(I cannot find that programme among your active programmes.)');
  assert.equal(antwoordInTaal(halfStil.antwoord),'More protein helps. Check it and tap Apply if it is right.\n\n("Deadlift" is not in Upper A.)');
  assert.equal(antwoordInTaal(nietGelezen.antwoord),'I cannot propose that here. I could not read your targets and programmes just now. Please try again in a moment.');
  assert.equal(antwoordInTaal(gefilterd.antwoord),'I cannot answer this question here. Feel free to ask your coach.');
  assert.equal(antwoordInTaal(`${VOORSTEL_AFGEWEZEN} ${afgewezenZonderReden()}`),'I cannot propose that here. Ask again or discuss it with Max.');
  // Elke reden waarom een voorstel niet kan: geen Nederlands meer, alleen de naam die het model of de coach schreef.
  for(const reden of vast){const en=antwoordInTaal(`${VOORSTEL_AFGEWEZEN} ${reden}`);assert.equal(en,`I cannot propose that here. ${woordenboek[reden]}`);}
  for(const [reden,en] of wisselend){
   assert.equal(antwoordInTaal(`${VOORSTEL_AFGEWEZEN} ${reden}`),`I cannot propose that here. ${en}`);
   assert.equal(antwoordInTaal(`Here you go.\n\n(${reden})`),`Here you go.\n\n(${en})`);
  }
  // Een reden die de app niet kent (uit de controle van het schema zelf) blijft staan; de vaste zin ervoor niet.
  assert.equal(antwoordInTaal(`${VOORSTEL_AFGEWEZEN} Workout 1 heeft geen oefeningen.`),'I cannot propose that here. Workout 1 heeft geen oefeningen.');
  // Wat het model schreef, wordt nooit vertaald: ook niet als het toevallig een woord uit het woordenboek is, een
  // zin tussen haakjes bevat of Nederlands is.
  for(const eigen of ['Terug','Gesprek','Eet twee uur vooraf een gewone maaltijd.','Yes.\n\n(That is fine.)','Dat is prima.\n\n(Drink genoeg water.)','',null])assert.equal(antwoordInTaal(eigen),String(eigen??''));
  assert.equal(antwoordInTaal('Probeer het zo.\n\n(Dit voorstel verandert niets aan je doelen.)'),'Probeer het zo.\n\n(This proposal changes nothing about your targets.)');
 });
 for(const tekst of alle)assert.equal(antwoordInTaal(tekst),tekst,'terug in het Nederlands');
});

test('wat naar het model gaat, blijft in elke taal hetzelfde: de notitie over een voorstel is geen tekst voor de klant',async()=>{
 const {voorstel}=voorstelDoelen({kcal:2150,reden:'x'},DOELEN);
 const gesprek=[{role:'assistant',content:'Hey'},{role:'user',content:'Lower my calories'},{role:'assistant',content:'This is my proposal.',voorstellen:[{...voorstel,stand:'toegepast'}]},{role:'user',content:'And now?'}];
 const nl={regel:voorstelRegel({...voorstel,stand:'open'}),naarServer:knipGesprek(gesprek)};
 assert.equal(nl.regel,'[Voorstel voedingsdoelen: energie 2300 → 2150 kcal; getoond, nog niet toegepast]');
 await inEngels(()=>{
  assert.equal(voorstelRegel({...voorstel,stand:'open'}),nl.regel);
  assert.deepEqual(knipGesprek(gesprek),nl.naarServer);
  // Het voorstel zelf (wat bewaard en toegepast wordt) draagt zijn Nederlandse namen; alleen de kaart toont ze vertaald.
  assert.deepEqual(voorstelDoelen({kcal:2150,reden:'x'},DOELEN).voorstel,voorstel);
  assert.equal(t(voorstel.regels[0].label),'Energy');
 });
});

test('de chatpagina: vertaald voor ze iets tekent, getallen en datums via taal.js, en niets van de klant, het model of de coach door t()',()=>{
 const pagina=lees(`${C}vraag.js`);
 assert.match(pagina,/await mountShell\(\{active:'vandaag'\}\);\nconst main=document\.querySelector\('main'\)[^\n]*\n(?:\/\/[^\n]*\n)+vertaalVasteTekst\(document,\[main\]\);\n/);
 assert.ok(pagina.indexOf('vertaalVasteTekst(document,[main]);')<pagina.indexOf('async function start()'));
 assert.match(lees('app/vraag.html'),/<html lang="nl">/);
 // Nergens nog een vaste Nederlandse locale.
 assert.doesNotMatch(pagina.replace(/\/\/[^\n]*/g,''),/nl-BE/);
 assert.match(pagina,/new Intl\.NumberFormat\(locale\(\),\{maximumFractionDigits:1\}\)\.format\(n\)/);
 assert.match(pagina,/gesprekDatum\(g\.updated_at,Date\.now\(\),\{vertaal:t,locale:locale\(\)\}\)/);
 assert.match(pagina,/restTekst\(rest,\{vertaal:t\}\)/);
 // De kaart: de vaste woorden door t(), de namen van schema, workout en oefening en de reden van het model niet.
 assert.match(pagina,/t\('Voorstel: \{schema\}, \{workout\}',\{schema:voorstel\.schema,workout:voorstel\.workout\}\)/);
 assert.match(pagina,/el\('span','vraag-voorstel-naam',t\(regel\.label\)\)/);
 assert.match(pagina,/el\('span','vraag-voorstel-naam',regel\.vervangen_door\?`\$\{regel\.oefening\} → \$\{regel\.vervangen_door\}`:regel\.oefening\)/);
 assert.match(pagina,/if\(voorstel\.reden\)kaart\.append\(el\('p','vraag-voorstel-reden',voorstel\.reden\)\);/);
 // Het gesprek: de tekst van een bericht en de titel van een gesprek gaan nooit door t().
 assert.match(pagina,/delen\.push\(el\('span','vraag-tekst',content\)\);/);
 assert.match(pagina,/open\.append\(el\('strong','',g\.titel\),/);
 assert.doesNotMatch(pagina,/\bt\(\s*(?:content|g\.titel|voorstel\.reden|regel\.oefening|voorstel\.schema|vraag\.tekst|antwoord)\s*[,)]/);
 // Het antwoord: alleen de vaste zinnen van de server krijgen hun vertaling, op het moment dat het binnenkomt.
 assert.match(pagina,/const tekst=antwoordInTaal\(antwoord\);\n  berichten\.push\(\{role:'assistant',content:afgekapt\?`\$\{tekst\}\\n\\n\$\{t\(INGEKORT_NOTITIE\)\}`:tekst,/);
 // De meldingen van de route en van de pagina zelf: door t(), op hun exacte Nederlandse tekst.
 assert.match(pagina,/berichten\.pop\(\);veld\.value=getypt;pasVeld\(\);toonFout\(t\(error\.message\)\);/);
 assert.match(pagina,/if\(!vraag\.ok\)\{toonFout\(t\(vraag\.fout\)\);veld\.focus\(\);return;\}/);
 assert.match(pagina,/melding\.textContent=t\(error\?\.message\)\|\|t\('Toepassen is niet gelukt\. Probeer opnieuw\.'\);/);
 // De naam van het figuurtje bij een antwoord blijft MDK’tje, in elke taal.
 assert.match(pagina,/wie\.append\(el\('span','','MDK’tje'\)\);/);
 // vraag-taal.js raakt de DOM niet aan en is dus in Node te testen.
 assert.doesNotMatch(lees(`${C}vraag-taal.js`),/document\.|window\./);
});
