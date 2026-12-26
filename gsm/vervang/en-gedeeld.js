// Komt in de plaats van assets/i18n/en-gedeeld.js: hetzelfde woordenboek, met de teksten van de telefoon erbij.
import vanDeApp from '/assets/i18n/en-gedeeld.js';
import { ENGELS } from '../teksten.js';

export default { ...vanDeApp, ...ENGELS };
