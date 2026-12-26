// De rekenregels van Progressie, overgenomen uit de web-app zodat alle apps dezelfde cijfers tonen:
//   - assets/features/client/progressie-model.js (gewicht, weken)
//   - assets/services/training-rekenen.js (sessies per oefening, records, verloop, volume)
//   - assets/features/client/spieren-model.js (sets per spier)
// Zuivere functies: geen scherm en geen netwerk. Niets wordt geschat behalve de 1RM (Epley, 2 tot 10 herhalingen).
package com.mdkpersonalcoaching.loggen

import java.text.Collator
import java.text.Normalizer
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlinx.serialization.json.JsonElement

data class Punt(val datum: String, val waarde: Double)
class Periode(val punten: List<Punt>, val verschil: Double?)
class Plek(val x: Double, val y: Double)
class Lijn(val laag: Double, val hoog: Double, val yLaag: Double, val yHoog: Double, val doel: Double?, val yDoel: Double?, val punten: List<Plek>)
data class Week(val start: String, val aantal: Int, val volume: Double, val huidig: Boolean)

data class Top(val waarde: Double, val kg: Double? = null, val reps: Int? = null, val datum: String = "")
class OefenSessie(val datum: String, val topKg: Double, val topReps: Int, val e1rm: Top?, val volume: Double, val reps: Int, val score: Double?)
class OefenVerloop(val sleutel: String, val naam: String, val gewogen: Boolean, val sessies: List<OefenSessie>) { val soorten get() = if (gewogen) listOf("gewicht", "e1rm", "volume") else listOf("reps") }
data class RecordRij(val sleutel: String, val naam: String, val soort: String, val datum: String, val waarde: Top)
data class Richting(val status: String, val eerderKg: Double, val eerderReps: Int, val recentKg: Double, val recentReps: Int)
class OefenOverzicht(
    val sleutel: String, val naam: String, val gewogen: Boolean, val aantal: Int, val laatste: String, val soorten: List<String>,
    val ooit: Map<String, Top>, val recent: Map<String, Top>, val verloop: Richting?, val reeks: List<OefenSessie>,
)
class SpierStand(val spier: String, val label: String, val sets: Double, val oefeningen: List<Pair<String, Double>>)

/** Wat er in een dag, een week of een maand eten zat, in kcal en gram. */
data class PMacros(val kcal: Double = 0.0, val eiwit: Double = 0.0, val kh: Double = 0.0, val vet: Double = 0.0, val vezels: Double = 0.0) {
    operator fun plus(b: PMacros) = PMacros(kcal + b.kcal, eiwit + b.eiwit, kh + b.kh, vet + b.vet, vezels + b.vezels)
    fun gedeeld(n: Double) = PMacros(Progressie.rond(kcal / n), Progressie.rond(eiwit / n), Progressie.rond(kh / n), Progressie.rond(vet / n), Progressie.rond(vezels / n))
}
/**
 * Een staaf bij Voeding: één dag, of het gemiddelde per dag van de gelogde dagen van een week of een maand. `nogNiet`: in deze
 * week of maand logde je enkel vandaag, en die dag is nog niet om. De staaf is dan leeg, maar je logde wel iets.
 */
data class PVoedingStaaf(val start: String, val macros: PMacros, val gelogd: Boolean, val nu: Boolean, val nogNiet: Boolean = false)
/** Hoe breed zo'n staaf is. */
enum class PStap { DAG, WEEK, MAAND }
/** Een punt op een lange lijn: de dag tot waar het telt, en de waarde. Zonder gegevens is er geen waarde. */
data class PLang(val datum: String, val waarde: Double?)
/** Je volume en je trainingen, allebei per week. */
class LangTraining(val volume: List<PLang>, val aantal: List<PLang>)

object Progressie {
    val op: Collator = Collator.getInstance(Locale.forLanguageTag("nl-BE"))
    /** Math.round van JavaScript: een half gaat altijd omhoog. */
    fun rond(v: Double) = Math.floor(v + 0.5)
    fun rond1(v: Double) = rond(v * 10) / 10
    fun rond2(v: Double) = rond(v * 100) / 100
    private val DATUM = Regex("""\d{4}-\d{2}-\d{2}""")
    fun geldig(iso: String) = DATUM.matches(iso) && runCatching { LocalDate.parse(iso) }.isSuccess
    fun terug(iso: String, dagen: Int) = Datum.plus(iso, -dagen.toLong())
    fun tussen(van: String, tot: String) = ChronoUnit.DAYS.between(LocalDate.parse(van), LocalDate.parse(tot)).toInt()
    fun maandag(iso: String): String = LocalDate.parse(iso).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString()

