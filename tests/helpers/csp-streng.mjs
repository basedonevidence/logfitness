// De browsersuite draait onder de strenge beveiligingskop voor scripts (doorlichting M2, 27/11/2026).
// Elke spec start haar eigen servertje met http.createServer. Dit bestand wordt door playwright.config.mjs
// geladen, in elk testproces, en zet op elk antwoord van zo'n servertje de script-src uit vercel.json als echte
// kop: een script dat de kop zou weigeren, werkt dan ook in de tests niet. Alleen script-src: de rest van de kop
// noemt het adres van de gehoste databank, en de tests praten met de lokale.
import http from 'node:http';
import {readFileSync} from 'node:fs';
const vercel=JSON.parse(readFileSync(new URL('../../vercel.json',import.meta.url),'utf8'));
// Sinds fase 2 (22/12/2026) staat de strenge script-src in de echte kop; de tests nemen die regel over.
const kop=vercel.headers.find(h=>h.source==='/(.*)').headers.find(h=>h.key==='Content-Security-Policy')?.value||'';
export const STRENGE_KOP=(kop.split(';').map(d=>d.trim()).find(d=>d.startsWith('script-src '))||(()=>{throw new Error('vercel.json heeft geen script-src');})());
if(!http.createServer.mdkStreng){
 const echt=http.createServer;
 http.createServer=function(...args){
  const i=args.findIndex(a=>typeof a==='function');
  if(i>=0){const luister=args[i];args[i]=function(req,res){res.setHeader('Content-Security-Policy',STRENGE_KOP);return luister.call(this,req,res);};}
  return echt.apply(this,args);
 };
 http.createServer.mdkStreng=true;
}
