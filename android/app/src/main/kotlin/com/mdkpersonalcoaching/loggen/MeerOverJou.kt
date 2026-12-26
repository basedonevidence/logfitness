// "Over jou" (nr. 22): geslacht, geboortejaar en beroep van de klant zelf (tabel klant_kenmerken), met dezelfde regels
// en meldingen als MeerOverJou.swift en de web-app. Invullen hoeft niet.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Wat de klant over zichzelf invulde. Alles mag leeg zijn. */
data class Kenmerken(val geslacht: String? = null, val geboortejaar: Int? = null, val beroep: String? = null) {
    /** De regel onder "Over jou" op Meer: "Man, 1988". */
    val regel: String
        get() = listOfNotNull(geslachten[geslacht]?.let { t(it) }, geboortejaar?.toString()).joinToString(", ").ifEmpty { beroep ?: t("Geslacht, geboortejaar en beroep") }

    fun alsJson(): JsonObject = buildJsonObject { put("geslacht", geslacht); put("geboortejaar", geboortejaar); put("beroep", beroep) }

    companion object {
        val geslachten = linkedMapOf("man" to "Man", "vrouw" to "Vrouw", "anders" to "Anders")
        const val BEROEP_TEKENS = 60
        private val LEEFTIJD = 14..100
        private const val VELDEN = "geslacht,geboortejaar,beroep"

        private fun uit(rij: JsonElement?) = Kenmerken(rij["geslacht"].tekst?.ifEmpty { null }, rij["geboortejaar"].getal?.toInt(), rij["beroep"].tekst?.ifEmpty { null })

        /** Kijkt na wat de klant typte (zoals `geldigeKenmerken` op web). Een leeg veld wordt leeg bewaard. */
        fun geldig(geslacht: String, geboortejaar: String, beroep: String, ditJaar: Int = LocalDate.now().year): Kenmerken {
            if (geslacht.isNotEmpty() && geslacht !in geslachten) throw AppFout(t("Kies een geslacht uit de lijst."))
            val jaar = geboortejaar.trim().ifEmpty { null }?.let { getypt ->
                getypt.takeIf { Regex("""\d{4}""").matches(it) }?.toInt()?.takeIf { ditJaar - it in LEEFTIJD } ?: throw AppFout(t("Vul je geboortejaar in met vier cijfers, bijvoorbeeld 1990."))
            }
            val werk = beroep.trim().replace(Regex("""\s+"""), " ")
            if (werk.length > BEROEP_TEKENS) throw AppFout(t("Hou je beroep onder {n} tekens.", "n" to BEROEP_TEKENS))
            return Kenmerken(geslacht.ifEmpty { null }, jaar, werk.ifEmpty { null })
        }

        suspend fun lees(sessie: Sessie): Kenmerken {
            val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
            return try { uit(Rest(sessie).lees("klant_kenmerken", mapOf("user_id" to "eq.$wie", "select" to VELDEN)).firstOrNull()) } catch (fout: AppFout) {
                throw if (fout.status == 401) fout else AppFout(t("Je gegevens laden niet. Kijk je verbinding na en probeer opnieuw."), fout.status)
            }
        }

        /** De klant heeft hoogstens één rij: bestaat ze, dan wordt ze aangepast, anders komt ze erbij. */
        suspend fun bewaar(sessie: Sessie, nieuw: Kenmerken): Kenmerken {
            val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
            val rest = Rest(sessie)
            return try {
                val rij = try { rest.pasAan("klant_kenmerken", mapOf("user_id" to "eq.$wie", "select" to VELDEN), nieuw.alsJson()) } catch (fout: AppFout) {
                    // 502 van `Rest` zelf: er was geen rij om aan te passen.
                    if (fout.status != 502) throw fout
                    rest.voegToe("klant_kenmerken", JsonObject(nieuw.alsJson() + ("user_id" to JsonPrimitive(wie))))
                }
                uit(rij)
            } catch (fout: AppFout) {
                throw if (fout.status == 401) fout else AppFout(t("Je gegevens zijn niet bewaard. Probeer het zo opnieuw."), fout.status)
            }
        }
    }
}

class OverJouModel(private val kern: Kern) : ViewModel() {
    var geladen by mutableStateOf(false); private set
    var bezig by mutableStateOf(false); private set
    var laadFout by mutableStateOf<String?>(null); private set
    var fout by mutableStateOf<String?>(null); private set
    var melding by mutableStateOf<String?>(null)
    var geslacht by mutableStateOf("")
    var jaar by mutableStateOf("")
    var beroep by mutableStateOf("")

