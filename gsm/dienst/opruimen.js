// De voorraad van een vorige versie weggooien. `houden` zijn de kasten van deze versie.
//
// Safari slaat `activate` over als de app tussen twee versies helemaal gesloten was. Daarom gebeurt dit ook als er een
// scherm open staat (dienst.js). Eerst de lijst, dan pas kijken of er een nieuwere versie klaarstaat of bezig is: haar kast
// staat dan ook in de lijst en moet blijven.
export async function ruimOp(caches, registratie, houden) {
  const oud = (await caches.keys()).filter(naam => naam.startsWith('logfit-') && !houden.includes(naam));
  if (registratie.installing || registratie.waiting) return;
  for (const naam of oud) await caches.delete(naam);
}
