// Eén bestand ophalen voor de voorraad. Op een telefoon valt de verbinding al eens even weg: daarom enkele pogingen.
//
// Sommige plekken sturen een adres door (Cloudflare Pages: /app/start.html naar /app/start). Een browser weigert zo'n
// doorgestuurd antwoord later voor een pagina; een nieuw antwoord met dezelfde inhoud niet.
export const gewoon = antwoord => antwoord.redirected ? new Response(antwoord.body, { status: antwoord.status, headers: antwoord.headers }) : antwoord;
export async function haalBestand(pad, opties, { haal = (...wat) => fetch(...wat), pauze, pogingen = 3 }) {
  for (let keer = 1; ; keer++) {
    try { const antwoord = await haal(pad, opties); if (!antwoord.ok) throw new Error(`${pad}: ${antwoord.status}`); return gewoon(antwoord); }
    catch (fout) { if (keer === pogingen) throw fout; await pauze(keer * 800); }
  }
}
