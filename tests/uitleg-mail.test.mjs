// Uitlegmails (bouwplan stap 4, 26/11/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {bouwKlantUitleg,bouwCoachWelkom,verstuurMail,probeerMail,appUrl,STANDAARD_APP_URL,MAIL_MELDING} from '../lib/server/uitleg-mail.mjs';
import {createCoachClientHandler} from '../lib/server/coach-client-handler.mjs';
import {MailNietGeconfigureerd,MailOnzeker} from '../lib/server/report-mail.mjs';

const SMTP={MDK_SMTP_HOST:'smtp.test',MDK_SMTP_USER:'hello@x.test',MDK_SMTP_PASS:'geheim',MDK_MAIL_FROM:'MDK <hello@x.test>'};

test('klantmail: naam, coach, zaak, inloggen met code en de app op het beginscherm',()=>{
 const m=bouwKlantUitleg({voornaam:'Jan',coachNaam:'Lotte',zaakNaam:'Fitters Gym',env:{}});
 assert.equal(m.onderwerp,'Welkom bij Meer Dan Krachttraining');
 for(const stuk of ['Dag Jan,','Lotte van Fitters Gym is je coach','code','Zet op beginscherm','App installeren',`${STANDAARD_APP_URL}/app/login.html`])assert.ok(m.tekst.includes(stuk),`tekst mist: ${stuk}`);
 assert.match(m.html,/<img src="https:\/\/app\.example\.com\/assets\/icons\/logo-mdk\.png"/,'het logo is een afbeelding');
 assert.match(m.html,/#f9d441/,'klantmail in het geel van de klant-app');
 // Bij MDK zelf geen "van Meer Dan Krachttraining" achter de naam van de coach.
 assert.ok(bouwKlantUitleg({voornaam:'An',coachNaam:'Maxime',zaakNaam:'Meer Dan Krachttraining',env:{}}).tekst.includes('Welkom! Maxime is je coach.'));
});

test('coachmail: eerste keer met mailcode, wachtwoord en QR-code',()=>{
 const m=bouwCoachWelkom({voornaam:'Nina',zaakNaam:'Fitters Gym',door:'Max',env:{}});
 for(const stuk of ['Dag Nina,','bij Fitters Gym','Inloggen met mailcode','wachtwoord','QR-code','Google Authenticator',`${STANDAARD_APP_URL}/coach/login.html`,'Max'])assert.ok(m.tekst.includes(stuk),`tekst mist: ${stuk}`);
 assert.match(m.html,/#c8aa67/,'coachmail in het goud van de coachomgeving');
 assert.ok(bouwCoachWelkom({voornaam:'Fleur',zaakNaam:'Meer Dan Krachttraining',env:{}}).tekst.includes('Je bent toegevoegd als coach in de app van Meer Dan Krachttraining.'),'bij MDK de naam niet twee keer');
});

test('namen worden ontsnapt en zonder regelovergangen gebruikt',()=>{
 const m=bouwKlantUitleg({voornaam:'<script>x</script>\nBcc: iemand',coachNaam:'"Lotte"',zaakNaam:'A & B',env:{}});
 assert.ok(!m.html.includes('<script>'));
 assert.ok(m.html.includes('&lt;script&gt;'));
 assert.ok(m.html.includes('A &amp; B'));
 assert.ok(!m.tekst.split('\n')[0].includes('\n'));
 assert.equal(m.tekst.split('\n')[0],'Dag <script>x</script> Bcc: iemand,');
});

test('het adres van de app: MDK_APP_URL als het een https-adres is, anders het standaardadres',()=>{
 assert.equal(appUrl({MDK_APP_URL:'https://app.example.com/'}),'https://app.example.com');
 assert.equal(appUrl({MDK_APP_URL:'http://onveilig.test'}),STANDAARD_APP_URL);
 assert.equal(appUrl({MDK_APP_URL:'javascript:alert(1)'}),STANDAARD_APP_URL);
 assert.equal(appUrl({}),STANDAARD_APP_URL);
});

test('versturen: zonder instellingen niets, met instellingen naar de juiste ontvanger en antwoordadres',async()=>{
 await assert.rejects(verstuurMail({ontvanger:'a@b.test',onderwerp:'x',tekst:'x',html:'x'},{env:{}}),MailNietGeconfigureerd);
 const verstuurd=[];let gesloten=false;
 const uit=await verstuurMail({ontvanger:'jan@b.test',onderwerp:'Welkom',tekst:'t',html:'h',antwoordAan:'lotte@b.test'},{env:SMTP,maakTransport:async()=>({sendMail:async m=>{verstuurd.push(m);return {messageId:'id1',accepted:['jan@b.test']};},close:()=>{gesloten=true;}})});
 assert.equal(uit.messageId,'id1');
 assert.deepEqual([verstuurd[0].to,verstuurd[0].replyTo,verstuurd[0].from],['jan@b.test','lotte@b.test','MDK <hello@x.test>']);
 assert.ok(gesloten);
 await assert.rejects(verstuurMail({ontvanger:'a@b.test',onderwerp:'x',tekst:'x',html:'x'},{env:SMTP,maakTransport:async()=>({sendMail:async()=>{throw Object.assign(Error('x'),{code:'ETIMEDOUT'});}})}),MailOnzeker);
});

test('probeerMail vertaalt elke uitkomst naar één woord, en elk woord heeft een melding',async()=>{
 assert.equal(await probeerMail(async()=>{},{}),'verstuurd');
 assert.equal(await probeerMail(async()=>{throw new MailNietGeconfigureerd(['MDK_SMTP_HOST']);},{}),'niet_ingesteld');
 assert.equal(await probeerMail(async()=>{throw new MailOnzeker('x');},{}),'onzeker');
 assert.equal(await probeerMail(async()=>{throw Error('weigering');},{}),'mislukt');
 for(const woord of ['verstuurd','niet_ingesteld','onzeker','mislukt'])assert.equal(typeof MAIL_MELDING[woord],'string');
});

// De route "klant toevoegen" met een nagebootste databank.
const COACH='11111111-1111-4111-8111-111111111111',ANDER='22222222-2222-4222-8222-222222222222',KLANT='33333333-3333-4333-8333-333333333333',VREEMD='44444444-4444-4444-8444-444444444444',MDK='00000000-0000-4000-8000-000000000001';
function opzet(){
 const rijen=[{id:COACH,email:'lotte@x.test',voornaam:'Lotte',role:'coach',coach_id:null,zaak_id:MDK},{id:ANDER,email:'sam@x.test',voornaam:'Sam',role:'coach',coach_id:null,zaak_id:MDK},
  {id:KLANT,email:'jan@x.test',voornaam:'Jan',role:'client',coach_id:COACH,zaak_id:MDK},{id:VREEMD,email:'an@x.test',voornaam:'An',role:'client',coach_id:ANDER,zaak_id:MDK}];
 const zaken=[{id:MDK,naam:'Meer Dan Krachttraining'}];
 // De coach ziet alleen zichzelf en zijn eigen klanten (zoals de toegangsregels).
 const vraag=(tabel,zicht)=>{let f=[],w=null,enkel=false;const q={select:()=>q,eq:(k,v)=>{f.push(r=>r[k]===v);return q;},update:v=>{w=v;return q;},maybeSingle:()=>{enkel=true;return q;},single:()=>{enkel=true;return q;},
  then:(ok,nok)=>{let r=(tabel==='zaken'?zaken:rijen).filter(zicht).filter(x=>f.every(g=>g(x)));if(w)r.forEach(x=>Object.assign(x,w));return Promise.resolve({data:enkel?(r[0]||null):r,error:null}).then(ok,nok);}};return q;};
 const mails=[];
 const serverClient={from:t=>vraag(t,()=>true),auth:{admin:{mfa:{listFactors:async()=>({data:{factors:[]},error:null})},createUser:async({email,user_metadata})=>{const id='55555555-5555-4555-8555-555555555555';rijen.push({id,email,voornaam:user_metadata.voornaam,role:'client',coach_id:null,zaak_id:MDK});return {data:{user:{id}},error:null};}}}};
 const userClientForToken=async()=>({auth:{getUser:async()=>({data:{user:{id:COACH}},error:null})},from:t=>vraag(t,r=>r.id===COACH||r.coach_id===COACH)});
 let gedrag=async()=>{};
 const handler=createCoachClientHandler({serverClient,userClientForToken,wait:async()=>{},stuurMail:async b=>{mails.push(b);return gedrag(b);},env:{}});
 const roep=async body=>{const tekst=JSON.stringify(body);const req=Readable.from([Buffer.from(tekst)]);Object.assign(req,{method:'POST',url:'/api/v2/coach/client',headers:{authorization:'Bearer t','content-type':'application/json','content-length':String(tekst.length)}});
  let status,uit;const res={statusCode:0,setHeader:()=>{},end:b=>{uit=JSON.parse(b);status=res.statusCode;}};await handler(req,res);return {status,uit};};
 return {roep,mails,zetGedrag:g=>{gedrag=g;}};
}

test('klant toevoegen stuurt standaard de uitlegmail, met de coach als antwoordadres',async()=>{
 const {roep,mails}=opzet();
 const {status,uit}=await roep({email:'nieuw@x.test',voornaam:'Nieuw'});
 assert.equal(status,200);assert.equal(uit.data.mail,'verstuurd');
 assert.equal(mails[0].ontvanger,'nieuw@x.test');assert.equal(mails[0].antwoordAan,'lotte@x.test');
 assert.ok(mails[0].tekst.includes('Lotte is je coach'));
});

test('zonder vinkje geen mail; ontbrekende instellingen laten het toevoegen niet mislukken',async()=>{
 const een=opzet();
 assert.equal((await een.roep({email:'stil@x.test',voornaam:'Stil',uitlegmail:false})).uit.data.mail,'uit');
 assert.equal(een.mails.length,0);
 const twee=opzet();twee.zetGedrag(async()=>{throw new MailNietGeconfigureerd(['MDK_SMTP_HOST']);});
 const {status,uit}=await twee.roep({email:'later@x.test',voornaam:'Later'});
 assert.equal(status,200);assert.equal(uit.data.status,'aangemaakt');assert.equal(uit.data.mail,'niet_ingesteld');
});

test('opnieuw sturen: alleen naar een eigen klant',async()=>{
 const {roep,mails}=opzet();
 const goed=await roep({actie:'uitlegmail',klantId:KLANT});
 assert.equal(goed.status,200);assert.equal(goed.uit.data.mail,'verstuurd');assert.equal(mails.at(-1).ontvanger,'jan@x.test');
 assert.equal((await roep({actie:'uitlegmail',klantId:VREEMD})).status,404,'de klant van een andere coach');
 assert.equal((await roep({actie:'uitlegmail',klantId:COACH})).status,404,'geen klant');
 assert.equal((await roep({actie:'uitlegmail',klantId:'x'})).status,400);
 assert.equal(mails.length,1);
});
