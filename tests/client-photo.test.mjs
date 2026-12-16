import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_PHOTO_BYTES,validateMealPhoto,samePhotoFile,mealPhotoPayload} from '../assets/features/client/photo-model.js';
const file={name:'meal.jpg',type:'image/jpeg',size:2000,lastModified:100};
const form={datum:'2026-09-09',maaltijd:'lunch',name:'Eigen maaltijd',grams:'200',kcal:'150',eiwit:'12,5',vet:'4',kh:'16',vezels:'0'};
const asset={id:'asset',path:'owner/private-meal.jpg'};
test('mealphoto rejects HEIC, unsupported types, empty and oversized files',()=>{
 assert.deepEqual(validateMealPhoto(file),file);
 assert.throws(()=>validateMealPhoto({...file,type:'image/heic'}),/HEIC/);
 assert.throws(()=>validateMealPhoto({...file,type:'image/svg+xml'}),/JPEG/);
 assert.throws(()=>validateMealPhoto({...file,size:0}),/leeg/);
 assert.throws(()=>validateMealPhoto({...file,size:MAX_PHOTO_BYTES+1}),/10 MiB/);
});
test('retry file identity includes modified timestamp and content size',()=>{
 assert.equal(samePhotoFile(file,{...file}),true);
 assert.equal(samePhotoFile(file,{...file,size:2001}),false);
 assert.equal(samePhotoFile(file,{...file,lastModified:101}),false);
});
test('manual photo nutrition never silently converts unknown to zero',()=>{
 const data=mealPhotoPayload(form,asset);assert.equal(data.items[0].eiwit,12.5);assert.equal(data.items[0].vezels,0);
 assert.equal(data.asset_id,'asset');assert.equal(data.photoPath,asset.path);assert.equal('photoUrl' in data,false);
 for(const key of ['grams','kcal','eiwit','vet','kh','vezels'])assert.throws(()=>mealPhotoPayload({...form,[key]:''},asset),/Vul/);
 assert.throws(()=>mealPhotoPayload({...form,grams:'0'},asset),/positief/);
 assert.throws(()=>mealPhotoPayload({...form,kcal:'-1'},asset),/niet-negatief/);
});
test('mealphoto cannot invent a date, asset or meal type',()=>{
 assert.throws(()=>mealPhotoPayload({...form,datum:'2026-02-30'},asset),/datum/);
 assert.throws(()=>mealPhotoPayload({...form,maaltijd:'unknown'},asset),/maaltijdtype/);
 assert.throws(()=>mealPhotoPayload(form,null),/foto/);
});

test('a corrected photo gets a fresh upload identity without discarding typed meal values',async()=>{
 const {resetUnconfirmedPhoto}=await import('../assets/features/client/photo-model.js');
 const old={version:1,userId:'client-a',requestId:'old-upload',asset:null,payload:null,mealId:null,attached:false,fileMeta:file,form:{...form}};
 const next=resetUnconfirmedPhoto(old,'new-upload');
 assert.equal(next.requestId,'new-upload');assert.equal(next.userId,'client-a');assert.equal(next.fileMeta,null);
 assert.deepEqual(next.form,form);assert.notEqual(next.form,old.form);assert.equal(old.fileMeta,file);
 for(const field of ['asset','payload','mealId','attached'])assert.throws(()=>resetUnconfirmedPhoto({...old,[field]:true},'new-upload'),/Herstel/);
 assert.throws(()=>resetUnconfirmedPhoto(old,'old-upload'),/nieuwe uploadcode/);
});
test('private preview reader rejects non-images and enforces 10MiB even without a content-length header',async()=>{
 const {readPhotoPreview}=await import('../assets/features/client/photo-model.js');
 const valid=await readPhotoPreview(new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}}));
 assert.equal(valid.type,'image/png');assert.equal(valid.size,3);
 await assert.rejects(()=>readPhotoPreview(new Response('wrong',{headers:{'Content-Type':'text/html'}})),/fotoformaat/);
 await assert.rejects(()=>readPhotoPreview(new Response(new Uint8Array(MAX_PHOTO_BYTES+1),{headers:{'Content-Type':'image/png'}})),/10 MiB/);
 await assert.rejects(()=>readPhotoPreview(new Response('',{headers:{'Content-Type':'image/jpeg'}})),/leeg/);
});

