// Het script van app/weeklog.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
//
// Sinds 22/12/2026 is er geen formulier meer: enkel de schil, de taal en een knop naar het Dagboek.
import {mountShell} from '/assets/ui/shell.js';
import {vertaalPagina} from '/assets/ui/taal.js';
await mountShell({active:'vandaag'});
vertaalPagina(document);
