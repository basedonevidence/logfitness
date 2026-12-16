import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {claudeFetch,naarClaudeChat,vanClaudeChat,naarClaudeResponses,vanClaudeResponses,CHAT_URL,RESPONSES_URL,CLAUDE_MODELLEN,DENKRUIMTE} from '../lib/server/claude-vertaling.mjs';
import {OPZOEK_HULPMIDDEL} from '../lib/server/vraag-opzoeken.mjs';

const nepClient=(antwoord,fout=null)=>{const calls=[];const maak=soort=>async(params,opties)=>{calls.push({soort,params,opties});if(fout)throw fout;return antwoord;};return {calls,messages:{create:maak('gewoon')},beta:{messages:{create:maak('beta')}}};};
const post=body=>({method:'POST',body:JSON.stringify(body)});

test('chat: de vraag in chat-completions-vorm wordt een Messages-vraag voor Haiku 5.5',()=>{
 const p=naarClaudeChat({model:'deepseek-flash',messages:[{role:'system',content:'Regels A'},{role:'system',content:'Regels B'},{role:'assistant',content:'Hey Sofie'},{role:'user',content:'Hoeveel eiwit?'},{role:'assistant',content:'200 g'},{role:'user',content:'  '},{role:'user',content:'En vet?'}],max_tokens:500,temperature:0.4,thinking:{type:'disabled'},tools:[OPZOEK_HULPMIDDEL]});
 assert.equal(p.model,CLAUDE_MODELLEN.chat);assert.equal(p.model,'claude-haiku-5-5');
 assert.equal(p.max_tokens,500+DENKRUIMTE.chat,'ruimte voor het denkwerk bovenop het antwoord');
 assert.deepEqual(p.system,[{type:'text',text:'Regels A\n\nRegels B',cache_control:{type:'ephemeral'}}],'de regels in de cache');
 assert.deepEqual(p.messages,[{role:'user',content:'Hoeveel eiwit?'},{role:'assistant',content:'200 g'},{role:'user',content:'En vet?'}],'het welkom vooraan en lege berichten vallen weg');
 assert.equal('temperature' in p,false,'Claude 5.5 kent geen temperatuur meer');assert.equal('thinking' in p,false);
 assert.deepEqual(p.output_config,{effort:'medium'},'sinds 2/12/2026 denkt de chat op medium');
 assert.equal(p.tools[0].name,'zoek_in_logboek');assert.deepEqual(p.tools[0].input_schema,OPZOEK_HULPMIDDEL.function.parameters);
 assert.equal('tools' in naarClaudeChat({messages:[{role:'user',content:'x'}]}),false,'zonder hulpmiddelen geen leeg veld');
});

test('chat: het antwoord komt terug in de vorm die de handlers kennen',()=>{
 assert.deepEqual(vanClaudeChat({stop_reason:'end_turn',content:[{type:'thinking',thinking:''},{type:'text',text:'Eet 200 g skyr. '}]}).choices[0],{index:0,finish_reason:'stop',message:{role:'assistant',content:'Eet 200 g skyr.'}});
 const tool=vanClaudeChat({stop_reason:'tool_use',content:[{type:'tool_use',id:'toolu_1',name:'zoek_in_logboek',input:{soort:'oefening',oefening:'squat'}}]}).choices[0];
 assert.equal(tool.finish_reason,'tool_calls');assert.equal(tool.message.content,'');
 assert.deepEqual(tool.message.tool_calls,[{id:'toolu_1',type:'function',function:{name:'zoek_in_logboek',arguments:'{"soort":"oefening","oefening":"squat"}'}}]);
 assert.equal(vanClaudeChat({stop_reason:'max_tokens',content:[{type:'text',text:'Half'}]}).choices[0].finish_reason,'length','afgekapt: de handler knipt op de laatste zin');
 assert.equal(vanClaudeChat({stop_reason:'refusal',content:[]}).choices[0].finish_reason,'content_filter','geweigerd: de handler toont zijn vaste zin');
});

