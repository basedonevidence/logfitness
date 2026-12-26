// De cijfers en zinnen die de detailpagina's van Progressie zelf maken uit wat de klant bewaarde (22/12/2026, werklijst
// nrs. 16 en 26). Zelfde regels en zelfde woorden als progressie-detail-model.js, progressie-tekst.js en
// data-panel-model.js van de web-app. Zuivere functies: geen scherm en geen netwerk. Wat de vier kaarten en de ene zin
// zeggen, rekent de server uit.
package com.mdkpersonalcoaching.loggen

import java.text.Normalizer
import java.time.YearMonth
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlinx.serialization.json.JsonElement

/** Eén weging, met het gemiddelde van de zeven dagen tot en met die dag. */
class Weegpunt(val datum: String, val kg: Double, val gemiddelde: Double)
/** `heel`: de reeks loopt over (bijna) de hele periode. Eén punt is geen verloop: dan is er geen verschil. */
class Gewichtsloop(val punten: List<Weegpunt>, val heel: Boolean, val verschil: Double?)
/** Waar alles staat in een vlak van 0 tot 100 (y 0 is boven). `doel`: zijn waarde en zijn hoogte. */
class LijnVlak(val lijn: List<Plek>, val punten: List<Plek> = emptyList(), val doel: Pair<Double, Double>? = null)

/** Een nieuw record, met wat het beste was voor die dag. */
class NieuwRecord(val rij: RecordRij, val ervoor: Top?)

class TrainingRij(val id: String, val datum: String, val naam: String, val sets: Int, val volume: Double)
class SetRij(val nummer: Int, val reps: Double?, val kg: Double?, val zwaar: Double?, val minuten: Double?, val km: Double?)
/** `van`: de oefening die ze verving. `extra`: de klant voegde ze zelf toe. */
class OefenBlok(val naam: String, val cardio: Boolean, val van: String, val extra: Boolean, val notities: List<String>, val sets: List<SetRij>)

object ProgressieDetail {
    private fun nl(n: Double) = Progressie.nl(n)
    fun heel(n: Double) = Opmaak.getal(Progressie.rond(n), 0)
    /** Hoogstens één cijfer na de komma. */
    fun cijfer(n: Double) = Opmaak.getal(Progressie.rond1(n))
    fun hoofdletter(tekst: String) = tekst.replaceFirstChar(Char::uppercase)
    /** "Vandaag", "Gisteren" of "20 december", vooraan een regel. */
    fun dag(iso: String) = hoofdletter(Opmaak.datumInZin(iso))
    /** "9 nov", of "9 nov 2025" als het niet dit jaar is: voor het vakje boven een grafiek. */
    fun kort(iso: String) = Opmaak.kortDatum(iso) + if (iso.take(4) == Opmaak.vandaag().take(4)) "" else " ${iso.take(4)}"
    fun week(start: String, nu: Boolean) = if (nu) t("deze week") else t("week van {datum}", "datum" to kort(start))
    /** "december", of "december 2025" als het niet dit jaar is. In het Engels hoort een maand een hoofdletter te hebben. */
    fun maand(iso: String, vandaag: String): String {
        val naam = Opmaak.maand(YearMonth.parse(iso.take(7))).let { if (iso.take(4) == vandaag.take(4)) it.substringBeforeLast(' ') else it }
        return if (Taal.engels) naam else naam.replaceFirstChar(Char::lowercase)
    }
    /** 0 is alles wat je ooit bijhield. */
    fun periode(dagen: Int) = when { dagen == 0 -> t("All time"); dagen >= 365 -> t("1 jaar"); dagen == 7 -> t("7 dagen"); dagen == 30 -> t("30 dagen"); else -> t("90 dagen") }

    /** Staat er minstens één doel? Dan is "Jouw doelen" ook iets waard voor wie geen Kompas heeft. */
    fun heeftDoelen(data: JsonElement?) = listOf("doel_gewicht_kg", "doel_vet_pct", "doel_spiermassa_kg", "doel_oefening_kg", "doel_workouts_jaar", "target_stappen").any { DoelenRegels.van(data, it) != null }

