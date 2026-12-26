import test from 'node:test';
import assert from 'node:assert/strict';
import {VOORKEUREN,geldigeVoorkeur,voorkeurenUit} from '../assets/features/client/voorkeuren-model.js';
import {DAGBOEK_VRAAG_IDS} from '../assets/services/dagboek-vragen.js';

test('voorkeuren: de taal en het lichaam met vaste waarden, en sinds 22/12/2026 drie eigen keuzes',()=>{
 assert.deepEqual(Object.keys(VOORKEUREN),['taal','lichaam','dagboek_vragen','gewicht_verborgen','porties_in_gram']);
 assert.equal(geldigeVoorkeur('taal','en'),true);
 assert.equal(geldigeVoorkeur('lichaam','vrouw'),true);
 assert.equal(geldigeVoorkeur('taal','fr'),false);
 assert.equal(geldigeVoorkeur('lichaam','anders'),false);
 assert.equal(geldigeVoorkeur('rol','coach'),false);
 assert.equal(geldigeVoorkeur('toString','x'),false);
});

// De drie sleutels van versie 1.1 (docs/api-app11.md): de app schrijft ze, de server leest ze mee.
test('eigen keuzes: een volledige lijst met vragen (leeg mag), en twee keer ja of nee',()=>{
 for(const lijst of [[],['stress','water'],['slaapScore','morningWood','rhr']])assert.equal(geldigeVoorkeur('dagboek_vragen',lijst),true,JSON.stringify(lijst));
 for(const fout of ['stress',null,{},['stress','stress'],['stress',1],['<b>'],['a'],Array.from({length:41},(_,i)=>`vraag${'x'.repeat(i%20)}${'y'.repeat(Math.floor(i/20))}`)])assert.equal(geldigeVoorkeur('dagboek_vragen',fout),false,JSON.stringify(fout));
 for(const naam of ['gewicht_verborgen','porties_in_gram']){
  assert.equal(geldigeVoorkeur(naam,true),true);assert.equal(geldigeVoorkeur(naam,false),true);
  for(const fout of ['true',1,0,null,undefined])assert.equal(geldigeVoorkeur(naam,fout),false,String(fout));
 }
 // Elke vraag die het Dagboek kent, past in de lijst.
 assert.equal(geldigeVoorkeur('dagboek_vragen',DAGBOEK_VRAAG_IDS),true);
});

test('voorkeuren uit de gebruikersgegevens: ongeldige of ontbrekende waarden worden null, de rest blijft buiten beeld',()=>{
 const leeg={taal:null,lichaam:null,dagboek_vragen:null,gewicht_verborgen:null,porties_in_gram:null};
 assert.deepEqual(voorkeurenUit({taal:'en',lichaam:'vrouw',rol:'admin'}),{...leeg,taal:'en',lichaam:'vrouw'});
 assert.deepEqual(voorkeurenUit({dagboek_vragen:[],gewicht_verborgen:false,porties_in_gram:true}),{...leeg,dagboek_vragen:[],gewicht_verborgen:false,porties_in_gram:true},'een lege lijst en nee zijn ook een keuze');
 assert.deepEqual(voorkeurenUit({taal:'de',lichaam:1,dagboek_vragen:'stress',gewicht_verborgen:'ja'}),leeg);
 assert.deepEqual(voorkeurenUit(null),leeg);
 assert.deepEqual(voorkeurenUit('tekst'),leeg);
});
