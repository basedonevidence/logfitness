// Een vinger voor de browsertesten (23/12/2026). Playwright kan in WebKit niet vegen; daarom gaan hier gewone gebeurtenissen
// met één aanraking naar het element dat onder de vinger ligt, zoals een telefoon ze stuurt.
import {expect} from '@playwright/test';

// Het terugvegen luistert zodra zijn stijl er is (assets/ui/terugveeg.js).
export async function veegKlaar(page){
 await page.waitForFunction(()=>document.querySelector('link[href="/assets/ui/terugveeg.css"]')?.sheet);await page.waitForTimeout(60);
}
// Vinger neer op (x,y) en naar (x+dx,y+dy). los=false laat hem liggen, tot laatLos(). Geeft terug of de pagina de browser
// zijn eigen gebaar afnam: bij het neerzetten, en bij de laatste beweging.
export const veeg=(page,{x=190,y=420,dx=190,dy=0,ms=140,stappen=8,los=true}={})=>page.evaluate(async({x,y,dx,dy,ms,stappen,los})=>{
 const doel=document.elementFromPoint(x,y),stuur=(soort,px,py,id=7)=>{
  const event=new Event(soort,{bubbles:true,cancelable:true}),vinger={identifier:id,clientX:px,clientY:py,target:doel},neer=soort==='touchend'||soort==='touchcancel'?[]:[vinger];
  Object.defineProperty(event,'changedTouches',{value:[vinger]});Object.defineProperty(event,'touches',{value:id===7?neer:[{identifier:7},...neer]});
  doel.dispatchEvent(event);return event.defaultPrevented;
 };
 window.testVinger={stuur,x:x+dx,y:y+dy};
 const neer=stuur('touchstart',x,y);let schuift=false;
 for(let i=1;i<=stappen;i++){await new Promise(r=>setTimeout(r,ms/stappen));schuift=stuur('touchmove',x+dx*i/stappen,y+dy*i/stappen);}
 if(los)stuur('touchend',x+dx,y+dy);
 return {neer,schuift};
},{x,y,dx,dy,ms,stappen,los});
// Een tik langs de linkerrand, met een blad open. Daar neemt de app de vinger over en stuurt ze de klik zelf (terugveeg.js): een
// telefoon meldt eerst de vinger, en dan niets meer.
export async function tikRand(page,punt){
 await page.evaluate(({x,y})=>document.elementFromPoint(x,y).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',isPrimary:true,clientX:x,clientY:y})),punt);
 await veeg(page,{...punt,dx:0,stappen:1});
}
export const laatLos=(page,soort='touchend')=>page.evaluate(soort=>{const {stuur,x,y}=window.testVinger;stuur(soort,x,y);},soort);
// Een tweede vinger, terwijl de eerste er nog ligt.
export const tweede=(page,soort,x,y)=>page.evaluate(([soort,x,y])=>window.testVinger.stuur(soort,x,y,8),[soort,x,y]);
// Er blijft niets van de beweging achter: geen klasse, geen verschoven stuk, geen strook.
export async function allesTerug(page){
 await expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('.mdk-veegt,.mdk-veeg-uit,.mdk-veeg-onder,.mdk-veeg-binnen,.mdk-veeg-strook')].map(x=>x.className).concat([...document.querySelectorAll('main,.modal,dialog')].filter(x=>x.style.translate||x.style.filter).map(x=>`${x.localName} ${x.style.cssText}`)))).toEqual([]);
}
