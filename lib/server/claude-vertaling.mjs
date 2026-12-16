// De AI-diensten van Loggen 2 lopen sinds de overstap van 26/11/2026 via Anthropic (Claude), in plaats van DeepSeek
// (chat) en OpenAI (foto's, maaltijden, adviezen). Waarom: DeepSeek stuurde gezondheidsgegevens naar China zonder
// geldige grond, en één leverancier betekent één verwerkersovereenkomst. De keuze van de modellen steunt op de
// metingen van 26/11 (~/mdk-loggen2-onderzoek/ai-vergelijking): Haiku 5.5 won de chat blind bij twee beoordelaars,
// Sonnet 5.5 herkent het meeste van wat er op een bord ligt.
//
// Hoe: dit bestand is een vertaallaag met dezelfde vorm als `fetch`. De handlers blijven hun vragen opstellen zoals
// voorheen (chat-completions voor de chat, de Responses-vorm voor foto's en adviezen) en krijgen dit als `fetchImpl`
// mee. De laag zet de vraag om naar de Messages API van Anthropic, via de officiële SDK, en het antwoord terug.
// Zo bleef de logica van de handlers (en hun tests) ongemoeid, en staat alles wat over Claude gaat op één plek.
import Anthropic from '@anthropic-ai/sdk';

export const CHAT_URL='https://api.deepseek.com/chat/completions';
export const RESPONSES_URL='https://api.openai.com/v1/responses';
// Sinds 2/12/2026 doet Haiku 5.5 ook de foto's en de maaltijden, met de herwerkte opdrachten (ronde 2 van de
// metingen, ~/mdk-loggen2-onderzoek/ai-vergelijking/ronde2/RAPPORT.md; keuze van Max). Sonnet 5.5 blijft voor de
// programma's en de adviezen: daar is Haiku niet op getest. Een handler kiest het model met het veld `model` van
// zijn aanvraag; zonder Claude-model daarin geldt het model van de laag.
export const CLAUDE_MODELLEN=Object.freeze({chat:'claude-haiku-5-5',beeld:'claude-sonnet-5-5',foto:'claude-haiku-5-5'});
const CLAUDE_MODEL=/^claude-(haiku|sonnet|opus)-[\w-]+$/;
// De chat denkt sinds 2/12/2026 op medium: dat scoorde in de blinde test het best (low was de stand voordien).
export const CHAT_EFFORT='medium';
// Ruimte voor het denkwerk van het model bovenop de lengte die de handler voor het antwoord vraagt. Het antwoord
// zelf blijft kort door de regels in de masterprompt.
export const DENKRUIMTE=Object.freeze({chat:1500,beeld:4000});
const FALLBACK_BETA='server-side-fallback-2026-07-01';

// Een antwoord met dezelfde vorm als een fetch-Response, voor zover de handlers die gebruiken.
const antwoord=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});

// Fouten van Anthropic naar de statuscodes die de handlers al kennen: 401 en 402 betekenen "uit" (geen zin om
// opnieuw te proberen), 429 is druk, al de rest is tijdelijk niet beschikbaar.
function foutStatus(error){
 const s=Number(error?.status);
 if(s===401||s===403)return 401;
 if(s===402)return 402;
 if(s===429)return 429;
 if(s===400||s===413)return 400;
 return 503;
}

// --- chat (de vorm van chat-completions) ------------------------------------------------------------------------
const tekstVan=inhoud=>typeof inhoud==='string'?inhoud:Array.isArray(inhoud)?inhoud.map(d=>typeof d==='string'?d:d?.text||'').join(''):'';
export function naarClaudeChat(body,{model=CLAUDE_MODELLEN.chat,effort=CHAT_EFFORT}={}){
 const berichten=Array.isArray(body?.messages)?body.messages:[];
 const systeem=berichten.filter(b=>b?.role==='system').map(b=>tekstVan(b.content)).filter(Boolean).join('\n\n');
 const gesprek=berichten.filter(b=>b?.role==='user'||b?.role==='assistant').map(b=>({role:b.role,content:tekstVan(b.content)})).filter(b=>b.content.trim());
 // Een gesprek begint bij Claude met de klant: een welkom van de app vooraan draagt geen inhoud en valt weg.
 while(gesprek.length&&gesprek[0].role!=='user')gesprek.shift();
 const tools=(Array.isArray(body?.tools)?body.tools:[]).filter(t=>t?.function?.name).map(t=>({name:t.function.name,description:t.function.description||'',input_schema:t.function.parameters||{type:'object',properties:{}}}));
 return {model,max_tokens:(Number(body?.max_tokens)||500)+DENKRUIMTE.chat,
  // De regels zijn bij elke vraag dezelfde: in de cache kosten ze een tiende.
  system:systeem?[{type:'text',text:systeem,cache_control:{type:'ephemeral'}}]:undefined,
  messages:gesprek,output_config:{effort},...(tools.length?{tools}:{})};
}
const EINDE={end_turn:'stop',stop_sequence:'stop',tool_use:'tool_calls',max_tokens:'length',refusal:'content_filter',pause_turn:'stop'};
export function vanClaudeChat(bericht){
 const blokken=Array.isArray(bericht?.content)?bericht.content:[];
 const content=blokken.filter(b=>b?.type==='text').map(b=>b.text).join('').trim();
 const tool_calls=blokken.filter(b=>b?.type==='tool_use').map(b=>({id:b.id,type:'function',function:{name:b.name,arguments:JSON.stringify(b.input??{})}}));
 return {choices:[{index:0,finish_reason:EINDE[bericht?.stop_reason]||'stop',message:{role:'assistant',content,...(tool_calls.length?{tool_calls}:{})}}],usage:bericht?.usage||null,model:bericht?.model||null};
}

