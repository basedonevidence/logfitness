// Komt in de plaats van assets/supabase.js: dezelfde uitvoer, maar elk verzoek wordt op de telefoon beantwoord
// (gsm/scherm/verbinding.js). tests/gsm-bouw.test.mjs houdt de namen van de uitvoer gelijk.
//
// Er is één vaste gebruiker, zonder inlogscherm. Een kopie voor zonder verbinding is niet nodig: alles staat al hier.
import { createClient } from '/assets/vendor/supabase-js.mjs';
import { createSessionReader, validateRuntime } from '/assets/services/session-core.js';
import { geheugenKopie, veiligeKopie } from '/assets/services/kopie.js';
import { CONFIG } from '../config.js';
import { maakLokaleClient } from '../scherm/verbinding.js';

export const runtime = validateRuntime(CONFIG);
export const SUPABASE_URL = runtime.supabaseUrl;
export const supabase = maakLokaleClient(createClient, `mdk-v2-${new URL(SUPABASE_URL).host}-auth`);
export const kopieOpslag = veiligeKopie(geheugenKopie());
export const zonderVerbinding = async () => false;
export const huidigeSessie = createSessionReader(supabase, {});
export async function vereisSessie() {
  const sessie = await huidigeSessie();
  if (!sessie) { location.href = '/app/start.html'; return null; }
  return sessie;
}
