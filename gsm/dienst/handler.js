// Draait een handler van de server (lib/server/*.mjs) in de browser.
export const json = (status, body) => new Response(body === null || status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
export const nietHier = bericht => json(503, { ok: false, error: { code: 'NIET_OP_TOESTEL', message: bericht } });

// De handlers kennen de vorm van Node (req, res). `body` is tekst of leeg.
export function viaHandler(handler, url, methode, headers, body) {
  const kop = Object.fromEntries([...headers].map(([naam, waarde]) => [naam.toLowerCase(), waarde]));
  const req = { url: url.pathname + url.search, method: methode, headers: kop, async *[Symbol.asyncIterator]() { if (body) yield new TextEncoder().encode(body); } };
  return new Promise((klaar, mis) => {
    const uitKop = new Headers();
    const res = {
      statusCode: 200,
      setHeader: (naam, waarde) => uitKop.set(naam, waarde),
      writeHead(code, extra = {}) { this.statusCode = code; for (const [naam, waarde] of Object.entries(extra)) uitKop.set(naam, waarde); },
      end(tekst) { klaar(new Response(tekst ?? null, { status: this.statusCode, headers: uitKop })); },
    };
    Promise.resolve(handler(req, res)).catch(mis);
  });
}
