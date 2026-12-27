// De vaste instelling van de telefoonversie. Er is geen server: elk verzoek van de app wordt op de telefoon zelf
// beantwoord (gsm/dienst). `.invalid` is een naam die nooit kan bestaan (RFC 2606): zou een verzoek toch ontsnappen, dan
// komt het nergens aan.
export const TOESTEL = 'https://toestel.invalid';
// Onder dit pad van de eigen site stuurt een scherm zijn verzoek naar de service worker.
export const VOOR = '/toestel';
export const CONFIG = Object.freeze({ mode: 'staging', configured: true, supabaseUrl: TOESTEL, supabasePublishableKey: 'sb_publishable_toestel' });
