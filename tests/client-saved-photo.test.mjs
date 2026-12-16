import test from 'node:test';
import assert from 'node:assert/strict';
import {describeMeal} from '../assets/features/client/photo-model.js';
import {formatDate} from '../assets/ui/shell.js';

test('whole-meal deletion text names every item, the kcal total and the day',()=>{
 const text=describeMeal({log_date:'2026-09-11',data:{items:[{name:'Rijst',kcal:195},{name:'Kip',kcal:190.4}]}},formatDate);
 assert.match(text,/“Rijst, Kip”/);
 assert.match(text,/385 kcal, 2 items/);
 assert.match(text,/11 sep 2026/);
});
test('missing names or kcal never become invented values',()=>{
 const text=describeMeal({log_date:'2026-09-11',data:{items:[{name:'',kcal:'x'}]}});
 assert.match(text,/“Maaltijd” \(0 kcal, 1 item\)/);
 assert.match(describeMeal({}),/“Maaltijd” \(0 kcal, 0 items\)/);
});
