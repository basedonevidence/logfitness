import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuth,nieuwWachtwoordFout,WACHTWOORD_MIN,WACHTWOORD_MAX} from '../assets/services/auth-core.js';

// Wachtwoord als tweede weg naast de mailcode (24/11/2026): aanmelden met een wachtwoord en een eigen wachtwoord
// kiezen. De echte aanmelddienst komt aan bod in tests/browser/wachtwoord-login.spec.mjs; hier de regels zelf.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const gebruiker=meta=>({id:'u1',email:'klant@example.test',user_metadata:meta});
const metFout=fout=>createAuth({auth:{signInWithPassword:async()=>({data:{session:null},error:fout}),updateUser:async()=>({data:{user:null},error:fout})}});
const code=async werk=>{try{await werk();}catch(fout){return fout.code;}return 'geen fout';};

test('een nieuw wachtwoord telt 8 tot 72 tekens en wordt twee keer gelijk ingevuld',()=>{
 assert.equal(WACHTWOORD_MIN,8);assert.equal(WACHTWOORD_MAX,72);
 assert.equal(nieuwWachtwoordFout('1234567','1234567'),'TE_KORT');
 assert.equal(nieuwWachtwoordFout('',''),'TE_KORT');assert.equal(nieuwWachtwoordFout(undefined,undefined),'TE_KORT');
 assert.equal(nieuwWachtwoordFout('x'.repeat(73),'x'.repeat(73)),'TE_LANG');
 assert.equal(nieuwWachtwoordFout('12345678','12345679'),'NIET_GELIJK');
 assert.equal(nieuwWachtwoordFout('12345678',undefined),'NIET_GELIJK');
 assert.equal(nieuwWachtwoordFout('12345678','12345678'),null);
 assert.equal(nieuwWachtwoordFout('x'.repeat(72),'x'.repeat(72)),null);
 // Spaties horen bij het wachtwoord: er wordt niets afgeknipt.
 assert.equal(nieuwWachtwoordFout(' 1234567',' 1234567'),null);assert.equal(nieuwWachtwoordFout('12345678 ','12345678'),'NIET_GELIJK');
});

test('aanmelden met wachtwoord: adres genormaliseerd, wachtwoord ongewijzigd, en het merkteken van een tijdelijk wachtwoord komt mee',async()=>{
 let verzoek;
 const auth=meta=>createAuth({auth:{signInWithPassword:async args=>{verzoek=args;return {data:{session:{user:gebruiker(meta)}},error:null};}}});
 const uit=await auth({wachtwoord_tijdelijk:true}).logInMetWachtwoord('  Klant@Example.test ',' Geheim 1 ');
 assert.deepEqual(verzoek,{email:'klant@example.test',password:' Geheim 1 '});
 assert.equal(uit.ok,true);assert.equal(uit.tijdelijk,true);assert.equal(uit.user.id,'u1');
 assert.equal((await auth({}).logInMetWachtwoord('klant@example.test','geheim')).tijdelijk,false);
 assert.equal((await auth({wachtwoord_tijdelijk:'true'}).logInMetWachtwoord('klant@example.test','geheim')).tijdelijk,false,'alleen de echte waarde true telt');
 assert.equal((await auth(undefined).logInMetWachtwoord('klant@example.test','geheim')).tijdelijk,false);
});

test('aanmelden met wachtwoord: wat ontbreekt gaat niet naar de dienst, en elke fout krijgt een eigen code',async()=>{
 let aangeroepen=0;
 const auth=createAuth({auth:{signInWithPassword:async()=>{aangeroepen++;return {data:{session:null},error:null};}}});
 assert.equal(await code(()=>auth.logInMetWachtwoord('klant@example.test','')),'WACHTWOORD_LEEG');
 assert.equal(await code(()=>auth.logInMetWachtwoord('geen adres','geheim')),'VALIDATION');
 assert.equal(aangeroepen,0);
 assert.equal(await code(()=>auth.logInMetWachtwoord('klant@example.test','geheim')),'AUTH_UNCONFIRMED','zonder sessie is er niet ingelogd');
 // Een onbekend adres en een fout wachtwoord zijn voor de klant dezelfde melding.
 assert.equal(await code(()=>metFout({code:'invalid_credentials',status:400}).logInMetWachtwoord('klant@example.test','fout')),'INVALID_CREDENTIALS');
 assert.equal(await code(()=>metFout({status:400}).logInMetWachtwoord('klant@example.test','fout')),'INVALID_CREDENTIALS');
 assert.equal(await code(()=>metFout({status:429}).logInMetWachtwoord('klant@example.test','fout')),'RATE_LIMIT');
 assert.equal(await code(()=>metFout({code:'over_request_rate_limit'}).logInMetWachtwoord('klant@example.test','fout')),'RATE_LIMIT');
 assert.equal(await code(()=>metFout({status:500,code:'unexpected_failure'}).logInMetWachtwoord('klant@example.test','fout')),'LOGIN_FAILED');
 const stuk=createAuth({auth:{signInWithPassword:async()=>{throw Error('private secret');}}});
 await assert.rejects(()=>stuk.logInMetWachtwoord('klant@example.test','geheim'),fout=>fout.code==='NETWORK_ERROR'&&!fout.message.includes('private secret'));
 assert.equal(await code(()=>createAuth(null).logInMetWachtwoord('klant@example.test','geheim')),'CONFIG_REQUIRED');
});

