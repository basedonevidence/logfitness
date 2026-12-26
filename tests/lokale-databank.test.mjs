import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Op Windows is node_modules/.bin/supabase een script voor een andere shell: Node kan dat daar niet starten, en dan zegt
// de app dat de databank niet draait terwijl ze wel draait. Het programma zelf starten met Node werkt overal.
test('het programma van Supabase wordt gestart op een manier die ook op Windows werkt',()=>{
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),bron=lees('scripts/local-db.mjs'),{bin}=JSON.parse(lees('node_modules/supabase/package.json'));
 assert.doesNotMatch(bron,/\.bin\//);
 assert.ok(bron.includes(`spawnSync(process.execPath,['node_modules/supabase/${bin.supabase}'`),'het pad volgt het pakket van Supabase');
});
