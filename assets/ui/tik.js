// Tik-respons voor de klant-app: elke knop, link, keuzepil en lijstrij reageert zichtbaar op een aanraking.
// Eén luisteraar op het document, want de pagina's schrijven hun inhoud telkens opnieuw. De stijl staat in
// assets/stijl.css onder .mdk-shell--client (klassen tik en tik-los). Lukt het laden van deze module niet,
// dan blijft de oude :active-respons van kaarten, tabs en .knop gewoon werken.
export const TIK_DOEL='a[href],button,summary,[role="button"],.pill,.zoek-rij';
// Een heel korte tik blijft minstens zo lang zichtbaar; daarna veert het element terug.
export const TIK_TIJDEN=Object.freeze({zichtbaar:150,los:220,wachtAanraking:50,hoogstens:3000});

// Een label rond een keuzerondje of vinkje is ook een tikdoel.
function keuzeLabel(doelwit){const label=doelwit?.closest?.('label');return label?.querySelector?.('input[type="radio"],input[type="checkbox"]')?label:null;}

// Het element dat op de tik reageert, of null. Uitgeschakelde knoppen en alles in een inert deel doen niets.
export function tikDoel(doelwit){
 const el=doelwit?.closest?.(TIK_DOEL)||keuzeLabel(doelwit);
 if(!el||el.disabled||el.getAttribute?.('aria-disabled')==='true'||el.closest?.('[inert]'))return null;
 return el;
}

export function startTik(doc=document,{nu=()=>performance.now(),straks=(fn,ms)=>setTimeout(fn,ms),stop=id=>clearTimeout(id)}={}){
 let actief=null;
 const druk=a=>{a.el.classList.remove('tik-los');a.el.classList.add('tik');a.ingedrukt=true;a.sinds=nu();a.nood=straks(()=>{if(actief===a)actief=null;laat(a);},TIK_TIJDEN.hoogstens);};
 const laat=a=>{stop(a.nood);a.el.classList.remove('tik');a.el.classList.add('tik-los');straks(()=>a.el.classList.remove('tik-los'),TIK_TIJDEN.los);};
 function einde(geannuleerd){
  const a=actief;if(!a)return;
  actief=null;stop(a.timer);
  // Geannuleerd betekent dat de vinger begon te scrollen: wat nog niet ingedrukt was, toont dan niets.
  if(!a.ingedrukt){if(geannuleerd)return;druk(a);}
  const rest=geannuleerd?0:TIK_TIJDEN.zichtbaar-(nu()-a.sinds);
  if(rest>0)straks(()=>laat(a),rest);else laat(a);
 }
 // De gele rand wijst de weg voor wie met het toetsenbord werkt. De app zet de aandacht soms zelf ergens op (na een stap terug
 // op de rij waar de klant op tikte), en Safari tekent de rand dan ook na een tik of een veeg: die verdwijnt hier.
 const html=doc.documentElement.classList;
 doc.addEventListener('keydown',event=>{if(/^(Tab|Arrow)/.test(event.key))html.remove('met-vinger');},{passive:true,capture:true});
 doc.addEventListener('pointerdown',event=>{
  html.add('met-vinger');
  if(event.button>0||event.isPrimary===false)return;
  const el=tikDoel(event.target);
  if(actief)einde(true);
  if(!el)return;
  const a={el,sinds:0,timer:null,nood:null,ingedrukt:false};actief=a;
  // Een vinger kan ook beginnen te scrollen: even wachten met de indruk, zoals een telefoon zelf doet.
  if(event.pointerType==='touch')a.timer=straks(()=>{if(actief===a)druk(a);},TIK_TIJDEN.wachtAanraking);else druk(a);
 },{passive:true,capture:true});
 doc.addEventListener('pointerup',()=>einde(false),{passive:true,capture:true});
 doc.addEventListener('pointercancel',()=>einde(true),{passive:true,capture:true});
 // Terug uit de geschiedenis van de browser: een pagina mag niet met een ingedrukte knop terugkomen.
 doc.defaultView?.addEventListener('pageshow',event=>{if(event.persisted)doc.querySelectorAll('.tik,.tik-los').forEach(el=>el.classList.remove('tik','tik-los'));});
 html.add('tik-aan');
}
