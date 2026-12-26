// Een telefoon in Node: de echte databank en "server" van de telefoonversie (gsm/dienst), met de opslag in het geheugen,
// en daarbovenop de echte Supabase-client en de datalaag van de app. Zo loopt een test langs dezelfde weg als een scherm.
import {createClient} from '../../assets/vendor/supabase-js.mjs';
import {createServices} from '../../assets/services/core.js';
import {createSessionReader} from '../../assets/services/session-core.js';
import {createLogApi} from '../../assets/services/log-api.js';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {CONFIG,TOESTEL} from '../../gsm/config.js';
import {maakDatabank} from '../../gsm/dienst/databank.js';
import {geheugenOpslag} from '../../gsm/dienst/opslag.js';
import {maakServer} from '../../gsm/dienst/server.js';

// `nu` is de klok van de databank; zonder `nu` is het de echte tijd. `fotos` en `schoon` zijn nodig voor maaltijdfoto's.
export async function maakToestel({voornaam='Testklant',nu,fotos=null,schoon=null}={}){
 globalThis.location??={origin:'http://localhost',pathname:'/app/',search:'',href:'http://localhost/app/'};
 const databank=maakDatabank({opslag:geheugenOpslag(),...(nu?{nu}:{})});
 const server=maakServer({databank,fotos,schoon,laadLogHandler:async clientVoor=>createLogHandler({userClientForToken:clientVoor})});
 const opties={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:server.fetch}};
 server.gebruikClient(createClient(TOESTEL,CONFIG.supabasePublishableKey,opties));
 const sessieOpslag={getItem:async()=>await (await server.fetch(`${TOESTEL}/sessie`)).text()||null,setItem:async()=>{},removeItem:async()=>{}};
 const client=createClient(TOESTEL,CONFIG.supabasePublishableKey,{...opties,auth:{...opties.auth,persistSession:true,storageKey:'gsm-test',storage:sessieOpslag}});
 const sessie=createSessionReader(client);
 const wie=voornaam===null?null:await databank.begin({voornaam});
 const logApi=createLogApi({haalToken:async()=>(await client.auth.getSession()).data.session.access_token,fetchImpl:(pad,opties)=>server.fetch(new URL(pad,TOESTEL),opties)});
 const post=async(pad,body)=>{const antwoord=await server.fetch(TOESTEL+pad,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body??{})});return {status:antwoord.status,...await antwoord.json().catch(()=>({}))};};
 return {databank,server,client,sessie,wie,logApi,post,data:createServices({client,getSession:sessie,logApi})};
}
