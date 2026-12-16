import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normaliseer,bereidVoor,zoekVoeding} from '../assets/features/client/food-search.js';

const db=bereidVoor(JSON.parse(readFileSync(new URL('../data/voedingsmiddelen.json',import.meta.url),'utf8')).items);
const namen=(q,n=5)=>zoekVoeding(db,q,n).map(it=>it.name);
const eerste=q=>namen(q,1)[0];

test('normaliseer haalt accenten weg en voegt witruimte samen',()=>{
 assert.equal(normaliseer('  Maïs   Café '),'mais cafe');
 assert.equal(normaliseer(null),'');
});

test('rijst toont gekookt en droog gewogen bovenaan, niet rijstpap of rijststroop',()=>{
 assert.deepEqual(namen('rijst',2),['Witte rijst, gekookt','Witte rijst, droog gewogen']);
});

test('nat en droog sturen naar de juiste variant',()=>{
 assert.equal(eerste('rijst nat'),'Witte rijst, gekookt');
 assert.equal(eerste('rijst droog'),'Witte rijst, droog gewogen');
 assert.equal(eerste('droge rijst'),'Witte rijst, droog gewogen');
 assert.equal(eerste('pasta droog'),'Pasta, droog gewogen');
 assert.equal(eerste('spaghetti droog'),'Pasta, droog gewogen');
 assert.equal(eerste('couscous droog'),'Couscous, droog gewogen');
 assert.equal(eerste('quinoa nat'),'Quinoa, gekookt');
 assert.deepEqual(namen('ebly',2),['Ebly (tarwekorrels), gekookt','Ebly (tarwekorrels), droog gewogen']);
});

test('een gewoon basisproduct wint van een samenstelling die toevallig zo begint',()=>{
 assert.equal(eerste('ham'),'Beenhem (vleeswaren, schel)');
 assert.equal(eerste('kaas'),'Gouda jong');
 assert.equal(eerste('toast'),'Toastbrood (sneetje)');
});

test('een meervoud vindt het enkelvoud',()=>{
 assert.equal(eerste('krielaardappelen'),'Krielaardappel gekookt');
});

test('gewone maaltijden zijn vindbaar onder hun gewone naam',()=>{
 assert.ok(namen('spaghetti',3).includes('Spaghetti bolognese (thuis, 1 bord)'));
 assert.equal(eerste('stoemp'),'Wortelstoemp met worst (thuis, 1 bord)');
 assert.equal(eerste('mealprep'),'Kip, rijst en broccoli (mealprep, 1 bakje)');
 assert.equal(eerste('boterhammen met kaas'),'Boterhammen met kaas (2 sneden bruin)');
});

test('wat klanten zelf moesten intypen, staat er nu in',()=>{
 assert.equal(eerste('sungold'),'Kiwi goud (Sungold)');
 assert.equal(eerste('proteine pudding'),'Proteine pudding (high protein)');
 assert.equal(eerste('krokante kip'),'Gepaneerde kip (krokante kip, oven)');
 assert.equal(eerste('proteine wrap'),'Proteine wrap (1 stuk)');
 assert.equal(eerste('kwatta'),'Chocopasta puur');
});

test('elk woord moet passen, lege of onbekende zoekopdrachten geven niets',()=>{
 assert.deepEqual(zoekVoeding(db,'   '),[]);
 assert.deepEqual(zoekVoeding(db,'xqzv'),[]);
 assert.ok(zoekVoeding(db,'rijst droog').every(it=>/droog/.test(it._naam+' '+it._aliases.join(' '))));
 assert.equal(zoekVoeding(db,'a').length<=30,true);
});
