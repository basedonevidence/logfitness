// Jouw MDK'tje: een schermafbeelding van een andere app overnemen (mdktje-scherm.js en mdktje-overname.js in de web-app,
// ChatOvername.swift op de iPhone). De kaart toont wat er op het scherm stond en bij welke dag het hoort. De klant kijkt
// het na, past aan waar nodig en tikt op Bewaren: pas dan gaat er iets naar zijn logboek, in dezelfde vorm als overal.
//   - voeding: één maaltijd per soort maaltijd op het scherm (bron "schermafbeelding");
//   - dag: het Dagboek van die dag, enkel de gelezen velden; de rest blijft staan;
//   - meting: de meting van die dag; ook daar blijft de rest staan;
//   - training: een training zonder schema. Stond er geen gewicht bij, dan vraagt de kaart het: de app vult nooit zelf 0 in.
// Staat er voor die dag al iets, dan zegt de kaart dat eerst en vraagt ze "Toch bewaren".
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object ChatOvername {
    class Veld(val sleutel: String, val label: String, val eenheid: String, val min: Double, val max: Double, val heel: Boolean = false)

    /** De velden van het Dagboek en van een meting, in de volgorde van de web-app. Gewicht: overal 20 tot 400 kg. */
    private val dag = listOf(
        Veld("gewicht", "Gewicht", "kg", 20.0, 400.0), Veld("stappen", "Stappen", "", 0.0, 200_000.0, true), Veld("slaap", "Slaap", "", 0.0, 1440.0),
        Veld("slaapScore", "Slaapscore", "", 0.0, 100.0), Veld("rhr", "Rusthartslag", "slagen per minuut", 25.0, 150.0), Veld("hrv", "Hartslagvariatie", "ms", 1.0, 300.0),
    )
    private val meting = listOf(Veld("weight", "Gewicht", "kg", 20.0, 400.0), Veld("fat_pct", "Vetpercentage", "%", 3.0, 60.0), Veld("muscle", "Spiermassa", "kg", 20.0, 100.0))
    fun velden(deel: String?) = when (deel) { "dag" -> dag; "meting" -> meting; else -> emptyList() }

    /** Wat er van een product kan staan, met de bovengrens. */
    private val stoffen = linkedMapOf("kcal" to 15_000.0, "eiwit" to 1000.0, "kh" to 2000.0, "vet" to 1000.0, "vezels" to 300.0)
    private fun stof(veld: String) = when (veld) { "kcal" -> "kcal"; "eiwit" -> t("eiwit"); "kh" -> t("koolhydraten"); "vet" -> t("vet"); else -> t("vezels") }

    private fun maaltijd(j: JsonElement?) = Maaltijd.entries.firstOrNull { it.sleutel == j.tekst }
    private fun norm(tekst: String?) = VoedingZoek.normaliseer(tekst.orEmpty()).replace(Regex("[^a-z0-9]+"), " ").trim()
    fun duur(minuten: Double): String { val m = Math.round(minuten); return "${m / 60}u${(m % 60).toString().padStart(2, '0')}" }
    /** Hoogstens twee cijfers na de komma, zoals de web-app het toont. */
    fun getal(n: Double) = Opmaak.getal(n, 2)

    fun kiestMaaltijd(a: JsonObject) = a["deel"].tekst == "voeding" && a["items"].lijst.any { it["maaltijd"] == null }
    fun heeftSchatting(a: JsonObject) = a["deel"].tekst == "voeding" && a["items"].lijst.any { it["geschat"].lijst.isNotEmpty() }
    /** Elke rij heeft haar eigen code, zodat een tweede poging niets dubbel zet. */
    fun aantalRijen(a: JsonObject) = if (a["deel"].tekst == "voeding") Maaltijd.entries.size else 1

    /** Een voorstel van de server of uit een bewaard gesprek: alleen aanvaarden als de vorm klopt. */
    fun geldig(a: JsonObject): Boolean {
        val datum = a["datum"].tekst ?: return false; val stand = a["stand"].tekst
        fun tot(j: JsonElement?, max: Double) = j.getal?.let { it in 0.0..max } == true
        fun dag(iso: String?) = iso != null && Progressie.geldig(iso)
        if (stand !in setOf("open", "bewaard", "gesloten") || datum.isNotEmpty() && !dag(datum) || stand == "bewaard" && !dag(a["resultaat"]["datum"].tekst)) return false
        if (a["maaltijd"] != null && maaltijd(a["maaltijd"]) == null) return false
        return when (a["deel"].tekst) {
            "voeding" -> a["items"].lijst.size in 1..30 && a["items"].lijst.all { i ->
                !i["naam"].tekst.isNullOrBlank() && stoffen.any { i[it.key] != null } && stoffen.all { (veld, max) -> i[veld] == null || tot(i[veld], max) } && (i["maaltijd"] == null || maaltijd(i["maaltijd"]) != null)
            }
            "dag", "meting" -> (a["waarden"] as? JsonObject).orEmpty().let { w -> w.isNotEmpty() && w.all { (sleutel, n) -> velden(a["deel"].tekst).any { it.sleutel == sleutel && tot(n, it.max) } } }
            "training" -> a["oefeningen"].lijst.let { l ->
                (l.isNotEmpty() || a["duur"].getal != null) && l.all { o -> !o["naam"].tekst.isNullOrBlank() && o["sets"].lijst.isNotEmpty() && o["sets"].lijst.all { (it["reps"].getal ?: 0.0) >= 1 && (it["kg"] == null || tot(it["kg"], 1500.0)) } }
            }
            else -> false
        }
    }

    // Wat er op de kaart staat

    /** "Lunch: 350 kcal, 23 g eiwit, 40 g koolhydraten". */
    fun productTekst(i: JsonElement): String {
        val cijfers = stoffen.keys.mapNotNull { veld -> i[veld].getal?.let { if (veld == "kcal") "${getal(it)} kcal" else "${getal(it)} g ${stof(veld)}" } }.joinToString(", ")
        return listOfNotNull(maaltijd(i["maaltijd"])?.let { t(it.label) }, cijfers.ifEmpty { null }).joinToString(": ")
    }
    fun geschat(i: JsonElement) = i["geschat"].lijst.mapNotNull { it.tekst }.joinToString(", ", transform = ::stof)

    /** De sets waar op het scherm geen gewicht bij stond. Zodra de klant typt, onthoudt `zonderKg` welke het waren. */
    fun zonderKg(o: JsonElement): List<Int> = o["zonderKg"].lijst.mapNotNull { it.getal?.toInt() }.ifEmpty { o["sets"].lijst.mapIndexedNotNull { i, s -> i.takeIf { s["kg"].getal == null } } }
    fun metKg(o: JsonObject, kg: Double?): JsonObject {
        val welke = zonderKg(o)
        val sets = o["sets"].lijst.mapIndexed { i, s -> if (i in welke) (s as JsonObject).met("kg" to (kg?.let(::getalJson) ?: JsonNull)) else s }
        return o.met("zonderKg" to JsonArray(welke.map { JsonPrimitive(it) }), "sets" to JsonArray(sets))
    }
    /** "10 × 60 kg, 8 × 60 kg"; zonder gewicht op het scherm "15 herhalingen". */
    fun setsTekst(o: JsonElement) = o["sets"].lijst.joinToString(", ") { s ->
        val reps = s["reps"].getal ?: 0.0
        s["kg"].getal?.let { "${Getal.kaal(reps)} × ${getal(it)} kg" } ?: meervoud(reps.toInt(), "{n} herhaling", "{n} herhalingen")
    }

    // Wat er bewaard wordt

    /** Een oefening krijgt het id uit de oefenlijst enkel als de naam exact klopt; anders blijft de naam van het scherm. */
    private fun zoek(naam: String, lijst: Collection<Oefening>): Oefening? { val doel = norm(naam).ifEmpty { return null }; return lijst.firstOrNull { norm(it.naam) == doel || norm(it.naamEn) == doel } }

    /** De velden van het Dagboek, als tekst zoals het Dagboek ze bewaart. */
    fun dagVelden(a: JsonObject) = JsonObject((a["waarden"] as JsonObject).mapValues { (sleutel, n) -> js(if (sleutel == "slaap") duur(n.getal ?: 0.0) else Getal.kaal(n.getal ?: 0.0)) })

    /** De rijen voor het logboek. `bestaand`: de meting die er voor die dag al staat; enkel de gelezen velden wijzigen. */
    fun rijen(a: JsonObject, wie: String, bestaand: JsonObject?, oefenlijst: Collection<Oefening>): List<Pair<String, JsonObject>> {
        if (!geldig(a)) throw AppFout(t("Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw."))
        val datum = a["datum"].tekst?.ifEmpty { null } ?: throw AppFout(t("Kies eerst de dag waar deze gegevens bij horen."))
        val ids = a["ids"].lijst; val app = a["app"].tekst?.ifEmpty { null }
        fun rij(id: Int?, data: JsonObject) = buildJsonObject { put("user_id", wie); put("log_date", datum); id?.let { put("request_id", ids.getOrNull(it) ?: JsonNull) }; put("data", data) }
        return when (a["deel"].tekst) {
            // Per maaltijd zoals op het scherm; wat er geen heeft, krijgt die van de klant.
            "voeding" -> a["items"].lijst.groupBy { maaltijd(it["maaltijd"]) ?: maaltijd(a["maaltijd"]) ?: throw AppFout(t("Kies eerst bij welke maaltijd dit hoort.")) }.map { (soort, items) ->
                val eerste = items[0]["naam"].tekst.orEmpty()
                "nutrition_logs" to rij(soort.ordinal, buildJsonObject {
                    put("datum", datum); put("maaltijd", soort.sleutel); put("name", (if (items.size == 1) eerste else "$eerste en ${items.size - 1} meer").take(200)); put("photoUrl", JsonNull); put("remember", false)
                    put("bron", BRON); app?.let { put("bron_app", it) }; put("items", JsonArray(items.map(::item)))
                })
            }
            "meting" -> listOf("body_metrics" to rij(null, JsonObject(bestaand.orEmpty() + mapOf("type" to js("tanita"), "datum" to js(datum)) + (a["waarden"] as JsonObject))))
            else -> {
                val leeg = arrayOf("rpe" to JsonNull, "notes" to js(""), "original_exercise_id" to js(""), "original_exercise_name" to js(""))
                val naam = a["naam"].tekst?.ifEmpty { null } ?: "Training"
                val sets = a["oefeningen"].lijst.flatMap { o ->
                    val op = o["naam"].tekst.orEmpty(); val gevonden = zoek(op, oefenlijst)
                    // Kent niemand het gewicht, dan blijft het leeg: "niet gekend", en dus geen 0.
                    o["sets"].lijst.mapIndexed { i, s -> JsonObject(mapOf("exercise_id" to js(gevonden?.id.orEmpty()), "exercise_name" to js(gevonden?.naam ?: op), "set_num" to JsonPrimitive(i + 1), "reps" to s["reps"]!!, "weight_kg" to (s["kg"] ?: JsonNull), *leeg)) }
                }.ifEmpty { listOf(JsonObject(mapOf("exercise_id" to js(""), "exercise_name" to js(naam), "set_num" to JsonPrimitive(1), "duration_min" to a["duur"]!!, "distance_km" to (a["afstand"] ?: JsonNull), *leeg))) }
                listOf("workout_logs" to rij(0, buildJsonObject {
                    put("datum", datum); put("program_id", ""); put("workout_id", ""); put("workout_name", naam); put("bron", BRON); app?.let { put("bron_app", it) }
                    a["duur"]?.let { put("duration_min", it) }; put("sets", JsonArray(sets))
                }))
            }
        }
    }
    private fun item(i: JsonElement) = buildJsonObject {
        val geschat = i["geschat"].lijst
        put("name", i["naam"]!!); i["gram"]?.let { put("grams", it) }; i["hoeveelheid"].tekst?.ifEmpty { null }?.let { put("portie", it) }
        stoffen.keys.forEach { veld -> i[veld]?.let { put(veld, it) } }
        put("source", "scherm"); put("confidence", if (geschat.isEmpty()) "high" else "medium"); if (geschat.isNotEmpty()) put("geschat", JsonArray(geschat)); put("edited", false)
    }

    /** Wat er in het Dagboek of de meting van die dag al anders staat: "Gewicht 72,3 kg". */
    fun overschrijft(a: JsonObject, bestaand: JsonObject?): List<String> = velden(a["deel"].tekst).mapNotNull { veld ->
        val nieuw = a["waarden"][veld.sleutel].getal ?: return@mapNotNull null
        val was = bestaand[veld.sleutel].id?.trim()?.ifEmpty { null } ?: return@mapNotNull null
        val getal = was.replace(',', '.').toDoubleOrNull()
        if (if (veld.sleutel == "slaap") was == duur(nieuw) else getal == nieuw) return@mapNotNull null
        "${t(veld.label)} ${getal?.let(::getal) ?: was}${if (getal != null && veld.eenheid.isNotEmpty()) " ${t(veld.eenheid)}" else ""}"
    }

    /** Wat van dit voorstel al in het logboek van die dag staat (namen). */
    fun staatAl(a: JsonObject, data: List<JsonElement?>): List<String> {
        if (a["deel"].tekst == "voeding") {
            fun sleutel(naam: String?, kcal: JsonElement?, portie: String?) = "${norm(naam)}|${kcal.getal?.let(Getal::kaal) ?: "p:${norm(portie)}"}"
            val bekend = data.flatMap { it["items"].lijst }.filter { it["name"].tekst != null }.map { sleutel(it["name"].tekst, it["kcal"], it["portie"].tekst) }.toSet()
            return a["items"].lijst.filter { sleutel(it["naam"].tekst, it["kcal"], it["hoeveelheid"].tekst) in bekend }.mapNotNull { it["naam"].tekst }.distinct()
        }
        val naam = a["naam"].tekst?.ifEmpty { null } ?: "Training"; val sets = a["oefeningen"].lijst.sumOf { it["sets"].lijst.size }.coerceAtLeast(1); val duur = a["duur"].getal
        return if (data.any { norm(it["workout_name"].tekst) == norm(naam) && if (duur != null) it["duration_min"].getal == duur else it["sets"].lijst.size == sets }) listOf(naam) else emptyList()
    }

    private const val BRON = "schermafbeelding"
}

