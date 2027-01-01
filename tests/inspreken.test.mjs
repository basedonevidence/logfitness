// De knop Inspreken (28/12/2026): waar de browser het luisteren toelaat, wat het privacybeleid erover zegt, en het luisteren zelf.
// Tot nu stond de microfoon in de kopregels overal dicht. Chrome weigerde de knop dan meteen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {paginas} from '../scripts/sync-csp.mjs';
import {openSpreekblad,Microfoon} from './helpers/spreekblad.mjs';
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const BLAD='assets/features/client/meal-text-flow.js';
// Alle scripts van een pagina, ook wat ze pas op vraag laadt met import('...').
function scriptsVan(pagina){
 const gezien=new Set([pagina]);
 for(const pad of gezien)for(const [,doel] of lees(pad).matchAll(/\b(?:src=|from|import)\s*\(?\s*["']([./][^"'?]+\.m?js)(?:\?[^"']*)?["']/g)){
  const script=new URL(doel,`http://x/${pad}`).pathname.slice(1);
  if(!script.includes('/vendor/'))gezien.add(script);
 }
 return gezien;
}

test('de microfoon staat alleen open op de pagina\'s met de knop Inspreken, en elk adres krijgt die kop uit precies één regel',()=>{
 // Wat Vercel doet als twee regels dezelfde kop zetten, staat niet in zijn uitleg. Daarom mogen ze elkaar nooit overlappen.
 const regels=JSON.parse(lees('vercel.json')).headers.flatMap(({source,headers})=>headers.filter(h=>h.key==='Permissions-Policy').map(h=>({past:new RegExp(`^${source}$`),waarde:h.value})));
 const kop=pad=>regels.filter(r=>r.past.test(pad)).map(r=>r.waarde),beleid=microfoon=>[`camera=(self), microphone=(${microfoon}), geolocation=(), payment=(), usb=()`];
 const metKnop=paginas().filter(pad=>scriptsVan(pad).has(BLAD));
 assert.deepEqual(metKnop,['app/voeding.html','app/vraag.html']);
 for(const pad of paginas())assert.deepEqual(kop(`/${pad}`),beleid(metKnop.includes(pad)?'self':''),pad);
 for(const pad of ['/','/app/','/coach/','/beheer/','/sw.js','/manifest.json','/api/v2/vraag/chat',`/${BLAD}`,'/app/voeding','/app/voeding.html/','/app/voeding.html.js','/app/voedingxhtml','/coach/voeding.html','/x/app/vraag.html'])assert.deepEqual(kop(pad),beleid(''),pad);
});

test('de app neemt zelf geen geluid op: ze krijgt enkel de tekst van de browser',()=>{
 const scripts=readdirSync(new URL('../assets/',import.meta.url),{recursive:true}).filter(naam=>/\.m?js$/.test(naam)&&!naam.startsWith('vendor')).map(naam=>`assets/${naam}`);
 assert.deepEqual(scripts.filter(pad=>/SpeechRecognition/.test(lees(pad))),[BLAD]);
 for(const pad of scripts)assert.doesNotMatch(lees(pad),/getUserMedia|MediaRecorder/,pad);
});

test('het privacybeleid zegt wat er met je stem gebeurt, met de naam van de knop zoals hij in de app staat',()=>{
 const engels=/'Inspreken':'([^']+)'/.exec(lees('assets/i18n/en-voeding.js'))?.[1];
 assert.match(lees(BLAD),/t\('Inspreken'\)/);assert.ok(engels);
 assert.ok(lees('privacy.html').includes('<p><strong>Inspreken.</strong> Tik je op Inspreken om je eten te beschrijven, dan maakt je browser tekst van wat je zegt. Sommige browsers sturen je stem daarvoor naar een dienst op het internet. De app krijgt enkel de tekst.</p>'));
 assert.ok(lees('privacy-en.html').includes(`<p><strong>Dictating.</strong> If you tap ${engels} to describe your food, your browser turns what you say into text. Some browsers send your voice to a service on the internet to do that. The app only gets the text.</p>`));
});

test('wat de klant inspreekt, staat eerst in het veld: tot dan kan hij het niet laten verwerken en begint er geen tweede opname',()=>{
 const blad=openSpreekblad('een appel');
 blad.tik('mic');assert.deepEqual([blad.knop,blad.verwerken,Microfoon.aan],['Stop met opnemen',false,1]);
 blad.tik('mic');assert.deepEqual([blad.knop,blad.verwerken,Microfoon.aan],['Stop met opnemen (uit)',false,0],'gestopt, maar de laatste woorden zijn er nog niet');
 blad.mic.zegt('en een peer');blad.mic.eindig();
 assert.deepEqual([blad.veld,blad.knop,blad.verwerken],['een appel en een peer','Inspreken',true]);
 assert.equal(blad.cursor,blad.veld.length,'wie verder typt, typt achteraan');
});