test('een eigen wachtwoord kiezen: eerst de regels, dan het wachtwoord bewaren en het merkteken wissen',async()=>{
 let verzoeken=[];
 const auth=createAuth({auth:{updateUser:async args=>{verzoeken.push(args);return {data:{user:gebruiker({wachtwoord_tijdelijk:false})},error:null};}}});
 assert.equal(await code(()=>auth.kiesWachtwoord('kort','kort')),'TE_KORT');
 assert.equal(await code(()=>auth.kiesWachtwoord('x'.repeat(73),'x'.repeat(73))),'TE_LANG');
 assert.equal(await code(()=>auth.kiesWachtwoord('lang genoeg','lang genoeg!')),'NIET_GELIJK');
 assert.deepEqual(verzoeken,[],'een afgekeurd wachtwoord gaat niet naar de dienst');
 assert.deepEqual(await auth.kiesWachtwoord('lang genoeg','lang genoeg'),{ok:true});
 assert.deepEqual(verzoeken,[{password:'lang genoeg',data:{wachtwoord_tijdelijk:false,wachtwoord_gekozen:true}}]);
 assert.equal(await code(()=>metFout({code:'same_password'}).kiesWachtwoord('lang genoeg','lang genoeg')),'SAME_PASSWORD');
 assert.equal(await code(()=>metFout({code:'weak_password'}).kiesWachtwoord('lang genoeg','lang genoeg')),'WEAK_PASSWORD');
 assert.equal(await code(()=>metFout({code:'reauthentication_needed'}).kiesWachtwoord('lang genoeg','lang genoeg')),'REAUTH');
 assert.equal(await code(()=>metFout({status:500}).kiesWachtwoord('lang genoeg','lang genoeg')),'SAVE_FAILED');
 // Geen fout maar ook geen gebruiker terug: niet als bewaard beschouwen.
 assert.equal(await code(()=>createAuth({auth:{updateUser:async()=>({data:{user:null},error:null})}}).kiesWachtwoord('lang genoeg','lang genoeg')),'SAVE_FAILED');
});

test('het inlogscherm toont voor elke code dezelfde tekst als auth-core, en houdt de kiesstap vast',async()=>{
 const scherm=lees('assets/features/auth/login.js');
 const melding=async werk=>{try{await werk();}catch(fout){return [fout.code,fout.message];}throw Error('verwachtte een fout');};
 const gevallen=[
  await melding(()=>createAuth({auth:{}}).logInMetWachtwoord('klant@example.test','')),
  await melding(()=>metFout({code:'invalid_credentials'}).logInMetWachtwoord('klant@example.test','x')),
  await melding(()=>metFout({status:500}).logInMetWachtwoord('klant@example.test','x')),
  await melding(()=>createAuth({auth:{}}).kiesWachtwoord('kort','kort')),
  await melding(()=>createAuth({auth:{}}).kiesWachtwoord('x'.repeat(73),'x'.repeat(73))),
  await melding(()=>createAuth({auth:{}}).kiesWachtwoord('lang genoeg','anders')),
  await melding(()=>metFout({code:'same_password'}).kiesWachtwoord('lang genoeg','lang genoeg')),
  await melding(()=>metFout({code:'weak_password'}).kiesWachtwoord('lang genoeg','lang genoeg')),
  await melding(()=>metFout({code:'reauthentication_needed'}).kiesWachtwoord('lang genoeg','lang genoeg')),
  await melding(()=>metFout({status:500}).kiesWachtwoord('lang genoeg','lang genoeg')),
 ];
 assert.equal(new Set(gevallen.map(([c])=>c)).size,10,'tien verschillende codes');
 for(const [c,tekst] of gevallen)assert.ok(scherm.includes(`${c}: () => t('${tekst}'),`),`login.js mist de melding voor ${c}: ${tekst}`);
 // Wie een tijdelijk wachtwoord heeft, komt niet voorbij de kiesstap: op het inlogscherm niet, en in de app niet.
 assert.match(scherm,/const tijdelijk = session\.user\?\.user_metadata\?\.wachtwoord_tijdelijk === true;\n\s+if \(!coach && !wachtwoordGekozen && \(tijdelijk \|\| wilKiezen\(\)\)\) \{ toonKiesstap\(tijdelijk\); return; \}/);
 assert.match(lees('assets/supabase.js'),/if \(!coach && !admin && session\.user\?\.user_metadata\?\.wachtwoord_tijdelijk === true\) \{ location\.href = '\/app\/login\.html\?wachtwoord=kiezen'; return null; \}/);
 // De klantknoppen voor het wachtwoord horen alleen bij de klant; de coach-kant (26/11/2026) heeft een eigen blok met
 // wachtwoord, mailcode als reserve en de code uit een app.
 assert.match(scherm,/\n  if \(\$\('stap-wachtwoord'\)\) \{\n/);
 const coachScherm=lees('coach/login.html');
 assert.doesNotMatch(coachScherm,/id="stap-wachtwoord"/);
 for(const id of ['coach-wachtwoord','knop-coach-wachtwoord','knop-code','stap-kies-wachtwoord','stap-code-instellen','qr-code','stap-factor-code','app-code'])assert.match(coachScherm,new RegExp(`id="${id}"`),`coach/login.html mist ${id}`);
 assert.match(scherm,/\n  if \(coach && \$\('stap-factor-code'\)\) \{\n/);
 // Zonder code uit de app (aal1) komt een coach niet voorbij het inlogscherm.
 assert.match(lees('assets/supabase.js'),/if \(\(coach \|\| admin\) && session\.aal !== 'aal2'\) \{ location\.href = loginAdres\('\/coach\/login\.html', 'code'\); return null; \}/);
});
