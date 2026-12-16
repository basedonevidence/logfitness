// iOS-toetsenbordvolger voor onderlades (.photo-sheet).
//
// Op iOS krimpt het layout-viewport NIET wanneer het toetsenbord opent (anders
// dan op Android): een position:fixed-lade met bottom:0 blijft daardoor achter
// het toetsenbord staan en het invoerveld verdwijnt eronder. Het visual
// viewport krimpt wél — het verschil tussen beide is precies de overlap van het
// toetsenbord. We schuiven de lade met dat verschil omhoog en begrenzen haar
// hoogte, zodat het veld zichtbaar blijft en de lade intern scrollt.
// Op Android/desktop is het verschil ~0 en doet dit niets.
export function volgToetsenbord(dialog) {
  const vv = window.visualViewport;
  if (!vv) return;

  let actief = false;

  const uitlijnen = () => {
    if (!dialog.open) return;
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    if (kb > 0) {
      dialog.style.transform = `translateY(${-kb}px)`;
      dialog.style.maxHeight = `${Math.round(vv.height * 0.96)}px`;
    } else {
      dialog.style.transform = '';
      dialog.style.maxHeight = '';
    }
  };

  const start = () => {
    if (actief) return;
    actief = true;
    vv.addEventListener('resize', uitlijnen);
    vv.addEventListener('scroll', uitlijnen);
    uitlijnen();
  };
  const stop = () => {
    if (!actief) return;
    actief = false;
    vv.removeEventListener('resize', uitlijnen);
    vv.removeEventListener('scroll', uitlijnen);
    dialog.style.transform = '';
    dialog.style.maxHeight = '';
  };

  // showModal()/close() togglen het open-attribuut; daarop meeluisteren houdt
  // de aanroepende code vrij van extra plichten.
  new MutationObserver(() => { if (dialog.open) start(); else stop(); })
    .observe(dialog, { attributeFilter: ['open'] });
  dialog.addEventListener('close', stop);
}
