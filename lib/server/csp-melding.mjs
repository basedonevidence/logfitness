// Meldingen van de browser over de beveiligingskop voor scripts (doorlichting M2, 27/11/2026).
// De echte kop draagt report-uri naar deze route (fase 2, zie scripts/sync-csp.mjs): de browser stuurt hier een
// bericht voor elk script dat hij weigert. Zonder aanmelding, want de browser stuurt het zelf. Er wordt niets bewaard:
// één korte regel naar het logboek van de server, zonder zoekdeel van adressen (daar kan een klant-id in staan)
// en zonder stukken code.
const MAX_BYTES=8192,VELDEN=120;
const kort=waarde=>String(waarde??'').slice(0,VELDEN);
// Alleen oorsprong en pad: geen zoekdeel, geen anker.
export function zonderZoekdeel(adres){
 const tekst=String(adres??'');
 try{const u=new URL(tekst);return kort(u.origin==='null'?`${u.protocol}`:u.origin+u.pathname);}catch{return kort(tekst.split(/[?#]/)[0]);}
}
// Beide vormen die browsers sturen: {"csp-report":{...}} en de lijst van de Reporting API.
export function leesMeldingen(tekst){
 let data;try{data=JSON.parse(tekst);}catch{return [];}
 const lijst=Array.isArray(data)?data.map(r=>r?.body):[data?.['csp-report']];
 return lijst.filter(r=>r&&typeof r==='object').slice(0,5).map(r=>({
  pagina:zonderZoekdeel(r['document-uri']??r.documentURL),
  geweigerd:zonderZoekdeel(r['blocked-uri']??r.blockedURL),
  regel:kort(r['effective-directive']??r.effectiveDirective??r['violated-directive']),
  bron:zonderZoekdeel(r['source-file']??r.sourceFile),
  lijn:Number(r['line-number']??r.lineNumber)||null,
 }));
}
async function lichaam(req){
 const delen=[];let totaal=0;
 for await(const deel of req){totaal+=deel.length;if(totaal>MAX_BYTES)return null;delen.push(deel);}
 return Buffer.concat(delen).toString('utf8');
}
export function createCspMeldingHandler({log=regel=>console.error(regel)}={}){
 return async function cspMelding(req,res){
  const klaar=status=>{res.writeHead(status,{'Cache-Control':'no-store'});res.end();};
  if(req.method!=='POST')return klaar(405);
  let tekst;try{tekst=await lichaam(req);}catch{return klaar(400);}
  if(tekst===null)return klaar(413);
  for(const melding of leesMeldingen(tekst))log(`csp-melding ${JSON.stringify(melding)}`);
  return klaar(204);
 };
}