    // --- een verschil in woorden: nooit een min- of plusteken, want dat leest als goed of slecht

    fun verschil(v: Double?) = when { v == null -> ""; v == 0.0 -> t("gelijk gebleven"); v < 0 -> t("{n} minder", "n" to Opmaak.getal(-v)); else -> t("{n} meer", "n" to Opmaak.getal(v)) }

    /** "1,6 kg minder in 90 dagen". Begint de reeks pas later in de periode, dan staat er sinds wanneer. */
    fun gewichtVerschil(stuk: Gewichtsloop, dagen: Int): String {
        val v = stuk.verschil ?: return ""
        val zin = if (v == 0.0) t("gelijk gebleven") else if (v < 0) t("{n} kg minder", "n" to Opmaak.getal(-v)) else t("{n} kg meer", "n" to Opmaak.getal(v))
        return "$zin ${if (stuk.heel) t("in {periode}", "periode" to periode(dagen)) else t("sinds {datum}", "datum" to kort(stuk.punten.first().datum))}"
    }

    // --- gewicht

    fun wegingen(j: JsonElement?) = j.lijst.mapNotNull { p -> val kg = p["kg"].getal ?: return@mapNotNull null; Weegpunt(p["datum"].tekst?.takeIf(Progressie::geldig) ?: return@mapNotNull null, kg, p["gemiddelde"].getal ?: kg) }

    /** Verder terug dan 90 dagen rekent de app zelf, met de regel van de server: het gemiddelde van die dag en de zes dagen ervoor. */
    fun metGemiddelde(reeks: List<Punt>) = reeks.map { p ->
        val van = Progressie.terug(p.datum, 6); val mee = reeks.filter { it.datum in van..p.datum }
        Weegpunt(p.datum, p.waarde, Progressie.rond(100 * mee.sumOf { it.waarde } / mee.size) / 100)
    }

    fun gewicht(punten: List<Weegpunt>, vandaag: String, dagen: Int): Gewichtsloop {
        val vanaf = Progressie.terug(vandaag, dagen - 1); val stuk = punten.filter { it.datum in vanaf..vandaag }.sortedBy { it.datum }
        return Gewichtsloop(
            stuk, stuk.isNotEmpty() && Progressie.tussen(stuk.first().datum, vandaag) >= dagen * 5 / 6.0,
            if (stuk.size > 1) Progressie.rond1(Progressie.rond1(stuk.last().gemiddelde) - Progressie.rond1(stuk.first().gemiddelde)) else null,
        )
    }

    /** Van een waarde naar haar hoogte in het vlak. De schaal krijgt lucht en is nooit smaller dan `bereik` zegt. */
    private fun schaal(waarden: List<Double>, bereik: (Double, Double) -> Double): (Double) -> Double {
        val onder = waarden.min(); val top = waarden.max(); val b = bereik(onder, top); val boven = (onder + top) / 2 + b / 2
        return { v -> Progressie.rond2(100 * (boven - v) / b) }
    }

    fun gewichtVlak(punten: List<Weegpunt>, doel: Double?): LijnVlak? {
        if (punten.size < 2) return null
        val y = schaal(punten.flatMap { listOf(it.kg, it.gemiddelde) } + listOfNotNull(doel)) { onder, top -> max(2.0, (top - onder) * 1.16) }
        val dagen = max(1, Progressie.tussen(punten.first().datum, punten.last().datum)).toDouble()
        fun x(datum: String) = Progressie.rond2(100 * Progressie.tussen(punten.first().datum, datum) / dagen)
        return LijnVlak(punten.map { Plek(x(it.datum), y(it.gemiddelde)) }, punten.map { Plek(x(it.datum), y(it.kg)) }, doel?.let { it to y(it) })
    }

