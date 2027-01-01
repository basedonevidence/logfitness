import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gebruikTaal} from '../assets/ui/taal.js';
import {datumTekst,dagTekst,dagVanTijd,isDag,isGisteren} from '../assets/ui/datum.js';
import {SKOOL_ADRES,MAIL_ADRES,privacyAdres} from '../assets/ui/adressen.js';
import {DELEN,deelAdres,deelUit,deelNaam,coachRegel,overJouRegel,magZienRegel,meerRijen,leesHulp} from '../assets/features/client/meer-model.js';
import {AI_SCOPES,aiKeuze,aiToestemmingUit} from '../assets/features/client/consent-model.js';

// De pagina Meer (nr. 22 van de werklijst, 22/12/2026): zeven rijen, met drie onderwerpen als eigen deel.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const VANDAAG='2026-12-22';
const keuze=(sleutel,aan)=>({created_at:'2026-12-20T10:00:00Z',data:aiKeuze(sleutel,aan,'x')});

test('zes rijen in drie kaarten, in de volgorde van de schets, en Uitloggen als zevende eronder',()=>{
 const kaarten=meerRijen({vandaag:VANDAAG});
 assert.deepEqual(kaarten.map(kaart=>kaart.map(rij=>rij.naam)),[['Van je coach','Hulp'],['Over jou','Wat het MDK’tje mag zien'],['Account en gegevens','Privacy']]);
 assert.deepEqual(kaarten.flat().map(rij=>rij.adres),['/app/feedback.html','/app/meer.html?deel=hulp','/app/meer.html?deel=over-jou','/app/meer.html?deel=mdktje','/app/account.html','/privacy.html']);
 // Elke rij zegt meteen waar ze over gaat, ook voor de gegevens geladen zijn.
 assert.deepEqual(kaarten.flat().map(rij=>rij.regel),['Berichten en je volgende stap','Hoe werkt het, of iets werkt niet','Geslacht, geboortejaar, beroep','Kies zelf wat je deelt','Wachtwoord, downloaden, verwijderen','Wat we bewaren en hoe lang']);
 for(const {adres} of kaarten.flat())assert.ok(readFileSync(new URL(`..${adres.split('?')[0]}`,import.meta.url),'utf8').length>0,adres);
 const meer=lees('assets/features/client/more.js');
 assert.match(meer,/class="meer-uitloggen" id="signout"/);
 // Dagboek en Metingen staan er niet meer: die openen op het beginscherm en bij Progressie.
 assert.doesNotMatch(meer+lees('app/meer.html').replace(/<!--klant-schil:kop-->[\s\S]*?<!--\/klant-schil:kop-->/,''),/daglog\.html|metingen\.html/);
});

test('de onderregels volgen wat de klant heeft',()=>{
 assert.equal(coachRegel(null,VANDAAG),'Nog geen bericht');
 assert.equal(coachRegel({log_date:'2026-12-20'},VANDAAG),'Laatste bericht op 20 december');
 assert.equal(coachRegel({log_date:'2026-12-21'},VANDAAG),'Laatste bericht gisteren');
 assert.equal(coachRegel({log_date:'2026-12-22'},VANDAAG),'Laatste bericht vandaag');
 assert.equal(coachRegel({log_date:'2025-12-30'},VANDAAG),'Laatste bericht op 30 december 2025');
 assert.equal(overJouRegel({geslacht:'man',geboortejaar:1990,beroep:'bakker'}),'Man, 1990');
 assert.equal(overJouRegel({geslacht:null,geboortejaar:null,beroep:'bakker'}),'bakker');
 assert.equal(overJouRegel({geslacht:null,geboortejaar:null,beroep:null}),'Nog niets ingevuld');
 const zin=(...rijen)=>magZienRegel(aiToestemmingUit(rijen));
 assert.equal(zin(),'Nu niets');
 assert.equal(zin(keuze('ai_vraag',true)),'Enkel je logboek');
 assert.equal(zin(keuze('ai_maaltijd',true)),'Enkel je foto’s');
 assert.equal(zin(keuze('ai_vraag',true),keuze('ai_maaltijd',true)),'Je logboek en je foto’s');
 assert.equal(zin(keuze('ai_vraag',false),keuze('mdktje_bewaren',true)),'Nu niets','de kopie van gesprekken is geen inzage');
});

