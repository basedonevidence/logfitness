// Een tik naast een blad. Hij telt enkel als hij daar begon en eindigde: wie in het blad een getal selecteert of iets versleept en
// ernaast loslaat, blijft waar die is. De browser stuurt zo'n klik naar wat beide plekken omvat, en dat is de achtergrond (28/12/2026).
// Met pointerdown, want een tik langs de linkerrand stuurt de app zelf (terugveeg.js): daar komt geen mousedown bij.
//
// laag: de laag achter het blad (het blad ligt erin), of het <dialog> zelf. Een klik op een lege plek van een <dialog> komt ook op
// de laag uit, net als een sleep van ernaast naar binnen: daarom telt de plek, niet enkel waar de klik op uitkomt.
function ernaast(laag,{target,clientX:x,clientY:y}){
 if(target!==laag)return false;
 const vak=(laag.localName==='dialog'?laag:laag.firstElementChild).getBoundingClientRect();
 return x<vak.left||x>vak.right||y<vak.top||y>vak.bottom;
}
export function bijTikNaast(laag,doe){
 let begon=false;
 laag.addEventListener('pointerdown',event=>{begon=ernaast(laag,event);});
 laag.addEventListener('click',event=>{const raak=begon&&ernaast(laag,event);begon=false;if(raak)doe(event);});
}
