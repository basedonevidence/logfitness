import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

const map=new URL('../app/',import.meta.url);
const paginas=readdirSync(map).filter(naam=>naam.endsWith('.html')).sort();
const lees=naam=>readFileSync(new URL(naam,map),'utf8');

test('elke klantpagina met een schil draagt de klantstijl al in de HTML',()=>{
 assert.ok(paginas.length>=19);
 for(const naam of paginas){
  const body=lees(naam).match(/<body[^>]*>/g);
  assert.equal(body?.length,1,naam);
  // De offlinepagina heeft geen schil en geen gedeeld stijlblad.
  if(naam==='offline.html'){assert.equal(body[0],'<body>');continue;}
  assert.match(body[0],/class="[^"]*\bmdk-shell--client\b[^"]*"/,`${naam}: zonder deze klasse verschijnt de pagina eerst in de coach-stijl`);
  assert.doesNotMatch(body[0],/mdk-shell--coach/,naam);
 }
 // De coach-kant blijft zoals hij is: daar zet de schil de klasse zelf.
 for(const naam of readdirSync(new URL('../coach/',import.meta.url)).filter(n=>n.endsWith('.html')))assert.doesNotMatch(readFileSync(new URL(`../coach/${naam}`,import.meta.url),'utf8'),/mdk-shell--client/,`coach/${naam}`);
 // De titel heeft haar lettertype al voor de schil er staat; het inlogscherm houdt zijn eigen titel.
 assert.match(readFileSync(new URL('../assets/stijl.css',import.meta.url),'utf8'),/\n\.mdk-shell--client main:not\(\.inlog\) h1\{font-family:var\(--font-editorial\);/);
});

test('geen enkele klantpagina vraagt iets op buiten de eigen app',()=>{
 for(const naam of paginas){
  const html=lees(naam);
  assert.doesNotMatch(html,/fonts\.googleapis\.com|fonts\.gstatic\.com/,`${naam}: de klant-app gebruikt alleen eigen lettertypes`);
  for(const [,adres] of html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="(https?:\/\/[^"]+)"/g))assert.fail(`${naam}: laadt ${adres}`);
 }
});
