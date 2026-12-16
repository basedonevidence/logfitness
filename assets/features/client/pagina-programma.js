// Het script van app/programma.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import {requireSession,listPrograms,getKompasAccess} from '/assets/services/index.js';
    import {mountShell,escapeHtml as e} from '/assets/ui/shell.js';
    import {availableProgram} from '/assets/features/client/program-availability.js';
    import {mountDataPanel} from '/assets/features/client/data-panel.js';
    import {t,taal} from '/assets/ui/taal.js';
    await mountShell({active:'training'});
    const root=document.getElementById('inhoud');
    // Taalkeuze (fase 2, 18/11/2026). Koos de klant Engels, dan krijgt de vaste tekst van de pagina hier haar
    // vertaling. Dat gebeurt in dit script en niet met vertaalattributen in de HTML, want tests/taal.test.mjs
    // houdt de opmaak van deze pagina vrij van zulke attributen. Alle tekst hieronder gaat door t(), die in het
    // Nederlands exact de Nederlandse tekst teruggeeft. De naam van een schema en van een workout, en de focus
    // die de coach erbij schreef, worden niet vertaald.
    const engels=taal()!=='nl';
    if(engels){
      document.documentElement.lang=taal();
      document.title=t('Mijn schema — MDK Loggen');
      document.getElementById('terug').textContent=t('← Portal');
      document.getElementById('titel').textContent=t('Mijn schema');
      root.querySelector('.stil').textContent=t("Programma's laden…");
    }
    // "1 workouts" staat er in het Nederlands altijd al zo; in het Engels krijgt één workout haar enkelvoud.
    const aantalWorkouts=n=>engels&&n===1?t('1 workout'):t('{n} workouts',{n});
    const session=await requireSession();
    try {
      if(!session)throw Error(t('Log opnieuw in.'));
      const programs=(await listPrograms(session.user.id)).map(row=>row.data).filter(availableProgram);
      const id=new URLSearchParams(location.search).get('id');
      if(id){
        const p=programs.find(p=>p.program_id===id);
        if(!p)throw Error(t('Programma niet gevonden.'));
        document.getElementById('terug').textContent=t('← Mijn programma’s');
        document.getElementById('terug').href='/app/programma.html';
        document.getElementById('titel').textContent=p.program_name;
        root.innerHTML=`<p class="stil">${t('Kies de workout die je vandaag wilt doen.')}</p><p class="sectie-label">${t('Alle workouts · altijd beschikbaar')}</p>${(p.workouts||[]).map(w=>`<a class="workout-kaart" href="/app/workout.html?program=${encodeURIComponent(p.program_id)}&workout=${encodeURIComponent(w.workout_id)}"><span class="icoon" aria-hidden="true">🏋️</span><div class="info"><div class="naam">${e(w.workout_name)}</div><div class="focus">${e(w.workout_focus||'')}</div></div><div class="meta">${t('{n} oef.',{n:w.exercises?.length||0})}${w.duration_min?`<br>${e(w.duration_min)} min`:''}</div></a>`).join('')}`;
      }else{
        document.getElementById('titel').textContent=t('Mijn programma’s');
        root.innerHTML=programs.map(p=>`<a class="prog-actief" href="/app/programma.html?id=${encodeURIComponent(p.program_id)}"><span class="badge">${aantalWorkouts(p.workouts?.length||0)}</span><div class="naam">${e(p.program_name)}</div></a>`).join('');
        if(!programs.length)root.innerHTML+=`<p class="leeg">${t('Je coach zet je programma hier klaar.')}</p>`;
        const kompas=await getKompasAccess(session.user.id).catch(()=>null);
        // Kompas only: "Mijn workout-data" met AI-advies, sessies vergelijken en de schemabouwer.
        if(kompas?.enabled){root.insertAdjacentHTML('beforeend','<div id="kompas-datapaneel"></div>');await mountDataPanel({root:document.getElementById('kompas-datapaneel'),session,section:'training'});}
      }
    }catch(error){root.textContent='';const notice=document.getElementById('melding');notice.className='melding melding--fout';notice.textContent=error.message;}
  
