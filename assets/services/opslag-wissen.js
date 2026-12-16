// Wat er op het toestel blijft staan als een sessie verlopen of ingetrokken is (27/11/2026, doorlichting M3).
//
// Uitloggen wist alles van de app. Een sessie die vanzelf afloopt, liet tot nu alles staan: de chatgeschiedenis, de
// voeding van de laatste dagen, de klantenlijst van de coach. Wie het toestel daarna in handen krijgt, leest dat mee.
// Zodra een pagina merkt dat er geen sessie meer is, gaat daarom alles weg dat de app zelf opnieuw kan ophalen.
//
// Wat blijft, is wat alleen op het toestel bestaat of niets over de persoon zegt:
// - invoer die nog niet verstuurd is (wachtrij, concepten, een lopende training): na opnieuw aanmelden gaat de klant
//   verder waar hij was. Elke sleutel draagt het id van de gebruiker, een ander account krijgt ze niet te zien;
// - de aanmelding zelf: de code die onderweg is, de gedeelde maaltijd die na het aanmelden opent, de sessiesleutel
//   van de aanmelddienst (die ruimt zijn eigen sleutel op);
// - voorkeuren: taal, weergave van de klantenlijst, welke animaties al gespeeld zijn.
// Een nieuwe sleutel die hier niet bij staat, wordt gewist: vergeten is dus de veilige kant.
export const APP_VOORVOEGSELS = Object.freeze(['mdk-', 'mdk_', 'mdk2-', 'mdk2:']);
export const BLIJFT_NA_VERLOPEN = Object.freeze([
  'mdk-v2-',
  'mdk2-pending-', 'mdk2-daglog-concept-', 'mdk2-weeklog-concept-', 'mdk2:metingen:concept:', 'mdk2-maaltijdtekst-', 'mdk2-photo-', 'mdk2-wo-',
  'mdk2-login-wacht', 'mdk2-shared-meal', 'mdk2-opslagproef', 'mdk-vorige',
  'mdk2-taal', 'mdk2-coach-roster-density', 'mdk2-coach-roster-view', 'mdk2-mdktje-', 'mdk2-spierkaart-lichaam',
]);
export const isAppSleutel = sleutel => typeof sleutel === 'string' && APP_VOORVOEGSELS.some(voor => sleutel.startsWith(voor));
export const blijftNaVerlopen = sleutel => BLIJFT_NA_VERLOPEN.some(voor => sleutel.startsWith(voor));

// Geeft het aantal gewiste sleutels terug. Elke toegang staat in try/catch: Safari gooit al bij het lezen een fout als
// de browser niets mag bewaren, en dat mag de weg naar het inlogscherm nooit versperren.
export function wisNaVerlopenSessie(opslagen = []) {
  let gewist = 0;
  for (const opslag of opslagen) {
    let sleutels = [];
    try { if (opslag) sleutels = Object.keys(opslag); } catch { continue; }
    for (const sleutel of sleutels) {
      if (!isAppSleutel(sleutel) || blijftNaVerlopen(sleutel)) continue;
      try { opslag.removeItem(sleutel); gewist++; } catch { /* opslag geblokkeerd */ }
    }
  }
  return gewist;
}