/** Het bewaren van een kaart, los van het scherm: wegscrollen of een ander tabblad onderbreekt niets. */
class ChatOvernameModel(private val kern: Kern) : ViewModel() {
    /** `zeker`: de klant las wat er al staat; de volgende tik bewaart. */
    class Stand(val zeker: Boolean = false, val melding: String? = null, val fout: String? = null)
    private var standen by mutableStateOf<Map<Kaartplek, Stand>>(emptyMap())
    var bezig by mutableStateOf<Kaartplek?>(null); private set
    fun stand(p: Kaartplek) = standen[p] ?: Stand()
    /** De klant wijzigde iets op de kaart: wat ze zei, geldt niet meer. */
    fun gewijzigd(p: Kaartplek) { standen = standen - p }

    fun bewaar(chat: ChatModel, p: Kaartplek) {
        var a = chat.actie(p) ?: return
        if (bezig != null) return
        val zeker = stand(p).zeker; val datum = a["datum"].tekst.orEmpty(); val deel = a["deel"].tekst
        fun zeg(stand: Stand) { standen = standen + (p to stand) }
        if (datum.isEmpty()) return zeg(Stand(zeker, fout = t("Kies eerst de dag waar deze gegevens bij horen.")))
        if (ChatOvername.kiestMaaltijd(a) && a["maaltijd"] == null) return zeg(Stand(zeker, fout = t("Kies eerst bij welke maaltijd dit hoort.")))
        if (!ChatOvername.geldig(a)) return zeg(Stand(zeker, fout = t("Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw.")))
        bezig = p; standen = standen - p
        viewModelScope.launch {
            try {
                // Dezelfde codes bij een nieuwe poging, zodat een verloren antwoord niets dubbel in het logboek zet.
                if (a["ids"].lijst.size < ChatOvername.aantalRijen(a)) {
                    val ids = JsonArray(List(ChatOvername.aantalRijen(a)) { js(UUID.randomUUID().toString()) })
                    chat.werkBij(p, "ids" to ids); a = a.met("ids" to ids)
                }
                val wie = kern.sessie.tokens?.userId.orEmpty(); val dagTekst = Opmaak.dagLang(datum)
                suspend fun lees(tabel: String, hoeveel: Int) = Rest(kern.sessie).lees(tabel, mapOf("select" to "id,log_date,data", "user_id" to "eq.$wie", "log_date" to "eq.$datum", "order" to "log_date.desc,id.desc", "limit" to "$hoeveel")).map { it["data"] }
                when (deel) {
                    "dag", "meting" -> {
                        val tabel = if (deel == "dag") "daily_logs" else "body_metrics"
                        // Wat nog op het toestel wacht, telt mee.
                        val wacht = if (deel == "dag") kern.wachtrij.dagboekWacht(datum) else kern.wachtrij.wachtend(tabel, datum).firstOrNull()?.rij["data"] as? JsonObject
                        val bestaand = JsonObject((lees(tabel, 1).firstOrNull() as? JsonObject).orEmpty() + wacht.orEmpty())
                        val anders = ChatOvername.overschrijft(a, bestaand)
                        if (anders.isNotEmpty() && !zeker) return@launch zeg(Stand(true, t("Voor die dag staat er al iets anders: {tekst}. Tik op Toch bewaren om het te vervangen.", "tekst" to anders.joinToString(", "))))
                        if (deel == "dag") { kern.wachtrij.dagboek(datum, ChatOvername.dagVelden(a)); kern.wachtrij.meldVerstuurd(tabel) }
                        else ChatOvername.rijen(a, wie, bestaand, emptyList()).forEach { (naar, rij) -> kern.wachtrij.bewaar(naar, rij) }
                    }
                    else -> {
                        val training = deel == "training"
                        val al = if (zeker) emptyList() else ChatOvername.staatAl(a, lees(if (training) "workout_logs" else "nutrition_logs", 100))
                        if (al.isNotEmpty()) return@launch zeg(Stand(true, when {
                            training -> t("Deze training staat al bij {dag}. Wil je ze er nog eens bij zetten? Tik dan op Toch bewaren.", "dag" to dagTekst)
                            al.size == a["items"].lijst.size -> t("Dit staat al bij je voeding van {dag}. Wil je het er nog eens bij zetten? Tik dan op Toch bewaren.", "dag" to dagTekst)
                            else -> t("Dit staat al bij je voeding van {dag}: {tekst}. Haal weg wat er al staat, of tik op Toch bewaren om alles toe te voegen.", "dag" to dagTekst, "tekst" to al.joinToString(", "))
                        }))
                        val oefenlijst = if (training && a["oefeningen"].lijst.isNotEmpty()) kern.oefenlijst.haal().values else emptyList()
                        ChatOvername.rijen(a, wie, null, oefenlijst).forEach { (naar, rij) -> kern.wachtrij.bewaar(naar, rij) }
                    }
                }
                chat.werkBij(p, "stand" to js("bewaard"), "resultaat" to buildJsonObject { put("datum", datum); put("aantal", if (deel == "voeding") a["items"].lijst.map { it["maaltijd"].tekst }.distinct().size else 1) })
                chat.gelukt()
            } catch (f: AppFout) { zeg(Stand(zeker, fout = f.tekst.ifEmpty { t("Bewaren is niet gelukt. Probeer opnieuw.") })) } finally { bezig = null }
        }
    }
}