    fun datumVan(rij: JsonElement) = rij["log_date"].tekst ?: rij["data"]["datum"].tekst ?: ""
    fun setsVan(rij: JsonElement) = rij["data"]["sets"].lijst
    fun reps(set: JsonElement) = (set["reps"] ?: set["reps_done"]).getal
    fun kg(set: JsonElement) = (set["weight_kg"] ?: set["kg"]).getal

    // Teksten
    fun nl(n: Double) = Opmaak.getal(n, 2)
    fun herhalingen(n: Int) = meervoud(n, "1 herhaling", "{n} herhalingen")
    fun setTekst(kg: Double, reps: Int) = if (kg > 0) "${nl(kg)} kg × $reps" else herhalingen(reps)
    fun recordTekst(soort: String, w: Top) = when (soort) {
        "gewicht" -> setTekst(w.kg ?: w.waarde, w.reps ?: 0)
        "e1rm" -> "${nl(w.waarde)} kg"
        "volume" -> "${nl(rond(w.waarde))} kg"
        else -> herhalingen(w.waarde.toInt())
    }
    fun soortLabel(soort: String) = when (soort) { "gewicht" -> t("Zwaarste set"); "e1rm" -> t("Geschat maximum"); "volume" -> t("Meeste volume"); else -> t("Meeste herhalingen") }
    fun setsTekst(sets: Double) = "${Opmaak.getal(sets, 1)} ${if (sets == 1.0) "set" else "sets"}"

    // Gewicht en lichaamssamenstelling
    private val velden = mapOf(
        "gewicht" to (listOf("weight", "weight_kg", "gewicht_kg", "gewicht", "tanitaGewicht") to 500.0),
        "vet" to (listOf("fat_pct", "tanitaVet") to 90.0),
        "spier" to (listOf("muscle", "muscle_kg", "tanitaSpier") to 300.0),
        "taille" to (listOf("waist_cm") to 250.0),
    )

    /** Eén waarde per dag, oudste eerst. Een meting wint van het dagboek van dezelfde dag. */
    fun reeks(veld: String, metingen: List<JsonElement>, dagboek: List<JsonElement>, vandaag: String): List<Punt> {
        val (sleutels, hoogste) = velden.getValue(veld)
        val perDag = sortedMapOf<String, Double>()
        for (rij in metingen + dagboek) {
            val datum = rij["log_date"].tekst.orEmpty()
            if (!geldig(datum) || datum > vandaag || datum in perDag) continue
            sleutels.firstNotNullOfOrNull { s -> rij["data"][s].getal?.takeIf { it > 0 && it <= hoogste } }?.let { perDag[datum] = it }
        }
        return perDag.map { Punt(it.key, it.value) }
    }

    fun periode(reeks: List<Punt>, vandaag: String, dagen: Int): Periode {
        val vanaf = terug(vandaag, dagen - 1)
        val punten = reeks.filter { it.datum in vanaf..vandaag }
        return Periode(punten, if (punten.size > 1) rond1(punten.last().waarde - punten.first().waarde) else null)
    }

    /** Waar elk punt staat in een vlak van 0 tot 100 (y 0 is boven). Nooit smaller dan 2, en het doel past erin. */
    fun lijn(punten: List<Punt>, doel: Double?): Lijn? {
        if (punten.size < 2) return null
        val laag = punten.minOf { it.waarde }; val hoog = punten.maxOf { it.waarde }
        val onder = min(laag, doel ?: laag); val top = max(hoog, doel ?: hoog)
        val bereik = max(2.0, (top - onder) * 1.25); val boven = (onder + top) / 2 + bereik / 2
        val dagen = max(1, tussen(punten.first().datum, punten.last().datum)).toDouble()
        fun y(w: Double) = rond2(100 * (boven - w) / bereik)
        return Lijn(laag, hoog, y(laag), y(hoog), doel, doel?.let(::y), punten.map { Plek(rond2(100 * tussen(punten.first().datum, it.datum) / dagen), y(it.waarde)) })
    }

