// De rekenregels van de kalender op Progressie (26/12/2026, schets van Max): wat er per dag gelogd is, week, maand en jaar, het
// zoeken en de volledige historiek van een oefening. Zelfde regels als progressie-kalender-model.js van de web-app en
// ProgressieKalender.swift van de iPhone-app: wie er een aanpast, past ze alle drie aan. Zuivere functies: geen scherm en geen
// netwerk.
package com.mdkpersonalcoaching.loggen

import java.text.Normalizer
import java.time.YearMonth
import java.util.Locale
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.serialization.json.JsonElement

/** De drie bolletjes van een dag, van boven naar onder. */
enum class KalBol { TRAINING, VOEDING, BEWEGING }

/** Alles van één dag. `ingevuld`: de klant vulde zelf iets in; enkel cijfers van een toestel tellen niet. */
class KalDag(val trainingen: List<JsonElement> = emptyList(), val voeding: List<JsonElement> = emptyList(), val dagboek: JsonElement? = null) {
    val kcal: Double? = if (voeding.isEmpty()) null else KompasData.totaal(voeding, "kcal")
    val stappen: Double? = dagboek["stappen"]?.id?.let(DagInvoer::heel)?.takeIf { it > 0 }
    val ingevuld = BeginRegels.ingevuld(dagboek)
    fun gelogd(bol: KalBol) = when (bol) { KalBol.TRAINING -> trainingen.isNotEmpty(); KalBol.VOEDING -> voeding.isNotEmpty(); KalBol.BEWEGING -> stappen != null }
}

data class KalGemiddelde(val stappen: Double?, val trainingen: Double?, val kcal: Double?)
/** Waar de strook met dagen ligt: welke dag in het midden staat, en of ze daar ligt (`geland`) of nog onderweg is. */
data class KalPlek(val nr: Int, val geland: Boolean)
/**
 * Een dag op het wiel: hoeveel dagen hij naar het midden toe schuift, hoe diep hij wegdraait (1 is vooraan), hoe groot zijn bolletje
 * is, hoeveel het cijfer daarin minder verkleint, en hoe goed je hem nog ziet.
 */
class OpWiel(val schuif: Float, val diep: Float, val bol: Float, val cijfer: Float, val zicht: Float)
data class Zoekbaar(val programma: Boolean, val id: String, val naam: String, val laatste: String)
class OefenKeer(val datum: String, val sets: List<Pair<Double, Int>>) { val volume get() = Progressie.rond2(sets.sumOf { it.first * it.second }) }
/** `sets`: zonder kilo's telt de lijn sets in plaats van volume. */
class ProgrammaLijn(val sets: Boolean, val punten: List<Punt>)

object KalenderRekenen {
    private fun String.maand() = take(7)

    fun perDag(trainingen: List<JsonElement>, voeding: List<JsonElement>, dagboek: List<JsonElement>, vandaag: String): Map<String, KalDag> {
        fun per(rijen: List<JsonElement>) = rijen.groupBy(Progressie::datumVan).filterKeys { Progressie.geldig(it) && it <= vandaag }
        // Een maaltijd zonder iets erin is niet gelogd.
        val t = per(trainingen); val v = per(voeding.filter { it["data"]["items"].lijst.isNotEmpty() }); val d = per(dagboek)
        return (t.keys + v.keys + d.keys).associateWith { KalDag(t[it].orEmpty(), v[it].orEmpty(), d[it]?.last()?.get("data")) }
    }

    // --- week, maand en jaar

