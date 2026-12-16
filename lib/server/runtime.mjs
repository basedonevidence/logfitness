import {createClient} from '@supabase/supabase-js';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {validateRuntime} from '../../assets/services/session-core.js';
import {localSettings} from '../../scripts/local-db.mjs';

// Privileged config stays in the Node process and never enters runtime-config.json.
export function serverDependencies(env=process.env,{readLocal=localSettings,create=createClient}={}){
 const config=validateRuntime(runtimeConfig(env));
 if(!config.configured)throw new Error('MEDIA_CONFIG_REQUIRED');
 let serverKey=env.MDK_SUPABASE_SERVICE_ROLE_KEY;
 if(config.mode==='local'){
  const local=readLocal();
  if(local.url!==config.supabaseUrl||local.publicKey!==config.supabasePublishableKey)throw new Error('MEDIA_CONFIG_MISMATCH');
  serverKey=local.serverKey;
 }
 if(!serverKey||typeof serverKey!=='string')throw new Error('MEDIA_CONFIG_REQUIRED');
 const boundedFetch=(url,options={})=>fetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(25000)]):AbortSignal.timeout(25000)});
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:boundedFetch}};
 return {
  serverClient:create(config.supabaseUrl,serverKey,options),
  userClientForToken:token=>create(config.supabaseUrl,config.supabasePublishableKey,{...options,global:{...options.global,headers:{Authorization:`Bearer ${token}`}}}),
 };
}
