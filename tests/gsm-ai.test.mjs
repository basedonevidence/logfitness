import test from 'node:test';
import assert from 'node:assert/strict';
import {PROBLEMEN,proefSleutel} from '../gsm/scherm/ai.js';
import {naarBuiten} from '../gsm/scherm/buiten.js';
import {zetAiSleutel} from '../gsm/scherm/sleutel.js';
import {ENGELS} from '../gsm/teksten.js';
import {maakToestel} from './helpers/gsm-toestel.mjs';
import {MASTERPROMPT,systeemprompt} from '../lib/server/vraag-masterprompt.mjs';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';

const SLEUTEL='sk-ant-TEST-GEEN-ECHTE-SLEUTEL';
const fout=(status,type,message)=>new Response(JSON.stringify({type:'error',error:{type,message}}),{status,headers:{'content-type':'application/json'}});
const goed=tekst=>new Response(JSON.stringify({id:'msg_test',type:'message',role:'assistant',model:'claude-test',content:[{type:'text',text:tekst}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}),{status:200,headers:{'content-type':'application/json'}});

// Een toestel met een nagebootste Claude: `antwoord` zegt wat die terugstuurt, `oproepen` wat er naar buiten ging.
// Elke test heeft een eigen sleutel: buiten.js onthoudt zijn dienst per sleutel, zoals op een echt scherm.
let teller=0;
async function metAi(t,sleutel=`${SLEUTEL}-${++teller}`){
 const winkel=new Map();globalThis.localStorage={getItem:k=>winkel.get(k)??null,setItem:(k,v)=>winkel.set(k,v),removeItem:k=>winkel.delete(k)};
 t.after(()=>{delete globalThis.localStorage;});
 const {client,wie}=await maakToestel(),oproepen=[],stand={antwoord:()=>goed('Testantwoord.')};
 for(const {data} of ALLE_AI_JA)await client.from('consents').insert({user_id:wie.id,data});
 zetAiSleutel(sleutel);
 const haal=async(adres,opties)=>{oproepen.push({adres:String(adres),kop:new Headers(opties.headers),opties});return stand.antwoord();};
 const {data:{session}}=await client.auth.getSession();
 const vraag=async(groep,actie,body)=>{const antwoord=await naarBuiten({groep,url:new URL(`http://localhost/api/v2/${groep}/${actie}`),opties:{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(body)},client,haal});return {status:antwoord.status,...await antwoord.json()};};
 return {client,oproepen,stand,vraag};
}
// Zo weigert Claude een sleutel die bij het maken "Organization" kreeg bij Scope (platform.claude.com/docs/en/manage-claude/api-keys).
const zonderWorkspace=()=>fout(400,'invalid_request_error','This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header.');
const maaltijd=()=>({request_id:crypto.randomUUID(),text:'2 boterhammen met kaas',consent:true}),chat=()=>({messages:[{role:'user',content:'Hoeveel eiwit eet ik best?'}]});

test('zonder sleutel gaat er niets naar buiten',async t=>{
 const {vraag,oproepen}=await metAi(t,'');
 for(const [groep,actie,body] of [['ai','meal',maaltijd()],['vraag','chat',chat()]]){const uit=await vraag(groep,actie,body);assert.equal(uit.ok,false,groep);}
 assert.equal(oproepen.length,0);
});

test('met een sleutel gaat de vraag rechtstreeks naar Claude, en nergens anders heen',async t=>{
 const {vraag,oproepen}=await metAi(t);
 const uit=await vraag('vraag','chat',chat());assert.equal(uit.ok,true,JSON.stringify(uit));
 assert.ok(oproepen.length>0);
 for(const {adres,opties} of oproepen){assert.equal(new URL(adres).origin,'https://api.anthropic.com');assert.equal(opties.credentials,'omit');assert.equal(opties.referrerPolicy,'no-referrer');assert.ok(!String(opties.body).includes('Testklant'),'de voornaam gaat niet mee');}
});

test('een probleem met je sleutel of je tegoed: de app zegt wat er is, en stuurt je niet naar een coach',async t=>{
 const {vraag,stand}=await metAi(t),gevallen=[[()=>fout(401,'authentication_error','invalid x-api-key'),'sleutel'],[()=>fout(400,'invalid_request_error','Your credit balance is too low to access the Anthropic API.'),'tegoed'],[()=>fout(400,'invalid_request_error','You have reached your specified API usage limits.'),'grens'],[zonderWorkspace,'organisatie'],[()=>{throw new TypeError('Failed to fetch');},'verbinding']];
 for(const [antwoord,soort] of gevallen){
  stand.antwoord=antwoord;
  for(const [groep,actie,body] of [['ai','meal',maaltijd()],['vraag','chat',chat()]]){const uit=await vraag(groep,actie,body);assert.equal(uit.error?.message,PROBLEMEN[soort],`${groep}: ${soort}`);}
 }
 // Lukt het daarna wel, dan blijft er niets van de vorige fout hangen.
 stand.antwoord=()=>goed('Testantwoord.');assert.equal((await vraag('vraag','chat',chat())).ok,true);
});

test('een sleutel nakijken: goed, fout, voor de hele organisatie of geen verbinding',async()=>{
 const oproepen=[],haal=antwoord=>async(adres,opties)=>{oproepen.push([String(adres),opties]);return antwoord();};
 const lijst=()=>new Response(JSON.stringify({data:[],has_more:false,first_id:null,last_id:null}),{headers:{'content-type':'application/json'}});
 assert.equal(await proefSleutel(SLEUTEL,haal(lijst)),'goed');
 assert.equal(oproepen.length,1);assert.equal(oproepen[0][0],'https://api.anthropic.com/v1/models?limit=1','de lijst met modellen kost niets');
 assert.equal(oproepen[0][1].credentials,'omit');assert.equal(oproepen[0][1].referrerPolicy,'no-referrer');
 assert.equal(await proefSleutel('x',haal(()=>fout(401,'authentication_error','invalid x-api-key'))),'fout');
 assert.equal(await proefSleutel('x',haal(zonderWorkspace)),'organisatie');
 assert.equal(await proefSleutel('x',haal(()=>{throw new TypeError('Failed to fetch');})),'geen-verbinding');
});

test('wat er met je eigen sleutel misgaat, zegt de app in gewone taal',()=>{
 for(const melding of Object.values(PROBLEMEN))assert.ok(ENGELS[melding],melding);
});

// De vaste regels onder de voorbeeldtekst verwijzen op nummer naar haar harde regels. Zo'n nummer moet kloppen: bij pijn of
// medicatie zoekt de AI anders de verkeerde regel op.
test('de verwijzingen naar een harde regel kloppen met de voorbeeldtekst',()=>{
 const regel=nummer=>new RegExp(`^${nummer}\\. (.+)$`,'m').exec(MASTERPROMPT)?.[1]||'';
 const nummers=[...systeemprompt(MASTERPROMPT,null,{voorstellen:true}).matchAll(/harde regel (\d+)/gi)].map(m=>Number(m[1]));
 assert.deepEqual([...new Set(nummers)].filter(n=>!regel(n)),[],'elk nummer bestaat');
 assert.match(regel(3),/medisch/i);assert.match(regel(3),/pijn/i);assert.match(regel(1),/klant beslist/i);
});
