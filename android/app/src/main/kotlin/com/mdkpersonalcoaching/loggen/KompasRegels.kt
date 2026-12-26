// De regels van een eigen schema (Kompas), los van het scherm. Zelfde regels en grenzen als de web-app
// (coach/schema-model.js, coach/program-domain.js, client/kompas-model.js) en de iPhone-app (KompasRegels.swift):
//   - behoud: wat de klant niet wijzigt, gaat letterlijk mee zoals het geladen is, ook wat nergens in beeld staat (de
//     rusttijd). Elk stuk van het schema onthoudt daarvoor hoe het geladen werd;
//   - de zin onder een oefening: "3 sets van 6 tot 8, 85 kg";
//   - wat je in een vak typt, en wat er nog ontbreekt voor je kan bewaren.
// De databank bewaakt het bewaren nog eens (guard_kompas_program): alleen een eigen schema, alleen met Kompas aan.
package com.mdkpersonalcoaching.loggen

import java.time.LocalDate
import java.util.UUID
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Een oefening in de bouwer. `sleutel` geldt enkel op het scherm; `geladen` is hoe ze bewaard stond (leeg: nieuw). */
data class KompasOefening(val sleutel: String, val data: JsonObject, val geladen: JsonObject? = null) {
    val id get() = data["exercise_id"].id.orEmpty()
    val naam get() = data["exercise_name"].tekst?.trim()?.ifEmpty { null } ?: id.ifEmpty { t("Zonder naam") }
}

/** Een training in de bouwer; `data` is alles behalve haar oefeningen. */
data class KompasTraining(val sleutel: String, val data: JsonObject, val oefeningen: List<KompasOefening>, val geladen: JsonObject? = null) {
    val naam get() = data["workout_name"].tekst?.trim()?.ifEmpty { null } ?: t("Zonder naam")
    fun alsJson() = data.met("exercises" to JsonArray(oefeningen.map { it.data }))
    fun met(sleutel: String, hoe: (KompasOefening) -> KompasOefening) = copy(oefeningen = oefeningen.map { if (it.sleutel == sleutel) hoe(it) else it })
}

/** Het schema in bewerking; `data` is alles behalve de trainingen. */
data class KompasConcept(val data: JsonObject, val trainingen: List<KompasTraining>, val geladen: JsonObject? = null) {
    val naam get() = data["program_name"].tekst?.trim()?.ifEmpty { null } ?: t("Nieuw schema")
    fun alsJson() = data.met("workouts" to JsonArray(trainingen.map { it.alsJson() }))
    fun met(sleutel: String, hoe: (KompasTraining) -> KompasTraining) = copy(trainingen = trainingen.map { if (it.sleutel == sleutel) hoe(it) else it })

    companion object {
        /** Een bewaard schema om te wijzigen: elk stuk weet nog hoe het geladen werd. */
        fun open(j: JsonElement?) = van(j, true)
        /** Een schema dat nog nergens bewaard is: zelf begonnen, of een voorstel. */
        fun nieuw(j: JsonElement?) = van(j, false)

        private fun van(j: JsonElement?, geladen: Boolean): KompasConcept {
            fun zonder(stuk: JsonElement?, lijst: String) = JsonObject((stuk as? JsonObject).orEmpty() - lijst)
            val data = zonder(j, "workouts")
            return KompasConcept(data, j["workouts"].lijst.map { w ->
                val training = zonder(w, "exercises")
                KompasTraining(KompasRegels.nieuweId(), training, w["exercises"].lijst.map { x -> (x as? JsonObject ?: JsonObject(emptyMap())).let { KompasOefening(KompasRegels.nieuweId(), it, it.takeIf { geladen }) } }, training.takeIf { geladen })
            }, data.takeIf { geladen })
        }

        // --- het schema in bewerking op het toestel, zodat er niets weg is als Android de app intussen sluit

        fun lees(j: JsonElement?): KompasConcept? {
            fun stuk(j: JsonElement?, naam: String) = j[naam] as? JsonObject
            return KompasConcept(stuk(j, "data") ?: return null, j["trainingen"].lijst.map { w ->
                KompasTraining(KompasRegels.nieuweId(), stuk(w, "data") ?: return null, w["oefeningen"].lijst.map { x -> KompasOefening(KompasRegels.nieuweId(), stuk(x, "data") ?: return null, stuk(x, "geladen")) }, stuk(w, "geladen"))
            }, stuk(j, "geladen"))
        }
    }

