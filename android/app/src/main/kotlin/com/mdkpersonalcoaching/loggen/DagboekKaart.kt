// Het Dagboek als één kaart per dag (22/12/2026, nrs. 14, 15 en 24 van de werklijst): je tikt hoe je je voelt en je bent
// klaar, de rest mag. Hier staan de regels, zonder scherm en zonder netwerk: welke stand bij welk cijfer hoort, welke
// vragen er zijn, hoe een antwoord gelezen, bewaard en getoond wordt, en hoe de kaart eruitziet met wat op dit toestel nog
// wacht. Zelfde regels en zinnen als assets/features/client/dagboek-kaart-model.js van de web-app.
//
// Bewaard wordt wat het altijd was: tekst in dezelfde velden van `daily_logs`, met een punt in een getal ("81.3"), een
// duur als "7u10" en de vaste antwoorden in het Nederlands. Enkel wat de klant ziet, gaat door t() en krijgt komma's.
package com.mdkpersonalcoaching.loggen

import androidx.annotation.DrawableRes
import kotlin.math.ceil
import kotlin.math.roundToInt
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/** Eén van de vijf standen van "Hoe voel je je vandaag?". `waarde` staat in het veld `energie`, dat van 1 tot 10 loopt. */
class Gevoel(val waarde: Int, private val nl: String, @param:DrawableRes val figuur: Int) {
    val naam get() = t(nl)

    companion object {
        val STANDEN = listOf(
            Gevoel(2, "Uitgeput", R.drawable.mdktje_uitgeput), Gevoel(4, "Moe", R.drawable.mdktje_moe), Gevoel(6, "Gaat wel", R.drawable.mdktje_gaat_wel),
            Gevoel(8, "Goed", R.drawable.mdktje_goed), Gevoel(10, "Topfit", R.drawable.mdktje_topfit),
        )

        /** Een cijfer van vroeger valt soms tussen twee standen: het wordt naar boven afgerond (7 wordt Goed). */
        fun van(energie: String?): Gevoel? = DagInvoer.getal(energie)?.let { n -> (ceil(n / 2) * 2).toInt().coerceIn(2, 10) }?.let { w -> STANDEN.first { it.waarde == w } }
    }
}

enum class VeldSoort { SLAAP, SCHAAL, KEUZE, GETAL, GEHEEL, TEKST }

/**
 * Eén veld van een vraag. `fout` staat er als het antwoord niet klopt: dat zegt wat je moet typen, niet wat er mis is.
 * `pasBijJa`: dit veld telt pas na een "Ja" in dat andere veld. De teksten zijn de Nederlandse zinnen; het scherm vertaalt.
 */
class DagVeld(
    val veld: String, val soort: VeldSoort, val min: Double = 0.0, val max: Double = 0.0, val label: String = "", val eenheid: String = "", val voorbeeld: String = "", val fout: String = "",
    val laag: String = "", val hoog: String = "", val keuzes: List<String> = emptyList(), val lang: Boolean = false, val kop: String = "", val uitleg: String = "", val pasBijJa: String? = null,
) {
    fun geldt(dag: Map<String, String?>) = pasBijJa == null || dag[pasBijJa].orEmpty().startsWith("Ja")
}

/** `naam`: het woord op de knop in "Wat wil je bijhouden?"; `rij` en `vraag` als de kaart of het blad iets meer moet zeggen. */
class DagVraag(
    val id: String, val naam: String, val velden: List<DagVeld>, val groep: String? = null, private val rij: String? = null, private val vraag: String? = null,
    val uitleg: String = "", private val nietVoor: String? = null,
) {
    val rijNaam get() = t(rij ?: naam)
    val titel get() = t(vraag ?: rij ?: naam)
    /** Een ochtenderectie vraag je niet aan een vrouw, een cyclus niet aan een man. Is het geslacht niet gekend, dan kiest de klant zelf. */
    fun geldtVoor(geslacht: String?) = nietVoor == null || nietVoor != geslacht
}

