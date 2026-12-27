// De AI op de telefoon. Dezelfde handlers als op de server
// (lib/server/ai-handler.mjs en vraag-handler.mjs), maar ze draaien in het scherm en praten rechtstreeks met Claude, met
// de sleutel die de gebruiker zelf invulde. Er zit geen sleutel in de app en er komt niemand tussen.
//
// Anthropic raadt een sleutel in een browser af, omdat wie de pagina opent ze anders uit de code kan halen. Hier staat
// ze niet in de code: iedereen vult de zijne in. Wie dat doet, zet best een uitgavengrens op zijn account.
import Anthropic from '@anthropic-ai/sdk';
import { createAiHandler } from '../../lib/server/ai-handler.mjs';
import { createVraagHandler, STANDAARD_MODEL } from '../../lib/server/vraag-handler.mjs';
import { claudeFetch } from '../../lib/server/claude-vertaling.mjs';

const claude = (apiKey, fetch) => new Anthropic({ apiKey, fetch, dangerouslyAllowBrowser: true, maxRetries: 1, fetchOptions: { credentials: 'omit', referrerPolicy: 'no-referrer' } });
// Een sleutel die bij het maken "Organization" kreeg bij Scope: Claude wil er dan bij elke vraag een workspace bij.
const zonderWorkspace = (status, tekst) => status === 400 && /anthropic-workspace-id/i.test(tekst);
// Werkt deze sleutel? De lijst met modellen opvragen is gratis.
export async function proefSleutel(apiKey, haal) {
  try { await claude(apiKey, haal).models.list({ limit: 1 }); return 'goed'; }
  catch (fout) { return fout?.status === 401 || fout?.status === 403 ? 'fout' : zonderWorkspace(fout?.status, fout?.message) ? 'organisatie' : 'geen-verbinding'; }
}
// Wat de gebruiker zelf moet oplossen: een sleutel die niet meer werkt, een leeg tegoed, zijn eigen grens of geen verbinding.
// De handlers zeggen dan "tijdelijk niet beschikbaar", want op een server gaat dat de klant niet aan. Hier wel.
export const PROBLEMEN = {
  sleutel: 'Je sleutel werkt niet meer. Vul een nieuwe in bij Meer, AI.',
  organisatie: 'Deze sleutel geldt voor je hele organisatie. Maak een nieuwe en kies bij Scope een workspace, zoals Default.',
  tegoed: 'Je tegoed bij Claude is op. Koop nieuw tegoed in Claude Console.',
  grens: 'Je uitgavengrens bij Claude is bereikt. Je kunt ze aanpassen in Claude Console.',
  verbinding: 'Geen verbinding met Claude. Probeer het straks opnieuw.',
};
async function welkProbleem(antwoord) {
  const fout = (await antwoord.clone().json().catch(() => null))?.error, tekst = String(fout?.message || '');
  if (antwoord.status === 401 || antwoord.status === 403) return 'sleutel';
  if (zonderWorkspace(antwoord.status, tekst)) return 'organisatie';
  if (antwoord.status === 402 || /credit balance is too low/i.test(tekst)) return 'tegoed';
  return /API usage limits/i.test(tekst) ? 'grens' : null;
}
export function maakAi({ client, apiKey, haal }) {
  let probleem = null;
  const luister = async (adres, opties) => {
    try { const antwoord = await haal(adres, opties); probleem = antwoord.ok ? null : await welkProbleem(antwoord); return antwoord; }
    catch (fout) { if (!opties?.signal?.aborted) probleem = 'verbinding'; throw fout; }
  };
  const fetchImpl = claudeFetch({ apiKey, client: apiKey ? claude(apiKey, luister) : null }), userClientForToken = async () => client;
  return {
    begin: () => { probleem = null; },
    probleem: () => PROBLEMEN[probleem] || null,
    ai: createAiHandler({ userClientForToken, serverClient: client, apiKey, fetchImpl }),
    vraag: createVraagHandler({ userClientForToken, apiKey, beeldSleutel: apiKey, model: STANDAARD_MODEL, fetchImpl, metFeiten: true }),
  };
}
