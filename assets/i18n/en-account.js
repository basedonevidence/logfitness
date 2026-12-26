// Woordenboek Nederlands → Engels voor de klant-app, fase 3 (19/11/2026). Zelfde regels als assets/i18n/en.js:
// de Nederlandse tekst is de sleutel, precies zoals ze in de code of de HTML staat; Brits Engels, nuchter, geen
// emoji en geen gedachtestreepjes.
//
// Dit deel: de taalkeuze rechtsboven, de accountpagina, de coachfeedback en de brug naar het kookboek. De metingen staan
// sinds 22/12/2026 bij het Dagboek (en-dagboek.js): dezelfde kaart, dezelfde woorden.
// tests/taal-account.test.mjs eist dat elke tekst van die schermen hier staat en dat hier niets ongebruikts staat.
// Niet vertaald: wat de coach schreef, en een toestemmingstekst uit een eerdere registratie die hier niet (meer) staat.
export default {
 // --- De taalkeuze rechtsboven (assets/ui/taalknop.js) ---
 'Taal':'Language',
 'Je keuze kon niet worden bewaard.':'Your choice could not be saved.',
 'Wat je op deze pagina invulde en nog niet bewaarde, gaat verloren als je van taal wisselt. Toch wisselen?':'Anything you entered on this page and have not saved yet will be lost if you switch language. Switch anyway?',

 // --- Account en gegevens (app/account.html, account.js, consent-model.js; sinds 22/12/2026 in gewone taal) ---
 'Account en gegevens | MDK':'Account and data | MDK',
 'Account en gegevens':'Account and data',
 'Meer':'More',
 'Je instellingen laden…':'Your settings are loading…',
 'Opnieuw proberen':'Try again',
 // Wachtwoord, downloaden (AVG art. 15 en 20), verwijderen (art. 17).
 'Wachtwoord':'Password',
 'Instellen of wijzigen':'Set or change',
 'Mijn gegevens downloaden':'Download my data',
 'Alles wat van jou in de app staat, in één bestand':'Everything the app holds about you, in one file',
 'Account verwijderen':'Delete account',
 'Je account en je gegevens in de app':'Your account and your data in the app',
 'Je account en je gegevens in de app worden gewist. Dat kan je niet terugdraaien.':'Your account and your data in the app will be erased. You cannot undo this.',
 'Typ VERWIJDER':'Type VERWIJDER',
 'Definitief verwijderen':'Delete permanently',
 // De twee onderwerpen en hun tekst (consent-model.js). De keuze wordt bewaard met de Nederlandse tekst.
 'Waarvoor je gegevens dienen':'What your data is used for',
 'Je kiest voor elk apart, en je kan je keuze altijd veranderen.':'You choose for each one separately, and you can always change your choice.',
 'Gegevens voor je coaching':'Data for your coaching',
 'Gegevens voor systeemverbetering':'Data to improve the system',
 // De tekst van voor 22/12/2026: ze staat nog bij eerdere keuzes, onder "Wat je toen las".
 'Mijn coach mag mijn voedings-, trainings-, gewichts-, slaap- en welzijnsgegevens, waaronder gezondheidsgegevens, gebruiken voor mijn coaching. Hieronder valt computerondersteuning met AI voor samenvattingen en aandachtspunten. Mijn coach bepaalt de opvolging.':'My coach may use my nutrition, training, weight, sleep and wellbeing data, including health data, for my coaching. This includes computer support with AI for summaries and points of attention. My coach decides on the follow-up.',
 'MDK Coaching BV mag een gepseudonimiseerde kopie van mijn logs gebruiken voor verbetering van het coachingsysteem en algemene statistieken. Deze kopie bevat geen naam, e-mailadres, telefoonnummer, foto’s of vrije tekst. Alleen mijn coach kan de code aan mij koppelen. Deze keuze staat los van mijn coaching.':'MDK Coaching BV may use a pseudonymised copy of my logs to improve the coaching system and for general statistics. This copy contains no name, email address, phone number, photos or free text. Only my coach can link the code to me. This choice is separate from my coaching.',
 // De stand van een keuze.
 'Nu: {stand}, sinds {datum}':'Now: {stand}, since {datum}',
 'Je koos nog niet':'You have not chosen yet',
 'Toegestaan':'Allowed',
 'Niet toegestaan':'Not allowed',
 'Ingetrokken':'Withdrawn',
 'Niet gekozen':'Not chosen',
 'Ik geef toestemming':'I give consent',
 'Geen toestemming':'No consent',
 'Keuzes bewaren':'Save choices',
 'Bewaren…':'Saving…',
 'Je keuzes zijn bewaard.':'Your choices have been saved.',
 'Kies voor beide onderwerpen of je toestemming geeft.':'For both subjects, choose whether you give consent.',
 'Je keuzes zijn niet bewaard. {fout}':'Your choices were not saved. {fout}',
 'We weten niet of je keuzes bewaard zijn. Kijk of je verbinding hebt en laad ze opnieuw.':'We do not know whether your choices were saved. Check that you are connected and load them again.',
 'Opnieuw laden':'Reload',
 // Je eerdere keuzes, achter een tik.
 'Je eerdere keuzes':'Your earlier choices',
 '{datum}, {uur}':'{datum}, {uur}',
 'Datum onbekend':'Date unknown',
 'Aan':'On',
 'Uit':'Off',
 'Wat je toen las':'What you read at the time',
 'Versie {versie}':'Version {versie}',
 'onbekend':'unknown',
 'Gekozen bij Account en gegevens.':'Chosen under Account and data.',
 'Gekozen bij Meer.':'Chosen under More.',
 'Gekozen in de chat met je MDK’tje.':'Chosen in the chat with your MDK’tje.',
 'Gekozen in het venster over AI.':'Chosen in the window about AI.',
 'Waar je dit koos, is niet bewaard.':'Where you chose this was not recorded.',
 'De tekst van toen is niet bewaard.':'The text from that time was not kept.',
 'Meer tonen':'Show more',

 // --- Van je coach (app/feedback.html, feedback.js) ---
 'Van je coach | MDK':'From your coach | MDK',
 'Van je coach':'From your coach',
 'Berichten laden…':'Messages are loading…',
 'Jouw volgende stap':'Your next step',
 'Nog geen bericht. Schrijft je coach iets, dan lees je het hier.':'No message yet. When your coach writes something, you will read it here.',
 'Naar je dagboek':'To your journal',

 // --- De brug naar het kookboek (app/kookboek.html, kookboek-handoff.js, kookboek-model.js) ---
 'Kookboek | MDK':'Cookbook | MDK',
 'Kookboek':'Cookbook',
 'Je kookboek gaat open.':'Your cookbook is opening.',
 'Even geduld, we loggen je in.':'One moment, we are logging you in.',
 'Terug naar vandaag':'Back to today',
 'Open het kookboek':'Open the cookbook',
 'Het kookboek staat open.':'The cookbook is open.',
 'Je bent ingelogd.':'You are logged in.',
 'Het kookboek opende in een apart venster. Sluit je dat met Klaar, dan kom je hier terug.':'The cookbook opened in a separate window. Close it with Done and you will come back here.',
 'Het kookboek opent nu.':'The cookbook is opening now.',
 'Kookboek opnieuw openen':'Open the cookbook again',
 'Het kookboek staat klaar, de doorlogin nog niet.':'The cookbook is ready, the automatic login is not yet.',
 'Probeer het straks opnieuw. Logde je al eerder in het kookboek in, dan kun je daar ook een inlogcode aanvragen met het e-mailadres van je account.':'Try again later. If you have logged in to the cookbook before, you can also request a login code there with the email address of your account.',
 'Je sessie is verlopen.':'Your session has expired.',
 'Log opnieuw in en probeer het dan nog eens.':'Log in again and then try once more.',
 'Even wachten.':'Please wait a moment.',
 'Je probeerde het net al een paar keer. Wacht een paar minuten en probeer dan opnieuw.':'You just tried a few times. Wait a few minutes and then try again.',
 'Geen verbinding.':'No connection.',
 'Controleer je internetverbinding en probeer opnieuw.':'Check your internet connection and try again.',
 'Automatisch inloggen lukte niet.':'Automatic login did not work.',
};
