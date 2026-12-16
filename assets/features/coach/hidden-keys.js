// Keys in record data that the coach client view never renders (scalar or nested).
// Shared with tests; assets/features/coach/client.js is not importable outside a browser.
export const HIDDEN_KEYS=new Set(['email','klant_email','user_id','type','_sheets','request_id','id','program_id','asset_id','photoPath','weeks_total','start_date','end_date','workouts_per_week','_migration','_gezondheid','legacyPhotoUrl','photoUrl','remember','timestamp']);
export const isHiddenKey=key=>HIDDEN_KEYS.has(key);