    /** Voor op het toestel: ook hoe elk stuk geladen werd, gaat mee. */
    fun alsKlad(): JsonObject {
        fun stuk(data: JsonObject, geladen: JsonObject?, lijst: String? = null, delen: List<JsonObject> = emptyList()) = buildJsonObject { put("data", data); geladen?.let { put("geladen", it) }; lijst?.let { put(it, JsonArray(delen)) } }
        return stuk(data, geladen, "trainingen", trainingen.map { w -> stuk(w.data, w.geladen, "oefeningen", w.oefeningen.map { stuk(it.data, it.geladen) }) })
    }
}

/** Wat de klant antwoordt voor er een schema is. `doel` en `wensen` vraagt de app niet meer, maar een oud schema kan ze hebben. */
data class KompasIntake(val doel: String = "", val ervaring: String = "", val dagen: Int = 3, val materiaal: List<String> = emptyList(), val beperkingen: String = "", val wensen: String = "") {
    fun alsJson() = buildJsonObject {
        put("goal", doel); put("experience", ervaring); put("days_per_week", dagen); put("equipment", JsonArray(materiaal.map(::JsonPrimitive))); put("limitations", beperkingen); put("notes", wensen)
    }

    /** Klaar om te versturen, of een fout die zegt wat er nog te kiezen is (validateIntake). */
    fun gecontroleerd(): KompasIntake {
        val uit = copy(doel = doel.trim(), ervaring = ervaring.trim(), materiaal = materiaal.distinct(), beperkingen = beperkingen.trim(), wensen = wensen.trim())
        fun kent(lijst: List<Pair<String, String>>, sleutel: String) = lijst.any { it.first == sleutel }
        when {
            // Een doel is niet verplicht: leeg is geen specifiek doel.
            uit.doel.isNotEmpty() && !kent(KompasRegels.doelen, uit.doel) -> throw AppFout(t("Kies je doel."))
            !kent(KompasRegels.ervaring, uit.ervaring) -> throw AppFout(t("Kies je ervaring."))
            uit.dagen !in 1..7 -> throw AppFout(t("Kies 1 tot 7 trainingsdagen per week."))
            uit.materiaal.isEmpty() || uit.materiaal.any { !kent(KompasRegels.materiaal, it) } -> throw AppFout(t("Kies minstens één soort materiaal."))
            uit.beperkingen.length > 600 || uit.wensen.length > 600 -> throw AppFout(t("Hou beperkingen en wensen elk onder 600 tekens."))
        }
        return uit
    }

    companion object {
        fun lees(j: JsonElement?) = (j as? JsonObject)?.let {
            KompasIntake(j["goal"].tekst.orEmpty(), j["experience"].tekst.orEmpty(), j["days_per_week"].getal?.toInt() ?: 3, j["equipment"].lijst.mapNotNull { m -> m.tekst }, j["limitations"].tekst.orEmpty(), j["notes"].tekst.orEmpty())
        }
    }
}

/** Het eerste wat nog aan te vullen is: welk vak, wat er moet staan, en in welke training en oefening (hun sleutels). */
class KompasPlek(val veld: String, val melding: String, val training: String? = null, val oefening: String? = null)

object KompasRegels {
    val doelen get() = listOf("kracht" to t("Sterker worden"), "spiermassa" to t("Spiermassa opbouwen"), "vetverlies" to t("Vet verliezen"), "conditie" to t("Conditie en gezondheid"), "algemeen" to t("Fit blijven"))
    val ervaring get() = listOf("beginner" to t("Beginner (minder dan 1 jaar)"), "gemiddeld" to t("Gemiddeld (1 tot 3 jaar)"), "gevorderd" to t("Gevorderd (3 jaar of meer)"))
    val materiaal get() = listOf(
        "gym" to t("Volledige gym"), "barbell" to t("Barbell en rek"), "dumbbells" to t("Dumbbells"), "kettlebell" to t("Kettlebell"), "machines" to t("Machines"), "bands" to t("Weerstandsbanden"), "lichaamsgewicht" to t("Alleen lichaamsgewicht"),
    )
    private val statussen get() = mapOf("concept" to t("Concept"), "actief" to t("Actief"), "afgerond" to t("Afgerond"), "vorig" to t("Vorig"), "pauze" to t("Gepauzeerd"))
    fun statusTekst(status: String) = statussen[status] ?: status
    /** Een concept kan je nog niet doen; al de rest wel. */
    fun uitvoerbaar(status: String) = status != "concept" && status in statussen

