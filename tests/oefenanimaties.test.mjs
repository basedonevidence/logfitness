// De oefenanimaties: de beweging tussen twee houdingen (scripts/oefenfiguur/beweging.mjs), de bestanden in
// data/exercise-anim/ (scripts/maak-oefenanimaties.mjs) en hoe de app ze toont (assets/features/client/oefenanimatie.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mengHoek,vasteHouding,tussenHouding,zacht,bewegingsTaferelen} from '../scripts/oefenfiguur/beweging.mjs';
import {los,MAAT} from '../scripts/oefenfiguur/lijf.mjs';
import {afstand} from '../scripts/oefenfiguur/meetkunde.mjs';
import {figuurPerTekening,ANIM_MAP} from '../scripts/maak-oefenanimaties.mjs';
import {ANIMATIES} from '../scripts/oefenfiguur/animaties.mjs';
import {geldigeAnimatie,laadAnimatie,vakjes,animatieSvg,toonAnimatie,animatieUrl,RUST} from '../assets/features/client/oefenanimatie.js';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
const lijst=JSON.parse(readFileSync(join(ROOT,'data','exercises.json'),'utf8')).exercises;
const tekeningen=[...new Set(lijst.map(o=>o.art))];

test('een hoek mengen gaat langs de kortste weg',()=>{
 assert.equal(mengHoek(170,-170,0.5),180);
 assert.equal(mengHoek(-90,90,0),-90);
 assert.equal(mengHoek(10,50,0.25),20);
 assert.equal(zacht(0),0);assert.equal(zacht(1),1);assert.ok(Math.abs(zacht(0.5)-0.5)<1e-9);
});

test('tussen twee houdingen blijft elk bot even lang en blijft een voet op de grond staan',()=>{
 const squat=ANIMATIES.squat,[a,b]=squat.poses.map(p=>vasteHouding('zij',p));
 for(const t of [0.2,0.5,0.8]){
  const g=los('zij',tussenHouding('zij',a,b,t));
  assert.ok(Math.abs(afstand(g.H,g.KV)-MAAT.dij)<0.01,`dij bij ${t}`);
  assert.ok(Math.abs(afstand(g.KV,g.AV)-MAAT.scheen)<0.01,`scheen bij ${t}`);
  assert.ok(Math.abs(afstand(g.S,g.EV)-MAAT.bovenarm)<0.01,`bovenarm bij ${t}`);
  assert.ok(Math.abs(g.AV[1]-MAAT.enkel)<0.01&&Math.abs(g.AV[0])<0.01,`de enkel blijft op haar plaats bij ${t}`);
 }
 // Opdrukken: de polsen blijven op de grond, de ellebogen buigen naar achteren (naar de voeten).
 const [p,q]=ANIMATIES['push-up'].poses.map(x=>vasteHouding('zij',x));
 const onder=los('zij',tussenHouding('zij',p,q,1));
 assert.ok(Math.abs(onder.WV[1]-3.5)<0.01);
 assert.ok(onder.EV[0]<onder.WV[0],'de elleboog wijst naar de voeten');
});


test('geen verwijzing meer naar video\'s elders in de oefenlijst',()=>{
 for(const o of lijst)for(const veld of ['demo_url','demo_url_alt','musclewiki_slug','wger_id'])assert.equal(veld in o,false,`${o.id}: ${veld}`);
 assert.doesNotMatch(readFileSync(join(ROOT,'data','exercises.json'),'utf8'),/musclewiki|wger\.de/i);
});

test('de app: filmstrook met rust aan de uiteinden, en terugval op de tekening',async()=>{
 assert.deepEqual(vakjes(4,2),[0,0,1,2,3,3]);
 const a={vb:[10,20,300],f:['M0 0l1 1z','M0 0l2 2z','M0 0l3 3z']};
 assert.ok(geldigeAnimatie(a));
 assert.equal(geldigeAnimatie({...a,f:['M0 0Z']}),false,'één beeld is geen animatie');
 assert.equal(geldigeAnimatie({...a,f:['M0 0Z','<script>']}),false);
 const svg=animatieSvg(a),n=a.f.length+2*(RUST-1);
 assert.equal((svg.match(/<path /g)||[]).length,3,'elk beeld één keer als pad');
 assert.equal((svg.match(/<use /g)||[]).length,2*(RUST-1),'de rust verwijst naar hetzelfde pad');
 assert.match(svg,new RegExp(`viewBox="10 20 300 ${300*n}"`));
 assert.match(svg,new RegExp(`steps\\(${n},jump-none\\)`));
 assert.match(svg,/aria-hidden="true"/);
 assert.equal(animatieUrl('squat'),'/data/exercise-anim/squat.json');
 assert.equal(await laadAnimatie('../geheim'),null);
 // Geen animatie: de lijntekening.
 const tekening={vb:[0,0,512],f:['M0 0l1 1z','M0 0l2 2z']};
 const fetchImpl=async url=>url.includes('exercise-anim')?{ok:false}:{ok:true,json:async()=>tekening};
 const el={isConnected:true,innerHTML:''};
 assert.equal(await toonAnimatie(el,'iets-zonder-animatie',{fetchImpl}),'tekening');
 assert.match(el.innerHTML,/oefenbeeld-svg/);
 const metAnim=async url=>({ok:true,json:async()=>url.includes('exercise-anim')?a:tekening});
 const el2={isConnected:true,innerHTML:''};
 assert.equal(await toonAnimatie(el2,'iets-met-animatie',{fetchImpl:metAnim}),'animatie');
 assert.match(el2.innerHTML,/oefenanim-film/);
});

test('de animaties zijn eigen werk: geen lijn van Workout Guide',()=>{
 // Elk figuur komt uit de eigen bouwstenen (scripts/oefenfiguur/), niet uit een tekening: het script leest
 // data/exercise-art/ niet.
 const script=readFileSync(join(ROOT,'scripts','maak-oefenanimaties.mjs'),'utf8');
 assert.doesNotMatch(script,/exercise-art['"/]/);
 assert.ok(existsSync(join(ANIM_MAP,'squat.json')));
 const taferelen=bewegingsTaferelen(ANIMATIES.squat,5);
 assert.equal(taferelen.length,5);
});
