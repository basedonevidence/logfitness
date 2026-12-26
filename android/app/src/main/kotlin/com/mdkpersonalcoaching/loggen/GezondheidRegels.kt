// Van losse metingen naar één regel per dag, in de vorm die de server kent (assets/services/gezondheid-regels.js) en
// met dezelfde afspraken als de iPhone-app (GezondheidKoppeling.swift). Geen Android en geen verbinding: alles hier is
// te testen op een gewone Java.
//   - Een dag is een kalenderdag in Brussel, ook in de week dat de klok verspringt.
//   - Stappen: wat Health Connect zelf voor die dag samentelt. Tellen een horloge en de telefoon allebei, dan telt niets
//     dubbel.
//   - Gewicht: de laatste weging van de dag. Rusthartslag en hartslagvariatie: het gemiddelde van de dag.
//   - Slaap: van 18 uur tot 18 uur, bij de dag waarop je wakker wordt. Wakkere stukken tellen niet mee, en schrijven
//     twee apps dezelfde nacht, dan telt elke minuut één keer.
// De hartslagvariatie is hier RMSSD, op iPhone SDNN: twee rekenwijzen, dus nooit naast elkaar te leggen. De server
// bewaart de bron bij de dag.
package com.mdkpersonalcoaching.loggen

import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Wat de app leest. `sleutel` is het veld in het verzoek aan de server. */
enum class GezondheidSoort(val sleutel: String, private val naam: String) {
    STAPPEN("stappen", "Stappen"), SLAAP("slaap_min", "Slaap"), GEWICHT("gewicht", "Gewicht"),
    RUSTHARTSLAG("rhr", "Rusthartslag"), HRV("hrv", "Hartslagvariatie (HRV)");

    val label get() = t(naam)

    /** De waarde zoals ze op het scherm staat: "8.123", "7u32", "81,3 kg". */
    fun tekst(waarde: Double): String = when (this) {
        STAPPEN -> Opmaak.getal(waarde, 0)
        SLAAP -> waarde.roundToInt().let { "${it / 60}u${"%02d".format(it % 60)}" }
        GEWICHT -> "${Opmaak.getal(waarde)} kg"
        RUSTHARTSLAG -> t("{n} slagen per minuut", "n" to waarde.roundToInt())
        HRV -> "${waarde.roundToInt()} ms"
    }
}

/** Eén meting op één moment: kilogram, slagen per minuut of milliseconden. */
class Meting(val op: Instant, val waarde: Double)

/** Een nacht (of een dutje) zoals één app ze schreef, met de stukken waarin je wakker was. */
class Slaap(val van: Instant, val tot: Instant, val wakker: List<Pair<Instant, Instant>> = emptyList())

/** Wat er uit Health Connect kwam. Leeg is wat er niet is, of wat de app niet mag lezen. */
class GezondheidRuw(
    val stappen: Map<LocalDate, Long> = emptyMap(), val gewicht: List<Meting> = emptyList(), val rusthartslag: List<Meting> = emptyList(),
    val hrv: List<Meting> = emptyList(), val slaap: List<Slaap> = emptyList(),
)

/** De waarden van één kalenderdag, al afgerond zoals de server ze verwacht. */
data class GezondheidDag(val datum: String, val waarden: Map<GezondheidSoort, Double>)

/** De laatste dag waarop een soort een waarde had. */
data class GezondheidCijfer(val waarde: String, val datum: String)

/** Wat de server met de waarden deed, als aantallen: bewaard, overgeslagen (zelf ingevuld) of ongewijzigd. */
data class GezondheidUitkomst(val bewaard: Int = 0, val overgeslagen: Int = 0, val ongewijzigd: Int = 0) {
    operator fun plus(a: GezondheidUitkomst) = GezondheidUitkomst(bewaard + a.bewaard, overgeslagen + a.overgeslagen, ongewijzigd + a.ongewijzigd)
}

object GezondheidRegels {
    const val BRON = "health-connect"
    /** GEZONDHEID_MAX_DAGEN op de server: vandaag en de dertig dagen ervoor. Verder terug leest de app nooit. */
    const val MAX_DAGEN = 31
    val ZONE: ZoneId = ZoneId.of("Europe/Brussels")

    fun dag(op: Instant): LocalDate = op.atZone(ZONE).toLocalDate()
    fun begin(dag: LocalDate): Instant = dag.atStartOfDay(ZONE).toInstant()
    /** De slaapdag begint om 18 uur de avond ervoor. */
    fun slaapBegin(dag: LocalDate): Instant = dag.minusDays(1).atTime(18, 0).atZone(ZONE).toInstant()
    /** De dagen die de app leest, van oud naar nieuw. */
    fun venster(vandaag: LocalDate): List<LocalDate> = (MAX_DAGEN - 1L downTo 0).map(vandaag::minusDays)

