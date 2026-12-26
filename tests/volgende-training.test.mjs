import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingKeuze,dagTekst,laatstZin,trainingZin,trainingOmvang} from '../assets/features/client/volgende-training.js';

const w=(id,naam)=>({workout_id:id,workout_name:naam}),programma={program_id:'p1',workouts:[w('a','Full Body A'),w('b','Full Body B'),w('c','Full Body C')]};
const log=(datum,workout_id,program_id='p1')=>({log_date:datum,data:{program_id,workout_id}});

test('de volgende is die na de laatst gelogde; bij de andere staat wanneer ze het laatst gedaan zijn',()=>{
 const logs=[log('2026-12-21','x','p2'),log('2026-12-19','b'),log('2026-12-17','a'),log('2026-12-12','c'),log('2026-12-10','b')];
 const {volgende,laatst,andere}=trainingKeuze(programma,logs);
 assert.equal(volgende.workout_id,'c');assert.equal(laatst,'2026-12-12');
 assert.deepEqual(andere.map(x=>[x.workout.workout_name,x.laatst]),[['Full Body A','2026-12-17'],['Full Body B','2026-12-19']],'in de volgorde van het schema');
 assert.equal(trainingKeuze(programma,[log('2026-12-19','c')]).volgende.workout_id,'a','na de laatste begint het opnieuw');
 assert.deepEqual(trainingKeuze(programma,[]).andere.map(x=>x.laatst),[null,null]);assert.equal(trainingKeuze(programma,null).volgende.workout_id,'a');
});
test('een leeg programma of een programma met één training',()=>{
 assert.deepEqual(trainingKeuze({program_id:'p1',workouts:[]},[]),{volgende:null,laatst:null,andere:[]});
 assert.deepEqual(trainingKeuze(null,[]),{volgende:null,laatst:null,andere:[]});
 assert.deepEqual(trainingKeuze({program_id:'p1',workouts:[w('a','A')]},[log('2026-12-19','a')]).andere,[]);
});
test('een dag in een zin: vandaag, gisteren, de datum voluit, en het jaar erbij als het een ander jaar was',()=>{
 assert.equal(dagTekst('2026-12-22','2026-12-22'),'vandaag');assert.equal(dagTekst('2026-12-21','2026-12-22'),'gisteren');
 assert.equal(dagTekst('2026-12-17','2026-12-22'),'17 december');assert.equal(dagTekst('2026-12-31','2027-01-01'),'gisteren');
 assert.equal(dagTekst('2025-12-17','2026-12-22'),'17 december 2025');assert.equal(dagTekst(null,'2026-12-22'),'');
});
test('de regel onder een training: waar ze over gaat en wanneer je ze het laatst deed',()=>{
 const heup={workout_focus:'heup en trekken'},nu='2026-12-22';
 assert.equal(laatstZin(heup,'2026-12-19',nu),'Heup en trekken, laatst op 19 december');
 assert.equal(laatstZin(heup,'2026-12-21',nu),'Heup en trekken, laatst gisteren');assert.equal(laatstZin(heup,nu,nu),'Heup en trekken, laatst vandaag');
 assert.equal(laatstZin(heup,null,nu),'Heup en trekken','nog nooit gedaan');
 assert.equal(laatstZin({},'2025-12-19',nu),'Laatst op 19 december 2025');assert.equal(laatstZin({},null,nu),'');
});
test('hoe lang en hoeveel oefeningen, in een gewone zin',()=>{
 const oefeningen=n=>Array.from({length:n},()=>({}));
 assert.equal(trainingZin({workout_focus:'Squat en drukken',duration_min:60}),'Squat en drukken, ongeveer 60 minuten');
 assert.equal(trainingZin({workout_focus:'Squat en drukken'}),'Squat en drukken');assert.equal(trainingZin({duration_min:'45'}),'Ongeveer 45 minuten');assert.equal(trainingZin({}),'');
 assert.equal(trainingOmvang({exercises:oefeningen(6),duration_min:60}),'6 oefeningen, ongeveer 60 minuten');
 assert.equal(trainingOmvang({exercises:oefeningen(1)}),'1 oefening');assert.equal(trainingOmvang(null),'0 oefeningen');
});