    /** Zo ver leest Progressie je voeding zonder iets extra op te halen. */
    fun grens(vandaag: String) = Progressie.terug(vandaag, 89)
    /** De strook loopt door tot vandaag en begint op de eerste van de maand, twee maanden terug, nooit verder dan 90 dagen. */
    fun strook(vandaag: String): List<String> {
        val van = maxOf("${erbij(vandaag.maand(), -2)}-01", grens(vandaag)); val aantal = Progressie.tussen(van, vandaag)
        return (0..aantal).map { Progressie.terug(vandaag, aantal - it) }
    }
    private const val GELAND = 0.04f
    /** `schuif` is hoever de strook opgeschoven is en `breed` de breedte van een dag; een schermpixel afronding telt niet. */
    fun strookPlek(schuif: Float, breed: Float, aantal: Int): KalPlek {
        val plaats = if (breed > 0) schuif / breed else 0f; val nr = plaats.roundToInt().coerceIn(0, aantal - 1)
        return KalPlek(nr, breed > 0 && abs(plaats - nr) < GELAND)
    }
    private const val HOEK = 17 * PI / 180; private const val STRAAL = 3.4 // tussen twee dagen, en van het wiel in dagen
    /** De dagen liggen als balletjes op een wiel dat je met je vinger draait; deze ligt `ver` dagen van het midden. Wie door het midden komt, groeit; verder dan een kwart toer is hij weg. */
    fun opWiel(ver: Float): OpWiel {
        val draai = (ver * HOEK).coerceIn(-PI / 2, PI / 2); val diep = cos(draai)
        val midden = if (abs(ver) < 1) (1 + cos(PI * ver)) / 2 else 0.0; val bol = 0.64 + 0.36 * midden
        return OpWiel((STRAAL * sin(draai) - ver).toFloat(), diep.toFloat(), bol.toFloat(), ((0.7 + 0.3 * midden) / bol).toFloat(), (diep * (0.86 + 0.14 * midden)).toFloat())
    }
    fun erbij(maand: String, n: Int) = YearMonth.parse(maand).plusMonths(n.toLong()).toString()
    fun aantalDagen(maand: String) = YearMonth.parse(maand).lengthOfMonth()
    /** Een maand als rooster dat op maandag begint: null voor de lege vakken vooraan. */
    fun rooster(maand: String): List<String?> = List(YearMonth.parse(maand).atDay(1).dayOfWeek.value - 1) { null } + (1..aantalDagen(maand)).map { "$maand-${twee(it)}" }
    fun maanden(jaar: Int) = (1..12).map { "$jaar-${twee(it)}" }
    private fun twee(n: Int) = n.toString().padStart(2, '0')
    /** Het eerste jaar waarin de klant iets logde; daarvoor valt er niets te bladeren. */
    fun eersteJaar(dagen: Map<String, KalDag>, vandaag: String) = (dagen.keys.minOrNull() ?: vandaag).take(4).toInt()

    /**
     * Stappen en kcal tellen enkel de dagen waarop ze gelogd zijn, trainingen zijn per week. Vandaag telt bij de voeding niet mee
     * zolang er een andere dag is: die dag is nog niet om.
     */
    fun gemiddelde(dagen: Map<String, KalDag>, maand: String, vandaag: String): KalGemiddelde {
        val mee = dagen.filterKeys { it.maand() == maand && it <= vandaag }
        fun gem(w: List<Double>) = if (w.isEmpty()) null else Progressie.rond(w.sum() / w.size)
        val voeding = mee.filterValues { it.kcal != null }; val om = voeding - vandaag; val trainingen = mee.values.sumOf { it.trainingen.size }
        val lengte = if (maand == vandaag.maand()) vandaag.takeLast(2).toInt() else aantalDagen(maand)
        return KalGemiddelde(
            gem(mee.values.mapNotNull { it.stappen }),
            // De eerste dagen van een maand zijn nog geen week: dan telt wat er is.
            if (trainingen > 0) Progressie.rond1(trainingen / maxOf(1.0, lengte / 7.0)) else null,
            gem((om.ifEmpty { voeding }).values.mapNotNull { it.kcal }),
        )
    }

    /** De dag die openstaat als je een maand opent: vandaag in deze maand, anders de laatste dag waarop er iets gelogd is. */
    fun dagIn(dagen: Map<String, KalDag>, maand: String, vandaag: String) = if (maand == vandaag.maand()) vandaag else dagen.keys.filter { it.maand() == maand && it <= vandaag }.maxOrNull() ?: "$maand-01"

    // --- zoeken

    private val ACCENT = Regex("""\p{Mn}+"""); private val WIT = Regex("""\s+""")
    private fun plat(tekst: String) = Normalizer.normalize(tekst, Normalizer.Form.NFKD).replace(ACCENT, "").lowercase(Locale.ROOT).trim()
    /** Elk woord moet erin staan. Wat met de zoektekst begint, komt eerst; daarna blijft de volgorde van de lijst. */
    fun zoek(lijst: List<Zoekbaar>, tekst: String): List<Zoekbaar> {
        val zoek = plat(tekst); if (zoek.isEmpty()) return lijst
        val woorden = zoek.split(WIT)
        return lijst.filter { z -> val naam = plat(z.naam); woorden.all { it in naam } }.sortedBy { if (plat(it.naam).startsWith(zoek)) 0 else 1 }
    }

