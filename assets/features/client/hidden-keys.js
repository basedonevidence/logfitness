// Keys in daily_logs data that the client journal never shows under 'Overige geregistreerde informatie'.
// Shared with tests; assets/features/client/journal.js is not importable outside a browser.
export const JOURNAL_HIDDEN_KEYS=new Set(['type','datum','_migration','_gezondheid','legacyPhotoUrl','photoUrl','remember','timestamp','email']);
export const isJournalHiddenKey=key=>JOURNAL_HIDDEN_KEYS.has(key);
