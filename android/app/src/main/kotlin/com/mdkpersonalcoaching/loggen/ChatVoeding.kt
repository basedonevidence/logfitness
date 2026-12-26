// Jouw MDK'tje: eten loggen. De beschrijving wordt verwerkt tot producten met hun gram ("Klopt dit?"). Pas "Toevoegen aan
// dag" zet iets in het logboek, in de vorm van de web-app (bron "tekst"). De regels en de twee schermen zijn die van
// "Beschrijf het" bij Voeding (VoedingBeschrijf.kt), met dezelfde vraag om toestemming.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Eén blad per klant: wat hij beschreef, blijft staan tot het bewaard is. */
class PortieModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    /** "Klopt dit?" ligt als een stap boven de beschrijving. */
    var klopt by mutableStateOf(false); private set
    /** Sloot de klant het blad voor de lijst er was, dan wacht ze achter zijn beschrijving. */
    private var open = false
    val beschrijving = VoedingBeschrijving(kern, viewModelScope, "maaltijdtekst-$wie") { if (open) klopt = true }
    var maaltijd by mutableStateOf(Maaltijd.nu())
    /** Wat er nu bewaard wordt: dat kan een lijst zijn van een blad dat de klant al sloot. */
    private val onderweg = mutableStateListOf<VoedingNakijk>()
    val bewaart get() = beschrijving.nakijk in onderweg

    /** Een beschrijving uit de chat wordt meteen verwerkt; een eerdere, andere beschrijving wijkt. */
    fun begin(beschrijving: String, voorkeur: String?) {
        val b = this.beschrijving; b.vers(); open = true
        if (beschrijving.isBlank()) { if (b.nakijk == null) maaltijd = Maaltijd.nu(); return }
        maaltijd = Maaltijd.entries.firstOrNull { it.sleutel == voorkeur } ?: Maaltijd.nu()
        klopt = false; b.begin(beschrijving); b.verwerk()
    }
    fun sluit() { open = false }
    fun terug() { if (!bewaart) { klopt = false; beschrijving.fout = null } }

    /**
     * `klaar` krijgt de rij, en of de klant nog naar deze lijst kijkt: enkel dan mag het blad dicht. Sloot hij het al en lukte
     * het niet, dan zegt `mislukt` het onder het gesprek.
     */
    fun bewaar(lijst: VoedingNakijk, mislukt: (String) -> Unit, klaar: (JsonObject, nog: Boolean) -> Unit) {
        if (lijst in onderweg) return
        val datum = Opmaak.vandaag()
        val data = try { lijst.rij(datum, maaltijd) } catch (f: AppFout) { lijst.fout = f.tekst; return }
        val staat = { open && klopt && beschrijving.nakijk === lijst }
        onderweg += lijst; lijst.fout = null
        viewModelScope.launch {
            try {
                // Dezelfde aanvraagcode bij een tweede tik levert dezelfde rij op. Zonder verbinding wacht ze op het toestel.
                kern.wachtrij.bewaar("nutrition_logs", buildJsonObject { put("user_id", wie); put("log_date", datum); put("request_id", lijst.code); put("data", data) })
                val nog = staat()
                beschrijving.bewaard(lijst); if (beschrijving.nakijk == null) klopt = false
                klaar(data, nog)
            } catch (f: AppFout) { VoedingTekst.nietOpgeslagen(f).let { if (staat()) lijst.fout = it else mislukt(it) } } finally { onderweg -= lijst }
        }
    }
}

@Composable
fun PortieBlad(model: PortieModel, sluit: () -> Unit, mislukt: (String) -> Unit, klaar: (JsonObject, nog: Boolean) -> Unit) =
    TerugVegen(model.klopt, if (model.klopt) false else null, listOf(false, true), model::terug, glijdt = !model.bewaart, kleur = VoedingKleur.blad) { klopt ->
        if (!klopt) VoedingBeschrijfBlad(model.beschrijving, sluit)
        else CompositionLocalProvider(LocalStapTerug provides StapTerug(t("Wat heb je gegeten?"), model::terug)) {
            VoedingKloptBlad(model.beschrijving, model.maaltijd, { model.maaltijd = it }, model.bewaart, sluit, model::terug) { model.bewaar(it, mislukt, klaar) }
        }
    }
