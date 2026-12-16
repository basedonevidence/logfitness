import {supabase} from '../../supabase.js';
import {escapeHtml as e} from '../../ui/shell.js';
export async function getBackup(userId){const result=await supabase.from('backup_documents').select('document_id,folder_id,last_synced_at').eq('user_id',userId).maybeSingle();if(result.error)throw Error('Back-upstatus kon niet worden opgehaald.');return result.data;}
export function renderBackup(row,error){
 if(error)return `<p class="coach-load-error">${e(error)}</p>`;
 if(!row)return '<p class="coach-muted">De eerste Google-back-up is nog niet bevestigd.</p>';
 const valid=id=>/^[A-Za-z0-9_-]{10,160}$/.test(id||'');if(!valid(row.document_id)||!valid(row.folder_id))return '<p class="coach-load-error">De back-uplink kon niet worden gecontroleerd.</p>';
 const date=new Date(row.last_synced_at),stale=Date.now()-date.getTime()>60*60*1000;
 return `<div class="coach-actions"><a class="action-link" href="https://docs.google.com/document/d/${e(row.document_id)}/edit" target="_blank" rel="noopener noreferrer">Open Google-back-up ↗</a><a class="action-link" href="https://drive.google.com/drive/folders/${e(row.folder_id)}" target="_blank" rel="noopener noreferrer">Back-upmap en archief ↗</a></div><p class="${stale?'coach-load-error':'coach-muted'}">${stale?'De back-up is langer dan een uur niet bevestigd. ':''}Laatst gecontroleerd: ${e(date.toLocaleString('nl-BE',{timeZone:'Europe/Brussels'}))}.</p>`;
}
