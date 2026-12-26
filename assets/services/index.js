import { supabase, huidigeSessie, vereisSessie, runtime, kopieOpslag, zonderVerbinding } from '../supabase.js';
import { maakLeeslaag, sleutelVoorLijst, lijstBinnenGrenzen } from './kopie.js';
import { AppError, binnenTijd, createServices, today as vandaag } from './core.js';
import { createLogApi } from './log-api.js';
import { metVertaling, metVertalingAlle } from './taal-brug.js';
export { today, AppError } from './core.js';
export { searchBrandFoods, lookupBarcode } from './food.js';
export { askQuestion, questionStatus, listChats, getChat, saveChat, deleteChat } from './vraag.js';
export { exportMijnGegevens, verwijderMijnAccount } from './account.js';
export { getKenmerken, saveKenmerken } from './kenmerken.js';
export { leesVoorkeuren, bewaarVoorkeur } from './voorkeuren.js';
// Elke functie die een pagina uit de datalaag oproept, gaat door metVertaling: een Engelstalige klant krijgt de
// foutmelding in het Engels (taal-brug.js). In het Nederlands en op de coachkant zijn het de functies zelf.
export const getSession = metVertaling(huidigeSessie), requireSession = metVertaling(vereisSessie);
export const getRuntimeConfig = () => runtime;
// Bij "Blokkeer alle cookies" gooit Safari al bij het aanspreken van de opslag. Dan moet deze module
// toch laden, zodat de pagina naar het inlogscherm kan doorsturen en daar uitleg geeft.
const veiligeOpslag = naam => { try { return window[naam]; } catch { return null; } };
const geheugenOpslag = () => Object.create({ getItem(k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
const logApi = createLogApi({ haalToken: async () => (await supabase?.auth.getSession())?.data?.session?.access_token || null });
// Een uitgerekende stand van de server (11/12/2026), bv. leesStand('doelen', { vandaag }): de regels staan op de
// server, de pagina toont alleen. Gooit een AppError als de server niet bereikbaar is.
export const leesStand = metVertaling((actie, vraag) => logApi.lees(actie, vraag));
const services = metVertalingAlle(createServices({
  client: supabase,
  getSession: huidigeSessie,
  storages: typeof window === 'undefined' ? [] : [veiligeOpslag('localStorage'), veiligeOpslag('sessionStorage')].filter(Boolean),
  navigate: path => { if (typeof location !== 'undefined') location.href = path; },
  // Daglog, voeding, workout en meting schrijven via de server (10/12/2026): daar draait de inhoudscontrole.
  logApi,
}));
export const { listClients, listRecords, listClientRecords, listKompasAccess, listClientProgramRates, saveRecord, deleteRecord, saveProgram, listFeedback, saveFeedback, setKompasMode, saveCustomFood, saveCustomExercise, deleteCustomFood, deleteCustomExercise } = services;
// Een schema en de doelen schrijft de app zelf in de databank. Komt er geen antwoord, dan geeft ze het na 20 seconden op,
// net als bij alles wat via de server gaat (log-api.js): anders blijft het venster vaststaan op "Bewaren…". Daarna opnieuw
// bewaren kan altijd: een schema houdt zijn nummer, en doelen zijn gewoon een nieuwe versie.
export const { saveKompasProgram, saveKompasTargets, saveKompasDoelen } = metVertalingAlle(binnenTijd({
  saveKompasProgram: services.saveKompasProgram, saveKompasTargets: services.saveKompasTargets, saveKompasDoelen: services.saveKompasDoelen,
}));
// De kopie op het toestel (08/12/2026, kopie.js): het schema, de eigen oefeningen en de trainingsgeschiedenis van
// de klant zelf. Met verbinding komt alles van de server en wordt de kopie ververst; zonder verbinding toont de
// app de kopie en zegt de balk bovenaan van wanneer ze is (assets/ui/offline-balk.js).
const meldKopie = op => {
  if (typeof window === 'undefined') return;
  if (!(window.__mdkKopieOp < op)) window.__mdkKopieOp = op;
  window.dispatchEvent(new CustomEvent('mdk-kopie', { detail: { op: window.__mdkKopieOp } }));
};
// Voor een pagina die wil weten of een mislukte bewaring aan de verbinding ligt (de workoutpagina bij het afronden).
export const geenVerbinding = zonderVerbinding;
// Een pagina die zelf iets van het toestel toont (de dagen van de voedingspagina), zegt hier van wanneer het is:
// de balk bovenaan toont dan dezelfde regel als bij een kopie uit deze laag.
export const meldStandOpToestel = meldKopie;
export const metKopie = maakLeeslaag({ opslag: kopieOpslag, getSession: huidigeSessie, zonderVerbinding, meld: meldKopie });
const eigen = (userId, sessie) => !userId || userId === sessie.user.id;
export const listPrograms = metVertaling(metKopie(services.listPrograms, ([userId], sessie) => eigen(userId, sessie) ? 'programs' : null));
export const listCustomExercises = metVertaling(metKopie(services.listCustomExercises, () => 'custom-exercises'));
// De lijsten van de klant zelf (09/12/2026): trainingen, dagboek, metingen en feedback. Welke vraag een kopie
// krijgt en onder welke naam, staat in kopie.js (sleutelVoorLijst); de grenzen worden op de kopie toegepast.
export const listAllRecords = metVertaling(metKopie(services.listAllRecords,
  ([naam, opties = {}], sessie) => eigen(opties.userId, sessie) ? sleutelVoorLijst(naam, opties, vandaag()) : null,
  (rijen, [, opties = {}]) => lijstBinnenGrenzen(rijen, opties)));
// Het beginscherm: het overzicht van de dag en de Kompas-status. Het overzicht houdt de voeding van de dag waarop
// het opgehaald is; het beginscherm telt zelf alleen wat de datum van vandaag draagt.
export const getClientOverview = metVertaling(metKopie(services.getClientOverview, ([userId], sessie) => eigen(userId, sessie) ? 'overview' : null));
export const getKompasAccess = metVertaling(metKopie(services.getKompasAccess, ([userId], sessie) => eigen(userId, sessie) ? 'kompas-access' : null));
// Voeding (09/12/2026): de doelen en de eigen voedingsmiddelen. De dagen zelf bewaart de voedingspagina.
export const getTargets = metVertaling(metKopie(services.getTargets, ([userId], sessie) => eigen(userId, sessie) ? 'targets' : null));
export const listCustomFoods = metVertaling(metKopie(services.listCustomFoods, () => 'custom-foods'));
// De uitgerekende kaarten van versie 1.1 (22/12/2026, kaarten.js en docs/api-app11.md): het Dagboek, Progressie, het
// eerste bericht van het MDK’tje en wat je vaak eet. Pas geladen als een pagina ernaar vraagt.
let kaarten = null;
async function uitKaarten(naam, args) {
  kaarten ??= import('./kaarten.js').then(module => module.maakKaarten({ logApi, metKopie })).catch(() => {
    kaarten = null;
    throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.', 'SERVICE_ERROR');
  });
  return (await kaarten)[naam](...args);
}
export const getDagboekKaart = metVertaling((...args) => uitKaarten('getDagboekKaart', args));
export const bewaarDagboek = metVertaling((...args) => uitKaarten('bewaarDagboek', args));
export const getProgressie = metVertaling((...args) => uitKaarten('getProgressie', args));
export const getProgressieGewicht = metVertaling((...args) => uitKaarten('getProgressieGewicht', args));
export const getProgressieKracht = metVertaling((...args) => uitKaarten('getProgressieKracht', args));
export const getOpeningen = metVertaling((...args) => uitKaarten('getOpeningen', args));
export const getEtenVaak = metVertaling((...args) => uitKaarten('getEtenVaak', args));
// Uitloggen wist ook de kopie, voor de datalaag naar het beginscherm gaat.
export const signOut = metVertaling(async (...args) => { await Promise.race([kopieOpslag.wisAlles(), new Promise(klaar => setTimeout(klaar, 800))]); return services.signOut(...args); });

import { createOutbox } from './outbox.js';
export const outbox = typeof window === 'undefined' ? null : metVertalingAlle(createOutbox({ storage: veiligeOpslag('localStorage') || geheugenOpslag(), saveRecord, saveDagboek: bewaarDagboek }));
