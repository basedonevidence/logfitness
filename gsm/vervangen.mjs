// Wat gsm/bouw.mjs in de app vervangt voor de telefoon: hele teksten (teksten.js), en hieronder enkele stukken code en
// vaste zinnen. De bestanden van de app blijven zoals ze zijn; de vervanging gebeurt terwijl er gebouwd wordt.
//
// Past een regel niet meer op de app, dan stopt de bouw en zegt ze welke. tests/gsm-bouw.test.mjs kijkt hetzelfde na.
import { TEKSTEN } from './teksten.js';

const BRUSSEL = "timeZone:'Europe/Brussels'", BRUSSEL_SPATIE = "timeZone: 'Europe/Brussels'";
// De app van MDK rekent in Belgische tijd. Op een telefoon telt de klok van de telefoon. Op drie plaatsen blijft Brussel
// staan, omdat er daar enkel een datum getoond wordt en geen uur: shell.js, progressie-tekst.js en deelkaart-model.js.
const eigenKlok = (bestand, oud = BRUSSEL) => ({ bestand, oud, nieuw: 'timeZone:undefined' });

export const STUKKEN = Object.freeze([
  eigenKlok('assets/ui/datum.js'),
  eigenKlok('assets/ui/offline-balk.js'),
  eigenKlok('assets/services/core.js', BRUSSEL_SPATIE),
  eigenKlok('assets/features/client/vraag-model.js'),
  eigenKlok('assets/features/client/photo-flow.js'),
  eigenKlok('assets/features/client/pagina-voeding.js'),
  eigenKlok('assets/features/client/account.js'),
  eigenKlok('assets/features/client/meal-review-model.js', BRUSSEL_SPATIE),
  eigenKlok('lib/server/log-handler.mjs'),
  // Het dagboek staat ook zonder internet gewoon bewaard: er is geen server waar het nog naartoe moet.
  { bestand: 'assets/features/client/pagina-daglog.js', oud: "stand={soort:navigator.onLine===false?'toestel':'bewaard'};", nieuw: "stand={soort:'bewaard'};" },
  // Het startscherm meldt de service worker aan (verbinding.js), de andere schermen niet. Die sturen wie nog niet begon
  // meteen door, en gaat een scherm weg terwijl de service worker start, dan blijft hij in Safari soms voorgoed hangen.
  { bestand: 'assets/ui/pwa.js', oud: "register('/sw.js',{scope:'/',type:'module',updateViaCache:'none'})", nieuw: 'getRegistration()' },
  // De back-up gaat langs het deelmenu van de telefoon, met downloaden als dat er niet is.
  { bestand: 'assets/features/client/account.js', oud: "const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));", nieuw: "await (await import('/gsm/scherm/backup.js')).bewaarBackup(data);" },
  { bestand: 'assets/features/client/account.js', oud: "const a=document.createElement('a');a.href=url;a.download=`mdk-gegevens-${data.gemaakt.slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);", nieuw: '' },
  // MDK bewaart hier geen gesprekken.
  { bestand: 'assets/features/client/more.js', oud: "<p>${t('Bewaart MDK je gesprekken, dan staat daar ook bij wat je bij Over jou invulde, en je gewicht.')}</p>", nieuw: '' },
  { bestand: 'assets/features/client/mdktje-voorstel.js', oud: 'kcal stel ik hier niet voor. Bespreek dat met ${coach}.`', nieuw: 'kcal stel ik hier niet voor.`' },
  { bestand: 'assets/features/client/mdktje-voorstel.js', oud: 'kcal verschil in één keer stel ik hier niet voor. Bespreek dat met ${coach}.`', nieuw: 'kcal verschil in één keer stel ik hier niet voor.`' },
  { bestand: 'assets/features/client/mdktje-voorstel.js', oud: 'Vraag het opnieuw of bespreek het met ${coach}.`', nieuw: 'Vraag het opnieuw.`' },
  // De regels voor de AI: geen coach om naar door te verwijzen.
  { bestand: 'lib/server/vraag-masterprompt.mjs', oud: 'wie ze kan lezen, of Max meeleest of wat ermee gebeurt', nieuw: 'wie ze kan lezen of wat ermee gebeurt' },
  { bestand: 'lib/server/vraag-masterprompt.mjs', oud: 'naar zijn doelen in de app of naar Max.', nieuw: 'naar zijn doelen in de app.' },
  { bestand: 'lib/server/vraag-masterprompt.mjs', oud: '(Voeding en Training), of dat hij het aan Max vraagt.', nieuw: '(Voeding en Training).' },
  { bestand: 'lib/server/vraag-masterprompt.mjs', oud: 'meld het aan Max of een arts.', nieuw: 'vraag raad aan een arts.' },
  { bestand: 'lib/server/ai-model.mjs', oud: 'hoort de klant een arts of de coach te raadplegen', nieuw: 'hoort de klant een arts te raadplegen' },
  { bestand: 'lib/server/ai-model.mjs', oud: 'verwijs dan naar een arts of de coach', nieuw: 'verwijs dan naar een arts' },
  { bestand: 'lib/server/ai-model.mjs', oud: 'verwijs je naar je coach of een arts', nieuw: 'verwijs je naar een arts' },
  { bestand: 'lib/server/ai-model.mjs', oud: '(zelf instellen in Kompas of afstemmen met je coach)', nieuw: '(zelf instellen bij Voeding)' },
  { bestand: 'lib/server/ai-taal.mjs', oud: 'the client should consult a doctor or the coach', nieuw: 'the client should consult a doctor' },
  { bestand: 'lib/server/ai-taal.mjs', oud: 'then refer to a doctor or the coach and give', nieuw: 'then refer to a doctor and give' },
  { bestand: 'lib/server/ai-taal.mjs', oud: 'you refer to your coach or a doctor', nieuw: 'you refer to a doctor' },
  { bestand: 'lib/server/ai-taal.mjs', oud: '(set them yourself in Kompas or agree them with your coach)', nieuw: '(set them yourself under Nutrition)' },
]);

