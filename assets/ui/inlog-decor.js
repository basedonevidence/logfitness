// Het sterrenveld en het draaiende merk op de twee inlogschermen. Stond tot 27/11/2026 als twee scriptblokken
// in de pagina's zelf (doorlichting M2).
import {startSterrenveld} from '/assets/ui/particles.js';
import {vervangLogo} from '/assets/ui/logo3d.js';
startSterrenveld(document.getElementById('sterrenveld'));
vervangLogo(document.querySelector('.inlog-merk'));