    /** Een reeks getallen, één per keer: gelijke stappen naar rechts. */
    fun waardeVlak(waarden: List<Double>, doel: Double? = null): LijnVlak? {
        if (waarden.size < 2) return null
        val y = schaal(waarden + listOfNotNull(doel)) { onder, top -> maxOf((top - onder) * 1.7, abs(top) * 0.06, 1.0) }
        return LijnVlak(waarden.mapIndexed { i, v -> Plek(Progressie.rond2(100.0 * i / (waarden.size - 1)), y(v)) }, doel = doel?.let { it to y(it) })
    }

    // --- kracht

    fun groep(groep: String) = when (groep) { "vooruit" -> t("Gaat vooruit"); "gelijk" -> t("Blijft gelijk"); "minder" -> t("Iets minder"); else -> "" }
    /** De status van de rekenregels, met de naam die de server gebruikt. */
    fun groepVan(status: String) = when (status) { "sterker" -> "vooruit"; "terugval" -> "minder"; else -> "gelijk" }

    fun zelfdeNaam(a: String, b: String) = kaal(a) == kaal(b)
    private fun kaal(naam: String) = Normalizer.normalize(naam, Normalizer.Form.NFKC).trim().lowercase(Locale.ROOT)

    fun waarde(o: OefenOverzicht, s: OefenSessie) = if (o.gewogen) s.topKg else s.topReps.toDouble()
    /** De zwaarste set van elke keer, of op lichaamsgewicht de meeste herhalingen. */
    fun lijn(o: OefenOverzicht) = o.reeks.filter { waarde(o, it) > 0 }

    /** Altijd over 90 dagen, zoals het aantal dat de server geeft. */
    fun records(oefeningen: List<OefenVerloop>, vandaag: String): List<NieuwRecord> {
        val per = oefeningen.associateBy { it.sleutel }
        return Progressie.nieuweRecords(oefeningen, vandaag, 90).map { r ->
            val o = per.getValue(r.sleutel)
            NieuwRecord(r, Progressie.beste(OefenVerloop(o.sleutel, o.naam, o.gewogen, o.sessies.filter { it.datum < r.datum }))[r.soort])
        }
    }

    private fun keer(n: Int) = meervoud(n, "1 keer", "{n} keer")

    /** Een record in een gewone zin: "87,5 kg, 8 keer. Je vorige record was 85 kg." */
    fun recordZin(r: NieuwRecord): String {
        val nu = r.rij.waarde; val oud = r.ervoor
        fun kg(w: Top) = "${nl(w.kg ?: w.waarde)} kg"
        val nieuw = when (r.rij.soort) {
            "gewicht" -> "${kg(nu)}, ${keer(nu.reps ?: 0)}."
            // Een geschat maximum is een schatting: één cijfer na de komma volstaat.
            "e1rm" -> t("Geschat maximum: {kg} kg.", "kg" to Opmaak.getal(nu.waarde))
            "volume" -> t("In totaal {volume} in één training.", "volume" to "${heel(nu.waarde)} kg")
            else -> hoofdletter("${keer(nu.waarde.toInt())}.")
        }
        if (oud == null) return nieuw
        val beste = when (r.rij.soort) {
            // Bleef het gewicht gelijk, dan maken de herhalingen het verschil.
            "gewicht" -> if (oud.kg == nu.kg) "${kg(oud)}, ${keer(oud.reps ?: 0)}" else kg(oud)
            "e1rm" -> "${Opmaak.getal(oud.waarde)} kg"
            "volume" -> "${heel(oud.waarde)} kg"
            else -> keer(oud.waarde.toInt())
        }
        return "$nieuw ${t("Je vorige record was {oud}.", "oud" to beste)}"
    }

    // --- trainingen

    /** Dertien weken, zoals op de kaart, en nooit van voor de klant begon: een rij nullen vooraan zegt niets. */
    fun weken(rijen: List<JsonElement>, vandaag: String): List<Week> {
        val eerste = rijen.map(Progressie::datumVan).filter { Progressie.geldig(it) && it <= vandaag }.minOrNull() ?: return emptyList()
        return Progressie.weken(rijen, vandaag, 13).filter { it.start >= Progressie.maandag(eerste) }
    }