    // Volume en weken
    fun setVolume(set: JsonElement): Double { val kg = kg(set) ?: return 0.0; val reps = reps(set) ?: return 0.0; return if (kg > 0 && reps > 0) kg * reps else 0.0 }
    fun volume(sets: List<JsonElement>) = rond(sets.sumOf(::setVolume))
    fun volume(rij: JsonElement) = volume(setsVan(rij))

    fun weken(rijen: List<JsonElement>, vandaag: String, aantal: Int = 8): List<Week> {
        val deze = maandag(vandaag)
        val perWeek = rijen.filter { geldig(datumVan(it)) && datumVan(it) <= vandaag }.groupBy { maandag(datumVan(it)) }
        return (aantal - 1 downTo 0).map { n -> val start = terug(deze, 7 * n); val lijst = perWeek[start].orEmpty(); Week(start, lijst.size, lijst.sumOf { volume(it) }, n == 0) }
    }

    // Voeding, per dag, per week of per maand

    /** Wat er per dag gelogd is. Een dag zonder log staat er niet in: een lege dag is geen dag van nul kcal. */
    private fun perDag(rijen: List<JsonElement>, vandaag: String, dagen: Int): Map<String, PMacros> {
        val vanaf = terug(vandaag, dagen - 1); val per = mutableMapOf<String, PMacros>()
        for (rij in rijen) {
            val datum = datumVan(rij); val items = rij["data"]["items"].lijst
            if (datum !in vanaf..vandaag || items.isEmpty() || !geldig(datum)) continue
            fun som(veld: String) = items.sumOf { it[veld].getal ?: 0.0 }
            per[datum] = (per[datum] ?: PMacros()) + PMacros(som("kcal"), som("eiwit"), som("kh"), som("vet"), som("vezels"))
        }
        return per
    }

    /** Het gemiddelde per dag waarop je iets logde. Vandaag telt niet mee, want die dag is nog niet om, tenzij het de enige is (zelfde regel als de server). */
    fun voedingGemiddeld(rijen: List<JsonElement>, vandaag: String, dagen: Int): PMacros? {
        val per = perDag(rijen, vandaag, dagen).let { if (it.size > 1) it - vandaag else it }
        return if (per.isEmpty()) null else per.values.fold(PMacros(), PMacros::plus).gedeeld(per.size.toDouble())
    }

    /** Hoeveel dagen er tussen je eerste gelogde dag en vandaag zitten, beide mee: de periode van "All time". */
    fun voedingDagen(rijen: List<JsonElement>, vandaag: String): Int =
        rijen.filter { it["data"]["items"].lijst.isNotEmpty() }.map(::datumVan).filter { it <= vandaag && geldig(it) }.minOrNull()?.let { tussen(it, vandaag) + 1 } ?: 0

    /** Tot een maand een staaf per dag, tot een half jaar per week en daarboven per maand. */
    fun voedingStap(dagen: Int) = if (dagen <= 31) PStap.DAG else if (dagen <= 183) PStap.WEEK else PStap.MAAND

    /** Per week of per maand is een staaf het gemiddelde per dag van de gelogde dagen; vandaag telt dan niet mee. */
    fun voedingStaven(rijen: List<JsonElement>, vandaag: String, dagen: Int): List<PVoedingStaaf> {
        val per = perDag(rijen, vandaag, dagen); val lijst = (dagen - 1 downTo 0).map { terug(vandaag, it) }; val stap = voedingStap(dagen)
        if (stap == PStap.DAG) return lijst.map { PVoedingStaaf(it, (per[it] ?: PMacros()).gedeeld(1.0), it in per, it == vandaag) }
        fun bak(dag: String) = if (stap == PStap.WEEK) maandag(dag) else dag.take(7) + "-01"
        val enkelVandaag = per.keys.all { it == vandaag }; val nu = bak(vandaag)
        return lijst.groupBy(::bak).map { (start, inBak) ->
            val mee = inBak.filter { it in per && (it != vandaag || enkelVandaag) }.map { per.getValue(it).gedeeld(1.0) }
            PVoedingStaaf(start, if (mee.isEmpty()) PMacros() else mee.fold(PMacros(), PMacros::plus).gedeeld(mee.size.toDouble()), mee.isNotEmpty(), start == nu, nogNiet = mee.isEmpty() && start == nu && vandaag in per)
        }.dropWhile { !it.gelogd }
    }