object DagVragen {
    private fun tekst(veld: String, label: String, voorbeeld: String = "") = DagVeld(veld, VeldSoort.TEKST, label = label, voorbeeld = voorbeeld)
    private fun schaal(veld: String, laag: String, hoog: String) = DagVeld(veld, VeldSoort.SCHAAL, laag = laag, hoog = hoog)
    private fun keuze(veld: String, vararg keuzes: String, kop: String = "", uitleg: String = "") = DagVeld(veld, VeldSoort.KEUZE, keuzes = keuzes.toList(), kop = kop, uitleg = uitleg)

    val VAST = listOf(
        DagVraag("slaap", "Slaap", listOf(DagVeld("slaap", VeldSoort.SLAAP, label = "Slaap", fout = "Typ je slaap in uren en minuten, bijvoorbeeld 7 en 10.")), vraag = "Hoe lang heb je geslapen?"),
        DagVraag("stappen", "Stappen", listOf(DagVeld("stappen", VeldSoort.GEHEEL, 0.0, 200_000.0, "Stappen", voorbeeld = "bv. 8.500", fout = "Typ je stappen als een getal, bijvoorbeeld 8.500.")), vraag = "Hoeveel stappen zette je?"),
        DagVraag("gewicht", "Gewicht", listOf(DagVeld("gewicht", VeldSoort.GETAL, 20.0, 400.0, "Gewicht", "kg", "bv. 76,5", "Typ je gewicht in kg, bijvoorbeeld 81,3."))),
    )
    val COACH = DagVraag("notities", "Iets voor je coach", listOf(DagVeld("notities", VeldSoort.TEKST, label = "Iets voor je coach", lang = true)))
    val EXTRA = listOf(
        DagVraag("stemming", "Stemming", listOf(schaal("stemming", "slecht", "top")), "Hoofd"),
        DagVraag("stress", "Stress", listOf(schaal("stress", "geen", "heel veel")), "Hoofd"),
        DagVraag("inslapen", "Inslapen", listOf(keuze("inslapen", "Minder dan 15 minuten", "15 tot 30 minuten", "Meer dan 30 minuten", "Uren wakker gelegen")), "Slaap", vraag = "Hoe lang duurde inslapen?"),
        DagVraag("doorslapen", "Doorslapen", listOf(keuze("doorslapen", "Niet wakker geworden", "1x kort wakker", "Meermaals wakker", "Lang wakker gelegen")), "Slaap", vraag = "Heb je doorgeslapen?"),
        DagVraag("wakker", "Wakker worden", listOf(keuze("wakker", "Energiek zonder alarm", "Energiek met alarm", "Suf", "Meerdere alarms en koffie nodig")), "Slaap", vraag = "Hoe werd je wakker?"),
        DagVraag("slaapScore", "Slaapscore", listOf(DagVeld("slaapScore", VeldSoort.GETAL, 0.0, 100.0, "Slaapscore", voorbeeld = "bv. 82", fout = "Typ een cijfer van 0 tot 100, bijvoorbeeld 82.")), "Slaap", uitleg = "Het cijfer van je ring, horloge of slaapapp."),
        DagVraag("water", "Water", listOf(DagVeld("water", VeldSoort.GETAL, 0.0, 20.0, "Water", "liter", "bv. 1,5", "Typ je water in liter, bijvoorbeeld 1,5.")), "Lichaam", vraag = "Hoeveel water dronk je?"),
        DagVraag("honger", "Honger", listOf(tekst("honger", "Honger", "Vooral 's avonds")), "Lichaam", vraag = "Had je honger? Zo ja, wanneer?"),
        DagVraag("spierherstel", "Spierherstel", listOf(schaal("spierherstel", "veel pijn", "fris")), "Lichaam"),
        DagVraag(
            "stoelgang", "Stoelgang", listOf(
                DagVeld("toiletFreq", VeldSoort.GEHEEL, 0.0, 50.0, "Hoe vaak ging je naar het toilet?", "keer", "bv. 1", "Typ hoe vaak als een getal, bijvoorbeeld 1.", kop = "Hoe vaak ging je naar het toilet?"),
                keuze(
                    "bristol", "Type 1 - harde keuteltjes", "Type 2 - knobbelige worst", "Type 3 - worst met barsten", "Type 4 - gladde slang (ideaal)", "Type 5 - zachte stukjes", "Type 6 - pluizig", "Type 7 - waterig",
                    kop = "Hoe zag het eruit?", uitleg = "Type 3 en 4 zijn normaal.",
                ),
            ), "Lichaam",
        ),
        DagVraag("morningWood", "Ochtenderectie", listOf(keuze("morningWood", "Ja", "Nee", "Soms")), "Lichaam", vraag = "Had je een ochtenderectie?", nietVoor = "vrouw"),
        DagVraag("cyclus", "Cyclus", listOf(tekst("cyclus", "Cyclus", "Dag 14, ovulatie")), "Lichaam", nietVoor = "man"),
        DagVraag("rhr", "In rust", listOf(DagVeld("rhr", VeldSoort.GETAL, 20.0, 250.0, "Hartslag in rust", "per minuut", "bv. 58", "Typ je hartslag per minuut, bijvoorbeeld 58.")), "Hartslag", rij = "Hartslag in rust", uitleg = "Het cijfer van je horloge of ring."),
        DagVraag("hrv", "Variatie (HRV)", listOf(DagVeld("hrv", VeldSoort.GETAL, 0.0, 400.0, "Hartslagvariatie", "ms", "bv. 48", "Typ het cijfer van je horloge of ring, bijvoorbeeld 48.")), "Hartslag", rij = "Hartslagvariatie", uitleg = "Op je horloge of ring heet dat HRV."),
        DagVraag(
            "training", "Iets anders dan je schema", listOf(
                keuze("training", "Ja, krachttraining", "Ja, cardio", "Ja, andere sport", "Nee, rustdag", "Nee, geen tijd of energie"),
                // Enkel na een "Ja". Wat er al staat, blijft bewaard als het antwoord een "Nee" wordt.
                DagVeld("trainingDetails", VeldSoort.TEKST, label = "Wat heb je gedaan?", lang = true, kop = "Wat heb je gedaan?", pasBijJa = "training"),
            ), "Training", rij = "Training", vraag = "Heb je getraind?",
        ),
    )
    private val opId = (VAST + EXTRA + COACH).associateBy { it.id }
    private val extraIds = EXTRA.map { it.id }

