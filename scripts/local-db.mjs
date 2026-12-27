import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export const projectRoot=fileURLToPath(new URL('..',import.meta.url));
export function localSettings(){
 const result=spawnSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{cwd:projectRoot,encoding:'utf8',timeout:30000});
 if(result.status!==0)throw new Error('De lokale Supabase-omgeving is niet beschikbaar. Start eerst npm run db:start.');
 let data;try{data=JSON.parse(result.stdout);}catch{throw new Error('De lokale CLI gaf geen geldige status terug.');}
 const url=new URL(data.API_URL);
 if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='54321')throw new Error('Deze opdracht accepteert uitsluitend de lokale MDK-testdatabase op poort 54321.');
 if(!data.ANON_KEY||!data.SERVICE_ROLE_KEY)throw new Error('Lokale testkeys ontbreken.');
 return {url:url.origin,publicKey:data.ANON_KEY,serverKey:data.SERVICE_ROLE_KEY,mailUrl:data.INBUCKET_URL||'http://127.0.0.1:54324'};
}