    fun trainingNaam(rij: JsonElement?) = (rij["data"]["workout_name"].tekst?.ifEmpty { null } ?: rij["data"]["training"].tekst).orEmpty().trim()
    fun trainingRij(rij: JsonElement) = TrainingRij(rij["id"].id.orEmpty(), Progressie.datumVan(rij), trainingNaam(rij), Progressie.setsVan(rij).size, Progressie.volume(rij))

    /** Alle trainingen, nieuwste eerst, per maand (JJJJ-MM). Twee op één dag blijven staan zoals ze binnenkwamen: de laatst bewaarde eerst. */
    fun perMaand(rijen: List<JsonElement>): Map<String, List<TrainingRij>> = rijen.filter { Progressie.geldig(Progressie.datumVan(it)) }
        .sortedByDescending { Progressie.datumVan(it) }.map(::trainingRij).groupBy { it.datum.take(7) }

    /** "18 december, 12 sets, 5.420 kg"; wat er niet is, valt weg. */
    fun regel(r: TrainingRij) = listOfNotNull(dag(r.datum), if (r.sets > 0) Progressie.setsTekst(r.sets.toDouble()) else null, if (r.volume > 0) "${heel(r.volume)} kg" else null).joinToString(", ")

    // Wat de app zelf voor een notitie zet als de klant een oefening wisselde of toevoegde.
    private val gewisseld = Regex("""^\[Gewisseld van: ([^\]]*)\]\s*"""); private val extra = Regex("""^\[Extra oefening\]\s*""")

    /** Eén training, oefening per oefening in de volgorde waarin ze gedaan is. Dezelfde oefening die twee keer voorkomt, blijft samen; een notitie komt er één keer uit. */
    fun inhoud(rij: JsonElement): List<OefenBlok> {
        class Bak(val naam: String) { var van = ""; var extra = false; val notities = linkedSetOf<String>(); val sets = mutableListOf<SetRij>() }
        val bakken = linkedMapOf<String, Bak>()
        for (set in Progressie.setsVan(rij)) {
            val id = set["exercise_id"].id.orEmpty().trim(); val naam = (set["exercise_name"].tekst?.ifEmpty { null } ?: id).trim()
            val bak = bakken.getOrPut(id.ifEmpty { "naam:${naam.lowercase(Locale.ROOT)}" }) { Bak(naam) }
            var rest = set["notes"].tekst.orEmpty().trim(); var van = ""
            gewisseld.find(rest)?.let { van = it.groupValues[1].trim(); rest = rest.substring(it.value.length) }
            extra.find(rest)?.let { bak.extra = true; rest = rest.substring(it.value.length) }
            bak.van = bak.van.ifEmpty { van.takeIf { it != "onbekend" }.orEmpty().ifEmpty { set["original_exercise_name"].tekst.orEmpty().trim() } }
            if (rest.isNotBlank()) bak.notities += rest.trim()
            bak.sets += SetRij(bak.sets.size + 1, Progressie.reps(set), Progressie.kg(set), set["rpe"].getal, set["duration_min"].getal, set["distance_km"].getal)
        }
        return bakken.values.map { b -> OefenBlok(b.naam, b.sets.any { (it.minuten ?: 0.0) > 0 }, b.van.takeIf { it != b.naam }.orEmpty(), b.extra, b.notities.toList(), b.sets) }
    }

    // --- voeding

    val MACRO = listOf("kcal", "eiwit", "kh", "vet", "vezels")
    fun macro(m: String) = when (m) { "kcal" -> t("Calorieën"); "eiwit" -> t("Eiwit"); "kh" -> t("Koolhydraten"); "vet" -> t("Vet"); else -> t("Vezels") }
    fun eenheid(m: String) = if (m == "kcal") "kcal" else "g"
    fun som(items: List<JsonElement>, m: String) = items.sumOf { it[m].getal ?: 0.0 }

    /** Alleen een getal boven nul is een doel. */
    fun voedingsdoel(data: JsonElement?, m: String): Double? = when (m) { "kcal" -> data["target_kcal"]; "vezels" -> data["target_vezels_g"]; else -> data["target_${m}_g"] ?: data["target_$m"] }.getal?.takeIf { it > 0 }
}

