// De beveiligingskop voor scripts (doorlichting M2, 27/11/2026).
// Geen enkele pagina heeft nog een eigen scriptblok, op drie vaste stukjes in de kop van de klantpagina's na
// (de vroege configuratie, het onthouden van wat iemand al invult, en de letters die de telefoon volgen; dat laatste
// staat ook op het inlogscherm, zie sync-klant-schil.mjs). Die blijven in de pagina omdat ze moeten lopen voor er iets
// getekend wordt. De kop laat ze toe met hun vingerafdruk (sha256): wijzigt
// er één teken, dan weigert de browser het script. Daarom zet dit script de vingerafdrukken in vercel.json en
// faalt tests/csp.test.mjs zolang de pagina's en vercel.json niet gelijk lopen.
//   node scripts/sync-csp.mjs
// Fase 1 (27/11/2026): de strenge regel stond in Content-Security-Policy-Report-Only en weigerde nog niets.
// Fase 2 (22/12/2026): dezelfde script-src staat in de echte kop, zonder
// 'unsafe-inline'. De browser weigert nu elk ander script in de pagina en meldt dat op /api/v2/csp-melding
// (report-uri in de echte kop). De aparte meldkop is daarmee overbodig en verdwijnt.
import {readFileSync,writeFileSync,readdirSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
export const MELDKOP='Content-Security-Policy-Report-Only',MELDADRES='/api/v2/csp-melding';
export const vingerafdruk=tekst=>`'sha256-${createHash('sha256').update(tekst,'utf8').digest('base64')}'`;
// Elk scriptblok zonder src in een pagina, en elke handler die als attribuut in de opmaak staat.
export const scriptblokken=html=>[...String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(m=>!/\bsrc\s*=/.test(m[1])&&m[2].trim()).map(m=>m[2]);
export const handlers=html=>[...String(html).matchAll(/<[a-z][^<>]*?\s(on[a-z]+)\s*=\s*["']/gi)].map(m=>m[1]);
export function paginas(map=root){
 const uit=['index.html','privacy.html','privacy-en.html'];
 for(const dir of ['app','coach','beheer'])for(const naam of readdirSync(join(map,dir)).sort())if(naam.endsWith('.html'))uit.push(`${dir}/${naam}`);
 return uit;
}
export const vingerafdrukken=(map=root)=>[...new Set(paginas(map).flatMap(pad=>scriptblokken(readFileSync(join(map,pad),'utf8'))).map(vingerafdruk))].sort();
export const scriptSrc=(afdrukken=vingerafdrukken())=>["'self'","'wasm-unsafe-eval'",...afdrukken].join(' ');
export const KOP='Content-Security-Policy';
/** Zet in de echte kop de script-src van vandaag en report-uri achteraan; de andere regels blijven staan. */
export function zetScriptSrc(vercel,src=scriptSrc()){
 const koppen=vercel.headers.find(h=>h.source==='/(.*)').headers,kop=koppen.find(h=>h.key===KOP);
 if(!kop)throw new Error('vercel.json heeft geen Content-Security-Policy');
 const regels=kop.value.split(';').map(d=>d.trim()).filter(Boolean).filter(d=>!d.startsWith('report-uri '));
 const i=regels.findIndex(d=>d.startsWith('script-src '));
 if(i<0)throw new Error('de Content-Security-Policy heeft geen script-src');
 regels[i]=`script-src ${src}`;
 kop.value=[...regels,`report-uri ${MELDADRES}`].join('; ');
 const meld=koppen.findIndex(h=>h.key===MELDKOP);
 if(meld>=0)koppen.splice(meld,1);
 return vercel;
}
export function syncCsp(){
 const pad=join(root,'vercel.json'),oud=readFileSync(pad,'utf8'),nieuw=JSON.stringify(zetScriptSrc(JSON.parse(oud)),null,2)+'\n';
 if(nieuw!==oud)writeFileSync(pad,nieuw);
 return nieuw!==oud;
}
const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks)console.log(`${vingerafdrukken().length} vaste scriptblokken in de kop; vercel.json ${syncCsp()?'bijgewerkt':'liep al gelijk'}.`);
