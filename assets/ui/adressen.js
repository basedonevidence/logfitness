// Adressen die op meer dan één scherm staan (22/12/2026): de groep op Skool (beginscherm en Hulp), het mailadres en het
// privacybeleid. Het inlogscherm draagt het adres van Skool in zijn HTML; tests/meer.test.mjs houdt de twee gelijk.
import {taal} from './taal.js';
export const SKOOL_ADRES='https://www.skool.com/meer-dan-krachttraining-6412/about';
export const MAIL_ADRES='info@example.com';
// Wie de app in het Engels gebruikt, leest ook het privacybeleid in het Engels.
export const privacyAdres=()=>taal()==='en'?'/privacy-en.html':'/privacy.html';