    fun van(id: String): DagVraag? = opId[id]

    /** De keuzes in "Wat wil je bijhouden?", per groep. */
    fun perGroep(geslacht: String?): List<Pair<String, List<DagVraag>>> = EXTRA.filter { it.geldtVoor(geslacht) }.groupBy { it.groep.orEmpty() }.toList()

    private fun opVolgorde(ids: List<String>) = extraIds.filter { it in ids } + ids.filter { it !in extraIds }

    /**
     * De klant tikt een vraag aan of uit. `eigen`: de lijst die hij eerder zelf koos (null: nog nooit). Dan begint ze met
     * wat er nu op de kaart staat, behalve wat de coach vraagt: dat is de keuze van de coach. Geeft de volledige nieuwe
     * lijst. Een id dat deze versie niet kent (van een nieuwere app) blijft staan.
     */
    fun wissel(eigen: List<String>?, vragen: List<Gesteld>, id: String): List<String> {
        val lijst = eigen ?: vragen.filter { it.door != Gesteld.COACH }.map { it.id }
        return opVolgorde(if (id in lijst) lijst - id else lijst + id)
    }

    /** Wat er na die keuze op de kaart staat: alles van de coach, en de eigen lijst. */
    fun naKeuze(eigen: List<String>, vragen: List<Gesteld>): List<Gesteld> {
        val coach = vragen.filter { it.door == Gesteld.COACH }.map { it.id }
        return opVolgorde((coach + eigen).distinct()).map { Gesteld(it, if (it in coach) Gesteld.COACH else Gesteld.EIGEN) }
    }