    // Van begin tot nu

    /** Een schaal met ronde getallen: de kleinste stap die hoogstens vijf vakken geeft. Bij je gewicht (niet `vanNul`) toont ze altijd minstens 2 kg, anders lijkt een halve kilo een hele sprong. */
    fun schaal(laag: Double, hoog: Double, vanNul: Boolean): List<Double> {
        val midden = (laag + hoog) / 2; val onder = if (vanNul) 0.0 else min(laag, midden - 1); val boven = if (vanNul) hoog else max(hoog, midden + 1)
        var macht = 10.0.pow(floor(log10(max(boven - onder, 1.0) / 5)))
        while (true) {
            for (deel in listOf(1.0, 2.0, 2.5, 5.0)) {
                // Een halve als hulplijn (77,5) leest niet; 25 en 250 wel.
                if (deel == 2.5 && macht < 10) continue
                val stap = deel * macht; val begin = floor(onder / stap); val einde = max(begin + 1, ceil(boven / stap))
                if (einde - begin <= 5) return (0..(einde - begin).toInt()).map { rond2((begin + it) * stap) }
            }
            macht *= 10
        }
    }

    /** De dagen waarop een lange lijn een punt krijgt: vandaag, en telkens een week terug tot aan de eerste dag die telt. */
    fun langeDagen(vanaf: String, vandaag: String): List<String> {
        val weken = tussen(vanaf, vandaag) / 7
        return (0..weken).map { terug(vandaag, 7 * (weken - it)) }
    }

    /** Je gewicht van begin tot nu: per week het gemiddelde van de wegingen van die week. */
    fun langGewicht(reeks: List<Punt>, vandaag: String): List<PLang> {
        val eerste = reeks.firstOrNull()?.datum ?: return emptyList()
        return genoeg(langeDagen(eerste, vandaag).map { dag ->
            val van = terug(dag, 6); val week = reeks.filter { it.datum in van..dag }
            PLang(dag, if (week.isEmpty()) null else rond2(week.sumOf { it.waarde } / week.size))
        })
    }

    /**
     * Je trainingen en je volume van begin tot nu: per punt het gemiddelde per week over de vier weken ervoor. Zo zie je de
     * richting, en niet elke drukke of rustige week. Ben je nog geen vier weken bezig, dan telt wat er is.
     */
    fun langTraining(rijen: List<JsonElement>, vandaag: String): LangTraining {
        val per = sortedMapOf<String, Pair<Double, Int>>()
        for (rij in rijen) {
            val datum = datumVan(rij)
            if (datum > vandaag || !geldig(datum)) continue
            val was = per[datum] ?: (0.0 to 0)
            per[datum] = was.first + volume(rij) to was.second + 1
        }
        if (per.isEmpty()) return LangTraining(emptyList(), emptyList())
        val eerste = per.firstKey()
        val punten = langeDagen(terug(eerste, -13), vandaag).map { dag ->
            val dagen = min(28, tussen(eerste, dag) + 1); val van = terug(dag, dagen - 1); val weken = dagen / 7.0
            val mee = per.filterKeys { it in van..dag }.values
            Triple(dag, rond(mee.sumOf { it.first } / weken), rond1(mee.sumOf { it.second } / weken))
        }
        return LangTraining(if (punten.any { it.second > 0 }) genoeg(punten.map { PLang(it.first, it.second) }) else emptyList(), genoeg(punten.map { PLang(it.first, it.third) }))
    }

    /** Met minder dan drie punten is er nog geen lijn. */
    private fun genoeg(punten: List<PLang>) = if (punten.count { it.waarde != null } >= 3) punten else emptyList()

    // Records en verloop
    private fun geschatte1RM(kg: Double, reps: Int): Double? = if (kg <= 0 || kg > 1500 || reps !in 1..10) null else rond2(if (reps == 1) kg else kg * (1 + reps / 30.0))

