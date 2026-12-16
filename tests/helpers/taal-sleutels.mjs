// Hulp voor de volledigheidstests van de woordenboeken (fase 2 van de taalkeuze). Haalt elke letterlijke sleutel
// uit een script of een pagina: t('...'), meervoud(n,'...','...'), data-t, data-t-html en data-t-attr. Dezelfde
// regels als in tests/taal.test.mjs (fase 1), hier gedeeld zodat elk deel zijn eigen test kan hebben.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {metScript} from './pagina-met-script.mjs';
export const lees=pad=>metScript(readFileSync(new URL(`../../${pad}`,import.meta.url),'utf8'));
const ontsnap=tekst=>tekst.replace(/\\(['"\\])/g,'$1');
export function sleutelsUitScript(bron){
 const uit=[];
 for(const m of bron.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g))uit.push(ontsnap(m[2]));
 for(const m of bron.matchAll(/\bmeervoud\(\s*[^,()]+,\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*,\s*(['"])((?:\\.|(?!\3)[^\\])*)\3/g))uit.push(ontsnap(m[2]),ontsnap(m[4]));
 return uit;
}
export function sleutelsUitPagina(html){
 const uit=[];
 for(const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\sdata-t(?=[\s>])[^>]*>([^<]*)</g))uit.push(m[2].trim());
 for(const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\sdata-t-html(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g))uit.push(m[2].trim());
 for(const m of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*\sdata-t-attr="([^"]*)"[^>]*>/g)){
  for(const naam of m[1].split(',').map(deel=>deel.trim()).filter(Boolean)){
   const waarde=m[0].match(new RegExp(`\\s${naam}="([^"]*)"`));
   assert.ok(waarde,`data-t-attr noemt ${naam}, maar het element heeft dat attribuut niet`);
   uit.push(waarde[1]);
  }
 }
 return uit;
}
// De volledigheidstest van één deel. scripts: bestanden waarin t(...) staat; paginas: HTML-bestanden (hun vaste
// tekst met data-t én de t(...) in hun inline scripts tellen mee); dynamisch: sleutels die via een variabele door
// t() gaan, door de test zelf uit hun bron gehaald; elders: sleutels van dit deel die ook in een ander woordenboek
// mogen staan en daar al gebruikt worden (zelden nodig).
export function controleerDeel({naam,woordenboek,scripts=[],paginas=[],dynamisch=[],minimum=1}){
 const gebruikt=new Map();
 for(const pad of scripts)for(const sleutel of sleutelsUitScript(lees(pad)))gebruikt.set(sleutel,pad);
 for(const pad of paginas){const bron=lees(pad);for(const sleutel of [...sleutelsUitPagina(bron),...sleutelsUitScript(bron)])gebruikt.set(sleutel,pad);}
 for(const sleutel of dynamisch)gebruikt.set(sleutel,'dynamisch');
 assert.ok(gebruikt.size>=minimum,`${naam}: slechts ${gebruikt.size} sleutels gevonden`);
 for(const pad of [...scripts,...paginas])assert.ok([...gebruikt.values()].includes(pad),`${pad}: geen enkele sleutel gevonden`);
 const ontbreekt=[...gebruikt.keys()].filter(sleutel=>!Object.prototype.hasOwnProperty.call(woordenboek,sleutel));
 assert.deepEqual(ontbreekt,[],`deze teksten staan niet in het woordenboek ${naam}`);
 const ongebruikt=Object.keys(woordenboek).filter(sleutel=>!gebruikt.has(sleutel));
 assert.deepEqual(ongebruikt,[],`deze sleutels van het woordenboek ${naam} worden nergens gebruikt`);
 return gebruikt;
}
// De regels voor de vertalingen zelf: gewone tekst, zelfde plaatshouders en opmaak, geen emoji, geen gedachtestreepjes.
export function controleerVertalingen(naam,woordenboek){
 const plaatshouders=tekst=>[...String(tekst).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(m=>m[1]).sort();
 const tags=tekst=>[...String(tekst).matchAll(/<\/?([a-z][a-z0-9]*)\b/g)].map(m=>m[0]).sort();
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(typeof en,'string',`${naam}: ${nl}`);assert.ok(en.trim().length>0,`${naam}: lege vertaling voor ${nl}`);
  assert.deepEqual(plaatshouders(en),plaatshouders(nl),`${naam}: andere plaatshouders in "${nl}"`);
  assert.deepEqual(tags(en),tags(nl),`${naam}: andere opmaak in "${nl}"`);
  assert.doesNotMatch(en,/[\u2014\u2013]/,`${naam}: geen gedachtestreepje in "${en}"`);
  assert.doesNotMatch(en,/\p{Extended_Pictographic}/u,`${naam}: geen emoji in "${en}"`);
 }
}
