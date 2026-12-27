// De voorraad van een vorige versie weggooien. `houden` zijn de kasten van deze versie.
//
// Safari slaat `activate` over als de app tussen twee versies helemaal gesloten was. Daarom gebeurt dit ook als er een
// scherm open staat (dienst.js). Vlak voor elke kast die weg mag, kijkt hij of er een nieuwere versie klaarstaat of bezig
// is: ook haar kast staat misschien in de lijst, en die moet blijven.
export async function ruimOp(caches, registratie, houden) {
  const oud = (await caches.keys()).filter(naam => naam.startsWith('logfit-') && !houden.includes(naam));
  for (const naam of oud) { if (registratie.installing || registratie.waiting) return; await caches.delete(naam); }
}
