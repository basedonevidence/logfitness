import {requireSession} from '../../services/index.js';
import {listAdminProfiles,listEligibleCoaches,assignCoach,changeProfileRole} from '../../services/admin.js';
import {mountShell,escapeHtml as e,renderError,renderEmpty,toast} from '../../ui/shell.js';
import {laadOverzicht,nieuweZaak,nieuweCoach,wijzigCoach,wisCode,korteLink} from '../../services/beheer.js';
const $=id=>document.getElementById(id),roles={client:'Cliënt',coach:'Coach',admin:'Beheerder'};
let session,coaches=[],items=[],total=0,offset=0,filter={query:'',role:null},loading=false,sequence=0,edit=null;
const size=50;
function controls(){ $('admin-prev').disabled=loading||offset===0;$('admin-next').disabled=loading||offset+size>=total;$('admin-filter').querySelector('button').disabled=loading; }
async function load(nextOffset=0){
 const ticket=++sequence;offset=nextOffset;loading=true;controls();$('admin-results').setAttribute('aria-busy','true');$('admin-results').innerHTML='<p>Accounts laden…</p>';$('admin-count').textContent='';
 try{const result=await listAdminProfiles({...filter,offset,limit:size});if(ticket!==sequence)return;items=result.items;total=result.total;
  $('admin-count').textContent=`${total} ${total===1?'account':'accounts'} gevonden`;$('admin-page').textContent=`Pagina ${Math.floor(offset/size)+1}`;
  $('admin-results').innerHTML=items.length?items.map(row=>`<article class="admin-row"><div><h2>${e(row.voornaam||row.email)}</h2><p>${e(row.email)}</p><small>${e(roles[row.role]||row.role)}${row.id===session.user.id?' · Jouw account':''}</small></div><div>${row.role==='client'?`<small>Toegewezen coach</small><p>${e(row.coach_voornaam||row.coach_email||coaches.find(c=>c.id===row.coach_id)?.voornaam||(row.coach_id?'Coach niet beschikbaar':'Geen coach'))}</p>`:''}</div><div class="coach-actions">${row.role==='client'?`<button class="knop knop--stil" data-edit="assignment" data-user="${e(row.id)}">Coach wijzigen</button>`:''}${row.role!=='admin'&&row.id!==session.user.id?`<button class="knop knop--stil" data-edit="role" data-user="${e(row.id)}">Rol wijzigen</button>`:'<small>Beheerdersrol beschermd</small>'}</div></article>`).join(''):renderEmpty('Geen accounts gevonden.','Pas je zoekterm of rolfilter aan.');
 }catch(error){if(ticket!==sequence)return;total=0;$('admin-results').innerHTML=renderError(error.message)+'<button id="admin-retry" class="knop knop--stil">Opnieuw proberen</button>';$('admin-retry').onclick=()=>load(offset);$('admin-page').textContent='';}
 finally{if(ticket===sequence){loading=false;controls();$('admin-results').setAttribute('aria-busy','false');}}
}
function status(message,error=false){$('admin-edit-status').textContent=message;$('admin-edit-status').dataset.error=String(error);}
function preview(){if(!edit)return;const name=edit.row.voornaam||edit.row.email;const value=edit.action==='assignment'?$('admin-coach').value:$('admin-new-role').value;
 $('admin-change-description').textContent=edit.action==='assignment'?`${name} krijgt ${coaches.find(c=>c.id===value)?.voornaam||coaches.find(c=>c.id===value)?.email||'geen coach'} toegewezen. De vorige coach verliest daarmee toegang tot deze cliënt.`:`${name} krijgt de rol ${roles[value].toLowerCase()}. Een coach met toegewezen cliënten kan pas cliënt worden nadat die cliënten zijn overgedragen.`;
}
async function openEditor(row,action){
 edit={row,action,requestId:null,payload:null,busy:false};$('admin-editor-title').textContent=action==='assignment'?'Coachtoewijzing wijzigen':'Accountrol wijzigen';$('admin-editor-context').textContent=`${row.voornaam||row.email} · ${row.email}`;$('admin-coach-label').hidden=action!=='assignment';$('admin-new-role-label').hidden=action!=='role';$('admin-new-role').value=row.role==='coach'?'client':'coach';status('');$('admin-save').disabled=true;$('admin-editor').showModal();
 try{if(action==='assignment'){coaches=await listEligibleCoaches();$('admin-coach').innerHTML='<option value="">Geen coach</option>'+coaches.map(c=>`<option value="${e(c.id)}">${e(c.voornaam||c.email)} · ${e(c.email)}</option>`).join('');$('admin-coach').value=row.coach_id||'';}if(!edit||edit.row.id!==row.id)return;preview();$('admin-save').disabled=false;(action==='assignment'?$('admin-coach'):$('admin-new-role')).focus();}
 catch(error){status(error.message,true);}
}
$('admin-results').addEventListener('click',event=>{const button=event.target.closest('[data-edit]');if(!button)return;const row=items.find(r=>r.id===button.dataset.user);if(row)openEditor(row,button.dataset.edit);});
$('admin-coach').onchange=preview;$('admin-new-role').onchange=preview;
$('admin-cancel').onclick=()=>{if(!edit?.busy){$('admin-editor').close();edit=null;}};
$('admin-editor').addEventListener('cancel',event=>{if(edit?.busy)event.preventDefault();else edit=null;});
$('admin-edit-form').addEventListener('submit',async event=>{
 event.preventDefault();if(!edit||edit.busy)return;
 const payload={userId:edit.row.id,expectedVersion:edit.row.version,...(edit.action==='assignment'?{coachId:$('admin-coach').value||null}:{role:$('admin-new-role').value})};
 if(JSON.stringify(payload)!==edit.payload){edit.requestId=crypto.randomUUID();edit.payload=JSON.stringify(payload);}
 edit.busy=true;['admin-save','admin-cancel','admin-coach','admin-new-role'].forEach(id=>$(id).disabled=true);status('Wijziging opslaan…');
 try{await (edit.action==='assignment'?assignCoach:changeProfileRole)({...payload,requestId:edit.requestId});$('admin-editor').close();edit=null;toast('Wijziging opgeslagen.');await load(offset);$('admin-query').focus();}
 catch(error){status(error.message,true);}
 finally{if(edit)edit.busy=false;['admin-save','admin-cancel','admin-coach','admin-new-role'].forEach(id=>$(id).disabled=false);if(edit)$('admin-save').focus();}
});
$('admin-filter').onsubmit=event=>{event.preventDefault();filter={query:$('admin-query').value.trim(),role:$('admin-role').value||null};load(0);};$('admin-prev').onclick=()=>load(Math.max(0,offset-size));$('admin-next').onclick=()=>load(offset+size);
// Zaken en coaches (bouwplan stap 3, 26/11/2026). Het overzicht komt van de server (/api/v2/beheer), die zelf nakijkt
// wat deze beheerder mag: een platformbeheerder alles, een zaakbeheerder alleen zijn eigen zaak.
let beheer=null,wisDoel=null,wijzigDoel=null,slugAangepast=false;
const zaakNaam=id=>beheer?.zaken.find(z=>z.id===id)?.naam||'';
const vensterStatus=(id,tekst,fout=false)=>{$(id).textContent=tekst;if(fout)$(id).dataset.error='true';else delete $(id).dataset.error;};
const codeTekst=c=>c.code===true?'Code ingesteld':c.code===false?'Nog geen code':'Onbekend';
function toonZaken(){
 $('zaken-lijst').innerHTML=beheer.zaken.length?beheer.zaken.map(z=>{const n=beheer.coaches.filter(c=>c.zaakId===z.id);
  return `<article class="beheer-rij"><div><p>${e(z.naam)}</p><small>/aanmelden/${e(z.slug)}</small></div><p>${n.length} ${n.length===1?'coach':'coaches'} · ${n.reduce((t,c)=>t+c.klanten,0)} klanten</p><div></div></article>`;}).join(''):renderEmpty('Nog geen zaken.','');
 $('zaken-lijst').setAttribute('aria-busy','false');
}
function toonCoaches(){
 const filter=$('coach-zaak-filter').value;
 const lijst=beheer.coaches.filter(c=>!filter||c.zaakId===filter);
 $('coaches-lijst').innerHTML=lijst.length?lijst.map(c=>{
  const rollen=[c.platformbeheerder?'Platformbeheerder':'',c.zaakbeheerder?'Zaakbeheerder':'',c.neemtKlantenAan?'':'Neemt geen klanten aan'].filter(Boolean);
  return `<article class="beheer-rij"><div><p>${e(c.voornaam||c.email)}${c.jij?' · Jij':''}</p><small>${e(c.email)}${beheer.jij.platform?` · ${e(zaakNaam(c.zaakId))}`:''}</small>${c.titel?`<small>${e(c.titel)}</small>`:''}${rollen.length?`<small>${e(rollen.join(' · '))}</small>`:''}</div>`
   +`<div><p>${c.klanten} ${c.klanten===1?'klant':'klanten'}</p><p class="code-stand" data-stand="${c.code===true?'ja':c.code===false?'nee':'onbekend'}">${codeTekst(c)}</p></div>`
   +`<div class="coach-actions"><button class="knop knop--stil" type="button" data-wijzig="${e(c.id)}">Wijzigen</button>${!c.jij&&c.code===true&&(beheer.jij.platform||!c.platformbeheerder)?`<button class="knop knop--stil" type="button" data-wis="${e(c.id)}">Code wissen</button>`:''}</div></article>`;
 }).join(''):renderEmpty('Geen coaches gevonden.','');
 $('coaches-lijst').setAttribute('aria-busy','false');
}
async function laadBeheer(){
 beheer=await laadOverzicht();
 const opties=beheer.zaken.map(z=>`<option value="${e(z.id)}">${e(z.naam)}</option>`).join('');
 const gekozen=$('coach-zaak-filter').value;
 $('coach-zaak-filter').innerHTML='<option value="">Alle zaken</option>'+opties;$('coach-zaak-filter').value=beheer.zaken.some(z=>z.id===gekozen)?gekozen:'';
 $('coach-zaak').innerHTML=opties;
 $('coach-zaak-filter-label').hidden=!beheer.jij.platform||beheer.zaken.length<2;
 $('coach-zaak-label').hidden=!beheer.jij.platform;
 if(beheer.jij.platform)toonZaken();
 toonCoaches();
}
$('coach-zaak-filter').onchange=toonCoaches;
for(const knop of document.querySelectorAll('[data-sluit]'))knop.addEventListener('click',()=>$(knop.dataset.sluit).close());
$('knop-nieuwe-zaak').onclick=()=>{$('zaak-form').reset();slugAangepast=false;vensterStatus('zaak-status','');$('zaak-bewaar').disabled=false;$('zaak-venster').showModal();$('zaak-naam').focus();};
$('zaak-naam').addEventListener('input',()=>{if(!slugAangepast)$('zaak-slug').value=korteLink($('zaak-naam').value);});
$('zaak-slug').addEventListener('input',()=>{slugAangepast=true;});
$('zaak-form').addEventListener('submit',async event=>{event.preventDefault();$('zaak-bewaar').disabled=true;vensterStatus('zaak-status','Zaak aanmaken…');
 try{await nieuweZaak({naam:$('zaak-naam').value,slug:$('zaak-slug').value.trim()});$('zaak-venster').close();toast('Zaak aangemaakt.');await laadBeheer();}
 catch(error){vensterStatus('zaak-status',error.message,true);$('zaak-bewaar').disabled=false;}});