    /** De naam van elk programma. */
    fun namen(programmas: List<JsonElement>) = programmas.mapNotNull { rij -> rij["data"]["program_id"].id?.let { it to rij["data"]["program_name"].tekst.orEmpty().trim() } }.toMap()
    /** De programma's waarmee de klant trainde, het laatst gebruikte eerst. Een programma dat niet meer bestaat, valt weg. */
    fun programmas(trainingen: List<JsonElement>, programmas: List<JsonElement>, vandaag: String): List<Zoekbaar> {
        val namen = namen(programmas)
        return trainingen.filter { Progressie.datumVan(it).let { d -> Progressie.geldig(d) && d <= vandaag } }.groupBy { it["data"]["program_id"].id.orEmpty() }
            .mapNotNull { (id, rijen) -> namen[id]?.ifEmpty { null }?.let { Zoekbaar(true, id, it, rijen.maxOf(Progressie::datumVan)) } }.sortedWith(compareByDescending<Zoekbaar> { it.laatste }.thenBy { it.naam })
    }
    /** De lijn van een programma: per week waarin je ermee trainde het totale volume. Zonder kilo's zijn het sets. */
    fun programmaLijn(trainingen: List<JsonElement>, id: String, vandaag: String): ProgrammaLijn {
        val weken = trainingen.filter { it["data"]["program_id"].id == id && Progressie.datumVan(it).let { d -> Progressie.geldig(d) && d <= vandaag } }.groupBy { Progressie.maandag(Progressie.datumVan(it)) }.toSortedMap()
        val volume = weken.mapValues { (_, rijen) -> rijen.sumOf { Progressie.volume(it) } }; val sets = volume.values.none { it > 0 }
        return ProgrammaLijn(sets, weken.map { (start, rijen) -> Punt(start, if (sets) rijen.sumOf { Progressie.setsVan(it).size }.toDouble() else volume.getValue(start)) })
    }

    // --- de volledige historiek van een oefening

    /** Elke dag waarop je ze deed, nieuwste eerst, met elke set. Dezelfde sets als in `Progressie.perOefening`. */
    fun historiek(trainingen: List<JsonElement>, sleutel: String): List<OefenKeer> {
        val dagen = sortedMapOf<String, MutableList<Pair<Double, Int>>>()
        for (rij in trainingen) {
            val datum = Progressie.datumVan(rij); if (!Progressie.geldig(datum)) continue
            for (set in Progressie.setsVan(rij)) {
                if (Progressie.sleutel(set) != sleutel) continue
                val reps = Progressie.reps(set)?.takeIf { it > 0 && it <= 1000 && it == Math.rint(it) } ?: continue
                val kg = (Progressie.kg(set) ?: 0.0).takeIf { it in 0.0..1500.0 } ?: continue
                dagen.getOrPut(datum) { mutableListOf() } += kg to reps.toInt()
            }
        }
        return dagen.map { OefenKeer(it.key, it.value) }.reversed()
    }
}

/**
 * Waar de klant in de kalender gebleven was. `isGeraden`: de app koos de dag, dus die mag nog mee met wat er later binnenkomt.
 * `onderweg`: de dag die in de strook voorbijkomt zolang de klant veegt; pas waar hij landt, is gekozen.
 */
data class KalStand(val vandaag: String, val dag: String = vandaag, val weergave: Weergave = Weergave.WEEK, val maand: String = dag.take(7), val isGeraden: Boolean = false, val onderweg: String? = null) {
    enum class Weergave { WEEK, MAAND, JAAR }

    val midden get() = onderweg ?: dag
    fun kies(nieuw: String) = copy(dag = nieuw, maand = nieuw.take(7), isGeraden = false, onderweg = null)
    fun kiesMaand(nieuw: String, dagen: Map<String, KalDag>) = minOf(nieuw, vandaag.take(7)).let { copy(dag = KalenderRekenen.dagIn(dagen, it, vandaag), maand = it, isGeraden = true, onderweg = null) }
    /** Wie nog aan het vegen was, neemt die dag mee. De strook loopt maar tot 90 dagen terug: een oudere dag maakt daar plaats voor vandaag. */
    fun toon(nieuw: Weergave): KalStand {
        val op = (onderweg?.let(::kies) ?: this).copy(weergave = nieuw)
        return if (nieuw == Weergave.WEEK && op.dag < KalenderRekenen.strook(vandaag).first()) op.kies(vandaag) else op
    }
    /** Er kwamen gegevens binnen, of het is intussen een andere dag. */
    fun ververs(dagen: Map<String, KalDag>, nu: String): KalStand {
        val op = if (nu == vandaag) this else copy(vandaag = nu).let { if (dag == vandaag || dag > nu) it.kies(nu) else it }
        return if (op.isGeraden) op.copy(dag = KalenderRekenen.dagIn(dagen, op.maand, nu)) else op
    }
    /** Verder terug dan de 90 dagen voeding die al klaarstaan. */
    val verderTerug get() = "$maand-01" < KalenderRekenen.grens(vandaag)
}
