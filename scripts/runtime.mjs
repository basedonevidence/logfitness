// Optioneel slot: zet MDK_VERCEL_PROJECT_ID en een publicatie kan alleen naar dat ene Vercel-project.
export function assertHostedIsolation(env){
  if(env.VERCEL!=='1')return;
  if(env.MDK_VERCEL_PROJECT_ID&&env.VERCEL_PROJECT_ID!==env.MDK_VERCEL_PROJECT_ID)throw new Error('Publicatie geblokkeerd: dit is niet het project uit MDK_VERCEL_PROJECT_ID.');
  if(env.MDK_MODE!=='staging'||!env.MDK_SUPABASE_URL||!env.MDK_SUPABASE_PUBLISHABLE_KEY)throw new Error('Publicatie vereist expliciete configuratie van een aparte Loggen 2-database.');
  const url=new URL(env.MDK_SUPABASE_URL);
  if(url.protocol!=='https:'||['localhost','127.0.0.1','[::1]','geblokkeerdeproductie.supabase.co','geblokkeerdeoudeproductie.supabase.co'].includes(url.hostname))throw new Error('Publicatie mag geen lokale of bestaande MDK-database gebruiken.');
}
export function runtimeConfig(env = process.env) {
  assertHostedIsolation(env);
  const mode = env.MDK_MODE || 'local';
  const supabaseUrl = env.MDK_SUPABASE_URL || 'http://127.0.0.1:54321';
  const supabasePublishableKey = env.MDK_SUPABASE_PUBLISHABLE_KEY || '';
  if (!['local', 'staging'].includes(mode)) throw new Error('MDK_MODE moet local of staging zijn.');
  const url = new URL(supabaseUrl);
  if (url.hostname === 'geblokkeerdeproductie.supabase.co') throw new Error('De productie-database is geblokkeerd in deze ontwikkelbuild.');
  if (mode === 'local' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Local vereist een lokale database.');
  if (mode === 'staging' && url.protocol !== 'https:') throw new Error('Staging vereist HTTPS.');
  if (supabasePublishableKey.startsWith('sb_secret_')) throw new Error('Gebruik uitsluitend een publishable key.');
  if (supabasePublishableKey.startsWith('eyJ')) {
    try { if (JSON.parse(Buffer.from(supabasePublishableKey.split('.')[1], 'base64url')).role !== 'anon') throw new Error(); }
    catch { throw new Error('Geen geldige publieke anon key.'); }
  }
  return { mode, supabaseUrl: url.origin, supabasePublishableKey, configured: Boolean(supabasePublishableKey) };
}
