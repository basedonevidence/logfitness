// Het totale volume van een training: per set gewicht maal herhalingen, opgeteld, in kg (24/11/2026, wens van
// Maxime: het totale volume overal tonen). De regel zelf staat sinds 11/12/2026 bij de andere rekenregels van
// training (assets/services/training-rekenen.js), waar ook de server mee rekent; dit bestand geeft ze door aan het
// blad na een workout, Progressie, de chat van het MDK'tje en het coachportaal.
export {volumeVan,workoutVolume,totaalVolume} from '../../services/training-rekenen.js';