@Composable
fun ChatOvernameKaart(chat: ChatModel, model: ChatOvernameModel, p: Kaartplek, a: JsonObject, naar: (Tab) -> Unit) {
    val deel = a["deel"].tekst; val open = a["stand"].tekst == "open"; val stand = model.stand(p); val datum = a["datum"].tekst.orEmpty()
    /** Wat de klant wijzigt. Getypte cijfers gaan pas met het gesprek mee als hij bewaart. */
    fun zet(veld: String, waarde: JsonElement, getypt: Boolean = false) { model.gewijzigd(p); if (getypt) chat.zetActie(p, veld to waarde) else chat.werkBij(p, veld to waarde) }
    val titel = when (deel) { "voeding" -> t("Voeding uit je schermafbeelding"); "dag" -> t("Gezondheidsgegevens uit je schermafbeelding"); "meting" -> t("Meting uit je schermafbeelding"); else -> t("Training uit je schermafbeelding") }
    KaartVak(open) {
        KaartKop(a["app"].tekst?.ifEmpty { null }?.let { "$titel ($it)" } ?: titel)
        if (a["stand"].tekst == "bewaard") {
            KaartTekst(t("Bewaard bij {dag}.", "dag" to Opmaak.dagLang(a["resultaat"]["datum"].tekst.orEmpty())))
            when (deel) {
                "voeding" -> KaartLink(t("Bekijk je dag")) { naar(Tab.VOEDING) }
                "dag" -> KaartLink(t("Bekijk je dagboek")) { naar(Tab.DAGBOEK) }
                "meting" -> KaartLink(t("Bekijk je metingen")) { naar(Tab.METINGEN) }
                else -> KaartLink(t("Bekijk je voortgang")) { naar(Tab.PROGRESSIE) }
            }
            return@KaartVak
        }
        Naast(t("Dag")) { if (open) DagKnop(datum) { zet("datum", js(it)) } else if (datum.isNotEmpty()) Tekst(Opmaak.dagLang(datum), 15.sp, regel = 21.sp) }
        if (datum.isEmpty()) { if (open) KaartStil(t("Er staat geen dag op het scherm. Kies de dag.")) }
        else a["datumTekst"].tekst?.ifEmpty { null }?.let { KaartStil(t("Op het scherm: {tekst}", "tekst" to it)) }

        val items = a["items"].lijst; val oefeningen = a["oefeningen"].lijst
        when (deel) {
            "voeding" -> items.forEachIndexed { i, item -> Product(item, if (open && items.size > 1) ({ zet("items", JsonArray(items.filterIndexed { n, _ -> n != i })) }) else null) }
            "training" -> {
                val kop = listOfNotNull(a["naam"].tekst?.ifEmpty { null }, a["duur"].getal?.let { t("{n} min", "n" to ChatOvername.getal(it)) }, a["afstand"].getal?.let { "${ChatOvername.getal(it)} km" })
                if (kop.isNotEmpty()) KaartTekst(kop.joinToString(", "))
                oefeningen.forEachIndexed { i, o ->
                    KaartRegel(o["naam"].tekst.orEmpty(), ChatOvername.setsTekst(o))
                    val zonder = ChatOvername.zonderKg(o)
                    if (open && zonder.isNotEmpty()) Naast(t("Hoeveel kg?")) {
                        OvernameVeld(o["sets"].lijst.getOrNull(zonder[0])["kg"].getal, t("Kg voor {naam}, leeg laten mag", "naam" to o["naam"].tekst.orEmpty()), 0.0, 1500.0, leegMag = true) { kg ->
                            zet("oefeningen", JsonArray(oefeningen.mapIndexed { n, oud -> if (n == i) ChatOvername.metKg(oud as JsonObject, kg) else oud }), true)
                        }
                    }
                }
                if (open && oefeningen.any { ChatOvername.zonderKg(it).isNotEmpty() }) KaartStil(t("Er stond geen gewicht op het scherm. Enkel je eigen gewicht? Vul 0 in. Weet je het niet meer, laat het dan leeg."))
            }
            else -> ChatOvername.velden(deel).forEach { veld ->
                val n = a["waarden"][veld.sleutel].getal ?: return@forEach
                val naam = t(veld.label) + if (veld.eenheid.isEmpty()) "" else " (${t(veld.eenheid)})"
                // De slaapduur staat er zoals op het scherm; de rest kan de klant nog aanpassen.
                if (!open || veld.sleutel == "slaap") KaartRegel(naam, if (veld.sleutel == "slaap") ChatOvername.duur(n) else ChatOvername.getal(n))
                else Naast(naam) { OvernameVeld(n, naam, veld.min, veld.max, veld.heel) { nieuw -> if (nieuw != null) zet("waarden", (a["waarden"] as JsonObject).met(veld.sleutel to getalJson(nieuw)), true) } }
            }
        }

        if (open && ChatOvername.kiestMaaltijd(a)) {
            Tekst(t("Bij welke maaltijd hoort dit?"), 15.sp, Modifier.padding(top = 4.dp), Kleur.dim, regel = 21.sp)
            Pillen(Maaltijd.entries.map { it as Maaltijd? to t(it.label) }, Maaltijd.entries.firstOrNull { it.sleutel == a["maaltijd"].tekst }, t("Maaltijd")) { zet("maaltijd", js(it!!.sleutel)) }
        }
        if (open && ChatOvername.heeftSchatting(a)) KaartStil(t("Wat niet op je schermafbeelding stond, is geschat zoals bij een foto van een maaltijd. Kijk het na."))
        a["overig"].lijst.mapNotNull { it.tekst }.ifEmpty { null }?.let { KaartStil(t("Ook op het scherm, zonder plaats in de app: {tekst}", "tekst" to it.joinToString("; "))) }
        a["onleesbaar"].tekst?.ifEmpty { null }?.let { KaartStil(t("Niet leesbaar: {tekst}", "tekst" to it)) }
        if (!open) { KaartStil(t("Niet bewaard.")); return@KaartVak }
        stand.melding?.let { Tekst(it, 15.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, regel = 21.sp) }
        KaartFout(stand.fout)
        JaNee(if (stand.zeker) t("Toch bewaren") else t("Bewaren"), model.bezig == p, { model.bewaar(chat, p) }) { chat.werkBij(p, "stand" to js("gesloten")) }
    }
}