    private fun sleutel(set: JsonElement): String? {
        set["exercise_id"].id?.trim()?.ifEmpty { null }?.let { return it }
        return set["exercise_name"].tekst?.trim()?.ifEmpty { null }?.let { "naam:" + Normalizer.normalize(it, Normalizer.Form.NFKC).lowercase(Locale.ROOT) }
    }

    /** Alle sessies per oefening, oudste eerst. Een sessie is één dag. */
    fun perOefening(rijen: List<JsonElement>): List<OefenVerloop> {
        class Bak { var naam = ""; var van = ""; val dagen = sortedMapOf<String, MutableList<Pair<Double, Int>>>() }
        val bakken = linkedMapOf<String, Bak>()
        for (rij in rijen) {
            val datum = datumVan(rij)
            if (!geldig(datum)) continue
            for (set in setsVan(rij)) {
                val sleutel = sleutel(set) ?: continue
                val reps = reps(set)?.takeIf { it > 0 && it <= 1000 && it == Math.rint(it) } ?: continue
                val kg = (kg(set) ?: 0.0).takeIf { it in 0.0..1500.0 } ?: continue
                val bak = bakken.getOrPut(sleutel) { Bak() }
                val naam = set["exercise_name"].tekst?.trim().orEmpty()
                if (naam.isNotEmpty() && datum >= bak.van) { bak.naam = naam; bak.van = datum }
                bak.dagen.getOrPut(datum) { mutableListOf() } += kg to reps.toInt()
            }
        }
        return bakken.map { (sleutel, bak) ->
            val gewogen = bak.dagen.values.any { d -> d.any { it.first > 0 } }
            OefenVerloop(sleutel, bak.naam.ifEmpty { sleutel.removePrefix("naam:") }, gewogen, bak.dagen.map { sessie(it.key, it.value, gewogen) })
        }
    }

    private fun sessie(datum: String, sets: List<Pair<Double, Int>>, gewogen: Boolean): OefenSessie {
        val top = sets.maxWith(compareBy({ it.first }, { it.second }))
        val beste = sets.mapNotNull { (kg, reps) -> geschatte1RM(kg, reps)?.let { Top(it, kg, reps) } }.maxByOrNull { it.waarde }
        val score = sets.mapNotNull { (kg, reps) -> if (!gewogen) reps.toDouble() else if (kg > 0) kg * (1 + reps / 30.0) else null }.maxOrNull()
        return OefenSessie(datum, top.first, top.second, beste, rond2(sets.sumOf { it.first * it.second }), sets.maxOf { it.second }, score)
    }

    private fun waarde(soort: String, s: OefenSessie): Top? = when (soort) {
        "gewicht" -> if (s.topKg > 0) Top(s.topKg, s.topKg, s.topReps) else null
        "e1rm" -> s.e1rm
        "volume" -> if (s.volume > 0) Top(s.volume) else null
        else -> if (s.reps > 0) Top(s.reps.toDouble()) else null
    }?.copy(datum = s.datum)
    private fun beter(soort: String, nieuw: Top, oud: Top) = nieuw.waarde > oud.waarde || soort == "gewicht" && nieuw.waarde == oud.waarde && (nieuw.reps ?: 0) > (oud.reps ?: 0)

    fun beste(o: OefenVerloop, vanaf: String = ""): Map<String, Top> = o.soorten.mapNotNull { soort ->
        o.sessies.filter { it.datum >= vanaf }.mapNotNull { waarde(soort, it) }.reduceOrNull { oud, nieuw -> if (beter(soort, nieuw, oud)) nieuw else oud }?.let { soort to it }
    }.toMap()

    /** Elke keer dat een record verbeterd werd. De eerste sessie zet de lat en telt zelf niet. */
    private fun verbeteringen(o: OefenVerloop): List<RecordRij> {
        val lat = mutableMapOf<String, Top>()
        return o.sessies.flatMap { s ->
            o.soorten.mapNotNull { soort ->
                val w = waarde(soort, s) ?: return@mapNotNull null
                val oud = lat[soort]
                if (oud != null && !beter(soort, w, oud)) return@mapNotNull null
                lat[soort] = w
                if (oud == null) null else RecordRij(o.sleutel, o.naam, soort, s.datum, w)
            }
        }
    }

