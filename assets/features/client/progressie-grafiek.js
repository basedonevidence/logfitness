// De grafieken van Progressie als tekst: de kleine op de vier kaarten en de grote op de detailpagina's (22/12/2026,
// werklijst nr. 16). Geel is wat telt: de lijn, en de staaf die de klant aantikte (anders de laatste). Gedempt is wat
// voorbij is, roze enkel voor voeding boven het doel, en elke macro heeft overal haar eigen kleur. Een doel is altijd een
// stippellijn. Zuivere functies: geen databank, geen scherm, geen taal; wie een grafiek toont, geeft de vertaalde tekst
// mee, en die wordt hier veilig gemaakt.
//
// Elke grote grafiek is tikbaar (23/12/2026, progressie-tik.js): een tik toont de waarde en de dag. Dezelfde maten als in
// de iPhone-app (ProgressieGrafiek.swift).
//
// Letters staan altijd als gewone tekst op de pagina, nooit in de tekening: een tekening krimpt mee op een smal
// scherm, en dan zakt de tekst onder 13 px (nr. 11).
import {escapeHtml as e} from '../../ui/shell.js';
import {schaal} from './progressie-grafiek-model.js';
const rond=v=>Math.round(v*100)/100;
const getallen=punten=>(Array.isArray(punten)?punten:[]).map(v=>typeof v==='number'&&Number.isFinite(v)?v:0);
const isDoel=doel=>typeof doel==='number'&&Number.isFinite(doel)&&doel>0;

// ---- klein, op een kaart -----------------------------------------------------------------------------------------
const BREED=104,HOOG=46;
export function kleineLijn(punten,{doel=null}={}){
 const p=(Array.isArray(punten)?punten:[]).filter(v=>typeof v==='number'&&Number.isFinite(v));
 if(p.length<2)return '';
 const alle=isDoel(doel)?[...p,doel]:p,top=Math.max(...alle),onder=Math.min(...alle);
 const y=v=>rond(4+(HOOG-8)*(top===onder?.5:1-(v-onder)/(top-onder))),x=i=>rond(4+(BREED-12)*i/(p.length-1));
 return `${isDoel(doel)?`<path class="mini-doel" d="M2 ${y(doel)}H${BREED-2}"/>`:''}<path class="mini-lijn" d="${p.map((v,i)=>`${i?'L':'M'}${x(i)} ${y(v)}`).join('')}"/><circle class="mini-punt" cx="${x(p.length-1)}" cy="${y(p.at(-1))}" r="4.2"/>`;
}
export function kleineStaaf(punten,{doel=null}={}){
 const p=getallen(punten);
 const top=Math.max(0,...p,isDoel(doel)?doel:0);
 if(p.length<2||!top)return '';
 const b=(BREED-4)/p.length,hoogte=v=>rond((HOOG-8)*v/top);
 return `${p.map((v,i)=>{const h=Math.max(2,hoogte(v));return `<rect class="mini-staaf${i===p.length-1?' mini-staaf--nu':''}" x="${rond(2+i*b+b*.14)}" y="${rond(HOOG-h)}" width="${rond(b*.72)}" height="${h}" rx="${rond(Math.min(4,b*.2))}"/>`;}).join('')}${isDoel(doel)?`<path class="mini-doel mini-doel--staaf" d="M0 ${rond(HOOG-hoogte(doel))}H${BREED}"/>`:''}`;
}
// De grafiek van een kaart zoals de server ze geeft: {vorm:'lijn'|'staaf', punten, doel}. Eén punt is nog geen verloop:
// dan staan enkel het getal en de zin er (docs/api-app11.md).
export function kleineGrafiek(grafiek){
 const tekening=grafiek?.vorm==='staaf'?kleineStaaf(grafiek.punten,grafiek):kleineLijn(grafiek?.punten,grafiek||{});
 return tekening?`<svg class="prog-mini" viewBox="0 0 ${BREED} ${HOOG}" aria-hidden="true">${tekening}</svg>`:'';
}