    /**
     * Wat in versie 1.0 ingevuld maar niet verstuurd was (het concept van het oude formulier). Alleen velden waar voor die
     * dag nog niets staat: een later antwoord wordt nooit overschreven.
     */
    fun uitConcept(concept: JsonElement?, dag: Map<String, String>): Map<String, String> = (concept as? JsonObject).orEmpty().mapNotNull { (veld, waarde) ->
        val tekst = (waarde as? JsonPrimitive)?.takeUnless { it is JsonNull }?.content?.trim().orEmpty()
        if (veld !in VELDEN || tekst.isEmpty() || !dag[veld].isNullOrBlank()) null else veld to (if (veld in GETALLEN) tekst.replace(',', '.') else tekst).take(MAX)
    }.toMap()

    /** Elk veld dat een dag kan dragen; de laatste vijf vraagt de kaart niet meer, in oude dagen staan ze nog. */
    val VELDEN = listOf("energie", "slaap", "stappen", "gewicht", "notities") + EXTRA.flatMap { v -> v.velden.map { it.veld } } + listOf("helderheid", "ontbijt", "lunch", "diner", "tussendoor")
    val GETALLEN = opId.values.flatMap { it.velden }.filter { it.soort == VeldSoort.GETAL || it.soort == VeldSoort.GEHEEL }.map { it.veld }.toSet()
    const val MAX = 2000
}

/** Wat iemand typte: gelezen, nagekeken, en teruggebracht tot de tekst die bewaard wordt. */
sealed interface DagInvoer {
    /** Het klopt. `waarde` null wist het antwoord. */
    data class Goed(val waarde: String?) : DagInvoer
    data class Fout(val tekst: String) : DagInvoer

    companion object {
        private val GETAL = Regex("""-?\d+(?:\.\d+)?""")
        private val DUIZENDTALLEN = Regex("""\d{1,3}(?:[.,\s]\d{3})+""")
        private val DUUR = Regex("""(\d{1,2})(?:[.,](\d+))?(?:(?:\s*(?:u(?:ur)?|h(?:ours?)?)\s*|\s+)(?:(\d{1,2})\s*(?:m(?:in(?:uten)?)?)?)?)?""")

        /** "81,3" en "81.3" zijn hetzelfde getal. Al de rest is geen getal. */
        fun getal(waarde: String?): Double? = waarde.orEmpty().trim().replace(',', '.').takeIf(GETAL::matches)?.toDouble()

        /** Een heel getal, met of zonder teken tussen de duizendtallen: "8500", "8.500", "8 500" en "8,500". */
        fun heel(waarde: String?): Double? {
            val tekst = waarde.orEmpty().trim()
            return if (DUIZENDTALLEN.matches(tekst)) tekst.filter(Char::isDigit).toDouble() else getal(tekst)?.takeIf { it == Math.rint(it) }
        }

        /** Een slaapduur in minuten: "7u10", "7 uur 10", "7u", "7,5" en "7h10". Vrije tekst van vroeger ("7u, 23u-06u") is geen duur. */
        fun slaap(waarde: String?): Int? {
            val (uur, deel, min) = DUUR.matchEntire(waarde.orEmpty().trim().lowercase())?.destructured ?: return null
            if (deel.isNotEmpty() && min.isNotEmpty()) return null
            val m = min.toIntOrNull() ?: 0
            val minuten = ("$uur.${deel.ifEmpty { "0" }}".toDouble() * 60).roundToInt() + m
            return minuten.takeIf { m <= 59 && it <= 24 * 60 }
        }

        /** Zoals een toestel en een schermafbeelding het ook bewaren: 430 wordt "7u10". */
        fun slaapTekst(minuten: Int) = "${minuten / 60}u${(minuten % 60).twee()}"
        private fun Int.twee() = toString().padStart(2, '0')

        /** Uren en minuten uit twee vakken. "7,5" of "7u10" in het vak van de uren is ook duidelijk. */
        fun slaap(veld: DagVeld, uur: String, min: String): DagInvoer {
            val u = uur.trim(); val m = min.trim()
            if (u.isEmpty() && m.isEmpty()) return Goed(null)
            val fout = Fout(t(veld.fout))
            if (u.isNotEmpty() && m.isEmpty() && !u.all(Char::isDigit)) return slaap(u)?.let { Goed(slaapTekst(it)) } ?: fout
            if (!u.all(Char::isDigit) || !m.all(Char::isDigit)) return fout
            val minuten = (u.toIntOrNull() ?: 0) * 60 + (m.toIntOrNull() ?: 0)
            return if ((m.toIntOrNull() ?: 0) > 59 || minuten > 24 * 60 || minuten == 0) fout else Goed(slaapTekst(minuten))
        }

        fun van(veld: DagVeld, tekst: String): DagInvoer {
            if (tekst.isBlank()) return Goed(null)
            if (veld.soort != VeldSoort.GETAL && veld.soort != VeldSoort.GEHEEL) return Goed(tekst.trim().take(DagVragen.MAX))
            val n = if (veld.soort == VeldSoort.GEHEEL) heel(tekst) else getal(tekst)
            return if (n == null || n !in veld.min..veld.max) Fout(t(veld.fout)) else Goed(Getal.kaal(n))
        }
    }
}