    /** Een spiergroep of soort materiaal uit de oefenlijst, zoals ze in de filters staat. */
    fun keuzeNaam(ruw: String) = when (ruw) { "bodyweight" -> t("Lichaamsgewicht"); "overig" -> t("Ander materiaal"); else -> TrainingTekst.hoofdletter(t(ruw)) }

    fun nieuweId() = UUID.randomUUID().toString()

    fun nieuweTraining(n: Int) = KompasTraining(nieuweId(), buildJsonObject { put("workout_id", nieuweId()); put("workout_name", t("Dag {n}", "n" to n)); put("workout_focus", ""); put("duration_min", JsonNull); put("rpe_range", "") }, emptyList())

    /**
     * Een nieuwe oefening begint met 3 sets van 8 tot 12, een cardio-oefening met 1 keer 20 min. Komt ze op de plaats van
     * een andere (`vorige`), dan blijven de sets, herhalingen, kg en al de rest staan: enkel de oefening zelf verandert.
     */
    fun voorschrift(o: Oefening, vorige: KompasOefening? = null): KompasOefening {
        val zelf = arrayOf<Pair<String, JsonElement>>("exercise_id" to js(o.id), "exercise_name" to js(o.naam), "spiergroep" to js(o.spiergroep.orEmpty()), "equipment" to js(o.materiaal.orEmpty()))
        val basis = mapOf("sets" to JsonPrimitive(if (o.cardio) 1 else 3), "reps_target" to js(if (o.cardio) "20 min" else "8–12"), "weight_target_kg" to JsonNull, "notes" to js(""), "rest_seconds" to JsonNull, "rpe_target" to JsonNull)
        val oud = vorige?.data.orEmpty()
        return KompasOefening(vorige?.sleutel ?: nieuweId(), JsonObject(oud + basis.filterKeys { (oud[it] ?: JsonNull) == JsonNull } + zelf), vorige?.geladen)
    }

    // --- de zin onder een oefening

    private val REEKS = Regex("""^([0-9]+)\s*(?:[-–—]|tot|à|to)\s*([0-9]+)$""", RegexOption.IGNORE_CASE)
    private val TIJD = Regex("""^([0-9]+)(?:\s*(?:[-–—]|tot|à|to)\s*([0-9]+))?\s*(?:seconden|seconds|sec\.|sec|s|")$""", RegexOption.IGNORE_CASE)
    private fun tot(van: String, tem: String) = if (tem.isEmpty()) van else t("{van} tot {tot}", "van" to van, "tot" to tem)

    /** "3 sets van 6 tot 8, 85 kg", "3 sets van 30 seconden", "1 set, 20 min". Leeg zolang de sets of de herhalingen ontbreken. */
    fun zin(o: JsonObject): String {
        val sets = getal(o["sets"]); val herhalingen = tekst(o["reps_target"]).trim()
        if (sets == null || sets < 1 || sets != Math.rint(sets) || herhalingen.isEmpty()) return ""
        val n = sets.toInt()
        val reeks = REEKS.find(herhalingen)?.destructured; val tijd = TIJD.find(herhalingen)?.destructured
        val doel = when {
            herhalingen.all { it in '0'..'9' } -> herhalingen
            reeks != null -> tot(reeks.component1(), reeks.component2())
            tijd != null -> t("{n} seconden", "n" to tot(tijd.component1(), tijd.component2()))
            else -> null
        }
        val zin = if (doel != null) meervoud(n, "1 set van {doel}", "{n} sets van {doel}", "doel" to doel) else meervoud(n, "1 set, {doel}", "{n} sets, {doel}", "doel" to herhalingen)
        return if (leeg(o["weight_target_kg"])) zin else "$zin, ${toon("weight_target_kg", o["weight_target_kg"])} kg"
    }

    // --- wat er in een vak staat, en wat een getypt vak in het schema wordt

    private val GETALVAK = setOf("sets", "weight_target_kg", "rpe_target")
    private val GETYPT_GETAL = Regex("""^([0-9]+(?:[.,][0-9]+)?)\s*(?:kg)?$""", RegexOption.IGNORE_CASE)

    fun toon(veld: String, waarde: JsonElement?): String = when (veld) {
        "reps_target" -> tekst(waarde).trim().let { ruw -> REEKS.find(ruw)?.destructured?.let { (van, tem) -> tot(van, tem) } ?: ruw }
        in GETALVAK -> tekst(waarde).replace('.', ',')
        else -> tekst(waarde)
    }

