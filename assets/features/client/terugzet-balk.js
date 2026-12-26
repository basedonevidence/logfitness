// De balk onderaan na een tik die meteen iets doet (22/12/2026, nrs. 2 en 10): "Toegevoegd · Zet terug" en
// "Banaan verwijderd · Zet terug". Hij blijft 6 seconden staan en er is er hoogstens één: een nieuwe tik vervangt hem.
//
// De balk staat in een vak dat er altijd al is (role="status"): alleen dan leest een schermlezer voor wat erin komt.
// Ligt er een venster over de pagina, dan is de pagina zelf niet aan te tikken; de balk hoort dan in dat venster.
// `plaats` geeft telkens het vak waar hij nu mag staan, of null als het bovenste venster er geen heeft. Een bericht dat
// daardoor nog niet te zien kan zijn, wacht tot het wel kan (23/12/2026): lukt bewaren niet terwijl de klant het blad al
// sloot en iets anders opende, dan leest hij dat toch.
export const TERUGZET_MS=6000,KORT_MS=2600;

export function maakTerugzetBalk({plaats,straks=(werk,ms)=>setTimeout(werk,ms),stop=klok=>clearTimeout(klok),nu=()=>performance.now()}){
 let actief=null,later=null;
 function weg(){
  later=null;
  if(!actief)return;
  stop(actief.klok);actief.el.remove();actief=null;
 }
 function loop(ms){
  const deze=actief;stop(deze.klok);
  deze.rest=ms;deze.sinds=nu();deze.klok=straks(()=>{if(actief===deze)weg();},ms);
 }
 // Wie met het toetsenbord of een schermlezer op de knop staat (of er met de muis op wijst), krijgt de tijd: de klok
 // staat stil en geeft daarna nog minstens twee seconden.
 const pauze=()=>{if(!actief||actief.bezig)return;stop(actief.klok);actief.rest=Math.max(0,actief.rest-(nu()-actief.sinds));};
 const verder=()=>{if(actief&&!actief.bezig)loop(Math.max(2000,actief.rest));};

 // knop: {label, doe}. Zonder knop is het een korte bevestiging. `doe` krijgt true als de knop de focus had: dan zet
 // de pagina de focus daarna op een logische plaats, want de knop zelf verdwijnt.
 function toon(bericht){
  const {tekst,knop=null,ms=knop?TERUGZET_MS:KORT_MS}=bericht,vak=plaats();weg();
  if(!vak){later=bericht;return false;}
  const doc=vak.ownerDocument,el=doc.createElement('div'),zin=doc.createElement('span');
  el.className='terugzet';zin.className='terugzet-tekst';zin.textContent=tekst;el.append(zin);
  const deze=actief={el,klok:0,rest:ms,sinds:nu(),bezig:false};
  if(knop){
   const druk=doc.createElement('button');
   druk.type='button';druk.className='terugzet-knop';druk.textContent=knop.label;
   druk.addEventListener('click',()=>{
    if(druk.disabled)return;
    const metFocus=doc.activeElement===druk;
    // Zolang het terugzetten loopt, blijft de balk staan; wie doe() uitvoert, toont daarna de uitkomst.
    deze.bezig=true;stop(deze.klok);druk.disabled=true;
    knop.doe(metFocus);
   });
   el.append(druk);
   el.addEventListener('focusin',pauze);el.addEventListener('focusout',verder);
   el.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')pauze();});
   el.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse')verder();});
  }
  vak.append(el);loop(ms);
  return true;
 }
 // Er ging een venster open of dicht: de balk gaat mee naar het vak dat nu te zien is, met de tijd die hij nog had.
 function verplaats(){
  const vak=plaats();
  if(!actief){if(vak&&later)toon(later);return;}
  if(!vak)weg();
  else if(actief.el.parentNode!==vak)vak.append(actief.el);
 }
 return {toon,weg,verplaats,get actief(){return Boolean(actief);}};
}