$('knop-nieuwe-coach').onclick=()=>{$('coach-form').reset();$('coach-zaak').value=$('coach-zaak-filter').value||beheer.jij.zaakId;vensterStatus('coach-status','');$('coach-bewaar').disabled=false;$('coach-venster').showModal();$('coach-email').focus();};
$('coach-form').addEventListener('submit',async event=>{event.preventDefault();$('coach-bewaar').disabled=true;vensterStatus('coach-status','Coach toevoegen…');
 try{const uit=await nieuweCoach({email:$('coach-email').value,voornaam:$('coach-voornaam').value,titel:$('coach-titel').value||null,zaakId:$('coach-zaak').value||undefined,zaakbeheerder:$('coach-zaakbeheerder').checked,welkomstmail:$('coach-welkomstmail').checked});
  // Welkomstmail (stap 4): verstuurd, of de coach krijgt de link zelf van de beheerder.
  const link=`${location.origin}${uit.inloggen}`,mail={verstuurd:'De welkomstmail is verstuurd.',niet_ingesteld:`De mail is niet verstuurd (mailinstellingen ontbreken). Stuur zelf: ${link}`,onzeker:'Niet zeker of de welkomstmail vertrok; kijk je verzonden items na.',mislukt:`De welkomstmail kon niet vertrekken. Stuur zelf: ${link}`,uit:`Stuur zelf: ${link}`}[uit.mail]||`Stuur zelf: ${link}`;
  $('coach-venster').close();toast(`${uit.coach.voornaam} is toegevoegd. ${mail}`,uit.mail==='verstuurd'||uit.mail==='uit'?{}:{error:true});await laadBeheer();}
 catch(error){vensterStatus('coach-status',error.message,true);$('coach-bewaar').disabled=false;}});
