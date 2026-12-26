// Eten beschrijven in een zin (22/12/2026, nr. 31): "2 boterhammen met kaas en een banaan" wordt een lijst met porties die
// de klant nakijkt. Dezelfde weg als op de iPhone en op web (ai/meal). Het blad van Voeding en de chat gebruiken allebei
// deze stand en deze twee schermen. "Klopt dit?" ligt als een stap boven de beschrijving: terug brengt de klant naar zijn
// tekst, en de lijst wacht er met de porties die hij al aanpaste. Alles blijft staan tot de maaltijd bewaard is.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** `sleutel`: waar de tekst op het toestel staat. `klaar`: de lijst van wat er in het veld staat, is er. */
class VoedingBeschrijving(private val kern: Kern, private val scope: CoroutineScope, private val sleutel: String, private val klaar: () -> Unit) {
    val mag = VoedingMagAI(kern)
    var tekst by mutableStateOf(kern.geheugen.lees(sleutel).orEmpty()); private set
    /** Een vraag terug: "Welk beleg was het?". */
    var vraag by mutableStateOf(""); private set
    var fout by mutableStateOf<String?>(null)
    var bezig by mutableStateOf(false); private set
    /** De klant zei nog geen ja op AI: eerst de vraag, dan pas gaat de tekst weg. */
    var vraagAi by mutableStateOf(false); private set
    var nakijk by mutableStateOf<VoedingNakijk?>(null); private set
    /** De woorden waar `nakijk` uit kwam. */
    private var van = ""
    private var aanvraag: String? = null
    private var verwerkt = ""

    fun typ(nieuw: String) { tekst = nieuw.take(1000); fout = null; kern.geheugen.schrijf(sleutel, tekst) }

    fun verwerk() {
        val invoer = tekst.trim()
        if (bezig) return
        if (invoer.length < 3) { fout = t("Beschrijf eerst kort wat je gegeten hebt."); return }
        // Dezelfde beschrijving: haar lijst staat er nog, met de porties die de klant al aanpaste.
        if (heeftLijst) { fout = null; klaar(); return }
        // Dezelfde beschrijving opnieuw versturen hergebruikt de aanvraagcode: de server geeft dan het eerdere antwoord.
        if (invoer != verwerkt || aanvraag == null) { aanvraag = UUID.randomUUID().toString(); verwerkt = invoer }
        bezig = true; fout = null; vraag = ""
        scope.launch {
            // Een antwoord hoort bij de woorden waar het over gaat. Staat er intussen iets anders, dan verandert er niets op het scherm.
            val nog = { tekst.trim() == invoer }
            try {
                if (!mag.lees()) { vraagAi = true; return@launch }
                val uit = Api(kern.sessie).post("ai/meal", buildJsonObject { put("request_id", aanvraag); put("text", invoer); put("consent", true) }, 60)
                if (uit["needsClarification"].waar == true) { if (nog()) vraag = uit["question"].tekst.orEmpty(); aanvraag = null; return@launch }
                val producten = uit["items"].lijst.filterIsInstance<JsonObject>().map { NakijkProduct(it) }.ifEmpty { throw AppFout(t("Er is geen eten herkend. Beschrijf het iets uitgebreider."), 422) }
                // Keek de klant voor wat er nu staat al een lijst na, dan blijven zijn porties.
                if (heeftLijst) return@launch
                nakijk = VoedingNakijk(uit["name"].tekst.orEmpty(), producten, uit["note"].tekst.orEmpty(), uit["confidence"].tekst ?: "medium"); van = invoer
                if (nog()) klaar()
            } catch (f: AppFout) {
                if (f.code == "AI_RESTART" || f.status != null && f.status != 409) aanvraag = null
                if (nog()) fout = f.alleenMetInternet()
            } finally { bezig = false }
        }
    }

    /** De lijst van wat er nu in het veld staat, is er al. */
    val heeftLijst get() = nakijk != null && van == tekst.trim()

    fun jaGezegd() { vraagAi = false; verwerk() }
    fun nietNu() { vraagAi = false }
    /** Een andere beschrijving, uit de chat. */
    fun begin(nieuw: String) { if (nieuw.trim() != tekst.trim()) { typ(nieuw.trim()); nakijk = null; vraag = ""; vraagAi = false } }
    /** Het blad gaat opnieuw open: een vraag of een fout van de vorige keer staat er niet meer. */
    fun vers() { if (!bezig) { vraag = ""; fout = null } }
    /** Deze lijst staat in de dag, en wat erbij hoorde is weer leeg. Begon de klant intussen aan iets anders, dan blijft dat staan. */
    fun bewaard(lijst: VoedingNakijk) {
        if (nakijk !== lijst) return
        if (heeftLijst) { typ(""); vraag = "" }
        if (verwerkt == van) { verwerkt = ""; aanvraag = null }
        nakijk = null; van = ""
    }
}

/** "Wat heb je gegeten?": de klant beschrijft het in zijn eigen woorden. Wat er herkend is, komt als volgende stap. */
@Composable
fun VoedingBeschrijfBlad(b: VoedingBeschrijving, sluit: () -> Unit) = VoedingVenster(sluit, t("Wat heb je gegeten?")) {
    Ruimte(12)
    if (b.vraagAi) { VoedingToestemmingVraag(b.mag, false, b::nietNu, b::jaGezegd); return@VoedingVenster }
    if (b.vraag.isNotEmpty()) MeldingRegel(b.vraag, Modifier.padding(bottom = 12.dp), Melding.Soort.INFO)
    VoedingUitleg(t("Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering."), Modifier.padding(bottom = 12.dp))
    VoedingVeld(b.tekst, t("Beschrijf wat je gegeten of gedronken hebt"), hint = t("2 boterhammen met kaas, een banaan en een koffie met melk."), regels = 5, wijzig = b::typ)
    b.fout?.let { MeldingRegel(it, Modifier.padding(top = 12.dp)) }
    Ruimte(14)
    GeleKnop(if (b.bezig) t("Bezig met verwerken…") else t("Verwerk mijn voeding"), !b.bezig, tik = b::verwerk)
}

/** "Klopt dit?": wat er herkend is, met de porties. `voegToe`: enkel waar er een zoekscherm bij hoort (niet in de chat). */
@Composable
fun VoedingKloptBlad(
    b: VoedingBeschrijving, maaltijd: Maaltijd, kies: (Maaltijd) -> Unit, bewaart: Boolean, sluit: () -> Unit, aanpassen: () -> Unit, voegToe: (() -> Unit)? = null, bewaar: (VoedingNakijk) -> Unit,
) {
    val lijst = b.nakijk ?: return
    VoedingVenster(sluit, t("Klopt dit?"), VoedingNakijkRegels.herkendTekst(lijst.producten.size)) {
        Ruimte(12)
        VoedingNakijkLijst(lijst, VoedingNakijkRegels.schatting(lijst.producten) + if (lijst.note.isEmpty()) "" else " ${lijst.note}", t("Houd minstens één product over, of pas je beschrijving aan."), maaltijd, kies, bewaart, voegToe = voegToe) { bewaar(lijst) }
        StilleKnop(t("Beschrijving aanpassen"), !bewaart, aanpassen)
    }
}