/** Een label met zijn veld rechts; op een smal toestel met grote letters staat het veld eronder. */
@Composable
private fun Naast(label: String, veld: @Composable () -> Unit) =
    if (krap()) Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(4.dp)) { Tekst(label, 15.sp, kleur = Kleur.dim, regel = 21.sp); veld() }
    else Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { Tekst(label, 15.sp, Modifier.weight(1f), Kleur.dim, regel = 21.sp); veld() }

private val veldVorm = RoundedCornerShape(10.dp)

/** De dag van deze gegevens. Stond ze niet op het scherm, dan kiest de klant ze; een dag in de toekomst kan niet. */
@Composable
private fun DagKnop(datum: String, kies: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val naam = t("Dag van deze gegevens"); val tekst = if (datum.isEmpty()) t("Kies de dag") else Opmaak.dagLang(datum)
    Box(
        Modifier.clip(veldVorm).background(Kleur.veld).border(1.dp, Kleur.lijn, veldVorm).clickable(role = Role.Button) { open = true }.heightIn(min = 48.dp).padding(12.dp, 6.dp).semantics { contentDescription = "$naam: $tekst" },
        Alignment.Center,
    ) { Tekst(tekst, 16.sp, regel = 21.sp) }
    if (open) Blad({ open = false }, naam) { BladInhoud({ open = false }, t("Kies de dag")) { Kalender(datum.ifEmpty { Opmaak.vandaag() }, Opmaak.vandaag()) { kies(it); open = false } } }
}

