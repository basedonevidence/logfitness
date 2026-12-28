// De woorden die op de telefoon anders zijn. Daar is geen coach, geen account en geen wachtwoord, en alles blijft op het
// toestel. Elke regel: [zoals het in de app staat, wat er op de telefoon komt, het Engels daarvan].
//
// gsm/bouw.mjs zet de tweede tekst in de plaats van de eerste, overal waar ze als hele tekst in een script of een pagina
// staat. De app zelf verandert niet. Past iemand een van die teksten in de app aan, dan stopt de bouw en faalt
// tests/gsm-bouw.test.mjs: neem de nieuwe tekst dan hier over.
export const TEKSTEN = Object.freeze([
  // Meer en Mijn gegevens
  ['Account en gegevens', 'Mijn gegevens', 'My data'],
  ['Account en gegevens | MDK', 'Mijn gegevens | MDK', 'My data | MDK'],
  ['Wachtwoord, downloaden, verwijderen', 'Back-up bewaren of alles wissen', 'Save a back-up or erase everything'],
  ['Mijn gegevens downloaden', 'Back-up bewaren', 'Save a back-up'],
  ['Alles wat van jou in de app staat, in één bestand', 'Je logboek en je gesprekken met de AI, zonder foto’s', 'Your log and your AI chats, without photos'],
  ['Wat we bewaren en hoe lang', 'Wat op je telefoon blijft', 'What stays on your phone'],
  ['Account verwijderen', 'Alles wissen', 'Erase everything'],
  ['Je account en je gegevens in de app', 'Alles wat je logde, op dit toestel', 'Everything you logged, on this device'],
  ['Je account en je gegevens in de app worden gewist. Dat kan je niet terugdraaien.', 'Alles wat je logde, wordt gewist van dit toestel. Dat kan je niet terugdraaien.', 'Everything you logged is erased from this device. You cannot undo that.'],
  ['Gekozen bij Account en gegevens.', 'Gekozen bij Mijn gegevens.', 'Chosen under My data.'],
  // Dagboek, voeding en training
  ['Iets voor je coach', 'Notitie', 'Note'],
  ['Leeg laten betekent geen doel voor dat onderdeel. Je coach ziet elke nieuwe versie; fase, focus en afspraken blijven bij je coach.', 'Leeg laten betekent geen doel voor dat onderdeel.', 'Leaving a field empty means no target for that part.'],
  ['Doelen opgeslagen. Je coach ziet de nieuwe versie ook.', 'Doelen opgeslagen.', 'Targets saved.'],
  ['Deze maaltijdfoto is niet beschikbaar voor je account.', 'Deze maaltijdfoto is er niet meer.', 'This meal photo is no longer there.'],
  ['Tip van je coach: {tip}', 'Tip: {tip}', 'Tip: {tip}'],
  // De chat
  ['Jouw MDK’tje staat nog niet aan. Stel je vraag voorlopig aan je coach.', 'Jouw MDK’tje staat nog niet aan. Vul je sleutel in bij Meer, AI.', 'Your MDK’tje is not switched on yet. Enter your key under More, AI.'],
  ['Jouw MDK’tje is even niet beschikbaar. Stel je vraag gerust aan je coach.', 'Jouw MDK’tje is even niet beschikbaar. Probeer het straks opnieuw.', 'Your MDK’tje is not available for a moment. Try again later.'],
  ['Je hebt het voorbije uur veel vragen gesteld. Probeer het straks opnieuw, of stel je vraag aan je coach.', 'Je hebt het voorbije uur veel vragen gesteld. Probeer het straks opnieuw.', 'You have asked a lot of questions in the past hour. Try again later.'],
  ['Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder, of stel je vraag aan je coach.', 'Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder.', 'You have asked a lot of questions today. You can continue tomorrow.'],
  ['Op deze vraag kan ik hier geen antwoord geven. Stel ze gerust aan je coach.', 'Op deze vraag kan ik geen antwoord geven.', 'I cannot answer this question.'],
  ['Je hebt nog geen actief schema. Je coach zet er een voor je klaar.', 'Je hebt nog geen actief schema.', 'You do not have an active programme yet.'],
  ['Vraag het opnieuw of bespreek het met Max.', 'Vraag het opnieuw.', 'Ask again.'],
  // De toestemming voor de AI. Hier is geen coach die het MDK’tje iets over je logboek vraagt.
  ['MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)', 'MDK’tje en AI-advies gebruiken mijn logboek (Anthropic, VS)', 'MDK’tje and AI advice use my logbook (Anthropic, US)'],
  // Lukt het bewaren niet, dan ligt dat hier nooit aan de verbinding. En wie de opslag van de browser leegmaakt, is alles kwijt.
  ['Je browser kan de registratie niet veilig bewaren. Maak browseropslag vrij en probeer opnieuw.', 'Er is geen plaats om dit te bewaren. Maak eerst een back-up bij Meer, Mijn gegevens.', 'There is no room to save this. First save a back-up under More, My data.'],
  ['1 registratie wacht op verbinding.', '1 registratie is nog niet bewaard.', '1 entry is not saved yet.'],
  ['{n} registraties wachten op verbinding.', '{n} registraties zijn nog niet bewaard.', '{n} entries are not saved yet.'],
  ['wacht op verbinding', 'nog niet bewaard', 'not saved yet'],
  ['Toegevoegd, wacht op verbinding', 'Nog niet bewaard', 'Not saved yet'],
]);