test('een deel heeft een eigen adres en een titel; een onbekend deel geeft de rijen',()=>{
 assert.deepEqual([...DELEN],['hulp','over-jou','mdktje']);
 for(const deel of DELEN)assert.equal(deelUit(new URL(deelAdres(deel),'https://x.test').search),deel);
 for(const zoek of ['','?deel=','?deel=iets','?x=hulp',null])assert.equal(deelUit(zoek),'');
 assert.deepEqual(['hulp','over-jou','mdktje',''].map(deelNaam),['Hulp','Over jou','Wat het MDK’tje mag zien','Meer']);
 const pagina=lees('app/meer.html');
 // De terugknop staat al in de pagina en is een gewone link; de titel wacht op de juiste naam.
 assert.match(pagina,/<header class="page-heading meer-kop"><a class="terug" id="meer-terug" href="\/app\/meer\.html" data-t hidden>Meer<\/a><h1 id="meer-titel" data-t>Meer<\/h1><\/header>/);
 assert.match(lees('assets/features/client/meer.css'),/\.meer-kop:where\(\[data-deel\] \*\)\{visibility:hidden\}/);
 assert.match(lees('assets/features/client/more.js'),/\ndocument\.documentElement\.removeAttribute\('data-deel'\);\n/);
});

test('Hulp leest de vragen in de taal van de klant, met het Nederlands als vangnet, en een mailadres dat klopt',()=>{
 const data={versie:1,mail:'hulp@example.test',vragen:[
  {nl:{v:'Hoe log ik in? ',a:'Vul je mail in.\n\nJe krijgt een code.'},en:{v:'How do I log in?',a:'Enter your email.\nYou get a code.'}},
  {nl:{v:'Enkel Nederlands',a:'Ja.'}},
  {nl:{v:'Geen antwoord',a:' '},en:{v:'',a:'x'}},{},null,
 ]};
 assert.deepEqual(leesHulp(data,'nl').vragen,[{vraag:'Hoe log ik in?',antwoord:['Vul je mail in.','Je krijgt een code.']},{vraag:'Enkel Nederlands',antwoord:['Ja.']}]);
 assert.deepEqual(leesHulp(data,'en').vragen.map(rij=>rij.vraag),['How do I log in?','Enkel Nederlands']);
 assert.equal(leesHulp(data,'nl').mail,'hulp@example.test');
 for(const mail of [undefined,'','geen adres','a@b','a@b.be?cc=x@y.be'])assert.equal(leesHulp({mail},'nl').mail,MAIL_ADRES,String(mail));
 for(const rommel of [null,undefined,[],{vragen:'x'}])assert.deepEqual(leesHulp(rommel,'nl'),{vragen:[],mail:MAIL_ADRES});
});

test('één adres voor de groep op Skool en één mailadres, overal gelijk',()=>{
 assert.equal(SKOOL_ADRES,'https://www.skool.com/meer-dan-krachttraining-6412/about');
 assert.ok(lees('app/login.html').includes(`href="${SKOOL_ADRES}" target="_blank" rel="noopener"`));
 for(const pad of ['assets/features/client/today.js','assets/features/client/more.js']){assert.match(lees(pad),/import \{SKOOL_ADRES(,privacyAdres)?\} from '\.\.\/\.\.\/ui\/adressen\.js';/,pad);assert.doesNotMatch(lees(pad),/skool\.com/,pad);}
 assert.ok(lees('privacy.html').includes(`mailto:${MAIL_ADRES}`));
});