/** Een extra vraag op de kaart. `door`: de coach vraagt ze, de klant koos ze zelf, of hij vulde ze de laatste weken al vaak in. */
data class Gesteld(val id: String, val door: String) { companion object { const val COACH = "coach"; const val EIGEN = "eigen" } }
data class WeekDag(val datum: String, val ingevuld: Boolean)
data class Weging(val datum: String, val kg: Double)

/** Eén rij van de kaart: het woord, wat er klein onder staat, en rechts het antwoord of wat je kunt doen (`vulIn`). */
data class KaartRij(val id: String, val naam: String, val onder: String, val eigenTekst: Boolean, val waarde: String, val vulIn: String)

/** De kaart van één dag, zoals `log/dagboek-kaart` ze geeft. Een antwoord staat erin zoals het bewaard is. */
data class DagKaart(
    val datum: String, val vandaag: String, val dag: Map<String, String> = emptyMap(), val uitToestel: Set<String> = emptySet(), val bron: String? = null,
    val week: List<WeekDag> = zevenDagen(vandaag).map { WeekDag(it, false) }, val vorigGewicht: Weging? = null, val trainingGelogd: Boolean = false,
    val vragen: List<Gesteld> = emptyList(), val geslacht: String? = null,
) {
    val gevoel get() = Gevoel.van(dag["energie"])

    /** Een dag telt als ingevuld zodra er iets staat dat niet van het toestel komt. */
    private fun ingevuld(velden: Map<String, String>, toestel: Set<String>) = velden.any { (veld, waarde) -> !veld.startsWith("_") && veld != "type" && veld != "datum" && veld !in toestel && waarde.isNotBlank() }

    /** Antwoorden die de klant net gaf; null wist een veld. Een cijfer dat hij zelf aanpast, is niet meer van het toestel. */
    fun metVelden(velden: Map<String, String?>): DagKaart {
        if (velden.isEmpty()) return this
        val nieuw = (dag + velden).mapNotNull { (veld, waarde) -> waarde?.takeIf { it.isNotBlank() }?.let { veld to it } }.toMap()
        val toestel = uitToestel - velden.keys
        return copy(dag = nieuw, uitToestel = toestel, week = week.map { if (it.datum == datum) it.copy(ingevuld = ingevuld(nieuw, toestel)) else it })
    }

    /** Wat op dit toestel nog wacht, over de kaart van de server gelegd. `wacht`: per dag de velden die nog moeten vertrekken. */
    fun metWacht(wacht: (String) -> Map<String, String?>): DagKaart = metVelden(wacht(datum)).let { k ->
        k.copy(week = k.week.map { if (it.ingevuld || it.datum == datum) it else it.copy(ingevuld = ingevuld(wacht(it.datum).mapNotNull { (veld, w) -> w?.let { veld to w } }.toMap(), emptySet())) })
    }

    /**
     * De kaart voor een dag die nog niet op het toestel staat, uit die van een andere dag: zonder verbinding opent het
     * Dagboek dan toch, met dezelfde vragen. Wat we van die dag niet weten, is leeg.
     */
    fun voorDag(nieuw: String, vandaag: String): DagKaart {
        if (nieuw == datum && vandaag == this.vandaag) return this
        val stand = week.associate { it.datum to it.ingevuld }
        val dagen = zevenDagen(vandaag).map { WeekDag(it, stand[it] ?: false) }
        if (nieuw == datum) return copy(vandaag = vandaag, week = dagen)
        val vorig = listOfNotNull(DagInvoer.getal(dag["gewicht"])?.let { Weging(datum, it) }, vorigGewicht).firstOrNull { it.datum < nieuw }
        return DagKaart(nieuw, vandaag, week = dagen, vorigGewicht = vorig, vragen = vragen, geslacht = geslacht)
    }

    /** De extra vragen op de kaart: niet wat voor deze klant niet geldt, en geen vraag naar een training als er al een gelogd is. */
    val extra: List<DagVraag> get() = DagVragen.EXTRA.filter { v -> v.geldtVoor(geslacht) && !(v.id == "training" && trainingGelogd) && vragen.any { it.id == v.id } }

    fun rij(vraag: DagVraag, gewichtVerborgen: Boolean = false): KaartRij {
        val eerste = vraag.velden.first(); val van = if (vragen.any { it.id == vraag.id && it.door == Gesteld.COACH }) t("Gevraagd door je coach") else ""
        // Wat je zelf schreef, staat onder het woord: rechts is er geen plaats voor een zin.
        if (eerste.soort == VeldSoort.TEKST) {
            val tekst = dag[eerste.veld].orEmpty().trim()
            return KaartRij(vraag.id, vraag.rijNaam, tekst.ifEmpty { van }, tekst.isNotEmpty(), "", if (tekst.isNotEmpty()) "" else if (vraag === DagVragen.COACH) t("Schrijf") else t("Vul in"))
        }
        val delen = vraag.velden.filter { it.soort != VeldSoort.TEKST }.mapNotNull { veld -> dag[veld.veld]?.takeIf(String::isNotBlank)?.let { DagTekst.veld(veld, it, kort = true) } }
        val waarde = delen.joinToString(", ").let { if (vraag.id == "stoelgang") it.replaceFirstChar(Char::uppercase) else it }
        val zin = vraag.velden.firstOrNull { it.soort == VeldSoort.TEKST && it.geldt(dag) }?.let { dag[it.veld] }?.trim().orEmpty()
        // Bij een leeg gewicht staat het vorige, tenzij de klant zijn gewicht liever niet ziet.
        val vorig = vorigGewicht?.takeIf { vraag.id == "gewicht" && waarde.isEmpty() && !gewichtVerborgen }?.let { t("Vorige keer {kg} kg", "kg" to Opmaak.getal(it.kg, 2)) }.orEmpty()
        val onder = zin.ifEmpty { bronTekst(vraag).ifEmpty { van.ifEmpty { vorig } } }
        return KaartRij(vraag.id, vraag.rijNaam, onder, zin.isNotEmpty(), waarde, if (waarde.isEmpty()) t("Vul in") else "")
    }

    /** Waar een cijfer van het toestel vandaan komt. */
    private fun bronTekst(vraag: DagVraag) = if (vraag.velden.none { it.veld in uitToestel && !dag[it.veld].isNullOrBlank() }) "" else when (bron) {
        "health-connect" -> t("Uit Health Connect"); "apple-gezondheid" -> t("Uit Apple Gezondheid"); else -> t("Van je toestel")
    }

    /** Dezelfde vorm als het antwoord van de server, voor de kopie op het toestel. */
    fun alsJson() = buildJsonObject {
        put("datum", datum); put("vandaag", vandaag); putJsonObject("dag") { dag.forEach { (veld, waarde) -> put(veld, waarde) } }
        putJsonArray("uit_toestel") { uitToestel.forEach { add(JsonPrimitive(it)) } }; put("bron_toestel", bron)
        putJsonArray("week") { week.forEach { addJsonObject { put("datum", it.datum); put("ingevuld", it.ingevuld) } } }
        vorigGewicht?.let { putJsonObject("vorig_gewicht") { put("datum", it.datum); put("kg", it.kg) } }
        put("training_gelogd", trainingGelogd); putJsonArray("vragen") { vragen.forEach { addJsonObject { put("id", it.id); put("door", it.door) } } }; put("geslacht", geslacht)
    }

    companion object {
        fun zevenDagen(vandaag: String) = (6 downTo 0).map { Datum.plus(vandaag, -it.toLong()) }

        fun lees(j: JsonElement?): DagKaart? {
            val datum = j["datum"].tekst ?: return null; val vandaag = j["vandaag"].tekst ?: return null
            return DagKaart(
                datum, vandaag, velden(j["dag"]).mapNotNull { (veld, waarde) -> waarde?.let { veld to it } }.toMap(), j["uit_toestel"].lijst.mapNotNull { it.tekst }.toSet(), j["bron_toestel"].tekst,
                j["week"].lijst.mapNotNull { WeekDag(it["datum"].tekst ?: return@mapNotNull null, it["ingevuld"].waar == true) }.ifEmpty { zevenDagen(vandaag).map { WeekDag(it, false) } },
                j["vorig_gewicht"]?.let { Weging(it["datum"].tekst ?: return@let null, it["kg"].getal ?: return@let null) }, j["training_gelogd"].waar == true,
                j["vragen"].lijst.mapNotNull { Gesteld(it["id"].tekst ?: return@mapNotNull null, it["door"].tekst.orEmpty()) }, j["geslacht"].tekst,
            )
        }

        /** De velden van een dag als tekst; een import of een toestel kan een getal bewaard hebben. Null: leeg of gewist. */
        fun velden(data: JsonElement?): Map<String, String?> = (data as? JsonObject).orEmpty().mapValues { (_, w) -> (w as? JsonPrimitive)?.takeUnless { it is JsonNull }?.content?.takeIf(String::isNotBlank) }
    }
}

