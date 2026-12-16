import fs from 'node:fs';
import * as M from './mdktje.js';
import {STANDEN,VARIANTEN,TUSSENDOOR,KLEIN} from './mdktje-standen.js';
import {FEESTDAGEN} from './mdktje-feestdagen.js';
const css=fs.readFileSync('assets/ui/mdktje.css','utf8');
const echt=h=>h==='groet'||!h?'neer':h;
const armen={},hoeken={},handen={};
for(const h of Object.keys(M.HOUDINGEN)){hoeken[h]=M.hoekVan(h);for(const k of ['L','R'])armen[`${k}|${h}`]=M.armDeel(k,h);}
for(const s of Object.values(STANDEN))for(const k of ['L','R']){const a=s.a['arm'+k]||{};if(!a.hand)continue;const h=echt(a.houding);if(h==='geen')continue;const d=M.armDeel(k,h);handen[`${a.hand}|${k}|${h}`]=M.HAND[a.hand](d.hx,d.hy,k==='L'?1:-1);}
const data={standen:STANDEN,varianten:VARIANTEN,klein:KLEIN,feestdagen:FEESTDAGEN,lijf:M.LIJF,benen:M.BENEN,armen,hoeken,handen,opLijf:M.OP_LIJF,los:M.LOS,ogen:M.OGEN,oog:M.OOG,
 hoofd:M.HOOFD,bovenHoofd:M.BOVEN_HOOFD,armBoven:M.ARM_BOVEN,benenBij:M.BENEN_BIJ,stilHouding:M.STIL_HOUDING,lijfStand:M.LIJF_STAND};
const json=JSON.stringify(data);
if(json.includes('"""')||css.includes('"""'))throw new Error('raw string');
const camel=n=>n.replace(/-([a-z0-9])/g,(_,c)=>c.toUpperCase());
const cases=Object.keys(STANDEN).map(n=>`    case ${camel(n)} = "${n}"`).join('\n');
const uit=`// GEGENEREERD uit de web-app (assets/ui/mdktje.js, mdktje-standen.js, mdktje-feestdagen.js, mdktje.css). Niet met de
// hand wijzigen: verandert het figuurtje in de web-app, dan wordt dit bestand opnieuw uit die bronnen gemaakt.
// Zo is het MDK'tje in de iPhone-app letterlijk dezelfde tekening (dezelfde SVG-paden) met dezelfde bewegingen
// (dezelfde keyframes en tijden) als in de web-app. De motor die dit tekent, staat in MDKtjeMotor.swift.
import Foundation

/// Alle standen en animaties van het MDK'tje, met de naam van de web-app als waarde.
enum MDKtjeStand: String, CaseIterable, Identifiable, Sendable {
${cases}
    var id: String { rawValue }
}

enum MDKtjeGegevens {
    /// De stijl en de bewegingen: assets/ui/mdktje.css, letterlijk.
    static let css = #"""
${css}
"""#
    /// De standen, de uitwerkingen per scenario, de feestdagen en de tekening in stukken (JSON).
    static let json = #"""
${json}
"""#
}
`;
fs.writeFileSync('ios/MDKLoggen/MDKtjeGegevens.swift',uit);
// Referentie voor de controle: elke stand als SVG (zonder en met een feestdag), en overgangen.
const ref={stand:{},feest:{},overgang:{}};
const namen=Object.keys(STANDEN);
for(const n of namen)ref.stand[n]=M.standSvg(STANDEN[n].a,null);
for(const [k,f] of Object.entries(FEESTDAGEN))for(const n of namen)ref.feest[`${k}|${n}`]=M.standSvg(STANDEN[n].a,{op:f.op,los:f.los});
for(const b of ['rust','rust-kijk','laat','laat-deken','record-podium','ochtend'])for(const n of namen){ref.overgang[`${b}>${n}`]=M.overgangSvg(STANDEN[b].a,STANDEN[n].a,null);ref.overgang[`${n}>${b}`]=M.overgangSvg(STANDEN[n].a,STANDEN[b].a,{op:['kerstmuts'],los:['sneeuw']});}
fs.writeFileSync('ref.json',JSON.stringify(ref));
console.log(namen.length,'standen',Object.keys(handen).length,'handen',json.length,'tekens json',TUSSENDOOR.length,'tussendoor');
