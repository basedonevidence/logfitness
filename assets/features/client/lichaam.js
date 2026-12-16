// Het lichaam van de spierfiguur in de klant-app: de regel uit lichaam-model.js, gekoppeld aan de opslag van dit
// toestel, de voorkeur bij het account en het geslacht van "Over jou". Gedeeld door de workoutpagina (het blad na
// een workout) en Progressie (de spierkaart en de deelkaart). Het coachportaal gebruikt dit niet: daar kiest de
// coach zelf, per klant.
import {leesVoorkeuren,bewaarVoorkeur,getKenmerken} from '../../services/index.js';
import {lichaamBeheer} from './lichaam-model.js';
// Bij "Blokkeer alle cookies" gooit Safari al bij het aanspreken van de opslag.
const opslag=(()=>{try{return window.localStorage;}catch{return null;}})();
const beheer=lichaamBeheer({opslag,leesVoorkeuren,bewaarVoorkeur,getKenmerken});
export const lokaalLichaam=beheer.lokaal,leesLichaam=beheer.lees,bewaarLichaam=beheer.bewaar;
