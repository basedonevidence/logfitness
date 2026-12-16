import test from 'node:test';
import assert from 'node:assert/strict';
import {leesGetal,leesLijst,valideerVoeding,valideerOefening,voegCatalogusSamen} from '../assets/features/catalog-items.js';

test('leesGetal aanvaardt een komma en onderscheidt leeg van fout',()=>{
 assert.equal(leesGetal('2,5'),2.5);
 assert.equal(leesGetal(' 30 '),30);
 assert.equal(leesGetal(''),null);
 assert.ok(Number.isNaN(leesGetal('abc')));
});

test('leesLijst splitst op komma en gooit lege stukken weg',()=>{
 assert.deepEqual(leesLijst('boterham, snee wit,,  snee brood '),['boterham','snee wit','snee brood']);
 assert.deepEqual(leesLijst(null),[]);
});

test('valideerVoeding bouwt een item in de vorm van voedingsmiddelen.json',()=>{
 const {fouten,item}=valideerVoeding({naam:'Proteïnereep MDK',aliassen:'reep, eiwitreep',categorie:'TUSSENDOORTJES',portieGram:'45',eenheid:'g',kcal:'180',eiwit:'20,5',vet:'5',kh:'12',vezels:''});
 assert.deepEqual(fouten,[]);
 assert.equal(item.name,'Proteïnereep MDK');
 assert.deepEqual(item.aliases,['reep','eiwitreep']);
 assert.deepEqual(item.portie,{display:'45g',grams:45,unit:'g'});
 assert.deepEqual(item.macros,{kcal:180,eiwit:20.5,vet:5,kh:12,vezels:0});
 assert.deepEqual(item.micros,[]);
 assert.equal(item.subcategory,null);
});

test('valideerVoeding: per stuk krijgt een duidelijke weergave en vangt fouten',()=>{
 const ok=valideerVoeding({naam:'Ei (hardgekookt)',portieGram:'60',eenheid:'stuk',kcal:'90',eiwit:'7',vet:'6',kh:'0'});
 assert.equal(ok.item.portie.display,'1 stuk (60g)');
 const fout=valideerVoeding({naam:'',portieGram:'0',kcal:'x',eiwit:'1',vet:'1',kh:'1'});
 assert.equal(fout.item,null);
 assert.ok(fout.fouten.some(f=>f.includes('naam')));
 assert.ok(fout.fouten.some(f=>f.includes('portie')));
 assert.ok(fout.fouten.some(f=>f.includes('kcal')));
});

test('valideerVoeding weigert een naam die al bestaat, ongeacht hoofdletters',()=>{
 const bestaand=new Set(['wit brood (sneetje)']);
 const {fouten}=valideerVoeding({naam:'Wit Brood (sneetje)',portieGram:'30',kcal:'80',eiwit:'2.5',vet:'0.5',kh:'15'},bestaand);
 assert.ok(fouten.some(f=>f.includes('staat al in de lijst')));
});

test('valideerOefening bouwt een item in de vorm van exercises.json',()=>{
 const {fouten,item}=valideerOefening({naam:'Belt Squat',naamEn:'Belt Squat',spiergroep:'Quadriceps',secundair:'Glutes, hamstrings',materiaal:'belt squat machine',demoUrl:'https://example.com/belt-squat'});
 assert.deepEqual(fouten,[]);
 assert.equal(item.id,null);
 assert.equal(item.name_nl,'Belt Squat');
 assert.equal(item.spiergroep,'quadriceps');
 assert.deepEqual(item.secundair,['glutes','hamstrings']);
 assert.equal(item.demo_url,'https://example.com/belt-squat');
 assert.equal(item.wger_id,null);
 assert.equal(item.image_url,null);
});

test('valideerOefening eist naam en spiergroep en controleert de demolink',()=>{
 const fout=valideerOefening({naam:'',spiergroep:'',demoUrl:'www.zonder-protocol.be'});
 assert.equal(fout.item,null);
 assert.ok(fout.fouten.some(f=>f.includes('naam')));
 assert.ok(fout.fouten.some(f=>f.includes('spiergroep')));
 assert.ok(fout.fouten.some(f=>f.includes('webadres')));
 const dubbel=valideerOefening({naam:'Hack Squat Machine',spiergroep:'quadriceps'},new Set(['hack squat machine']));
 assert.ok(dubbel.fouten.some(f=>f.includes('staat al in de lijst')));
});

test('voegCatalogusSamen plakt databankrijen achter de vaste lijst en overleeft rommel',()=>{
 const vast=[{name:'Wit brood (sneetje)'}];
 const rijen=[{id:'a',data:{name:'Proteïnereep MDK'}},{id:'b',data:null},null];
 assert.deepEqual(voegCatalogusSamen(vast,rijen).map(i=>i.name),['Wit brood (sneetje)','Proteïnereep MDK']);
 assert.deepEqual(voegCatalogusSamen(vast,null).map(i=>i.name),['Wit brood (sneetje)']);
 assert.deepEqual(voegCatalogusSamen(null,rijen).map(i=>i.name),['Proteïnereep MDK']);
});
