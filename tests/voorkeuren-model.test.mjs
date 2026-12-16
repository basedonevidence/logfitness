import test from 'node:test';
import assert from 'node:assert/strict';
import {VOORKEUREN,geldigeVoorkeur,voorkeurenUit} from '../assets/features/client/voorkeuren-model.js';

test('voorkeuren: alleen de taal en het lichaam, met vaste waarden',()=>{
 assert.deepEqual(Object.keys(VOORKEUREN),['taal','lichaam']);
 assert.equal(geldigeVoorkeur('taal','en'),true);
 assert.equal(geldigeVoorkeur('lichaam','vrouw'),true);
 assert.equal(geldigeVoorkeur('taal','fr'),false);
 assert.equal(geldigeVoorkeur('lichaam','anders'),false);
 assert.equal(geldigeVoorkeur('rol','coach'),false);
 assert.equal(geldigeVoorkeur('toString','x'),false);
});

test('voorkeuren uit de gebruikersgegevens: ongeldige of ontbrekende waarden worden null, de rest blijft buiten beeld',()=>{
 assert.deepEqual(voorkeurenUit({taal:'en',lichaam:'vrouw',rol:'admin'}),{taal:'en',lichaam:'vrouw'});
 assert.deepEqual(voorkeurenUit({taal:'de',lichaam:1}),{taal:null,lichaam:null});
 assert.deepEqual(voorkeurenUit(null),{taal:null,lichaam:null});
 assert.deepEqual(voorkeurenUit('tekst'),{taal:null,lichaam:null});
});
