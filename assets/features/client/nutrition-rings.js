// Macro rings: intake versus a real coach target. No target means a neutral ring, never an invented goal.
export const RING_RADIUS=26;
export const RING_LENGTH=Math.round(2*Math.PI*RING_RADIUS*100)/100;
export const RING_TONES={neutral:'Geen doel',low:'Onder 50%',ok:'Op koers',over:'Boven doel'};
function number(value){const n=Number(String(value??'').replace(',','.'));return Number.isFinite(n)?n:null;}
export function macroRing(intake,target){
 const value=Math.max(0,number(intake)??0),goal=number(target);
 if(goal===null||goal<=0)return {tone:'neutral',pct:null,fraction:0,intake:value,target:null};
 const pct=value/goal*100;
 const tone=pct>100?'over':pct>=50?'ok':'low';
 return {tone,pct:Math.round(pct),fraction:Math.min(1,value/goal),intake:value,target:goal};
}
export function ringDashOffset(fraction){const f=Math.min(1,Math.max(0,Number(fraction)||0));return Math.round(RING_LENGTH*(1-f)*100)/100;}
