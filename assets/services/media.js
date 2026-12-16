import {supabase} from '../supabase.js';
import {createMediaServices} from './media-core.js';
import {metVertalingAlle} from './taal-brug.js';
export const {uploadMealPhoto,previewMealPhoto,deleteMealPhoto,attachMealPhoto,deleteMealWithPhoto}=metVertalingAlle(createMediaServices({client:supabase}));
