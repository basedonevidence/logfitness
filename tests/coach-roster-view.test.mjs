import test from 'node:test';
import assert from 'node:assert/strict';
import {miniChart,renderRosterCard,kompasBadge} from '../assets/features/coach/roster-view.js';
import {summarizeRosterClient} from '../assets/features/coach/roster-summary.js';
const client={id:'client-a',voornaam:'Alex',email:'alex@example.test'},today='2026-09-11';
const row=(date,data={})=>({log_date:date,data});

test('card mini chart plots real weight points and links to the client progress tab',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-09-05',{gewicht:'81,2'}),row('2026-09-11',{gewicht:80})],metrics:[row('2026-09-08',{gewicht_kg:80.6})]},{},today);
 const html=miniChart(entry);
 assert.match(html,/href="\/coach\/klant\.html\?id=client-a#progress"/);
 assert.equal(html.includes('data-mini-chart="weight"'),true);
 assert.equal((html.match(/<circle/g)||[]).length,3);
 assert.match(html,/80 kg · -1,2 kg/);
 assert.match(html,/Gewicht · 14 dagen/);
 assert.equal(html.includes('Metingen mogelijk onvolledig'),false);
 assert.equal(renderRosterCard(entry).includes(html),true);
});
test('a client without weight gets an honest empty chart, never a zero line',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-09-10',{energie:7})]},{},today);
 const html=miniChart(entry);
 assert.equal(html.includes('data-mini-chart="empty"'),true);
 assert.equal(html.includes('<circle'),false);
 assert.match(html,/Geen gewicht in deze 14 dagen/);
 assert.match(html,/nog geen gewicht gelogd/);
});
test('unavailable measurement sources are flagged on the mini chart',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-09-10',{gewicht:79})]},{metrics:'Permission denied'},today);
 assert.match(miniChart(entry),/Metingen mogelijk onvolledig/);
});
test('mini chart escapes client names in the accessible label',()=>{
 const entry=summarizeRosterClient({id:'x',voornaam:'<b>Eva</b>'},{daily:[]},{},today);
 assert.equal(miniChart(entry).includes('<b>Eva</b>'),false);
 assert.match(miniChart(entry),/&lt;b&gt;Eva/);
});

test('roster card shows the Kompas badge only for Kompas mode and distinguishes stopped access',()=>{
 const base=summarizeRosterClient(client,{daily:[]},{},today);
 assert.equal(kompasBadge({...base,kompas:null}),'');
 assert.equal(kompasBadge({...base,kompas:{mode:'begeleiding',enabled:false}}),'');
 assert.equal(kompasBadge({...base,kompas:{unavailable:true}}),'');
 assert.match(kompasBadge({...base,kompas:{mode:'kompas',enabled:true}}),/data-enabled="true"[^>]*>Kompas · toegang actief/);
 assert.match(kompasBadge({...base,kompas:{mode:'kompas',enabled:false}}),/toegang gestopt/);
 assert.match(renderRosterCard({...base,kompas:{mode:'kompas',enabled:true}}),/href="\/coach\/kompas\.html\?id=client-a"/);
});

test('de klantkaart draagt een halterknop die rechtstreeks naar het trainingsformulier gaat',()=>{
 const entry=summarizeRosterClient(client,{},{},today);
 const html=renderRosterCard(entry);
 assert.match(html,/class="roster-log-workout" href="\/coach\/klant\.html\?id=client-a&amp;log=workout#training"/);
 assert.match(html,/aria-label="Training loggen voor Alex"/);
 // Het pictogram is een halter en geen emoji (merkregel), en is verborgen voor schermlezers.
 assert.match(html,/<svg class="roster-icon"[^>]*aria-hidden="true"/);
 // De knop staat naast Overzicht en is dus niet enkel zichtbaar in de uitgeklapte kaart.
 assert.equal(/class="roster-log-workout[^"]*roster-expanded/.test(html),false);
 assert.equal(html.indexOf('roster-log-workout')>html.indexOf('Overzicht'),true);
 // Zonder voornaam blijft het label leesbaar.
 const zonderNaam=renderRosterCard(summarizeRosterClient({id:'client-b',email:'b@example.test'},{},{},today));
 assert.match(zonderNaam,/aria-label="Training loggen voor deze klant"/);
});