/** Wat de drie datablokken van een Kompas-lid tonen. */
object KompasData {
    const val DAGEN = 30; const val TRAININGEN = 40; private const val KEREN = 12
    class Hap(val naam: String, val gram: Double?, val kcal: Double)
    class Beste(val kg: Double, val reps: Double, val minuten: Double)
    /** `training`: waaraan je dezelfde training herkent, ook als ze een andere naam kreeg. */
    class Sessie(val id: String, val datum: String, val training: String, val naam: String, val volume: Double, val oefeningen: Map<String, List<JsonElement>>)
    enum class Maat { KG, HERHALINGEN, MINUTEN }

    /** De dagen waarop de klant iets logde, nieuwste eerst. */
    fun dagen(rijen: List<JsonElement>) = rijen.mapNotNull { it["log_date"].tekst }.distinct().sortedDescending().take(DAGEN)

    // Voeding

    /** Het totaal van een dag: calorieën zonder komma, grammen met één cijfer erachter. */
    fun totaal(rijen: List<JsonElement>, m: String) = ProgressieDetail.som(rijen.flatMap { it["data"]["items"].lijst }, m).let { if (m == "kcal") Progressie.rond(it) else Progressie.rond1(it) }

    /** "nog 1.174 kcal", "120 kcal boven je doel" of "precies je doel". Geen plus of min. */
    fun tegenDoel(waarde: Double, doel: Double, eenheid: String): String {
        val over = Progressie.rond(waarde - doel); val n = "${Opmaak.getal(abs(over), 0)} $eenheid"
        return if (over == 0.0) t("precies je doel") else if (over > 0) t("{n} boven je doel", "n" to n) else t("nog {n}", "n" to n)
    }

    private fun maaltijd(rij: JsonElement) = rij["data"]["maaltijd"].tekst?.takeIf { it in listOf("ontbijt", "lunch", "diner") } ?: "snack"
    private fun maaltijdNaam(m: String) = when (m) { "ontbijt" -> t("Ontbijt"); "lunch" -> t("Lunch"); "diner" -> t("Diner"); else -> t("Snack") }

    /** `rijen` van één dag, nieuwste eerst zoals ze binnenkomen; op de pagina staat het oudste bovenaan. */
    fun maaltijden(rijen: List<JsonElement>): List<Pair<String, List<Hap>>> {
        val per = rijen.reversed().groupBy(::maaltijd) { rij -> rij["data"]["items"].lijst.map { Hap(it["name"].tekst?.ifEmpty { null } ?: "item", it["grams"].getal?.takeIf { g -> g > 0 }, Progressie.rond(it["kcal"].getal ?: 0.0)) } }
        return listOf("ontbijt", "lunch", "diner", "snack").mapNotNull { m -> per[m]?.flatten()?.ifEmpty { null }?.let { maaltijdNaam(m) to it } }
    }

    // Training

    fun sessie(rij: JsonElement): Sessie {
        val d = rij["data"]; val id = d["workout_id"].id?.ifEmpty { null }; val naam = d["workout_name"].tekst?.ifEmpty { null }; val sets = Progressie.setsVan(rij)
        return Sessie(rij["id"].id.orEmpty(), Progressie.datumVan(rij), id ?: naam ?: "", naam ?: t("Training"), Progressie.volume(sets), sets.groupBy { it["exercise_name"].tekst?.ifEmpty { null } ?: it["exercise_id"].id?.ifEmpty { null } ?: t("Oefening") })
    }

    /** Elke training één keer, de laatst gedane eerst. */
    fun trainingen(sessies: List<Sessie>) = sessies.filter { it.training.isNotEmpty() }.distinctBy { it.training }.map { it.training to it.naam }
    fun oefeningen(sessies: List<Sessie>) = sessies.flatMap { it.oefeningen.keys }.distinct()

