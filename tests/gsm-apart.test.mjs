import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateRuntime} from '../assets/services/session-core.js';
import {CONFIG} from '../gsm/config.js';
import {runtimeConfig} from '../scripts/runtime.mjs';

// De telefoonversie (gsm/) vraagt niemand om zich aan te melden: alles staat op één telefoon en er is geen server. Een
// gewone online versie, met een databank en echte klanten, mag nooit zo werken. Deze testen bewaken waarom dat niet kan.
const root=fileURLToPath(new URL('..',import.meta.url)),lees=pad=>readFileSync(path.join(root,pad),'utf8');
const bestanden=pad=>statSync(path.join(root,pad)).isDirectory()?readdirSync(path.join(root,pad)).flatMap(naam=>bestanden(`${pad}/${naam}`)):[pad];

test('het is geen instelling: de bouw, de app en de server kennen enkel "local" en "staging"',()=>{
 const online={VERCEL:'1',MDK_MODE:'staging',MDK_SUPABASE_URL:'https://testzaak.example.test',MDK_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'},goed=runtimeConfig(online);
 assert.equal(validateRuntime(goed).mode,'staging');
 for(const mode of ['toestel','gsm','telefoon','Staging','']){
  for(const VERCEL of ['1',undefined])assert.throws(()=>runtimeConfig({...online,VERCEL,MDK_MODE:mode}),Error,`bouw ${VERCEL?'op Vercel':'elders'}: "${mode}"`);
  assert.throws(()=>validateRuntime({...goed,mode}),{code:'CONFIG_INVALID'},`app: "${mode}"`);
 }
 assert.ok(['local','staging'].includes(CONFIG.mode),'ook de telefoonversie brengt geen derde stand mee');
});

test('wat online gaat, bevat niets van de telefoonversie en verwijst er nergens naar',()=>{
 const {buildCommand,outputDirectory}=JSON.parse(lees('vercel.json'));
 assert.equal(buildCommand,'npm run build');assert.equal(outputDirectory,'dist');assert.equal(JSON.parse(lees('package.json')).scripts.build,'node scripts/build.mjs');
 // De mappen die scripts/build.mjs in dist/ zet, en de server zelf (api/ en wat die gebruikt).
 const online=JSON.parse(lees('scripts/build.mjs').match(/for\(const name of (\[[^\]]+\])\) await cp\(/)[1].replaceAll("'",'"'));
 assert.ok(online.includes('app')&&online.includes('assets')&&online.includes('sw.js'));
 const bronnen=[...online,'api','lib','scripts/build.mjs','scripts/runtime.mjs','scripts/local-db.mjs'].filter(naam=>naam!=='data').flatMap(bestanden).concat(readdirSync(path.join(root,'data')).map(naam=>`data/${naam}`));
 assert.ok(bronnen.length>350);assert.deepEqual(online.filter(naam=>/gsm/.test(naam)),[]);
 for(const pad of bronnen.filter(pad=>/\.(m?js|html|css|json)$/.test(pad)))assert.doesNotMatch(lees(pad),/["'`(/]gsm\/|dist-gsm|toestel\.invalid|sb_publishable_toestel|data-modus/,pad);
});

test('de telefoonversie gaat zelfs niet mee naar Vercel',()=>{
 const weg=lees('.vercelignore').split(/\r?\n/);
 for(const map of ['gsm','dist-gsm'])assert.ok(weg.includes(map),map);
});