    /** "8 tot 12" wordt bewaard zoals de rest van de app een reeks schrijft, en "85 kg" of "62,5" als getal. Wat geen getal is, blijft staan zoals het getypt is. */
    fun lees(veld: String, getypt: String): JsonElement = when (veld) {
        "reps_target" -> getypt.trim().let { ruw -> js(REEKS.find(ruw)?.destructured?.let { (van, tem) -> "$van–$tem" } ?: ruw) }
        in GETALVAK -> getypt.trim().let { ruw -> if (ruw.isEmpty()) JsonNull else GETYPT_GETAL.find(ruw)?.groupValues?.get(1)?.replace(',', '.')?.toDoubleOrNull()?.let(::getalJson) ?: js(ruw) }
        else -> js(getypt)
    }

    /** Wat er in dit vak moet staan, of niets als het klopt. */
    fun vakFout(veld: String, waarde: JsonElement?): String? {
        fun naam() = tekst(waarde).trim().length in 1..120
        fun tussen(min: Int, max: Int, heel: Boolean = false) = getal(waarde).let { it != null && it >= min && it <= max && (!heel || it == Math.rint(it)) }
        return when (veld) {
            "sets" -> if (tussen(1, 30, heel = true)) null else t("Typ het aantal sets, bijvoorbeeld 3.")
            "reps_target" -> if (tekst(waarde).trim().length in 1..40) null else t("Typ de herhalingen, bijvoorbeeld 8 tot 12.")
            "weight_target_kg" -> if (leeg(waarde) || tussen(0, 1500)) null else t("Typ het gewicht in kg, bijvoorbeeld 62,5.")
            "rpe_target" -> if (leeg(waarde) || tussen(1, 10)) null else t("Typ een cijfer van 1 tot 10, bijvoorbeeld 8.")
            "exercise_name" -> if (naam()) null else t("Typ een naam voor deze oefening.")
            "workout_name" -> if (naam()) null else t("Typ een naam voor deze training.")
            "program_name" -> if (naam()) null else t("Typ een naam voor dit schema.")
            else -> null
        }
    }

    /** Het eerste vak van een oefening dat nog niet klopt, met wat er moet staan. */
    fun oefeningFout(o: JsonObject): Pair<String, String>? = listOf("exercise_name", "sets", "reps_target", "weight_target_kg", "rpe_target").firstNotNullOfOrNull { veld -> vakFout(veld, o[veld])?.let { veld to it } }

    /** Waar de klant nog iets moet aanvullen voor het schema bewaard kan worden. */
    fun foutPlek(k: KompasConcept): KompasPlek? {
        vakFout("program_name", k.data["program_name"])?.let { return KompasPlek("program_name", it) }
        if (k.trainingen.isEmpty()) return KompasPlek("workouts", t("Voeg een training toe."))
        for (w in k.trainingen) {
            vakFout("workout_name", w.data["workout_name"])?.let { return KompasPlek("workout_name", it, w.sleutel) }
            if (w.oefeningen.isEmpty()) return KompasPlek("exercises", t("Voeg een oefening toe aan “{naam}”.", "naam" to w.naam), w.sleutel)
            for (x in w.oefeningen) oefeningFout(x.data)?.let { (veld, melding) -> return KompasPlek(veld, melding, w.sleutel, x.sleutel) }
        }
        return null
    }

    // --- klaar om te bewaren

    private fun tekst(j: JsonElement?): String = when {
        j == null || j is JsonNull -> ""
        j is JsonPrimitive -> if (j.isString) j.content else j.getal?.let(Getal::kaal) ?: j.content
        else -> j.toString()
    }
    private fun leeg(j: JsonElement?) = j == null || j is JsonNull || j is JsonPrimitive && j.isString && j.content.isEmpty()
    private fun getal(j: JsonElement?): Double? = (j as? JsonPrimitive)?.let { if (it.isString) Getal.lees(it.content) else it.getal }

