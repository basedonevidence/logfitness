// Sinds 30/5/2026 krijgt een nieuwe tabel in een nieuw Supabase-project niet meer vanzelf rechten voor de app
// (https://github.com/orgs/supabase/discussions/45329). Elke tabel moet haar rechten dus in een databankbestand krijgen,
// anders werkt ze enkel in een project van voor die dag.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const map=fileURLToPath(new URL('../supabase/migrations/',import.meta.url));
const sql=readdirSync(map).filter(naam=>naam.endsWith('.sql')).sort().map(naam=>readFileSync(map+naam,'utf8')).join('\n').replace(/--.*$/gm,'').replaceAll('"','');
// De vier logtabellen worden in een lus aangemaakt: "create table public.%I".
const lus=sql.indexOf('create table public.%I'),tabellen=new Map(['daily_logs','nutrition_logs','workout_logs','body_metrics'].map(naam=>[naam,lus]));
for(const m of sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/gi))tabellen.set(m[1],m.index);
const rechten=[...sql.matchAll(/grant\s+[^;]+?\s+on\s+(all tables in schema public|(?:table\s+)?public\.[a-z_]+(?:\s*,\s*public\.[a-z_]+)*)\s+to\s+([^;]+);/gi)].map(m=>({waar:m.index,op:m[1].toLowerCase(),aan:m[2].split(',').map(rol=>rol.trim())}));
// "All tables" geldt enkel voor de tabellen die er op dat moment al waren.
const heeft=(tabel,rol)=>rechten.some(({waar,op,aan})=>aan.includes(rol)&&(op.startsWith('all ')?waar>tabellen.get(tabel):new RegExp(`\\.${tabel}\\b`).test(op)));

test('elke tabel krijgt haar rechten voor de server in een databankbestand',()=>{
 assert.ok(lus>0);assert.ok(tabellen.size>=28,`maar ${tabellen.size} tabellen gevonden`);
 assert.deepEqual([...tabellen.keys()].filter(tabel=>!heeft(tabel,'service_role')),[]);
});

test('een coach en zijn klanten kunnen bij de eigen oefeningen en voedingsmiddelen, iemand zonder aanmelding niet',()=>{
 for(const tabel of ['custom_exercises','custom_foods']){assert.ok(heeft(tabel,'authenticated'),tabel);assert.equal(heeft(tabel,'anon'),false,tabel);}
});