/** Een antwoord zoals de klant het leest. Vrije tekst van vroeger die nergens in past, blijft wat ze was. */
object DagTekst {
    fun slaap(waarde: String): String {
        val minuten = DagInvoer.slaap(waarde) ?: return waarde.trim()
        return if (minuten % 60 == 0) t("{u} u", "u" to minuten / 60) else t("{u} u {m}", "u" to minuten / 60, "m" to (minuten % 60).toString().padStart(2, '0'))
    }

    fun getal(waarde: String, eenheid: String = ""): String = (DagInvoer.getal(waarde)?.let { Opmaak.getal(it, 2) } ?: waarde.trim()) + if (eenheid.isEmpty()) "" else " ${t(eenheid)}"

    /** Een vast antwoord zoals de klant het leest. Bewaard blijft het zoals het altijd was ("Type 4 - gladde slang (ideaal)"). */
    fun keuze(waarde: String): String = t(waarde.trim()).replaceFirst(" - ", ": ")

    /** `kort`: "Type 4: gladde slang (ideaal)" is te lang voor een rij, daar staat enkel het type. */
    fun veld(veld: DagVeld, waarde: String, kort: Boolean = false): String = when (veld.soort) {
        VeldSoort.SLAAP -> slaap(waarde)
        VeldSoort.SCHAAL -> DagInvoer.getal(waarde)?.let { t("{n} op 10", "n" to Opmaak.getal(it, 1)) } ?: waarde.trim()
        VeldSoort.KEUZE -> Regex("""^type\s*(\d).*""", RegexOption.IGNORE_CASE).find(waarde.trim())?.takeIf { kort }?.let { t("type {n}", "n" to it.groupValues[1]) } ?: keuze(waarde)
        VeldSoort.GETAL, VeldSoort.GEHEEL ->
            if (veld.veld == "toiletFreq") DagInvoer.getal(waarde)?.let { meervoud(it.roundToInt(), "1 keer", "{n} keer") } ?: waarde.trim() else getal(waarde, veld.eenheid)
        VeldSoort.TEKST -> waarde.trim()
    }
}
