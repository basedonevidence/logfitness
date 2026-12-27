// De eigen sleutel van de gebruiker voor de AI. Ze staat enkel in de browser van dit toestel, los van de databank: ze zit
// dus nooit in een back-up. Zonder sleutel zijn de AI-knoppen niet te zien (gsm.css, `data-ai`).
export const PLEK = 'logfit-ai-sleutel';
const winkel = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const aiSleutel = () => winkel()?.getItem(PLEK) || '';
export const toonAi = () => { if (!globalThis.document) return; if (aiSleutel()) document.documentElement.dataset.ai = 'aan'; else delete document.documentElement.dataset.ai; };
export function zetAiSleutel(sleutel) { if (sleutel) winkel()?.setItem(PLEK, sleutel); else winkel()?.removeItem(PLEK); toonAi(); }