// ---- groot: wat elke grafiek deelt -------------------------------------------------------------------------------
// Wat er te lezen valt, staat als gegevens bij de figuur: {bij, x, reeksen:[{naam, kleur, tekst, y}]}, met per punt de dag
// (`bij`) en per reeks de waarde zoals ze in het vakje komt. `x` en `y` staan er enkel bij een lijn, van 0 tot 100. Een punt
// zonder waarde is er niet, en kan je dus niet kiezen.
const heeft=(gegevens,i)=>gegevens.reeksen.filter(reeks=>typeof reeks.tekst[i]==='string');
export const kiesbaar=gegevens=>gegevens.bij.map((_,i)=>i).filter(i=>heeft(gegevens,i).length);
// Wat een schermlezer hoort bij een punt: "13.254 kg, week van 12 okt", of de dag met elke waarde als er meer lijnen staan.
export function leesPunt(gegevens,i){
 const bij=gegevens.bij[i],waarden=heeft(gegevens,i);
 return (gegevens.reeksen.length>1?[bij,...waarden.map(r=>`${r.naam} ${r.tekst[i]}`)]:[...waarden.map(r=>r.tekst[i]),bij]).filter(Boolean).join(', ');
}
// Wat er bij het gekozen punt komt: het vakje met de waarde en de dag. Bij een lijn ook een dunne streep en het punt zelf; bij
// meer lijnen één kaartje met alle waarden, aan de kant waar de vinger niet staat.
export function keuzeLaag(gegevens,i){
 const waarden=heeft(gegevens,i),bij=e(gegevens.bij[i]),x=gegevens.x?`${gegevens.x[i]}%`:`calc((100% + 2px)*${Math.round(1e4*(i+.5)/gegevens.bij.length)/1e4} - 1px)`;
 const plek=gegevens.x?`<i class="prog-wijzer"></i>${waarden.map(r=>`<i class="prog-punt prog-punt--gekozen" style="--y:${r.y[i]}%;--kleur:${r.kleur}"></i>`).join('')}`:'';
 const vakje=gegevens.reeksen.length>1
  ?`<span class="prog-kaartje${gegevens.x[i]>50?' prog-kaartje--links':''}"><span>${bij}</span>${waarden.map(r=>`<span class="prog-kaartje-rij"><i style="--kleur:${r.kleur}"></i><span>${e(r.naam)}</span><b>${e(r.tekst[i])}</b></span>`).join('')}</span>`
  :`<span class="prog-wolk"><b>${e(waarden[0].tekst[i])}</b>${bij?`<span>${bij}</span>`:''}</span>`;
 return `<span class="prog-gekozen" style="--x:${x}">${plek}${vakje}</span>`;
}
// Het omhulsel van elke grote grafiek: het tikvlak (met plaats boven de tekening voor het vakje), een begin en een einde
// eronder. Een schermlezer en het toetsenbord stappen met de pijltjes van waarde naar waarde, te beginnen bij de laatste.
function figuur(soort,tekening,{gegevens,label,links,rechts,kleur=''}){
 const laatste=kiesbaar(gegevens).at(-1);
 return `<figure class="prog-grafiek prog-grafiek--${soort}" data-punten="${e(JSON.stringify(gegevens))}"${kleur?` style="--kleur:${kleur};--gedempt:${kleur}80"`:''}><div class="prog-plaat" data-schuif>${tekening}<span class="prog-stap" role="slider" tabindex="0" aria-label="${e(label)}" aria-valuemin="1" aria-valuemax="${gegevens.bij.length}" aria-valuenow="${laatste+1}" aria-valuetext="${e(leesPunt(gegevens,laatste))}"></span></div><figcaption aria-hidden="true"><span>${e(links)}</span><span>${e(rechts)}</span></figcaption></figure>`;
}