// --- foto's, maaltijden en adviezen (de Responses-vorm) ---------------------------------------------------------
const DATA_URL=/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s;
function naarBlok(deel){
 if(deel?.type==='input_text')return {type:'text',text:String(deel.text??'')};
 if(deel?.type==='input_image'){
  const url=String(deel.image_url??''),m=url.match(DATA_URL);
  if(m)return {type:'image',source:{type:'base64',media_type:m[1],data:m[2]}};
  if(/^https:\/\//.test(url))return {type:'image',source:{type:'url',url}};
  return null;
 }
 return null;
}
export function naarClaudeResponses(body,{model=CLAUDE_MODELLEN.beeld}={}){
 const invoer=typeof body?.input==='string'?[{role:'user',content:[{type:'input_text',text:body.input}]}]:Array.isArray(body?.input)?body.input:[];
 const messages=invoer.filter(b=>b?.role==='user'||b?.role==='assistant').map(b=>({role:b.role,content:(typeof b.content==='string'?[{type:'input_text',text:b.content}]:Array.isArray(b.content)?b.content:[]).map(naarBlok).filter(Boolean)})).filter(b=>b.content.length);
 const formaat=body?.text?.format;
 return {model,max_tokens:(Number(body?.max_output_tokens)||2000)+DENKRUIMTE.beeld,
  ...(body?.instructions?{system:String(body.instructions)}:{}),
  messages,...(formaat?.type==='json_schema'&&formaat.schema?{output_config:{format:{type:'json_schema',schema:formaat.schema}}}:{})};
}
export function vanClaudeResponses(bericht){
 const blokken=Array.isArray(bericht?.content)?bericht.content:[];
 const usage=bericht?.usage?{input_tokens:bericht.usage.input_tokens,output_tokens:bericht.usage.output_tokens}:null;
 if(bericht?.stop_reason==='refusal')return {status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'Het model weigerde deze aanvraag.'}]}],usage};
 if(bericht?.stop_reason==='max_tokens')return {status:'incomplete',output:[],usage};
 const text=blokken.filter(b=>b?.type==='text').map(b=>b.text).join('');
 return {status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}],usage};
}

// --- de laag zelf -------------------------------------------------------------------------------------------------
// `client` is te vervangen in tests; zonder sleutel geeft elke aanvraag 401, zoals een verkeerde sleutel bij de
// vorige diensten (de handlers tonen dan dat de functie uit staat).
export function claudeFetch({apiKey,client=null,chatModel=CLAUDE_MODELLEN.chat,beeldModel=CLAUDE_MODELLEN.beeld,chatEffort=CHAT_EFFORT,log=()=>{}}={}){
 const sdk=client||(typeof apiKey==='string'&&apiKey?new Anthropic({apiKey,maxRetries:1}):null);
 return async function(url,opties={}){
  if(!sdk)return antwoord(401,{error:{message:'Geen sleutel voor de AI-dienst.'}});
  let body;try{body=JSON.parse(opties.body||'{}');}catch{return antwoord(400,{error:{message:'Onleesbare aanvraag.'}});}
  const metSignaal=opties.signal?{signal:opties.signal}:undefined;
  try{
   if(url===CHAT_URL){
    const bericht=await sdk.messages.create(naarClaudeChat(body,{model:chatModel,effort:chatEffort}),metSignaal);
    return antwoord(200,vanClaudeChat(bericht));
   }
   if(url===RESPONSES_URL){
    // De handler kiest het model (veld `model`); een oud of onbekend model in dat veld telt niet.
    const model=CLAUDE_MODEL.test(String(body?.model??''))?body.model:beeldModel;
    // Weigert Sonnet 5.5 een aanvraag uit voorzorg, dan probeert de API zelf een ander model (fallbacks: default).
    const vraag=naarClaudeResponses(body,{model});
    const bericht=model===CLAUDE_MODELLEN.beeld?await sdk.beta.messages.create({...vraag,betas:[FALLBACK_BETA],fallbacks:'default'},metSignaal):await sdk.messages.create(vraag,metSignaal);
    return antwoord(200,vanClaudeResponses(bericht));
   }
   return antwoord(400,{error:{message:'Onbekende AI-bestemming.'}});
  }catch(error){
   if(error?.name==='AbortError'||opties.signal?.aborted)throw error;
   log(`claude: HTTP ${error?.status||'?'} ${String(error?.message||'').slice(0,120)}`);
   return antwoord(foutStatus(error),{error:{message:'De AI-dienst gaf een fout.'}});
  }
 };
}
