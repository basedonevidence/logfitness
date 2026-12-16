// Alle eigen oefenfiguren, op het id van de oefening bij free-exercise-db (bron_id in data/exercises.json).
import gewichtheffen from './gewichtheffen.mjs';
import kettlebell from './kettlebell.mjs';
import strongman from './strongman.mjs';
import sprongen from './sprongen.mjs';
import kracht from './kracht.mjs';

const groepen={gewichtheffen,kettlebell,strongman,sprongen,kracht};
const alle={};
for(const [groep,figuren] of Object.entries(groepen))for(const [id,figuur] of Object.entries(figuren)){
 if(alle[id])throw new Error(`figuur ${id} staat twee keer in de oefeningen`);
 alle[id]={groep,...figuur};
}
export const FIGUREN=Object.freeze(alle);