// ---- groot: een lijn ---------------------------------------------------------------------------------------------
// `vlak` = {lijn, punten, doel} in een vlak van 0 tot 100 (gewichtVlak, waardeVlak), `lees` = per punt van de lijn {lees, bij}.
// De tekening rekt mee met de breedte van het scherm; de dikte van de lijn en de grootte van de punten blijven gelijk.
const pad=lijn=>lijn.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join('');
export function groteLijn(vlak,{label='',doelTekst='',links='',rechts='',waarden=null,lees=[]}={}){
 if(!vlak?.lijn?.length)return '';
 const eind=vlak.lijn.at(-1),begin=vlak.lijn[0],doel=vlak.doel;
 // Het doel staat aan de kant waar de lijn niet loopt, zodat tekst en lijn elkaar niet raken.
 const onder=doel?(doel.y>=eind.y&&doel.y<88)||doel.y<12:false;
 // Bij een gewone lijn staan de eerste en de laatste waarde erbij, boven of onder hun punt.
 const bij=(p,tekst,kant)=>tekst?`<b class="prog-waarde prog-waarde--${kant}${p.y<18?' prog-waarde--onder':''}" style="left:${p.x}%;top:${p.y}%">${e(tekst)}</b>`:'';
 const tekening=`<div class="prog-vlak" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${doel?`<path class="prog-stippel" d="M0 ${doel.y}H100"/>`:''}${vlak.punten?.length?`<path class="prog-wegingen" d="${vlak.punten.map(p=>`M${p.x} ${p.y}h.01`).join('')}"/>`:''}<path class="prog-lijn" d="${pad(vlak.lijn)}"/></svg>${doel&&doelTekst?`<span class="prog-doeltekst${onder?' prog-doeltekst--onder':''}" style="top:${doel.y}%">${e(doelTekst)}</span>`:''}${waarden?bij(begin,waarden[0],'links')+bij(eind,waarden[1],'rechts'):''}<i class="prog-eind" style="left:${eind.x}%;top:${eind.y}%"></i></div>`;
 return figuur('lijn',tekening,{gegevens:{bij:lees.map(p=>p.bij),x:vlak.lijn.map(p=>p.x),reeksen:[{kleur:'var(--text)',tekst:lees.map(p=>p.lees),y:vlak.lijn.map(p=>p.y)}]},label,links,rechts});
}
// Een reeks getallen (één per keer) in hetzelfde vlak: gelijke stappen naar rechts, de schaal met wat lucht.
export function waardeVlak(waarden,{doel=null}={}){
 const p=(Array.isArray(waarden)?waarden:[]).filter(v=>typeof v==='number'&&Number.isFinite(v));
 if(p.length<2)return null;
 const alle=isDoel(doel)?[...p,doel]:p,top=Math.max(...alle),onder=Math.min(...alle),bereik=Math.max((top-onder)*1.7,Math.abs(top)*.06,1),boven=(top+onder)/2+bereik/2;
 const y=v=>rond(100*(boven-v)/bereik);
 return {lijn:p.map((v,i)=>({x:rond(100*i/(p.length-1)),y:y(v)})),punten:[],doel:isDoel(doel)?{waarde:doel,y:y(doel)}:null};
}

// ---- groot: staven -----------------------------------------------------------------------------------------------
// `staven` = [{waarde, tekst, nu, over, lees, bij}]: `tekst` staat boven de staaf, `lees` en `bij` staan in het vakje ("46.010 kg",
// "week van 9 nov"). `lijnen` = [{waarde, soort:'doel'|'onderhoud'}]. De hoogste staaf of lijn vult het vlak; staan er getallen
// boven de staven, dan blijft daar plaats voor. `toppen`: een stippellijn met een puntje op elke top, voor het verloop.
const LAAGST=100*3/138;
export function groteStaven(staven,{lijnen=[],label='',links='',rechts='',kleur='',toppen=false}={}){
 if(!Array.isArray(staven)||!staven.length)return '';
 const echt=lijnen.filter(l=>isDoel(l?.waarde)),top=Math.max(0,...staven.map(s=>s.waarde),...echt.map(l=>l.waarde));
 if(!top)return '';
 const deel=v=>Math.round(1000*Math.max(0,v)/top)/1000,metTekst=staven.some(s=>s.tekst);
 const punten=toppen&&staven.length>1?staven.map((s,i)=>({x:rond(100*(i+.5)/staven.length),y:rond(100-Math.max(LAAGST,100*deel(s.waarde)))})):[];
 const tekening=`<div class="prog-staven${metTekst?' prog-staven--tekst':''}" aria-hidden="true">${staven.map(s=>`<span class="prog-staaf${s.nu?' prog-staaf--nu':''}${s.over?' prog-staaf--over':''}${s.waarde>0?'':' prog-staaf--leeg'}"><i style="--deel:${deel(s.waarde)}">${s.tekst?`<b>${e(s.tekst)}</b>`:''}</i></span>`).join('')}${echt.map(l=>`<span class="prog-staaflijn prog-staaflijn--${l.soort}" style="--deel:${deel(l.waarde)}"></span>`).join('')}${punten.length?`<span class="prog-toppen"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${pad(punten)}"/></svg>${punten.map(p=>`<i class="prog-top" style="left:${p.x}%;top:${p.y}%"></i>`).join('')}</span>`:''}</div>`;
 return figuur('staven',tekening,{gegevens:{bij:staven.map(s=>s.bij??''),reeksen:[{tekst:staven.map(s=>s.lees??'')}]},label,links,rechts,kleur});
}
// Wat de lijn met de puntjes betekent. Een doel of een afspraak heeft geen uitleg nodig.
export const onderhoudRegel=tekst=>`<p class="prog-onderhoud">${e(tekst)}</p>`;