    /** De nieuwe records van de voorbije dagen: per oefening de recentste verbetering. Nieuwste eerst. */
    fun nieuweRecords(oefeningen: List<OefenVerloop>, vandaag: String, dagen: Int = 30): List<RecordRij> {
        val voorrang = listOf("gewicht", "e1rm", "volume", "reps"); val vanaf = terug(vandaag, dagen - 1)
        return oefeningen.mapNotNull { o ->
            val recent = verbeteringen(o).filter { it.datum in vanaf..vandaag }
            recent.filter { it.datum == recent.last().datum }.minByOrNull { voorrang.indexOf(it.soort) }
        }.sortedWith(compareByDescending<RecordRij> { it.datum }.thenComparing({ it.naam }, op))
    }

    /** Sterker, plateau of terugval: de beste van de laatste twee sessies tegenover die daarvoor, binnen de laatste zes. */
    fun verloop(o: OefenVerloop, vandaag: String): Richting? {
        val sessies = o.sessies.filter { it.score != null && it.datum <= vandaag }
        if (sessies.size < 4 || tussen(sessies.last().datum, vandaag) > 35) return null
        val venster = sessies.takeLast(6)
        val recent = venster.takeLast(2).maxBy { it.score!! }; val eerder = venster.dropLast(2).maxBy { it.score!! }
        val verschil = (recent.score!! - eerder.score!!) / eerder.score
        return Richting(if (verschil > 0.0005) "sterker" else if (verschil <= -0.05) "terugval" else "plateau", eerder.topKg, eerder.topReps, recent.topKg, recent.topReps)
    }

    fun overzicht(oefeningen: List<OefenVerloop>, vandaag: String): List<OefenOverzicht> = oefeningen.filter { it.sessies.isNotEmpty() }.map { o ->
        OefenOverzicht(o.sleutel, o.naam, o.gewogen, o.sessies.size, o.sessies.last().datum, o.soorten, beste(o), beste(o, terug(vandaag, 29)), verloop(o, vandaag), o.sessies.takeLast(10))
    }.sortedWith(compareByDescending<OefenOverzicht> { it.laatste }.thenComparing({ it.naam }, op))

    // Spieren: ook de namen onder een oefening op Training (TrainingTekst.spieren)
    val spieren = linkedMapOf(
        "borst" to "Borst", "schouders" to "Schouders", "biceps" to "Biceps", "triceps" to "Triceps", "onderarmen" to "Onderarmen", "buik" to "Buik", "schuine-buik" to "Schuine buikspieren",
        "lats" to "Lats", "bovenrug" to "Bovenrug", "trapezius" to "Trapezius", "onderrug" to "Onderrug", "billen" to "Billen", "quadriceps" to "Quadriceps", "hamstrings" to "Hamstrings",
        "adductoren" to "Adductoren", "kuiten" to "Kuiten",
    )
    private val groep = mapOf(
        "borst" to listOf("borst" to 1.0), "rug" to listOf("lats" to 0.5, "bovenrug" to 0.5), "benen" to listOf("quadriceps" to 0.5, "hamstrings" to 0.5), "armen" to listOf("biceps" to 0.5, "triceps" to 0.5),
        "core" to listOf("buik" to 1.0), "schouders" to listOf("schouders" to 1.0), "billen" to listOf("billen" to 1.0), "kuiten" to listOf("kuiten" to 1.0),
    )

    /** Welke spieren een oefening traint: een hoofdspier telt één keer, een hulpspier een halve keer. */
    private fun profiel(o: Oefening): List<Pair<String, Double>>? {
        if (!o.spierenGekend) return groep[o.spiergroep.orEmpty().lowercase(Locale.ROOT)]
        val hoofd = o.spieren.filter { it in spieren }
        return hoofd.map { it to 1.0 } + o.hulpspieren.filter { it in spieren && it !in hoofd }.map { it to 0.5 }
    }