    /** Eén regel per dag met minstens één waarde, van oud naar nieuw. Een waarde buiten de grenzen van de server valt weg. */
    fun dagen(ruw: GezondheidRuw, vandaag: LocalDate): List<GezondheidDag> {
        val gewicht = ruw.gewicht.groupBy { dag(it.op) }.mapValues { (_, l) -> l.maxBy(Meting::op).waarde }
        val rusthartslag = gemiddeld(ruw.rusthartslag); val hrv = gemiddeld(ruw.hrv)
        return venster(vandaag).map { d ->
            GezondheidDag(d.toString(), buildMap {
                ruw.stappen[d]?.takeIf { it in 1..200_000 }?.let { put(GezondheidSoort.STAPPEN, it.toDouble()) }
                slaapMinuten(ruw.slaap, d).takeIf { it in 1..1440 }?.let { put(GezondheidSoort.SLAAP, it.toDouble()) }
                gewicht[d]?.takeIf { it in 20.0..400.0 }?.let { put(GezondheidSoort.GEWICHT, (it * 10).roundToLong() / 10.0) }
                rusthartslag[d]?.takeIf { it in 20.0..250.0 }?.let { put(GezondheidSoort.RUSTHARTSLAG, it.roundToInt().toDouble()) }
                hrv[d]?.takeIf { it in 0.0..400.0 }?.let { put(GezondheidSoort.HRV, it.roundToInt().toDouble()) }
            })
        }.filter { it.waarden.isNotEmpty() }
    }

    private fun gemiddeld(metingen: List<Meting>) = metingen.groupBy { dag(it.op) }.mapValues { (_, l) -> l.map(Meting::waarde).average() }

    /** Geslapen minuten in de slaapdag van `dag`: alle nachten samen, elke minuut hoogstens één keer. */
    fun slaapMinuten(nachten: List<Slaap>, dag: LocalDate): Int {
        val tot = slaapBegin(dag.plusDays(1))
        var geteldTot = slaapBegin(dag); var som = Duration.ZERO
        nachten.flatMap(::geslapen).sortedBy { it.first }.forEach { (van, einde) ->
            val a = maxOf(van, geteldTot); val b = minOf(einde, tot)
            if (b > a) { som += Duration.between(a, b); geteldTot = b }
        }
        return (som.seconds / 60.0).roundToInt()
    }

    /** Van begin tot einde, zonder de wakkere stukken. Een app die geen stukken schrijft, telt dus helemaal mee. */
    private fun geslapen(s: Slaap): List<Pair<Instant, Instant>> = buildList {
        var van = s.van
        s.wakker.sortedBy { it.first }.forEach { (a, b) -> if (a > van) add(van to minOf(a, s.tot)); van = maxOf(van, b) }
        if (s.tot > van) add(van to s.tot)
    }

    /** De laatste dag met een waarde, per soort. */
    fun laatste(dagen: List<GezondheidDag>): Map<GezondheidSoort, GezondheidCijfer> = buildMap {
        dagen.forEach { d -> d.waarden.forEach { (soort, w) -> put(soort, GezondheidCijfer(soort.tekst(w), d.datum)) } }
    }

    // --- versturen

    /** Het verzoek: { bron, dagen: [{ log_date, stappen, slaap_min, gewicht, rhr, hrv }] }, enkel wat er is. */
    fun verzoek(dagen: List<GezondheidDag>): JsonObject = buildJsonObject {
        put("bron", BRON)
        put("dagen", JsonArray(dagen.map { d -> buildJsonObject { put("log_date", d.datum); d.waarden.forEach { (soort, w) -> put(soort.sleutel, getalJson(w)) } } }))
    }

    private fun plaats(datum: String, soort: GezondheidSoort) = "$datum ${soort.sleutel}"

    /** Een controlegetal: genoeg om te zien of een waarde veranderde, zonder de meting zelf op het toestel te bewaren. */
    private fun controle(wie: String, plaats: String, waarde: Double): String =
        MessageDigest.getInstance("SHA-256").digest("$wie|$plaats|${getalJson(waarde)}".toByteArray()).take(6).joinToString("") { "%02x".format(it) }

    /** Van elke waarde het controlegetal: wat de app onthoudt na een geslaagde verzending. */
    fun merken(dagen: List<GezondheidDag>, wie: String): Map<String, String> = buildMap {
        dagen.forEach { d -> d.waarden.forEach { (soort, w) -> plaats(d.datum, soort).let { put(it, controle(wie, it, w)) } } }
    }

    /**
     * Enkel wat veranderde sinds de vorige verzending. Per waarde en niet per dag: wie zijn gewicht van vandaag uit het
     * dagboek wiste, krijgt het niet terug omdat er intussen stappen bijkwamen.
     */
    fun gewijzigd(dagen: List<GezondheidDag>, eerder: Map<String, String>, wie: String): List<GezondheidDag> = dagen.map { d ->
        d.copy(waarden = d.waarden.filter { (soort, w) -> plaats(d.datum, soort).let { eerder[it] != controle(wie, it, w) } })
    }.filter { it.waarden.isNotEmpty() }

    /** Het antwoord van de server per dag: { bewaard: [], overgeslagen: [], ongewijzigd: [] }. */
    fun uitkomst(antwoord: JsonElement?): GezondheidUitkomst = antwoord["dagen"].lijst.fold(GezondheidUitkomst()) { som, dag ->
        som + GezondheidUitkomst(dag["bewaard"].lijst.size, dag["overgeslagen"].lijst.size, dag["ongewijzigd"].lijst.size)
    }
}
