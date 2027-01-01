// De lijntekeningen van de app: de tegels van het beginscherm en, sinds 22/12/2026 (nr. 5 van de werklijst), dezelfde
// tekeningen in het menu onderaan. Eigen tekeningen, geen bibliotheek en geen afbeeldingen. Kleur en lijndikte staan in
// de stijl: home-tegels.css voor de tegels, stijl.css voor het menu (.nav-icon). Versiering: schermlezers slaan ze over.
//
// De drie van de tegels komen uit de schets van Maxime "Opstelling app 2" (18/11/2026: "telkens met een logo bij en het
// grootste onderdeel van de knop, dan het woord eronder"); de stijl koos Maxime dezelfde dag uit vijf voorstellen:
// "stijl 1 lijn", een dunne gele lijntekening.
const svg=binnen=>`<svg class="home-icoon-svg" viewBox="0 0 64 64" focusable="false" aria-hidden="true">${binnen}</svg>`;
export const HOME_ICONEN=Object.freeze({
 // Een halter, schuin zoals in de schets: een stang met aan elke kant een grote en een kleine schijf.
 workouts:svg('<g transform="rotate(-45 32 32)"><path d="M19 32H45"/><rect x="11" y="17" width="8" height="30" rx="4"/><rect x="45" y="17" width="8" height="30" rx="4"/><rect x="4" y="23" width="7" height="18" rx="3.5"/><rect x="53" y="23" width="7" height="18" rx="3.5"/></g>'),
 // Een open dagboek: twee bladzijden, geschreven regels links en een vinkje rechts voor de check-in.
 dagboek:svg('<path d="M32 17.4C26 12.8 16 11.8 7 14.2V49C16 46.6 26 47.6 32 52.2C38 47.6 48 46.6 57 49V14.2C48 11.8 38 12.8 32 17.4ZM32 17.4V52.2"/><path class="hi-fijn" d="M11.4 21.4C15.6 20.6 20.2 21.2 24.4 23.2M11.4 28.4C15.6 27.6 20.2 28.2 24.4 30.2M11.4 35.4C14.6 34.8 17.8 35 20.8 36"/><path class="hi-vink" d="M43.4 30.4L47.2 34.6L53.6 26.4"/>'),
 // Een appel met een steeltje en een blad.
 voeding:svg('<path d="M32 21.4C26.8 16.6 15.4 16.8 12.8 28.8C10.2 41.2 18.2 56.6 26 56.6C28.6 56.6 30 55.4 32 55.4C34 55.4 35.4 56.6 38 56.6C45.8 56.6 53.8 41.2 51.2 28.8C48.6 16.8 37.2 16.6 32 21.4Z"/><path d="M32 21.2C31.8 17.4 32.8 14.2 35 11.6"/><path class="hi-fijn" d="M35.4 16.6C36.2 10.6 41.2 7.2 47.2 7.6C46.8 13.6 41.4 17.4 35.4 16.6Z"/>'),
});
// Het menu onderaan. Training en Voeding dragen de tekening van hun tegel; de andere zijn op dezelfde manier getekend,
// op een vak van 24 bij 24.
const klein=binnen=>`<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">${binnen}</svg>`;
export const MENU_ICONEN=Object.freeze({
 // Klant
 vandaag:klein('<path d="M4 11.2 12 4l8 7.2V19a1 1 0 0 1-1 1h-4.2v-5.6H9.2V20H5a1 1 0 0 1-1-1z"/>'),
 training:HOME_ICONEN.workouts,
 voeding:HOME_ICONEN.voeding,
 progressie:klein('<path d="M4 5v14h16M7.5 14.5l3.8-4.6 3 2.8L19.5 7"/>'),
 meer:klein('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3.4"/>'),
 // Coach en beheer
 klanten:klein('<circle cx="9" cy="8.4" r="3.4"/><path d="M3 19.4c.6-3.8 3-5.6 6-5.6s5.4 1.8 6 5.6M15.6 5.4a3.2 3.2 0 0 1 0 6M17.6 14.4c2 .7 3.1 2.4 3.5 5"/>'),
 oefeningen:klein('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M10.2 9.2v5.6l4.6-2.8z"/>'),
 account:klein('<circle cx="12" cy="8.4" r="3.6"/><path d="M5 19.6c.7-4 3.5-5.8 7-5.8s6.3 1.8 7 5.8"/>'),
 zaken:klein('<path d="M5 20V5.4a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1V20M14 10h4a1 1 0 0 1 1 1v9M3.5 20h17M8 8.4h3M8 12h3M8 15.6h3"/>'),
 terug:klein('<path d="M9.4 5.6 4 11l5.4 5.4M4 11h10.4a5.6 5.6 0 0 1 5.6 5.6v2"/>'),
});
// Iemand die stapt: beweging op de doelkaart van het beginscherm en op de kalender van Progressie.
export const WANDELAAR='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><circle cx="13.2" cy="3.9" r="1.9"/><path d="M12.4 8.6 10.8 14l3.4 2.9 1.2 4.6M10.8 14l-1.2 4-2.9 3.2M8 12.4l.9-3 3.5-.8 2.2 2.9 2.8 1"/></svg>';