@Composable
private fun Product(item: JsonElement, weg: (() -> Unit)?) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
    val naam = item["naam"].tekst.orEmpty()
    Column(Modifier.weight(1f).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) {
        Tekst(item["hoeveelheid"].tekst?.ifEmpty { null }?.let { "$naam, $it" } ?: naam, 15.sp, gewicht = FontWeight.Medium, regel = 21.sp)
        KaartStil(ChatOvername.productTekst(item))
        ChatOvername.geschat(item).ifEmpty { null }?.let { KaartStil(t("Geschat: {tekst}", "tekst" to it)) }
    }
    if (weg != null) { val zin = t("Haal {naam} weg", "naam" to naam); Box(Modifier.size(48.dp).clip(veldVorm).clickable(role = Role.Button, onClick = weg).semantics { contentDescription = zin }, Alignment.Center) { Kruis(Kleur.dim, 12f) } }
}

/** Een getal op de kaart. Enkel een waarde binnen de grenzen telt; wie het veld verlaat, ziet weer wat er echt staat. */
@Composable
private fun OvernameVeld(waarde: Double?, naam: String, min: Double, max: Double, heel: Boolean = false, leegMag: Boolean = false, zet: (Double?) -> Unit) {
    var tekst by remember { mutableStateOf(Getal.veld(waarde)) }
    var actief by remember { mutableStateOf(false) }
    LaunchedEffect(waarde, actief) { if (!actief) tekst = Getal.veld(waarde) }
    val breed = with(LocalDensity.current) { 88.sp.toDp() }.coerceAtMost(170.dp)
    VoedingVeld(tekst, naam, Modifier.onFocusChanged { actief = it.isFocused }, soort = if (heel) KeyboardType.Number else KeyboardType.Decimal, breedte = breed) { nieuw ->
        tekst = nieuw.filter { it.isDigit() || !heel && it in ",." }.take(7)
        val n = Getal.lees(tekst)
        if (n != null && n in min..max || leegMag && tekst.isEmpty()) zet(n)
    }
}
