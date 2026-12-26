import test from 'node:test';
import assert from 'node:assert/strict';
import {zinnenIn,maakBoek} from '../scripts/app-taal.mjs';

test('zinnenIn leest t() en meervoud() uit Swift en Kotlin',()=>{
 const swift=zinnenIn('Text(t("Bewaren")); t("Nog {n} dagen", ["n": 3]); meervoud(n, "{n} set", "{n} sets"); let a = sort("Nee"); t("Zeg \\"ja\\"")','.swift');
 assert.deepEqual(swift.zinnen.sort(),['Bewaren','Nog {n} dagen','Zeg "ja"','{n} set','{n} sets'].sort());
 assert.deepEqual(swift.fout,[]);
 const kotlin=zinnenIn('Text(t("Bewaren")); t("Nog {n} dagen", "n" to 3); meervoud(aantal, "{n} set", "{n} sets"); t("Fout $x")','.kt');
 assert.deepEqual(kotlin.zinnen.sort(),['Bewaren','Nog {n} dagen','{n} set','{n} sets'].sort());
 assert.deepEqual(kotlin.fout,['Fout $x']);
});
test('een zin met een ingebouwde waarde is geen sleutel',()=>assert.deepEqual(zinnenIn('t("Hallo \\(naam)")','.swift').fout,['Hallo \\(naam)']));
test('het woordenboek van web komt mee, ook met een rechte apostrof',async()=>{
 const boek=await maakBoek();assert.equal(boek['Voeding'],'Nutrition');assert.equal(boek["Jouw MDK'tje"],boek['Jouw MDK’tje']);
 for(const [nl,en] of Object.entries(boek)){assert.equal(typeof en,'string',nl);}
});
