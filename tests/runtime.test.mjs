import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtimeConfig } from '../scripts/runtime.mjs';
test('preview rejects production even if mode says staging',()=>assert.throws(()=>runtimeConfig({MDK_MODE:'staging',MDK_SUPABASE_URL:'https://geblokkeerdeproductie.supabase.co'})));
test('local cannot point to remote database',()=>assert.throws(()=>runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:'https://example.supabase.co'})));
test('server secrets never reach runtime',()=>assert.throws(()=>runtimeConfig({MDK_SUPABASE_PUBLISHABLE_KEY:'sb_secret_test'})));
test('legacy service role JWT rejected',()=>assert.throws(()=>runtimeConfig({MDK_SUPABASE_PUBLISHABLE_KEY:'eyJ.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.x'})));
test('missing config is explicit and safe',()=>assert.equal(runtimeConfig({}).configured,false));
test('only whitelisted fields emitted',()=>assert.deepEqual(Object.keys(runtimeConfig({SECRET:'sensitive'})),['mode','supabaseUrl','supabasePublishableKey','configured']));

test('hosted builds reject original project, both existing databases, localhost and missing separate configuration',()=>{
 const good={VERCEL:'1',VERCEL_PROJECT_ID:'prj_voorbeeld',MDK_VERCEL_PROJECT_ID:'prj_voorbeeld',MDK_MODE:'staging',MDK_SUPABASE_URL:'https://separate-example.supabase.co',MDK_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
 assert.equal(runtimeConfig(good).configured,true);
 for(const overrides of [{VERCEL_PROJECT_ID:'prj_ander'},{VERCEL_PROJECT_ID:undefined},{MDK_MODE:'local'},{MDK_SUPABASE_PUBLISHABLE_KEY:''},{MDK_SUPABASE_URL:'https://geblokkeerdeproductie.supabase.co'},{MDK_SUPABASE_URL:'https://geblokkeerdeoudeproductie.supabase.co'},{MDK_SUPABASE_URL:'https://localhost'}])assert.throws(()=>runtimeConfig({...good,...overrides}));
});

// Publiceren gebeurt alleen met de hand, vanuit een schone kopie van een commit (vercel deploy --prod).
// Een build die Vercel zelf start bij een push naar GitHub heeft geen eigen database-instellingen en
// faalt dus altijd op de isolatiecontrole hierboven: dat gaf bij elke samenvoeging een mislukte deploy
// en een melding. Daarom staan automatische Git-builds uit.
test('Vercel bouwt niet automatisch bij een push naar GitHub',async()=>{
 const {readFileSync}=await import('node:fs');
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.deepEqual(config.git,{deploymentEnabled:false});
});
