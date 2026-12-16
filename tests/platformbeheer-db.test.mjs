// Platformbeheer (bouwplan stap 3, 26/11/2026): een coach met de vlag platformbeheerder beheert het hele platform en
// blijft coach van zijn eigen klanten. Draait alle migraties echt (tests/db/proefdb.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {maakDb,gebruiker,als} from './db/proefdb.mjs';

const db=await maakDb();
const FITTERS=(await db.query(`insert into public.zaken(naam,slug) values('Fitters Gym','fitters-gym') returning id`)).rows[0].id;
const max=await gebruiker(db,{voornaam:'Max',rol:'coach'});
const jan=await gebruiker(db,{voornaam:'Jan',coach:max});
const bert=await gebruiker(db,{voornaam:'Bert',rol:'coach',zaak:FITTERS,zaakbeheerder:true});
const piet=await gebruiker(db,{voornaam:'Piet',coach:bert});
await db.query('update public.profiles set platformbeheerder=true where id=$1',[max]);

test('een coach met klanten wordt platformbeheerder en blijft hun coach',async()=>{
 const r=(await db.query('select role,platformbeheerder from public.profiles where id=$1',[max])).rows[0];
 assert.deepEqual(r,{role:'coach',platformbeheerder:true});
 assert.equal((await db.query('select coach_id from public.profiles where id=$1',[jan])).rows[0].coach_id,max);
});

test('de platformbeheerder ziet alle zaken en alle klanten; de lijst toont de zaak',async()=>{
 const zichtbaar=(await als(db,max,'select id from public.profiles where role=$1',['client'])).rijen.map(r=>r.id).sort();
 assert.deepEqual(zichtbaar,[jan,piet].sort());
 const lijst=await als(db,max,`select public.admin_profiles('',null,0,50) l`);
 assert.equal(lijst.fout,undefined,lijst.fout);
 const piet_rij=lijst.rijen[0].l.items.find(r=>r.id===piet);
 assert.equal(piet_rij.zaak_naam,'Fitters Gym');
 assert.equal(lijst.rijen[0].l.items.find(r=>r.id===bert).zaakbeheerder,true);
 assert.deepEqual((await als(db,max,'select slug from public.zaken order by slug')).rijen.map(r=>r.slug),['fitters-gym','mdk']);
});

test('een zaakbeheerder is geen platformbeheerder',async()=>{
 const lijst=await als(db,bert,`select public.admin_profiles('',null,0,50) l`);
 assert.match(lijst.fout||'',/ADMIN_REQUIRED/);
});

test('niemand zet de vlag zelf: rechtstreekse wijzigingen aan profiles blijven dicht',async()=>{
 for(const wie of [bert,jan]){
  const uit=await als(db,wie,'update public.profiles set platformbeheerder=true, zaakbeheerder=true where id=$1 returning id',[wie]);
  assert.ok(uit.fout||uit.rijen.length===0,'geen wijziging');
 }
 assert.equal((await db.query('select platformbeheerder from public.profiles where id=$1',[bert])).rows[0].platformbeheerder,false);
});

test('een klant kan geen platformbeheerder zijn, en de laatste platformbeheerder blijft',async()=>{
 await db.query('update public.profiles set platformbeheerder=true where id=$1',[jan]);
 assert.equal((await db.query('select platformbeheerder from public.profiles where id=$1',[jan])).rows[0].platformbeheerder,false);
 await assert.rejects(db.query('update public.profiles set platformbeheerder=false where id=$1',[max]),/LAST_ADMIN/);
 await db.query('update public.profiles set platformbeheerder=true where id=$1',[bert]);
 await db.query('update public.profiles set platformbeheerder=false where id=$1',[bert]);
});