    private fun opTijd(sessies: List<Sessie>) = sessies.filter { it.datum.isNotEmpty() }.sortedWith(compareBy({ it.datum }, { it.id }))
    /** Het volume van de laatste twaalf keren, oudste eerst. */
    fun volumes(sessies: List<Sessie>) = opTijd(sessies).takeLast(KEREN).map { Punt(it.datum, it.volume) }

    /** De zwaarste set, bij hetzelfde gewicht die met de meeste herhalingen. Cardio: de langste. */
    fun beste(sets: List<JsonElement>): Beste {
        fun kg(s: JsonElement) = Progressie.kg(s) ?: 0.0
        fun reps(s: JsonElement) = Progressie.reps(s) ?: 0.0
        val top = sets.maxWith(compareBy({ kg(it) }, { reps(it) })); val minuten = sets.maxOf { it["duration_min"].getal ?: 0.0 }
        return if (reps(top) == 0.0 && minuten > 0) Beste(0.0, 0.0, minuten) else Beste(kg(top), reps(top), 0.0)
    }

    private fun keren(sessies: List<Sessie>, oefening: String) = sessies.filter { it.datum.isNotEmpty() }.sortedBy { it.datum }.mapNotNull { s -> s.oefeningen[oefening]?.let { s.datum to it } }.takeLast(KEREN)
    fun volumes(sessies: List<Sessie>, oefening: String) = keren(sessies, oefening).map { (datum, sets) -> Punt(datum, Progressie.volume(sets)) }

    /** Wat er van de beste sets op een lijn komt: minuten bij cardio, anders kilo's, en op lichaamsgewicht herhalingen. Een keer zonder dat getal telt niet mee. */
    fun besteSets(sessies: List<Sessie>, oefening: String): Pair<Maat, List<Punt>> {
        val lijst = keren(sessies, oefening).map { (datum, sets) -> datum to beste(sets) }
        val maat = if (lijst.any { it.second.minuten > 0 }) Maat.MINUTEN else if (lijst.any { it.second.kg > 0 }) Maat.KG else Maat.HERHALINGEN
        return maat to lijst.map { (datum, b) -> Punt(datum, when (maat) { Maat.MINUTEN -> b.minuten; Maat.KG -> b.kg; Maat.HERHALINGEN -> b.reps }) }.filter { it.waarde > 0 }
    }
    fun tekst(maat: Maat, n: Double) = when (maat) { Maat.MINUTEN -> t("{n} min", "n" to Opmaak.getal(n)); Maat.KG -> "${Progressie.nl(n)} kg"; Maat.HERHALINGEN -> Progressie.herhalingen(n.toInt()) }

    // Dagboek

    /** Wat er op een dag ingevuld staat, met dezelfde woorden als op de dagboekkaart. Wat de klant zelf schreef, blijft zoals het is. */
    fun dagboek(data: JsonElement?): List<Pair<String, String>> {
        fun ruw(veld: String) = data[veld]?.id?.trim()?.ifEmpty { null }
        fun cijfer(tekst: String) = if (Regex("""\d+(?:[.,]\d+)?""").matches(tekst)) Getal.lees(tekst) else null
        fun gewoon(tekst: String) = cijfer(tekst)?.let { Opmaak.getal(it) } ?: tekst
        fun opTien(tekst: String) = cijfer(tekst)?.let { t("{n} op 10", "n" to Opmaak.getal(it)) } ?: tekst
        return listOfNotNull(
            ruw("gewicht")?.let { t("Gewicht") to "${gewoon(it)} kg" }, ruw("slaap")?.let { t("Slaap") to DagTekst.slaap(it) }, ruw("slaapScore")?.let { t("Slaapscore") to gewoon(it) },
            ruw("stappen")?.let { t("Stappen") to gewoon(it) }, ruw("energie")?.let { t("Gevoel") to (Gevoel.van(it)?.naam ?: it) }, ruw("stemming")?.let { t("Stemming") to opTien(it) }, ruw("stress")?.let { t("Stress") to opTien(it) },
            ruw("training")?.let { t("Training") to t(it) }, (ruw("notities") ?: ruw("notes"))?.let { t("Notities") to it },
        )
    }
}
