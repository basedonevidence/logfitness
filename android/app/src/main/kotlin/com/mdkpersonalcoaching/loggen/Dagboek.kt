// Datums in de app, en een dag van vroeger zoals de lijst "Eerdere dagen" hem toont. Wat de kaart van vandaag niet meer
// vraagt (ontbijt, helderheid), blijft hier leesbaar. De regels van de kaart zelf staan in DagboekKaart.kt.
package com.mdkpersonalcoaching.loggen

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

object Datum {
    fun plus(iso: String, dagen: Long): String = LocalDate.parse(iso).plusDays(dagen).toString()

    private fun schrijf(iso: String, patroon: String) = LocalDate.parse(iso.take(10)).format(DateTimeFormatter.ofPattern(patroon, Taal.locale))
    /** Het jaar staat er enkel bij als het niet dat van vandaag is. */
    private fun jaar(iso: String, vandaag: String) = if (iso.take(4) == vandaag.take(4)) "" else " yyyy"
    /** "Dinsdag 22 december". */
    fun voluit(iso: String, vandaag: String = Opmaak.vandaag()): String = schrijf(iso, "EEEE d MMMM${jaar(iso, vandaag)}").replaceFirstChar(Char::uppercase)
    /** "15 december", voor in een zin. */
    fun inZin(iso: String, vandaag: String = Opmaak.vandaag()): String = schrijf(iso, "d MMMM${jaar(iso, vandaag)}")
    /** "di", boven een bolletje. */
    fun weekdag(iso: String): String = schrijf(iso, "EEE").replace(".", "").take(if (Taal.engels) 3 else 2).lowercase()
}

/** Eén dag in de lijst, zoals journal.js hem toont. */
class DagboekDag(rij: JsonElement) {
    val datum = rij["log_date"].tekst.orEmpty()
    private val data = (rij["data"] as? JsonObject).orEmpty()

    /** "NVT" kon je vroeger aantikken bij een vraag die niet voor jou was: dat is geen antwoord. */
    private fun ruw(veld: String): String? = data[veld]?.let(::leesbaar)?.trim()?.takeIf { it.isNotEmpty() && it != "NVT" }

    /** Een veld in gewone woorden: "7 u 10", "4.210", "Goed", "7 op 10". */
    fun waarde(veld: String): String? {
        val tekst = ruw(veld) ?: return null
        if (veld == "energie") return Gevoel.van(tekst)?.naam ?: tekst
        if (veld == "helderheid") return DagInvoer.getal(tekst)?.let { t("{n} op 10", "n" to Opmaak.getal(it, 1)) } ?: tekst
        return VELDEN[veld]?.let { DagTekst.veld(it, tekst) } ?: tekst
    }

    /** Wat bovenaan staat, zoals op de kaart; daarna wat je schreef. */
    val kort: List<Pair<String, String>> get() = KAART.gevuld()
    val notities: String? get() = ruw("notities")
    /** Achter "Meer van deze dag": per groep de ingevulde velden met hun naam, en onderaan wat de app niet kent. */
    val meer: List<Pair<String, List<Pair<String, String>>>> get() = GROEPEN.map { (titel, velden) -> t(titel) to velden.gevuld() }
        .plus(t("Andere gegevens") to data.keys.filter { it !in BEKEND }.sorted().mapNotNull { veld -> waarde(veld)?.let { naam(veld) to it } })
        .filter { it.second.isNotEmpty() }
    private fun List<Pair<String, String>>.gevuld() = mapNotNull { (veld, naam) -> waarde(veld)?.let { t(naam) to it } }

    private companion object {
        val KAART = listOf("energie" to "Gevoel", "slaap" to "Slaap", "stappen" to "Stappen", "gewicht" to "Gewicht")
        val GROEPEN = listOf(
            "Hoofd" to listOf("stemming" to "Stemming", "stress" to "Stress", "helderheid" to "Helder denken"),
            "Slaap" to listOf("slaapScore" to "Slaapscore", "inslapen" to "Inslapen", "doorslapen" to "Doorslapen", "wakker" to "Wakker worden"),
            "Lichaam" to listOf("water" to "Water", "honger" to "Honger", "spierherstel" to "Spierherstel", "toiletFreq" to "Naar het toilet", "bristol" to "Stoelgang", "morningWood" to "Ochtenderectie", "cyclus" to "Cyclus"),
            "Hartslag" to listOf("rhr" to "Hartslag in rust", "hrv" to "Hartslagvariatie"),
            "Training" to listOf("training" to "Getraind", "trainingDetails" to "Wat je deed"),
            "Eten" to listOf("ontbijt" to "Ontbijt", "lunch" to "Lunch", "diner" to "Diner", "tussendoor" to "Tussendoor"),
        )
        val VELDEN = (DagVragen.VAST + DagVragen.EXTRA + DagVragen.COACH).flatMap { it.velden }.associateBy { it.veld }
        /** Wat het dagboek nooit toont (JOURNAL_HIDDEN_KEYS), ook het merkteken van een toestel niet. */
        val BEKEND = setOf("type", "datum", "_migration", "_gezondheid", "legacyPhotoUrl", "photoUrl", "remember", "timestamp", "email", "notities") + (KAART + GROEPEN.flatMap { it.second }).map { it.first }

        fun naam(veld: String) = veld.replace(Regex("([a-z])([A-Z])"), "$1 $2").replace('_', ' ')
        fun leesbaar(j: JsonElement): String = when (j) {
            is JsonNull -> ""
            is JsonPrimitive -> if (j.isString) j.content else j.booleanOrNull?.let { if (it) t("Ja") else t("Nee") } ?: j.getal?.let(Getal::kaal) ?: j.content
            is JsonArray -> j.joinToString("; ", transform = ::leesbaar)
            is JsonObject -> j.toSortedMap().entries.joinToString("\n") { "${naam(it.key)}: ${leesbaar(it.value)}" }
        }
    }
}