test('laat de browser na het stoppen niets meer weten, dan komen de knoppen na drie seconden terug',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const blad=openSpreekblad('een appel');blad.tik('mic');blad.tik('mic');const eerste=blad.mic;
 t.mock.timers.tick(2999);assert.equal(blad.verwerken,false);
 t.mock.timers.tick(1);assert.deepEqual([blad.knop,blad.verwerken],['Inspreken',true]);
 eerste.zegt('en een peer');assert.equal(blad.veld,'een appel en een peer','komen de woorden toch nog, dan ziet de klant ze');
 blad.tik('mic');await null;assert.ok(eerste.klaar,'een tweede opname breekt de eerste af');assert.deepEqual([blad.knop,Microfoon.aan],['Stop met opnemen',1],'en het einde van de eerste raakt de tweede niet');
 // Kwam het einde wel, dan doet de klok van die keer niets meer: niet met een nieuwe opname, en niet met het veld waarin de klant intussen typt.
 blad.tik('mic');blad.mic.eindig();assert.equal(blad.melding,'','ook de fout van de eerste telt niet');
 blad.tik('mic');t.mock.timers.tick(9000);assert.deepEqual([blad.knop,Microfoon.aan],['Stop met opnemen',1]);
 blad.tik('mic');blad.mic.eindig();const veld=document.activeElement;t.mock.timers.tick(9000);assert.ok(veld===document.activeElement,'er wordt niets opnieuw getekend');
});

test('komen de laatste woorden pas na die drie seconden, dan tellen ze niet meer zodra het blad dicht is of de beschrijving naar de AI gaat',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const na=doe=>{const blad=openSpreekblad('een appel');blad.tik('mic');blad.tik('mic');t.mock.timers.tick(3000);doe(blad);blad.mic.zegt('en een peer');blad.flow.open();return blad.veld;};
 assert.equal(na(blad=>blad.flow.close()),'een appel');
 assert.equal(na(blad=>blad.tik('submit')),'een appel');
 assert.equal(na(blad=>blad.flow.verwerkTekst('twee eieren')),'twee eieren','ook als de chat het blad overneemt');
});

test('mislukt het inspreken, dan leest de klant dat; bij de volgende poging is die melding weg',()=>{
 const blad=openSpreekblad(),mislukt=['Inspreken lukte niet. Typ je beschrijving of gebruik het dicteerknopje van je toetsenbord.','Inspreken',true];
 blad.tik('mic');blad.mic.mislukt('no-speech');assert.deepEqual([blad.melding,blad.knop,blad.verwerken],mislukt);
 blad.tik('mic');assert.equal(blad.melding,'');
 blad.mic.zegt('een appel');blad.mic.eindig();assert.deepEqual([blad.veld,blad.melding],['een appel','']);
 Microfoon.stuk=true;blad.tik('mic');assert.deepEqual([blad.melding,blad.knop,blad.verwerken],mislukt,'ook als de browser meteen weigert');
});

test('typt de klant al terwijl het luisteren afloopt, dan blijft hij op zijn plaats in de tekst',()=>{
 const blad=openSpreekblad('een apel');blad.tik('mic');blad.cursor=6;blad.mic.mislukt('no-speech');
 assert.deepEqual([blad.knop,blad.cursor],['Inspreken',6]);
});

test('gaat het blad dicht, dan gaat de microfoon meteen uit en telt wat hij nog hoorde niet mee',async()=>{
 const blad=openSpreekblad('een appel');blad.tik('mic');blad.flow.close();
 assert.equal(Microfoon.aan,0);blad.mic.zegt('kom hier, hond');await null;
 blad.flow.open();assert.deepEqual([blad.veld,blad.knop,blad.verwerken,blad.melding],['een appel','Inspreken',true,'']);
 blad.tik('mic');blad.tik('mic');blad.flow.close();await null;
 blad.flow.open();assert.equal(blad.knop,'Inspreken','ook net na een tik op Stop met opnemen');
});

test('terwijl de AI de beschrijving verwerkt, kan de microfoon niet aan',()=>{
 const blad=openSpreekblad('een appel');blad.tik('submit');
 assert.equal(blad.knop,'Inspreken (uit)');assert.equal(blad.tik('mic'),false);
});

test('neemt een antwoord van de chat het blad over terwijl de klant inspreekt, dan gaat de microfoon uit',()=>{
 // De chat opent het blad vanzelf met wat de klant daar vroeg te loggen (vraag.js, openVoeding), ook als het al openstaat.
 const blad=openSpreekblad('een appel');blad.tik('mic');blad.flow.verwerkTekst('twee eieren');
 assert.equal(Microfoon.aan,0);blad.mic.zegt('en een peer');
 assert.deepEqual([blad.veld,blad.knop],['twee eieren','Inspreken (uit)']);
});
