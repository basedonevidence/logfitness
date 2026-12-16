import {spawnSync} from 'node:child_process';
export function removeSyntheticMediaRows(userIds){
 if(!userIds.length)return;
 if(userIds.some(id=>!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))throw Error('Invalid fixture ID.');
 const sql=`DELETE FROM public.media_assets WHERE owner_id IN (${userIds.map(id=>`'${id}'::uuid`).join(',')});`;
 const result=spawnSync('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:30000});
 if(result.status!==0)throw Error('Local synthetic media cleanup failed.');
}