test('het privacybeleid opent in de taal van de app, overal langs hetzelfde adres',async()=>{
 assert.equal(privacyAdres(),'/privacy.html');
 await inEngels(()=>{assert.equal(privacyAdres(),'/privacy-en.html');assert.equal(meerRijen({vandaag:VANDAAG}).flat().at(-1).adres,'/privacy-en.html');});
 for(const pad of ['assets/features/client/more.js','assets/features/client/meer-model.js','assets/features/client/vraag.js','assets/ui/ai-keuze-eens.js']){assert.match(lees(pad),/privacyAdres\(\)/,pad);assert.doesNotMatch(lees(pad),/privacy(-en)?\.html/,pad);}
 // Beide versies bestaan, gaan mee naar de live app en verwijzen naar elkaar.
 for(const [pad,andere] of [['privacy.html','/privacy-en.html'],['privacy-en.html','/privacy.html']]){assert.ok(lees(pad).includes(`href="${andere}"`),pad);assert.ok(lees('scripts/build.mjs').includes(`'${pad}'`),pad);}
});

test('onderaan het privacybeleid staat van wie de oefenvideo’s zijn, in beide talen',()=>{
 for(const [pad,kop,zin] of [['privacy.html','<h2>Leeftijd</h2>','Oefenvideo\'s: MDK Personal Coaching'],['privacy-en.html','<h2>Age</h2>','Exercise videos: MDK Personal Coaching']]){
  const html=lees(pad),plek=html.indexOf(zin);
  assert.ok(plek>html.indexOf(kop)&&plek<html.indexOf('class="terug"'),pad);assert.equal(html.split(zin).length,2,pad);
  // Alleen de bron. Onder welke licentie je de video's mag gebruiken, staat in de README.
  assert.doesNotMatch(html,/CC BY|creativecommons/i,pad);
 }
 // De zin klopt zolang elke video van MDK is. Een video van een ander heeft een eigen bronvermelding nodig.
 const videos=Object.keys(JSON.parse(lees('data/exercise-video/index.json')).videos);
 assert.ok(videos.length>=797);assert.deepEqual(videos.filter(naam=>!naam.startsWith('mdk-')),[]);
});

test('een datum zoals je ze zegt: vandaag, gisteren, 20 december, en het jaar als het een ander is',async()=>{
 assert.equal(dagTekst('2026-12-22',VANDAAG),'vandaag');assert.equal(dagTekst('2026-12-21',VANDAAG),'gisteren');
 assert.equal(dagTekst('2026-12-20',VANDAAG),'20 december');assert.equal(datumTekst('2026-12-22',VANDAAG),'22 december');
 assert.equal(datumTekst('2025-01-05',VANDAAG),'5 januari 2025');
 // Over de grens van een maand en een jaar.
 assert.equal(isGisteren('2026-12-31','2027-01-01'),true);assert.equal(isGisteren('2026-12-30','2027-01-01'),false);
 for(const rommel of ['','2026-13-40','gisteren',null,undefined]){assert.equal(isDag(rommel),false,String(rommel));assert.equal(datumTekst(rommel,VANDAAG),'');assert.equal(isGisteren(rommel,VANDAAG),false);}
 // De dag in België, niet die van UTC.
 assert.equal(dagVanTijd('2026-12-21T23:30:00Z'),'2026-12-22');assert.equal(dagVanTijd('x'),'');
 await inEngels(()=>{
  assert.equal(dagTekst('2026-12-21',VANDAAG),'yesterday');assert.equal(dagTekst('2026-12-20',VANDAAG),'20 December');
  assert.equal(coachRegel({log_date:'2026-12-20'},VANDAAG),'Latest message on 20 December');
  assert.deepEqual(meerRijen({vandaag:VANDAAG}).flat().map(rij=>rij.naam),['From your coach','Help','About you','What MDK’tje can see','Account and data','Privacy']);
 });
});

test('Over jou en de schakelaars zeggen eerlijk wat er met je gegevens gebeurt',()=>{
 const meer=lees('assets/features/client/more.js');
 // Wat bij de kopie van de gesprekken komt, staat er alleen als die schakelaar aan staat.
 assert.match(meer,/\$\{bewaard\?` \$\{t\('Wat je hier invult, staat ook bij je bewaarde gesprekken met het MDK’tje, samen met je gewicht en zonder je naam\.'\)\}`:''\}/);
 // Een schakelaar toont precies de tekst die als bewijs bewaard wordt.
 for(const scope of AI_SCOPES)assert.equal(aiKeuze(scope.key,true,'x').scope_text[scope.key],scope.title);
});