// Wat enkel op de telefoon staat, met het Engels. De Nederlandse tekst is de sleutel, zoals in assets/i18n.
export const EIGEN_ENGELS = Object.freeze({
  // Het beginscherm (gsm/scherm/start.html en start.js)
  'Zet de app eerst op je beginscherm. Daarna open je ze met het icoon.': 'First put the app on your home screen. After that, open it with the icon.',
  'Tik in Safari op de menuknop bij het adres en kies “Deel”. Zie je de deelknop al staan, tik dan daarop.': 'In Safari, tap the menu button next to the address and choose “Share”. If you already see the share button, tap that.',
  'Scrol omlaag en kies “Zet op beginscherm”. Laat “Open als webapp” aan staan en tik op “Voeg toe”.': 'Scroll down and choose “Add to Home Screen”. Leave “Open as Web App” on and tap “Add”.',
  'Tik in Chrome naast het adres op de drie puntjes.': 'In Chrome, tap the three dots next to the address.',
  'Kies “Installeren en snelkoppeling maken” en tik op “Installeren”.': 'Choose “Install and create shortcut” and tap “Install”.',
  'Open LogFitness met het nieuwe icoon.': 'Open LogFitness with the new icon.',
  'Op mijn beginscherm zetten': 'Put it on my home screen',
  'Nu niet': 'Not now',
  'Opnieuw proberen': 'Try again',
  'Open deze pagina in {browser}.': 'Open this page in {browser}.',
  'een gewoon venster van Safari of Chrome': 'a normal Safari or Chrome window',
  'Tik op de drie puntjes in de hoek.': 'Tap the three dots in the corner.',
  'Kies openen in je browser.': 'Choose to open it in your browser.',
  'Link kopiëren': 'Copy link',
  'Link gekopieerd.': 'Link copied.',
  'Hoe heet je?': 'What is your name?',
  'Voornaam': 'First name',
  'Waarmee begin je?': 'What do you want to start with?',
  'In de fitness': 'At the gym',
  '2 trainingen met toestellen en dumbbells': '2 workouts with machines and dumbbells',
  'Thuis': 'At home',
  '2 trainingen zonder materiaal': '2 workouts without equipment',
  'Zelf een schema maken': 'Build your own programme',
  'Je kiest je oefeningen': 'You choose your exercises',
  'Beginnen': 'Start',
  'Back-up terugzetten': 'Restore a back-up',
  'App klaarzetten…': 'Getting the app ready…',
  'Het klaarzetten brak af. Kijk je internet na en probeer het opnieuw.': 'Getting ready was interrupted. Check your internet connection and try again.',
  'App klaarzetten… {deel}%': 'Getting the app ready… {deel}%',
  'Dit duurt lang. Sluit de app en open ze opnieuw.': 'This is taking a long time. Close the app and open it again.',
  'Dit lukte niet: {fout}': 'This did not work: {fout}',
  // De namen in het startschema (gsm/scherm/startschemas.js)
  'Beginnen in de fitness': 'Starting at the gym',
  'Beginnen thuis': 'Starting at home',
  'Training A': 'Workout A',
  'Training B': 'Workout B',
  // De AI met een eigen sleutel (gsm/scherm/ai.html, ai-pagina.js en ai.js)
  'AI': 'AI',
  'Staat aan met je eigen sleutel': 'On, with your own key',
  'Aanzetten met je eigen sleutel': 'Turn on with your own key',
  'AI aanzetten': 'Turn on AI',
  'Maak een account bij Claude Console en koop tegoed. Laat automatisch bijvullen uit staan.': 'Create a Claude Console account and buy credits. Leave auto-reload off.',
  'Maak een sleutel en kopieer ze.': 'Create a key and copy it.',
  'Kom terug en plak ze hier.': 'Come back and paste it here.',
  'Claude Console openen': 'Open Claude Console',
  'Je sleutel': 'Your key',
  'De AI staat aan. Je sleutel staat enkel op dit toestel.': 'AI is on. Your key is only on this device.',
  'Sleutel verwijderen': 'Remove key',
  'Sleutel nakijken…': 'Checking your key…',
  'Deze sleutel werkt niet. Kopieer ze opnieuw.': 'This key does not work. Copy it again.',
  'Geen verbinding met Claude. Probeer het straks opnieuw.': 'No connection to Claude. Try again later.',
  'Je sleutel werkt niet meer. Vul een nieuwe in bij Meer, AI.': 'Your key no longer works. Enter a new one under More, AI.',
  'Deze sleutel geldt voor je hele organisatie. Maak een nieuwe en kies bij Scope een workspace, zoals Default.': 'This key covers your whole organization. Create a new one and pick a workspace under Scope, such as Default.',
  'Je tegoed bij Claude is op. Koop nieuw tegoed in Claude Console.': 'You are out of Claude credits. Buy more in Claude Console.',
  'Je uitgavengrens bij Claude is bereikt. Je kunt ze aanpassen in Claude Console.': 'You reached your Claude spend limit. You can change it in Claude Console.',
  // Meer
  'Broncode': 'Source code',
  'LogFitness is open source': 'LogFitness is open source',
  // Meldingen van de databank op het toestel (gsm/dienst en gsm/scherm/verbinding.js)
  'Open deze app in een gewoon venster van Safari of Chrome.': 'Open this app in a normal Safari or Chrome window.',
  'Geen internet. Probeer het opnieuw.': 'No internet. Try again.',
  'Dit lukte niet.': 'This did not work.',
  'Dit zit niet in de versie op je toestel.': 'This is not part of the version on your phone.',
  'Dit is geen back-up van deze app.': 'This is not a back-up of this app.',
  'Deze back-up is beschadigd.': 'This back-up is damaged.',
  'Er staan al gegevens op dit toestel. Wis die eerst.': 'There is already data on this device. Erase it first.',
  'De gegevens op dit toestel antwoorden niet.': 'The data on this device is not responding.',
  'Bewaren op het toestel is afgebroken.': 'Saving on this device was interrupted.',
  'Er is geen plaats meer op dit toestel.': 'There is no room left on this device.',
  'Deze foto staat niet op dit toestel.': 'This photo is not on this device.',
  // Redenen waarom een voorstel van de AI niet kan (assets/features/client/mdktje-voorstel.js, met de grenzen ingevuld)
  'Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor.': 'I do not propose a target below 1200 or above 6000 kcal here.',
  'Meer dan 750 kcal verschil in één keer stel ik hier niet voor.': 'I do not propose a change of more than 750 kcal in one go here.',
});

export const ENGELS = Object.freeze({ ...Object.fromEntries(TEKSTEN.map(([, nieuw, engels]) => [nieuw, engels])), ...EIGEN_ENGELS });