$('coaches-lijst').addEventListener('click',event=>{
 const wis=event.target.closest('[data-wis]'),wijzig=event.target.closest('[data-wijzig]');
 if(wis){wisDoel=beheer.coaches.find(c=>c.id===wis.dataset.wis);if(!wisDoel)return;
  $('code-wissen-wie').textContent=`${wisDoel.voornaam||wisDoel.email} scant bij de volgende aanmelding een nieuwe QR-code.`;vensterStatus('code-wissen-status','');$('code-wissen-ja').disabled=false;$('code-wissen').showModal();}
 if(wijzig){wijzigDoel=beheer.coaches.find(c=>c.id===wijzig.dataset.wijzig);if(!wijzigDoel)return;
  $('wijzig-wie').textContent=`${wijzigDoel.email}${beheer.jij.platform?` · ${zaakNaam(wijzigDoel.zaakId)}`:''}`;
  $('wijzig-voornaam').value=wijzigDoel.voornaam||'';$('wijzig-titel').value=wijzigDoel.titel||'';$('wijzig-klanten').checked=wijzigDoel.neemtKlantenAan;
  $('wijzig-zaakbeheerder').checked=wijzigDoel.zaakbeheerder;$('wijzig-zaakbeheerder-label').hidden=wijzigDoel.role!=='coach';
  $('wijzig-platform').checked=wijzigDoel.platformbeheerder;$('wijzig-platform-label').hidden=!beheer.jij.platform||wijzigDoel.role!=='coach';
  vensterStatus('wijzig-status','');$('wijzig-bewaar').disabled=false;$('wijzig-venster').showModal();$('wijzig-voornaam').focus();}
});
$('wijzig-form').addEventListener('submit',async event=>{event.preventDefault();if(!wijzigDoel)return;
 const wijziging={userId:wijzigDoel.id};
 if($('wijzig-voornaam').value.trim()!==(wijzigDoel.voornaam||''))wijziging.voornaam=$('wijzig-voornaam').value;
 if($('wijzig-titel').value.trim()!==(wijzigDoel.titel||''))wijziging.titel=$('wijzig-titel').value.trim()||null;
 if($('wijzig-klanten').checked!==wijzigDoel.neemtKlantenAan)wijziging.neemtKlantenAan=$('wijzig-klanten').checked;
 if(!$('wijzig-zaakbeheerder-label').hidden&&$('wijzig-zaakbeheerder').checked!==wijzigDoel.zaakbeheerder)wijziging.zaakbeheerder=$('wijzig-zaakbeheerder').checked;
 if(!$('wijzig-platform-label').hidden&&$('wijzig-platform').checked!==wijzigDoel.platformbeheerder)wijziging.platformbeheerder=$('wijzig-platform').checked;
 if(Object.keys(wijziging).length===1){$('wijzig-venster').close();return;}
 $('wijzig-bewaar').disabled=true;vensterStatus('wijzig-status','Wijziging bewaren…');
 try{await wijzigCoach(wijziging);$('wijzig-venster').close();toast('Wijziging bewaard.');wijzigDoel=null;await laadBeheer();}
 catch(error){vensterStatus('wijzig-status',error.message,true);$('wijzig-bewaar').disabled=false;}});
$('code-wissen-ja').addEventListener('click',async event=>{event.preventDefault();if(!wisDoel)return;$('code-wissen-ja').disabled=true;vensterStatus('code-wissen-status','Code wissen…');
 try{await wisCode(wisDoel.id);$('code-wissen').close();toast('Code gewist.');wisDoel=null;await laadBeheer();}
 catch(error){vensterStatus('code-wissen-status',error.message,true);$('code-wissen-ja').disabled=false;}});
await mountShell({role:'coach',omgeving:'beheer',active:'zaken'});
try{session=await requireSession({coach:true});
 if(session){
  try{await laadBeheer();}
  catch(error){if(error.status===403&&error.code==='FORBIDDEN'){$('admin-access').innerHTML=renderError('Alleen een beheerder kan zaken en coaches beheren.');}else throw error;}
  if(beheer){
   $('admin-access').textContent='';$('beheer-coaches').hidden=false;
   if(beheer.jij.platform){$('beheer-zaken').hidden=false;$('admin-workspace').hidden=false;await load();}
  }
 }
}catch(error){$('admin-access').innerHTML=renderError(error.message);}
