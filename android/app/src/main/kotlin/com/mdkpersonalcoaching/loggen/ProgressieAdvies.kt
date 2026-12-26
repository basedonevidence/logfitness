// Het AI-advies voor een Kompas-lid, op zijn dagboek, voeding of training: één rij met een knop. Er is er één per
// onderdeel per dag; het blijft op het toestel staan. Zelfde regels en teksten als dagboek-advies.js, kompas-advice-model.js
// en kompas-ai-aan.js van de web-app.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class Advies(val datum: String, val opvalt: List<String>, val acties: List<String>, val aanmoediging: String) {
    val leeg get() = opvalt.isEmpty() && acties.isEmpty() && aanmoediging.isEmpty()
    fun alsJson() = buildJsonObject { put("datum", datum); put("opvalt", JsonArray(opvalt.map(::JsonPrimitive))); put("acties", JsonArray(acties.map(::JsonPrimitive))); put("aanmoediging", aanmoediging) }

    companion object {
        fun lees(datum: String, j: JsonElement?): Advies {
            fun lijst(naam: String) = j[naam].lijst.mapNotNull { it.tekst?.trim()?.ifEmpty { null } }.take(4)
            return Advies(datum, lijst("opvalt"), lijst("acties"), j["aanmoediging"].tekst?.trim().orEmpty())
        }

        /**
         * Het nummer van een aanvraag. Dezelfde dag, dezelfde taal en hetzelfde onderdeel geven hetzelfde nummer: een tweede
         * tik (of dezelfde klant op een ander toestel) kost dan geen nieuwe beurt van de AI.
         */
        fun nummer(wie: String, deel: String, datum: String, taal: String = "nl"): String {
            val b = MessageDigest.getInstance("SHA-256").digest("kompas-section:$wie:$deel:$datum${if (taal == "nl") "" else ":$taal"}".toByteArray())
            b[6] = (b[6].toInt() and 0x0f or 0x50).toByte(); b[8] = (b[8].toInt() and 0x3f or 0x80).toByte()
            val hex = b.take(16).joinToString("") { "%02x".format(it) }
            return listOf(hex.substring(0, 8), hex.substring(8, 12), hex.substring(12, 16), hex.substring(16, 20), hex.substring(20, 32)).joinToString("-")
        }

        const val AI_UIT = "KOMPAS_AI_TOESTEMMING"
        /** Wordt letterlijk mee bewaard bij de toestemming, als bewijs van wat de klant las. */
        const val UITLEG = "Voor AI-advies en een schemavoorstel gaan je logboek en je antwoorden, ook je beperkingen, naar Claude van Anthropic (VS), zonder je naam. Dezelfde schakelaar zet ook Jouw MDK’tje aan. Uitzetten kan altijd op de pagina Meer."
    }
}

/** `deel`: "dagboek", "voeding" of "training". */
class AdviesModel(private val kern: Kern, private val deel: String) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val plek = "kompas-advies-$wie-$deel-${Taal.code}"
    var advies by mutableStateOf(kern.geheugen.lees(plek)?.let(::leesJson)?.let { j -> j["datum"].tekst?.let { Advies.lees(it, j) } }); private set
    var bezig by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null); private set
    /** De AI mag nog niet meelezen: dan staat er wat er naartoe gaat, met een knop om het aan te zetten. */
    var aiUit by mutableStateOf(false); private set
    var foutAan by mutableStateOf<String?>(null); private set
    var open by mutableStateOf(false)

    fun tik() { if (advies != null && fout == null && !aiUit) open = !open else vraag() }

    fun vraag() {
        if (bezig) return
        bezig = true; fout = null; aiUit = false; foutAan = null
        val datum = Opmaak.vandaag()
        // Mislukte de vorige vraag bij de AI, dan kreeg die dag een nieuw nummer.
        val opnieuw = kern.geheugen.lees("$plek-opnieuw")?.let(::leesJson)
        val nummer = opnieuw["nummer"].tekst?.takeIf { opnieuw["datum"].tekst == datum } ?: Advies.nummer(wie, deel, datum, Taal.code)
        viewModelScope.launch {
            try {
                val uit = Api(kern.sessie).post("ai/kompas-section", buildJsonObject { put("request_id", nummer); put("section", deel); if (Taal.engels) put("taal", "en") }, 60)
                advies = Advies.lees(datum, uit).also { kern.geheugen.schrijf(plek, it.alsJson().toString()) }
            } catch (f: AppFout) {
                if (f.code == Advies.AI_UIT) aiUit = true
                else {
                    if (f.code == "AI_RESTART" || (f.status ?: 0) >= 500) kern.geheugen.schrijf("$plek-opnieuw", buildJsonObject { put("datum", datum); put("nummer", UUID.randomUUID().toString()) }.toString())
                    fout = f.tekst.ifEmpty { t("Advies lukt even niet, probeer straks opnieuw.") }
                }
            }
            bezig = false; open = true
        }
    }

    /** Zet de schakelaar van het MDK'tje aan en vraagt daarna meteen het advies. */
    fun zetAan() {
        if (bezig) return
        bezig = true; foutAan = null
        viewModelScope.launch {
            val gelukt = try {
                val keuze = JsonObject(Toestemming.keuze(Toestemming.VRAAG, true) + ("venster_tekst" to JsonPrimitive(Advies.UITLEG)))
                Rest(kern.sessie).voegToe("consents", buildJsonObject { put("user_id", wie); put("data", keuze) }); true
            } catch (_: AppFout) { foutAan = t("Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw."); false }
            bezig = false
            if (gelukt) vraag()
        }
    }
}