    /** Sets per spier tussen twee datums (grenzen inbegrepen), de meest getrainde eerst. */
    fun spierSets(rijen: List<JsonElement>, catalogus: Map<String, Oefening>, vanaf: String, tot: String): List<SpierStand> {
        val telling = spieren.keys.associateWith { linkedMapOf<String, Double>() }
        for (rij in rijen) if (datumVan(rij) in vanaf..tot) for (set in setsVan(rij)) {
            if ((reps(set) ?: 0.0) <= 0) continue
            val o = catalogus[set["exercise_id"].id ?: continue] ?: continue
            profiel(o)?.forEach { (spier, deel) -> telling.getValue(spier).merge(o.naam, deel, Double::plus) }
        }
        return spieren.map { (spier, label) ->
            val per = telling.getValue(spier)
            SpierStand(spier, label, rond1(per.values.sum()), per.map { it.key to rond1(it.value) }.sortedWith(compareByDescending<Pair<String, Double>> { it.second }.thenComparing({ it.first }, op)))
        }.sortedWith(compareByDescending<SpierStand> { it.sets }.thenComparing({ it.label }, op))
    }

    /** Hoe sterk een spier kleurt: 0 niet, 1 licht, 2 gemiddeld, 3 veel. De grenzen gelden per week. */
    fun niveau(sets: Double, dagen: Int): Int { val perWeek = sets * 7 / dagen; return if (sets <= 0) 0 else if (perWeek < 4) 1 else if (perWeek < 10) 2 else 3 }
}

/** Je doelen zelf instellen (assets/services/doelen-rekenen.js). Alleen een Kompas-lid mag dat; de server dwingt het af. */
object DoelenRegels {
    class Veld(val sleutel: String, val min: Int, val max: Int, val heel: Boolean)
    val velden = listOf(
        Veld("doel_gewicht_kg", 20, 400, false), Veld("doel_vet_pct", 1, 70, false), Veld("doel_spiermassa_kg", 5, 200, false),
        Veld("doel_oefening_kg", 1, 1500, false), Veld("doel_workouts_jaar", 1, 1000, true), Veld("target_stappen", 1, 100_000, true), Veld("onderhoud_kcal", 0, 15_000, true),
    )
    fun label(sleutel: String) = when (sleutel) {
        "doel_gewicht_kg" -> t("Doelgewicht (kg)"); "doel_vet_pct" -> t("Vetpercentage (%)"); "doel_spiermassa_kg" -> t("Spiermassa (kg)"); "doel_oefening_kg" -> t("Doelgewicht op die oefening (kg)")
        "doel_workouts_jaar" -> t("Trainingen dit jaar"); "target_stappen" -> t("Stappen per dag"); else -> t("Onderhoud (kcal per dag)")
    }
    class Fout(val veld: String, tekst: String) : Exception(tekst)

    /** Een doel dat gezet is, of niets. Een doel op een oefening telt enkel met haar naam erbij. */
    fun van(data: JsonElement?, sleutel: String): Double? {
        val v = velden.first { it.sleutel == sleutel }
        return data[sleutel].getal?.takeIf { it > 0 && it >= v.min && it <= v.max && (sleutel != "doel_oefening_kg" || oefening(data).isNotEmpty()) }
    }
    fun oefening(data: JsonElement?) = data["doel_oefening"].tekst.orEmpty().trim()

    /** De velden van de doelen: een getal, een oefening, of `null` om een doel te wissen. */
    fun controleer(invoer: Map<String, String>): Map<String, Any?> {
        val uit = linkedMapOf<String, Any?>()
        for (v in velden) {
            val tekst = invoer[v.sleutel].orEmpty().trim()
            if (tekst.isEmpty()) { uit[v.sleutel] = null; continue }
            val n = Getal.lees(tekst)
            if (n == null || n < v.min || n > v.max || v.heel && n != Math.rint(n)) throw Fout(v.sleutel, if (v.heel) t("Kies een getal tussen {min} en {max} zonder decimalen.", "min" to v.min, "max" to v.max) else t("Kies een getal tussen {min} en {max}.", "min" to v.min, "max" to v.max))
            uit[v.sleutel] = if (v.heel) n else Math.round(n * 10) / 10.0
        }
        val oefening = invoer["doel_oefening"].orEmpty().trim()
        if (oefening.length > 80) throw Fout("doel_oefening", t("Geef de oefening een naam van hoogstens 80 tekens."))
        if (uit["doel_oefening_kg"] != null && oefening.isEmpty()) throw Fout("doel_oefening", t("Kies de oefening waarvoor dit doel geldt."))
        if (uit["doel_oefening_kg"] == null) uit["doel_oefening"] = null else uit["doel_oefening"] = oefening
        return uit
    }
}