test('foto en adviezen: de Responses-vorm wordt een Messages-vraag (standaard Sonnet 5.5) met hetzelfde schema',()=>{
 const schema={type:'object',properties:{naam:{type:'string'}},required:['naam'],additionalProperties:false};
 const p=naarClaudeResponses({model:'gpt-4.1-mini',store:false,instructions:'Herken de maaltijd.',input:[{role:'user',content:[{type:'input_text',text:'Schat.'},{type:'input_image',image_url:'data:image/jpeg;base64,QUJD',detail:'auto'},{type:'input_image',image_url:'javascript:kapot'}]}],text:{format:{type:'json_schema',name:'m',strict:true,schema}},max_output_tokens:2500});
 assert.equal(p.model,'claude-sonnet-5-5');assert.equal(p.system,'Herken de maaltijd.');assert.equal(p.max_tokens,2500+DENKRUIMTE.beeld);
 assert.deepEqual(p.messages,[{role:'user',content:[{type:'text',text:'Schat.'},{type:'image',source:{type:'base64',media_type:'image/jpeg',data:'QUJD'}}]}],'een onbekend beeldadres valt weg');
 assert.deepEqual(p.output_config,{format:{type:'json_schema',schema}});
 assert.equal('store' in p,false);
 assert.deepEqual(naarClaudeResponses({input:'Alleen tekst'}).messages,[{role:'user',content:[{type:'text',text:'Alleen tekst'}]}]);
 assert.deepEqual(vanClaudeResponses({stop_reason:'end_turn',content:[{type:'text',text:'{"naam":"pizza"}'}],usage:{input_tokens:10,output_tokens:5}}),{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"naam":"pizza"}'}]}],usage:{input_tokens:10,output_tokens:5}});
 assert.equal(vanClaudeResponses({stop_reason:'refusal',content:[]}).output[0].content[0].type,'refusal');
 assert.equal(vanClaudeResponses({stop_reason:'max_tokens',content:[]}).status,'incomplete');
});

test('de laag: kiest de bestemming op het adres, Sonnet met terugval, en vertaalt fouten naar de bekende statuscodes',async()=>{
 const chat=nepClient({stop_reason:'end_turn',content:[{type:'text',text:'Oké'}]});
 let r=await claudeFetch({client:chat})(CHAT_URL,post({messages:[{role:'user',content:'Hoi'}]}));
 assert.equal(r.ok,true);assert.equal((await r.json()).choices[0].message.content,'Oké');assert.equal(chat.calls[0].soort,'gewoon');assert.equal(chat.calls[0].params.model,'claude-haiku-5-5');
 const beeld=nepClient({stop_reason:'end_turn',content:[{type:'text',text:'{}'}]});
 const signaal=AbortSignal.timeout(5000);
 r=await claudeFetch({client:beeld})(RESPONSES_URL,{...post({input:'x'}),signal:signaal});
 assert.equal((await r.json()).status,'completed');assert.equal(beeld.calls[0].soort,'beta');
 assert.deepEqual(beeld.calls[0].params.betas,['server-side-fallback-2026-07-01']);assert.equal(beeld.calls[0].params.fallbacks,'default');
 assert.equal(beeld.calls[0].opties.signal,signaal,'de wachttijd van de handler geldt ook bij Claude');
 assert.equal((await claudeFetch({client:beeld})('https://elders.example/v1',post({}))).status,400,'geen onbekende bestemming');
 for(const [anthropic,verwacht] of [[401,401],[403,401],[402,402],[429,429],[400,400],[529,503],[500,503]]){
  const logs=[];const f=claudeFetch({client:nepClient(null,Object.assign(Error('mislukt sk-ant-geheim'),{status:anthropic})),log:r=>logs.push(r)});
  const uit=await f(CHAT_URL,post({messages:[{role:'user',content:'x'}]}));assert.equal(uit.status,verwacht);assert.equal(uit.ok,false);
  assert.match(logs[0],/^claude: HTTP /);
 }
 assert.equal((await claudeFetch({})(CHAT_URL,post({}))).status,401,'zonder sleutel: uit, zoals een geweigerde sleutel');
 assert.equal((await claudeFetch({client:chat})(CHAT_URL,{body:'{kapot'})).status,400);
});

test('de routes gebruiken alleen Anthropic, en geen oude sleutel of oud adres meer',()=>{
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 for(const pad of ['lib/server/vraag-route.mjs','lib/server/ai-route.mjs']){
  const code=lees(pad);
  assert.match(code,/process\.env\.ANTHROPIC_API_KEY/);assert.match(code,/claudeFetch\(/);
  assert.doesNotMatch(code.replace(/^\s*\/\/.*$/gm,''),/DEEPSEEK_API_KEY|OPENAI_API_KEY|MDK_OPENAI_MODEL|MDK_DEEPSEEK_MODEL/);
 }
 const vertaling=lees('lib/server/claude-vertaling.mjs');
 assert.match(vertaling,/from '@anthropic-ai\/sdk'/,'via de officiële SDK');
 assert.doesNotMatch(vertaling,/fetch\('https:\/\/api\.(deepseek|openai)/,'er gaat niets naar de oude diensten');
});

test('sinds 2/12/2026: Haiku 5.5 voor de chat, de foto’s en de maaltijden; Sonnet 5.5 blijft voor programma’s en adviezen',async()=>{
 assert.equal(CLAUDE_MODELLEN.foto,'claude-haiku-5-5');assert.equal(CLAUDE_MODELLEN.beeld,'claude-sonnet-5-5');
 const ok={stop_reason:'end_turn',content:[{type:'text',text:'{}'}]};
 // De handler kiest het model met het veld model; Haiku gaat zonder de terugval-beta, Sonnet met.
 const haiku=nepClient(ok);await claudeFetch({client:haiku})(RESPONSES_URL,post({model:'claude-haiku-5-5',input:'x'}));
 assert.equal(haiku.calls[0].soort,'gewoon');assert.equal(haiku.calls[0].params.model,'claude-haiku-5-5');assert.equal('fallbacks' in haiku.calls[0].params,false);
 const sonnet=nepClient(ok);await claudeFetch({client:sonnet})(RESPONSES_URL,post({model:'claude-sonnet-5-5',input:'x'}));
 assert.equal(sonnet.calls[0].soort,'beta');assert.equal(sonnet.calls[0].params.model,'claude-sonnet-5-5');
 // Een oud model van een andere dienst in de aanvraag telt niet: dan het model van de laag.
 const oud=nepClient(ok);await claudeFetch({client:oud})(RESPONSES_URL,post({model:'gpt-4.1-mini',input:'x'}));
 assert.equal(oud.calls[0].params.model,'claude-sonnet-5-5');
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 assert.match(lees('lib/server/vraag-foto.mjs'),/export const BEELD_MODEL=CLAUDE_MODELLEN\.foto;/);
 assert.match(lees('lib/server/ai-handler.mjs'),/model:action==='meal'\?CLAUDE_MODELLEN\.foto:model/,'alleen de maaltijden naar Haiku');
});