/** Eén rij: tikken vraagt het advies, en staat er al een, dan klapt ze het open en dicht. */
@Composable
fun AdviesRij(kern: Kern, deel: String, modifier: Modifier = Modifier) {
    val model = viewModel(key = "advies-${kern.sessie.tokens?.userId}-$deel-${Taal.code}") { AdviesModel(kern, deel) }
    val advies = model.advies
    val (naam, waarvan) = when (deel) {
        "dagboek" -> t("Advies op je dagboek") to t("Van de laatste 14 dagen")
        "voeding" -> t("Advies op je voeding") to t("Van de laatste 7 dagen")
        else -> t("Advies op je training") to t("Van je laatste trainingen")
    }
    val iets = advies != null || model.fout != null || model.aiUit
    VlakKaart(modifier, 1.dp, 1.dp) {
        Row(
            Modifier.fillMaxWidth().clickable(!model.bezig, role = Role.Button, onClick = model::tik).heightIn(min = 54.dp).padding(vertical = 5.dp).semantics(mergeDescendants = true) { if (iets) stateDescription = if (model.open) t("open") else t("dicht") },
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Tekst(naam, 16.sp, kleur = Vlak.zacht, regel = 21.5.sp)
                Tekst(if (advies != null) t("Van {datum}", "datum" to Datum.inZin(advies.datum)) else waarvan, 14.sp, kleur = Vlak.dim, regel = 19.sp)
            }
            if (model.bezig) Tekst(t("Even denken"), 17.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold) else if (advies == null) Tekst(t("Vraag"), 17.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold)
            VlakPijl(omlaag = iets && model.open)
        }
        if (model.open && iets) Column(Modifier.padding(top = 2.dp, bottom = 14.dp), Arrangement.spacedBy(10.dp)) { AdviesTekst(model) }
    }
}

@Composable
private fun AdviesTekst(model: AdviesModel) {
    val advies = model.advies; val fout = model.fout
    if (model.aiUit) {
        Tekst(t(Toestemming.onderwerpen.getValue(Toestemming.VRAAG)), 16.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
        Tekst(t(Advies.UITLEG), 16.sp, kleur = Vlak.dim, regel = 23.sp)
        VlakKnop(if (model.bezig) t("Bezig…") else t("AI aanzetten"), aan = !model.bezig, tik = model::zetAan)
        VlakFout(model.foutAan.orEmpty())
        return
    }
    if (fout != null) { VlakFout(fout); return }
    if (advies == null) return
    if (advies.leeg) Tekst(t("Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw."), 16.sp, regel = 23.sp)
    listOf(t("Wat opvalt") to advies.opvalt, t("Wat je kan doen") to advies.acties).filter { it.second.isNotEmpty() }.forEach { (kop, punten) ->
        Tekst(kop, 16.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold)
        punten.forEach { Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(9.dp)) { Tekst("•", 16.sp, kleur = Vlak.dim, regel = 23.sp); Tekst(it, 16.sp, Modifier.weight(1f), Vlak.zacht, regel = 23.sp) } }
    }
    if (advies.aanmoediging.isNotEmpty()) Tekst(advies.aanmoediging, 16.sp, regel = 23.sp)
    // Vandaag nog eens vragen geeft hetzelfde antwoord: de knop komt er pas vanaf een andere dag.
    if (advies.datum != Opmaak.vandaag()) VlakLink(t("Vraag nieuw advies"), tik = model::vraag)
}
