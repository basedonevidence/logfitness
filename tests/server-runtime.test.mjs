import test from 'node:test';
import assert from 'node:assert/strict';
import {serverDependencies} from '../lib/server/runtime.mjs';
const env={MDK_MODE:'local',MDK_SUPABASE_URL:'http://127.0.0.1:54321',MDK_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
test('server media runtime refuses production and mismatched local databases before privileged clients',()=>{
 let calls=0;const create=()=>{calls++;};
 assert.throws(()=>serverDependencies({...env,MDK_MODE:'staging',MDK_SUPABASE_URL:'https://geblokkeerdeproductie.supabase.co'},{create}));
 assert.throws(()=>serverDependencies(env,{readLocal:()=>({url:'http://127.0.0.1:54322',publicKey:'sb_publishable_test',serverKey:'secret'}),create}));assert.equal(calls,0);
});
test('user-scoped media clients receive public key and bearer token, privileged key stays server-only',()=>{
 const calls=[];const deps=serverDependencies(env,{readLocal:()=>({url:env.MDK_SUPABASE_URL,publicKey:'sb_publishable_test',serverKey:'local-secret'}),create:(...args)=>{calls.push(args);return {};}});
 deps.userClientForToken('fixture-token');assert.equal(calls[0][1],'local-secret');assert.equal(calls[1][1],'sb_publishable_test');assert.equal(calls[1][2].global.headers.Authorization,'Bearer fixture-token');assert.equal(calls[0][2].auth.persistSession,false);
});
test('staging media requires an explicitly configured server key',()=>{
 assert.throws(()=>serverDependencies({...env,MDK_MODE:'staging',MDK_SUPABASE_URL:'https://staging.example.test'},{create:()=>{throw Error('must not initialize');}}),/MEDIA_CONFIG_REQUIRED/);
});