    /** Iets wat de klant hier niet kan zien of verbeteren: opnieuw openen is de enige weg. */
    private fun kapot() = AppFout(t("Er klopt iets niet aan dit schema. Ga terug naar je schema’s en open het opnieuw."))
    private fun JsonObject.tekstVeld(veld: String, max: Int, nodig: Boolean = false): Pair<String, JsonElement> {
        val uit = tekst(this[veld]).trim()
        if (nodig && uit.isEmpty() || uit.length > max) throw kapot()
        return veld to js(uit)
    }
    private fun JsonObject.getalVeld(veld: String, min: Int, max: Int, heel: Boolean = false, nodig: Boolean = false): Pair<String, JsonElement> {
        if (leeg(this[veld])) { if (nodig) throw kapot(); return veld to JsonNull }
        val n = getal(this[veld])
        if (n == null || n < min || n > max || heel && n != Math.rint(n)) throw kapot()
        return veld to getalJson(n)
    }

    private val BEREIK = Regex("""^([0-9]+(?:[.,][0-9]+)?)\s*(?:[-–]\s*([0-9]+(?:[.,][0-9]+)?))?$""")
    private fun bereikGoed(tekst: String): Boolean {
        val (een, twee) = BEREIK.find(tekst)?.destructured ?: return false
        val van = Getal.lees(een) ?: return false; val tot = if (twee.isEmpty()) van else Getal.lees(twee) ?: return false
        return van >= 1 && tot <= 10 && van <= tot
    }

    // Hier hoort een getal of niets: stond er vroeger tekst, dan gaat het getal mee dat de controle ervan maakte.
    private val ALLEEN_GETAL = setOf("sets", "rest_seconds", "rpe_target", "duration_min", "weeks_total", "workouts_per_week")

    /** Staat er nog hetzelfde? Een vak geeft altijd tekst terug: "85" en 85 zijn dan hetzelfde, leeg en null ook. */
    private fun gelijk(nu: JsonElement?, toen: JsonElement?): Boolean {
        if (leeg(nu) || leeg(toen)) return leeg(nu) && leeg(toen)
        if (nu !is JsonPrimitive || toen !is JsonPrimitive) return nu == toen
        if (tekst(nu).trim() == tekst(toen).trim()) return true
        return (!nu.isString || !toen.isString) && getal(nu).let { it != null && it == getal(toen) }
    }

    private fun zoalsGeladen(gecontroleerd: JsonObject, nu: JsonObject, geladen: JsonObject?): JsonObject {
        if (geladen == null) return gecontroleerd
        val uit = LinkedHashMap<String, JsonElement>()
        for ((veld, toen) in geladen) {
            if (veld !in nu) continue
            val getalNodig = veld in ALLEEN_GETAL && (toen as? JsonPrimitive)?.isString == true && !leeg(toen)
            uit[veld] = if (!getalNodig && gelijk(nu[veld], toen)) toen else gecontroleerd.getValue(veld)
        }
        // Een veld dat er niet stond en leeg is, komt er ook niet bij.
        for ((veld, waarde) in gecontroleerd) if (veld !in geladen && !leeg(waarde)) uit[veld] = waarde
        return JsonObject(uit)
    }

    /** Het schema om te bewaren: gecontroleerd zoals in de web-app (validateProgramDraft), en wat niet gewijzigd is letterlijk zoals het geladen was. */
    fun klaar(k: KompasConcept): JsonObject {
        val p = k.data
        val start = tekst(p["start_date"]); val eind = tekst(p["end_date"])
        fun datum(iso: String) = runCatching { LocalDate.parse(iso) }.getOrNull()
        if (start.isNotEmpty() && datum(start) == null || eind.isNotEmpty() && (datum(eind) == null || eind < start)) throw kapot()
        if (p["status"].tekst !in statussen || k.trainingen.size !in 1..30) throw kapot()
        if (k.trainingen.map { tekst(it.data["workout_id"]) }.let { ids -> ids.any { it.isEmpty() } || ids.distinct().size != ids.size }) throw kapot()
        val schema = p.met(p.tekstVeld("program_id", 128, true), p.tekstVeld("program_name", 120, true), p.tekstVeld("description", 4000), "end_date" to js(eind), p.getalVeld("weeks_total", 1, 104, true), p.getalVeld("workouts_per_week", 1, 14, true))
        val trainingen = k.trainingen.map { w ->
            val d = w.data
            val training = d.met(d.tekstVeld("workout_name", 120, true), d.tekstVeld("workout_focus", 1000), d.getalVeld("duration_min", 1, 600, true), d.tekstVeld("rpe_range", 20))
            if (training["rpe_range"].tekst.orEmpty().let { it.isNotEmpty() && !bereikGoed(it) } || w.oefeningen.size !in 1..50) throw kapot()
            zoalsGeladen(training, d, w.geladen).met("exercises" to JsonArray(w.oefeningen.map { x ->
                val o = x.data
                val oefening = try {
                    o.met(
                        o.tekstVeld("exercise_id", 160, true), o.tekstVeld("exercise_name", 120, true), o.getalVeld("sets", 1, 30, true, true), o.tekstVeld("reps_target", 40, true),
                        o.getalVeld("weight_target_kg", 0, 1500), o.tekstVeld("notes", 2000), o.getalVeld("rest_seconds", 0, 1800, true), o.getalVeld("rpe_target", 1, 10),
                    )
                } catch (_: AppFout) { throw AppFout(t("Er klopt iets niet bij {oefening}. Verwijder ze en voeg ze opnieuw toe.", "oefening" to x.naam)) }
                zoalsGeladen(oefening, o, x.geladen)
            }))
        }
        return zoalsGeladen(schema, p, k.geladen).met("workouts" to JsonArray(trainingen))
    }