test('saved photo query validates calendar date and exact item index',async()=>{
 const {parseSavedPhotoQuery}=await import('../assets/features/client/photo-model.js');
 assert.deepEqual(parseSavedPhotoQuery(new URLSearchParams('log=42&date=2026-09-09&item=1')),{logId:'42',date:'2026-09-09',itemIndex:1});
 for(const query of ['log=42&date=2026-02-30','log=42&date=2026-09-09&item=-1','log=42&date=2026-09-09&item=1.5','date=2026-09-09'])assert.throws(()=>parseSavedPhotoQuery(new URLSearchParams(query)),/fotolink/);
});
test('saved photo resolves the exact owned log/item; foreign and unknown records fail closed',async()=>{
 const {resolveSavedMealPhoto}=await import('../assets/features/client/photo-model.js');
 const row={id:42,user_id:'client-a',log_date:'2026-09-09',data:{asset_id:'00000000-0000-4000-8000-000000000001',items:[{name:'First'},{name:'Second'}]}};
 const query={logId:'42',date:'2026-09-09',itemIndex:1};
 assert.equal(resolveSavedMealPhoto([row],query,'client-a').item.name,'Second');
 assert.throws(()=>resolveSavedMealPhoto([row],query,'client-b'),/niet beschikbaar/);
 assert.throws(()=>resolveSavedMealPhoto([row],{...query,logId:'43'},'client-a'),/niet beschikbaar/);
 assert.throws(()=>resolveSavedMealPhoto([row],{...query,itemIndex:2},'client-a'),/niet beschikbaar/);
 assert.throws(()=>resolveSavedMealPhoto([{...row,data:{...row.data,asset_id:null}}],query,'client-a'),/niet beschikbaar/);
});

test('camera button carries an unfinished photo as Foto (1) and returns to Foto toevoegen otherwise',async()=>{
 const {photoTriggerState}=await import('../assets/features/client/photo-model.js');
 const fresh={asset:null,attached:false};
 assert.deepEqual(photoTriggerState(fresh),{pending:false,disabled:false,label:'Foto toevoegen',badge:0,name:'',description:''});
 const pending=photoTriggerState({asset:{id:'a'},attached:false});
 assert.equal(pending.pending,true);assert.equal(pending.label,'Foto');assert.equal(pending.badge,1);assert.equal(pending.name,'Foto (1), onafgewerkte foto');assert.match(pending.description,/Foto \(1\)/);
 assert.equal(photoTriggerState({asset:{id:'a'},attached:true}).pending,false);
 assert.equal(photoTriggerState(fresh,true).disabled,true);
 assert.equal(photoTriggerState(null).pending,false);
});

// --- de app op een iPhone ------------------------------------------------------------------
test('elke klantpagina staat vast op ware grootte, zodat er niet per ongeluk ingezoomd wordt',async()=>{
 const {readdir,readFile}=await import('node:fs/promises');
 const {fileURLToPath}=await import('node:url');
 const wortel=fileURLToPath(new URL('../',import.meta.url));
 const paginas=(await readdir(`${wortel}app`)).filter(naam=>naam.endsWith('.html'));
 assert.ok(paginas.length>=15,'de klantapp heeft meer dan een handvol paginas');
 for (const naam of [...paginas.map(n=>`app/${n}`),'index.html']) {
  const html=await readFile(`${wortel}${naam}`,'utf8');
  const meta=html.match(/<meta name="viewport" content="([^"]+)"/);
  assert.ok(meta,`${naam} heeft een viewport-meta`);
  // In de geinstalleerde app houdt iOS zich hieraan: geen dubbeltik-zoom en geen sprong
  // wanneer je een invoerveld aanraakt. In een gewoon Safari-tabblad laat Apple knijpen
  // altijd toe, en dat is hun keuze, niet de onze.
  assert.match(meta[1],/maximum-scale=1/,`${naam} legt de schaal vast`);
  assert.match(meta[1],/user-scalable=no/,`${naam} staat geen zoomen toe`);
  assert.match(meta[1],/viewport-fit=cover/,`${naam} vult de inkeping van de telefoon`);
 }
});

test('de fotokeuze dwingt de camera niet af, zodat een schermafbeelding ook kan',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {fileURLToPath}=await import('node:url');
 const bron=await readFile(fileURLToPath(new URL('../assets/features/client/photo-flow.js',import.meta.url)),'utf8');
 // Met capture="environment" opent iOS meteen de camera en komt de bibliotheek er niet aan te
 // pas. Zonder dat attribuut krijgt de klant de keuze, en kan hij een schermafbeelding van een
 // etiket of een menukaart meesturen.
 assert.ok(!/setAttribute\(['"]capture['"]/.test(bron),'geen capture-attribuut op de bestandsinvoer');
 assert.match(bron,/input\.accept='image\/\*'/,'alle afbeeldingstypes blijven toegestaan');
});
