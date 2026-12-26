// iOS-toetsenbordvolger voor onderlades (.photo-sheet).
//
// Op iOS krimpt het layout-viewport NIET wanneer het toetsenbord opent (anders
// dan op Android): een position:fixed-lade met bottom:0 blijft daardoor achter
// het toetsenbord staan en het invoerveld verdwijnt eronder. Het visual
// viewport krimpt wél — het verschil tussen beide is precies de overlap van het
// toetsenbord. We schuiven de lade met dat verschil omhoog en begrenzen haar
// hoogte, zodat het veld zichtbaar blijft en de lade intern scrollt.
// Op Android/desktop is het verschil ~0 en doet dit niets.
//
// Een blad dat geen <dialog> is (het oefenblad van de training, 22/12/2026), geeft zelf mee wanneer het open is:
// `isOpen`, met de laag en het attribuut die dat zeggen. `veldInBeeld` houdt het vak waarin getypt wordt in het
// zichtbare deel van het blad. Zonder die opties blijft alles zoals het was.
//
// Zolang het toetsenbord open is, draagt het blad `data-toetsen`. Wat onderaan vaststaat, kan dan plaats maken (training.css).
// Dat kijkt naar de hoogte alleen: iOS schuift het zichtbare deel vaak op tot onderaan, en dan is er geen overlap. Een smalle
// balk (een los toetsenbord, of iOS dat na het sluiten wat hoogte vergeet) telt niet mee.
export function volgToetsenbord(dialog, { isOpen = () => dialog.open, laag = dialog, attribuut = 'open', veldInBeeld = false } = {}) {
  const vv = window.visualViewport;
  if (!vv) return;

  let actief = false;

  const toonVeld = () => {
    const veld = document.activeElement;
    if (!veld || veld === dialog || !dialog.contains(veld)) return;
    const b = dialog.getBoundingClientRect(), v = veld.getBoundingClientRect(), marge = 12;
    if (v.top < b.top + marge) dialog.scrollTop -= Math.round(b.top + marge - v.top);
    else if (v.bottom > b.bottom - marge) dialog.scrollTop += Math.round(v.bottom - b.bottom + marge);
  };

  const uitlijnen = () => {
    if (!isOpen()) return;
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    dialog.toggleAttribute('data-toetsen', Math.max(window.innerHeight, document.documentElement.clientHeight) - vv.height > 120);
    if (kb > 0) {
      dialog.style.transform = `translateY(${-kb}px)`;
      dialog.style.maxHeight = `${Math.round(vv.height * 0.96)}px`;
      if (veldInBeeld) toonVeld();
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
    dialog.removeAttribute('data-toetsen');
    dialog.style.transform = '';
    dialog.style.maxHeight = '';
  };

  // showModal()/close() togglen het open-attribuut; daarop meeluisteren houdt
  // de aanroepende code vrij van extra plichten.
  new MutationObserver(() => { if (isOpen()) start(); else stop(); })
    .observe(laag, { attributeFilter: [attribuut] });
  dialog.addEventListener('close', stop);
  // Wie van vak naar vak gaat, houdt het toetsenbord open: dan verandert er niets aan het venster zelf.
  if (veldInBeeld) dialog.addEventListener('focusin', () => { if (actief) requestAnimationFrame(uitlijnen); });
}
