import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
// Fixed local Docker container only. No remote URL, project ref, or credentials accepted.
const result=spawnSync('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:readFileSync(new URL('../supabase/tests/rls.sql',import.meta.url)),stdio:['pipe','inherit','inherit'],timeout:60000});
if(result.error)console.error(result.error.message);
process.exit(result.status??1);