// Het vaste antwoord op de vraag waar de gegevens naartoe gaan. Op de telefoon gaat de vraag rechtstreeks naar de
// AI-dienst, met de sleutel van de gebruiker, en leest niemand mee.
export const ZINNEN = Object.freeze([
  { bestand: 'lib/server/vraag-masterprompt.mjs', naam: 'PRIVACY_ZIN', nieuw: 'Je vraag gaat rechtstreeks van je telefoon naar een AI-dienst, met je eigen sleutel. Je doelen en je logboek gaan mee, zonder je naam. Stuur je een foto of schermafbeelding, dan bekijkt dezelfde AI-dienst ze één keer. De app bewaart ze niet: in je gesprek blijft alleen een beschrijving staan. Een foto van eten die je aan je dag toevoegt, blijft wel bij die maaltijd. Je gesprekken staan enkel op je telefoon, tot je ze wist. Er leest niemand mee. Bij Meer, onder Wat het MDK’tje mag zien, zet je het uit.' },
  { bestand: 'lib/server/vraag-masterprompt.mjs', naam: 'PRIVACY_ZIN_EN', nieuw: 'Your question goes straight from your phone to an AI service, with your own key. Your goals and logbook go along, without your name. If you send a photo or screenshot, the same AI service looks at it once. The app does not keep it: only a description stays in your conversation. A photo of food that you add to your day does stay with that meal. Your conversations are only on your phone, until you erase them. Nobody reads along. You turn it off under More, in What MDK’tje can see.' },
  { bestand: 'lib/server/vraag-masterprompt.mjs', naam: 'PRIVACY_ZIN_FR', nieuw: 'Ta question va directement de ton téléphone à un service d’IA, avec ta propre clé. Tes objectifs et ton journal sont envoyés aussi, sans ton nom. Si tu envoies une image, le même service d’IA la regarde une seule fois. L’app ne la garde pas : seule une description reste dans ta conversation. Une photo de nourriture que tu ajoutes à ta journée reste, elle, avec ce repas. Tes conversations restent uniquement sur ton téléphone, jusqu’à ce que tu les effaces. Personne d’autre ne les lit. Tu le désactives sous Meer, dans Wat het MDK’tje mag zien.' },
]);

const vanDeApp = bestand => /^(assets|lib)\/.+\.m?js$/.test(bestand) && !/^assets\/(i18n|vendor)\//.test(bestand);
const tel = (tekst, stuk) => tekst.split(stuk).length - 1;
export const html = tekst => tekst.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Eén vervanger per bouw: hij onthoudt welke regels ergens pasten, zodat `ongebruikt()` op het einde zegt wat er niet
// meer klopt. Een stuk of een zin die niet precies zo vaak in haar bestand staat als verwacht, geeft meteen een fout.
export function maakVervanger() {
  const geraakt = new Set(), gezien = new Set();
  const naam = regel => regel.naam ? `${regel.bestand}: ${regel.naam}` : `${regel.bestand}: ${regel.oud.slice(0, 80)}`;
  return {
    script(bestand, bron) {
      if (!vanDeApp(bestand)) return bron;
      let uit = bron; gezien.add(bestand);
      for (const regel of STUKKEN) if (regel.bestand === bestand) {
        const keer = tel(uit, regel.oud); if (keer !== 1) throw new Error(`gsm/vervangen.mjs past niet meer: staat ${keer} keer in ${naam(regel)}`);
        uit = uit.replace(regel.oud, () => regel.nieuw);
      }
      for (const regel of ZINNEN) if (regel.bestand === bestand) {
        const zin = new RegExp(`^export const ${regel.naam}='[^'\\n]*';$`, 'gm'), keer = (uit.match(zin) || []).length;
        if (keer !== 1) throw new Error(`gsm/vervangen.mjs past niet meer: staat ${keer} keer in ${naam(regel)}`);
        uit = uit.replace(zin, () => `export const ${regel.naam}=${JSON.stringify(regel.nieuw)};`);
      }
      for (const [oud, nieuw] of TEKSTEN) for (const teken of ["'", '"', '`']) {
        const heel = teken + oud + teken; if (!uit.includes(heel)) continue;
        uit = uit.replaceAll(heel, () => JSON.stringify(nieuw)); geraakt.add(oud);
      }
      return uit;
    },
    pagina(bron) {
      let uit = bron;
      for (const [oud, nieuw] of TEKSTEN) for (const [voor, na] of [['>', '<'], ['="', '"']]) {
        const heel = voor + html(oud) + na; if (!uit.includes(heel)) continue;
        uit = uit.replaceAll(heel, () => voor + html(nieuw) + na); geraakt.add(oud);
      }
      return uit;
    },
    ongebruikt: () => [...TEKSTEN.filter(([oud]) => !geraakt.has(oud)).map(([oud]) => `gsm/teksten.js: ${oud}`), ...[...STUKKEN, ...ZINNEN].filter(regel => !gezien.has(regel.bestand)).map(naam)],
  };
}