// ---- groot: lijnen over lange tijd -------------------------------------------------------------------------------
// Een of meer lijnen op één schaal, met dunne hulplijnen en hun getal ernaast. `reeksen` = [{id, naam, kleur, waarden}] met per
// punt een getal of null; zonder gegevens is er geen punt en onderbreekt de lijn, tenzij `verbind`. `vanNul`: de schaal begint
// bij nul (niet bij een gewicht: daar zou de lijn plat liggen). `getal` schrijft een getal van de schaal, `schrijf` een waarde
// zoals ze in het vakje staat ("81,4 kg").
export function langeLijnen(reeksen,{bij=[],eenheid='',label='',links='',rechts='',vanNul=true,verbind=false,getal=String,schrijf=String}={}){
 const alle=(Array.isArray(reeksen)?reeksen:[]).flatMap(r=>r.waarden).filter(v=>v!==null);
 if(!alle.length||bij.length<2)return '';
 const streep=schaal(Math.min(...alle),Math.max(...alle),{vanNul}),onder=streep[0],bereik=streep.at(-1)-onder;
 const x=i=>rond(100*i/(bij.length-1)),y=v=>rond(100*(1-(v-onder)/bereik));
 const lijnen=reeksen.map(r=>({...r,punten:r.waarden.flatMap((v,i)=>v===null?[]:[{i,x:x(i),y:y(v)}])}));
 const samen=(a,b)=>Boolean(a&&b)&&(verbind||b.i===a.i+1);
 const lijn=r=>`<path class="prog-reeks" data-reeks="${e(r.id)}" style="--kleur:${r.kleur}" d="${r.punten.map((p,nr)=>`${samen(r.punten[nr-1],p)?'L':'M'}${p.x} ${p.y}`).join('')}"/>`;
 // Een punt zonder buren maakt geen lijn: dan staat er een bolletje. Het laatste punt krijgt er altijd een.
 const bollen=r=>r.punten.filter((p,nr)=>nr===r.punten.length-1||!samen(r.punten[nr-1],p)&&!samen(p,r.punten[nr+1])).map(p=>`<i class="prog-punt" data-reeks="${e(r.id)}" style="left:${p.x}%;--y:${p.y}%;--kleur:${r.kleur}"></i>`).join('');
 const tekening=`<div class="prog-lijnen${reeksen.length>1?'':' prog-lijnen--een'}" aria-hidden="true"><span class="prog-eenheid">${e(eenheid)}</span><span class="prog-schaal">${streep.map(v=>`<span style="top:${y(v)}%">${e(getal(v))}</span>`).join('')}</span><div class="prog-vlak">${streep.map(v=>`<i class="prog-hulp" style="top:${y(v)}%"></i>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none">${lijnen.map(lijn).join('')}</svg>${lijnen.map(bollen).join('')}</div></div>`;
 return figuur('lijnen',tekening,{gegevens:{bij,x:bij.map((_,i)=>x(i)),reeksen:lijnen.map(r=>({naam:r.naam,kleur:r.kleur,tekst:r.waarden.map(v=>v===null?null:schrijf(v)),y:r.waarden.map(v=>v===null?null:y(v))}))},label,links,rechts});
}
