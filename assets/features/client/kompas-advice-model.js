// Pure helpers for Kompas section advice (dagboek, voeding, training): no DOM, no network.
export const ADVICE_SECTIONS=['dagboek','voeding','training'];
export const SECTION_META={
 dagboek:{button:'Advies op mijn dagboek',title:'Advies op je dagboek',hint:'Slaap, energie, stress, gewicht en stappen van de laatste 14 dagen.'},
 voeding:{button:'Advies op mijn voeding',title:'Advies op je voeding',hint:'Je voeding van de laatste 7 dagen tegenover je doelen.'},
 training:{button:'Advies op mijn training',title:'Advies op je training',hint:'Je laatste trainingen: oefeningen, sets, gewichten en volume.'},
};
export function validateSection(raw){
 const section=String(raw||'').trim();
 if(!ADVICE_SECTIONS.includes(section))throw Error('Kies een geldig onderdeel: dagboek, voeding of training.');
 return section;
}
// One advice per section per day: the same day returns the same ledger entry without a new AI request.
// Sinds 19/11/2026 ook per taal: wie na een advies van Nederlands naar Engels wisselt, krijgt anders die dag het
// bewaarde Nederlandse advies terug. Voor Nederlands (of zonder taal) is de code exact wat ze altijd was.
export async function sectionRequestId(userId,section,date,subtle=globalThis.crypto?.subtle,taal='nl'){
 if(!subtle)throw Error('Deze browser ondersteunt geen beveiligde aanvraagcodes.');
 const bytes=new Uint8Array(await subtle.digest('SHA-256',new TextEncoder().encode(`kompas-section:${userId}:${section}:${date}${taal&&taal!=='nl'?`:${taal}`:''}`)));
 bytes[6]=(bytes[6]&0x0f)|0x50;bytes[8]=(bytes[8]&0x3f)|0x80;
 const hex=[...bytes.slice(0,16)].map(b=>b.toString(16).padStart(2,'0')).join('');
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}
export function normalizeSectionAdvice(raw){
 const list=value=>Array.isArray(value)?value.filter(item=>typeof item==='string'&&item.trim()).map(item=>item.trim()).slice(0,4):[];
 return {opvalt:list(raw?.opvalt),acties:list(raw?.acties),aanmoediging:typeof raw?.aanmoediging==='string'?raw.aanmoediging.trim():''};
}
export function adviceIsEmpty(advice){return !advice.opvalt.length&&!advice.acties.length&&!advice.aanmoediging;}