    private fun vul(k: Kenmerken) { geslacht = k.geslacht.orEmpty(); jaar = k.geboortejaar?.toString().orEmpty(); beroep = k.beroep.orEmpty() }

    /** Bij elke keer openen vers: iets wat je typte en niet bewaarde, blijft niet staan alsof het bewaard is. */
    fun laad() {
        geladen = false; laadFout = null; fout = null; melding = null
        viewModelScope.launch { try { vul(Kenmerken.lees(kern.sessie)); geladen = true } catch (f: AppFout) { laadFout = f.tekst } }
    }

    fun bewaar() {
        if (bezig) return
        bezig = true; fout = null; melding = null
        viewModelScope.launch {
            try { vul(Kenmerken.bewaar(kern.sessie, Kenmerken.geldig(geslacht, jaar, beroep))); melding = t("Bewaard.") } catch (f: AppFout) { fout = f.tekst } finally { bezig = false }
        }
    }
}

@Composable
fun OverJouScherm(kern: Kern, terug: () -> Unit) = MeerPagina(t("Over jou"), t("Meer"), terug) {
    val model = viewModel(key = "over-jou-${kern.sessie.tokens?.userId}") { OverJouModel(kern) }
    LaunchedEffect(model) { model.laad() }
    val toetsen = LocalFocusManager.current
    if (!model.geladen) { model.laadFout?.let { PaginaFout(it, opnieuw = model::laad) } ?: MeerLaden(); return@MeerPagina }
    // Wat er met deze gegevens gebeurt, hoort erbij te staan: het zijn persoonsgegevens en het mag leeg blijven.
    Tekst(t("Het hoeft niet. Je geslacht bepaalt de figuur na je training en enkele vragen in je Dagboek. Mag MDK je gesprekken bewaren zonder je naam, dan staat dit erbij, samen met je gewicht."), 15.sp, kleur = Kleur.dim, regel = 22.sp)
    MeerVeldNaam(t("Geslacht"))
    MeerKeuzes(listOf("man" to t("Man"), "vrouw" to t("Vrouw"), "anders" to t("Anders"), "" to t("Zeg ik niet")), model.geslacht, t("Geslacht")) { model.geslacht = it }
    MeerVeldNaam(t("Geboortejaar"))
    VoedingVeld(model.jaar, t("Geboortejaar"), hint = t("bv. 1990"), soort = KeyboardType.Number) { model.jaar = it.filter(Char::isDigit).take(4) }
    MeerVeldNaam(t("Beroep"))
    VoedingVeld(model.beroep, t("Beroep")) { model.beroep = it.take(Kenmerken.BEROEP_TEKENS) }
    FoutRegel(model.fout, Modifier.padding(top = 14.dp))
    Box(Modifier.padding(top = 20.dp)) { GeleKnop(if (model.bezig) t("Bezig…") else t("Bewaren"), !model.bezig) { toetsen.clearFocus(); model.bewaar() } }
    MeerMelding(model.melding, Modifier.padding(top = 14.dp)) { model.melding = it }
}

/** De naam boven een veld. */
@Composable
fun MeerVeldNaam(tekst: String, boven: Int = 18) = Tekst(tekst, 15.sp, Modifier.padding(top = boven.dp, bottom = 6.dp), Kleur.dim, regel = 20.sp)

/** Een paar korte keuzes naast elkaar, waarvan er één geldt. Passen ze niet, dan schuiven ze naar een volgende regel. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> MeerKeuzes(keuzes: List<Pair<T, String>>, gekozen: T?, naam: String, kies: (T) -> Unit) = FlowRow(
    Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = naam }, Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp),
) {
    keuzes.forEach { (waarde, tekst) ->
        val actief = waarde == gekozen; val vorm = RoundedCornerShape(12.dp)
        Box(
            Modifier.clip(vorm).background(if (actief) Kleur.accent.copy(alpha = 0.1f) else Color.Transparent).border(if (actief) 1.5.dp else 1.dp, if (actief) Kleur.accent else Color(0xFF4A4A4A), vorm)
                .selectable(actief, role = Role.RadioButton) { kies(waarde) }.heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            Alignment.Center,
        ) { Tekst(tekst, 16.sp, kleur = if (actief) Kleur.accent else Color(0xFFECECEC), gewicht = if (actief) FontWeight.SemiBold else FontWeight.Normal, regel = 21.sp) }
    }
}

/** Het draaiende rondje op de plaats van wat nog laadt. */
@Composable
fun MeerLaden() = Box(Modifier.fillMaxWidth().heightIn(min = 120.dp), Alignment.Center) { Draaier() }
