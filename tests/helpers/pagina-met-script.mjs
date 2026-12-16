// Sinds 27/11/2026 staat het script van een pagina niet meer in de pagina zelf maar in een eigen bestand
// (beveiligingskop zonder 'unsafe-inline', doorlichting M2). Veel tests lezen een pagina en haar script als één
// tekst. metScript() zet het script terug op zijn plaats in de tekst, zodat die tests blijven nakijken wat ze
// nakeken: de opmaak van de pagina, met daarin het script dat ze laadt.
import {readFileSync} from 'node:fs';
const WORTEL=new URL('../../',import.meta.url);
export const PAGINASCRIPT=/<script type="module" src="(\/assets\/features\/(?:client\/pagina-[a-z]+|coach\/doc|voordeur)\.js)"><\/script>/g;
const KOP=/^\/\/ Het script van [^\n]*\n\/\/ uit een pagina meer[^\n]*\n/;
export const metScript=html=>String(html).replace(PAGINASCRIPT,(_,pad)=>`<script type="module">\n${readFileSync(new URL(`.${pad}`,WORTEL),'utf8').replace(KOP,'')}  </script>`);
