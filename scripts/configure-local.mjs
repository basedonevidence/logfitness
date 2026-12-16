import {writeFileSync} from 'node:fs';
import {localSettings,projectRoot} from './local-db.mjs';
import {runtimeConfig} from './runtime.mjs';
const settings=localSettings();
const env={MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey};
runtimeConfig(env);
writeFileSync(`${projectRoot}/.env.local`,Object.entries(env).map(([key,value])=>`${key}=${value}`).join('\n')+'\n',{mode:0o600});
console.log('Lokale browserconfiguratie opgeslagen. Alleen de publieke key is opgenomen.');