    // --- lezen en bewaren

    /** Per schema de nieuwste versie, enkel de eigen schema's (latestKompasPrograms). `rijen`: de nieuwste eerst. */
    fun laatste(rijen: List<JsonElement>) = rijen.filter { !it["data"]["program_id"].id.isNullOrEmpty() }.distinctBy { it["data"]["program_id"].id }.filter { it["data"]["source"].tekst == "kompas" }

    /** Alle versies van alle schema's van de klant, de nieuwste eerst. */
    suspend fun versies(sessie: Sessie): List<JsonElement> {
        val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
        val alles = mutableListOf<JsonElement>()
        while (true) {
            val deel = Rest(sessie).lees("programs", mapOf("select" to "id,data,created_at", "user_id" to "eq.$wie", "order" to "created_at.desc,id.desc", "limit" to "500", "offset" to "${alles.size}"))
            alles += deel
            if (deel.size < 500) return alles
        }
    }

    /**
     * Een nieuwe versie van dit schema bewaren: een nieuwe rij met hetzelfde program_id. Bewaren met hetzelfde nummer
     * (`request_id`) maakt nooit een tweede: kwam de eerste poging toch aan, dan is het goed.
     */
    suspend fun bewaar(sessie: Sessie, data: JsonObject) {
        val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
        val onzeker = AppFout(t("We weten niet of je schema bewaard is. Ga terug naar je schema’s en kijk het na."))
        try {
            Rest(sessie).voegToe("programs", buildJsonObject { put("user_id", wie); put("data", data.met("source" to js("kompas"))) })
        } catch (f: AppFout) {
            val nummer = data["request_id"].tekst
            when {
                f.status == null || f.status == 401 -> throw f
                f.status == 502 && f.code == null -> throw onzeker
                f.status == 409 && f.code !in WEIGERING -> if (Rest(sessie).lees("programs", mapOf("select" to "id", "user_id" to "eq.$wie", "data->>request_id" to "eq.$nummer")).isEmpty()) throw onzeker
                else -> throw AppFout(weigering(f), f.status, f.code)
            }
        }
    }

    private val WEIGERING = setOf("VERSION_CONFLICT", "REQUEST_CONFLICT", "PROGRAM_NOT_OWNED")
    private fun weigering(f: AppFout) = when (f.code) {
        "PROFILE_NOT_FOUND", "CLIENT_REQUIRED" -> t("Schema bouwen lukt niet met dit account. Laat het je coach weten.")
        "VERSION_CONFLICT", "REQUEST_CONFLICT" -> t("Je schema is intussen gewijzigd. Ga terug naar je schema’s en open het opnieuw.")
        "VALIDATION" -> t("Kijk na of alles ingevuld is en probeer opnieuw.")
        "KOMPAS_REQUIRED" -> t("Kompas is nog niet actief voor jouw account. Vraag je coach om Kompas in te schakelen.")
        "KOMPAS_SOURCE_REQUIRED", "PROGRAM_NOT_OWNED" -> t("Dit programma is door je coach gemaakt. Maak een eigen Kompas-schema of vraag je coach om een aanpassing.")
        else -> when (f.status) { 403 -> t("Je hebt geen toegang tot dit schema. Log uit en opnieuw in."); 404 -> t("Kompas is hier nog niet beschikbaar."); else -> t("Bewaren lukt nu niet. Probeer opnieuw.") }
    }
}
