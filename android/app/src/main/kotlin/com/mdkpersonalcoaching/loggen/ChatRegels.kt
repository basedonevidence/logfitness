// De regels van Jouw MDK'tje, zoals de web-app (vraag-model.js, mdktje-voorstel.js, mdktje-actie.js, mdktje-training.js,
// kompas-targets-model.js, meal-review-model.js). Geen scherm en geen netwerk.
package com.mdkpersonalcoaching.loggen

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.UUID
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

fun JsonObject.met(vararg nieuw: Pair<String, JsonElement>) = JsonObject(this + nieuw)
fun js(tekst: String) = JsonPrimitive(tekst)

/**
 * Eén bericht. `foto` is `true` zolang de foto alleen meegestuurd is, daarna wat de server erop zag. `bijlage`, het beeld
 * zelf, staat er enkel zolang de chat open is; bewaard wordt alleen de beschrijving.
 */
data class Bericht(
    val rol: String, val tekst: String, val foto: JsonElement? = null, val voorstellen: List<JsonObject> = emptyList(), val acties: List<JsonObject> = emptyList(),
    val id: String = UUID.randomUUID().toString(), val bijlage: ChatBijlage? = null,
) {
    val vanMij get() = rol == "user"
    fun alsJson() = buildJsonObject {
        put("role", rol); put("content", tekst); foto?.let { put("foto", it) }
        if (voorstellen.isNotEmpty()) put("voorstellen", JsonArray(voorstellen))
        if (acties.isNotEmpty()) put("acties", JsonArray(acties))
    }

    companion object {
        /** Een bericht uit de databank: alleen aanvaarden als de vorm klopt. */
        fun lees(j: JsonElement): Bericht? {
            val rol = j["role"].tekst?.takeIf { it == "user" || it == "assistant" } ?: return null
            val tekst = j["content"].tekst?.takeIf { it.isNotBlank() } ?: return null
            return if (rol == "user") Bericht(rol, tekst, ChatRegels.fotoInfo(j["foto"]) ?: j["foto"].waar?.takeIf { it }?.let { JsonPrimitive(true) })
            else Bericht(rol, tekst, null, ChatRegels.voorstellen(j["voorstellen"]), ChatRegels.acties(j["acties"]))
        }
    }
}

data class Gesprek(val id: String, val titel: String, val gewijzigd: String)

object ChatRegels {
    const val VRAAG_TEKENS = 1200; private const val ANTWOORD_TEKENS = 6000; private const val BERICHTEN = 12
    /** Een foto zonder vraag erbij. */
    const val FOTO_TEKST = "Foto"
    val ingekort get() = t("(Het antwoord is ingekort. Vraag gerust verder.)")
    val zinTraining get() = t("Kies je training. Ik loop de oefeningen met je door.")
    val zinVoeding get() = t("Beschrijf wat je at of dronk. Ik zet de porties voor je klaar.")

    fun schoon(tekst: String): String = tekst.replace("\r\n", "\n").replace('\r', '\n').filter { it == '\t' || it == '\n' || it >= ' ' && it != '\u007F' }
        .replace(Regex("[ \\t]+\\n"), "\n").replace(Regex("\\n{3,}"), "\n\n").trim()

    /** Het oude welkom, één keer per klant: enkel nog als de server geen opening geeft. */
    fun welkom(voornaam: String, voorstellen: Boolean): String {
        val naam = schoon(voornaam).split(' ', '\n', '\t').first().take(40)
        val begin = if (naam.isEmpty()) t("Hey, ik ben jouw MDK’tje. Stel me je vraag over voeding of training.") else t("Hey {naam}, ik ben jouw MDK’tje. Stel me je vraag over voeding of training.", "naam" to naam)
        return if (voorstellen) "$begin ${t("Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij.")}" else begin
    }

    fun rest(rest: Int?) = when {
        rest == null || rest > 5 -> null
        rest <= 0 -> t("Je vragen van vandaag zijn op. Morgen kan je weer verder.")
        else -> meervoud(rest, "Nog {n} vraag vandaag.", "Nog {n} vragen vandaag.")
    }

    fun titel(lijst: List<Bericht>): String {
        val regel = schoon(lijst.firstOrNull { it.vanMij }?.tekst ?: return "").replace(Regex("\\s+"), " ")
        return if (regel.length > 60) regel.take(59).trim() + "…" else regel
    }

    /** "Vandaag 14:05", "Gisteren" of "12 november", in de tijd van België. */
    fun datum(iso: String, vandaag: String = Opmaak.vandaag()): String {
        val op = runCatching { OffsetDateTime.parse(iso).toInstant() }.recoverCatching { Instant.parse(iso) }.getOrNull()?.atZone(ZoneId.of("Europe/Brussels")) ?: return ""
        return when (val dag = op.toLocalDate().toString()) { vandaag -> t("Vandaag {uur}", "uur" to "%02d:%02d".format(op.hour, op.minute)); Datum.plus(vandaag, -1) -> t("Gisteren"); else -> Opmaak.dagMaand(dag) }
    }

    // Wat naar de assistent gaat
    private fun kaal(j: JsonElement?) = j.getal?.let(Getal::kaal) ?: "geen"
    private fun rond(j: JsonElement?) = Math.round(j.getal ?: 0.0)

    private fun regel(v: JsonObject, soort: String): String {
        val stand = when (v["stand"].tekst) { "toegepast" -> "door de klant toegepast"; "geweigerd" -> "door de klant niet toegepast"; "verouderd" -> "niet meer geldig"; else -> "getoond, nog niet toegepast" }
        return if (soort == "doelen") "[Voorstel voedingsdoelen: ${v["regels"].lijst.joinToString(", ") { "${it["label"].tekst.orEmpty().lowercase()} ${kaal(it["van"])} → ${kaal(it["naar"])} ${it["eenheid"].tekst.orEmpty()}" }}; $stand]"
        else "[Voorstel schema ${v["schema"].tekst.orEmpty()}, ${v["workout"].tekst.orEmpty()}: ${v["regels"].lijst.joinToString("; ") { r ->
            val oefening = r["oefening"].tekst.orEmpty(); val naar = r["naar"].tekst.orEmpty()
            r["vervangen_door"].tekst?.let { "$oefening vervangen door $it ($naar)" } ?: "$oefening ${r["van"].tekst.orEmpty()} → $naar"
        }}; $stand]"
    }

    private fun actieRegel(a: JsonObject): String {
        val stand = a["stand"].tekst; val r = a["resultaat"]
        return when (a["soort"].tekst) {
            "overname" -> {
                val aantal = a["items"].lijst.size
                val wat = when (a["deel"].tekst) { "voeding" -> "voeding ($aantal ${if (aantal == 1) "product" else "producten"})"; "dag" -> "gezondheidsgegevens"; "meting" -> "een meting"; else -> "een training" }
                if (stand == "bewaard") "[Uit de schermafbeelding door de klant bewaard: $wat, bij ${r["datum"].tekst.orEmpty()}]"
                else "[Uit de schermafbeelding klaargezet in de app: $wat; ${if (stand == "gesloten") "door de klant niet bewaard" else "nog niet bewaard"}]"
            }
            "voeding" -> {
                val tekst = a["tekst"].tekst.orEmpty()
                if (stand == "gelogd") "[Voeding gelogd door de klant: ${r["maaltijd"].tekst.orEmpty()}, ${r["naam"].tekst.orEmpty()}, ${rond(r["kcal"])} kcal, ${rond(r["eiwit"])} g eiwit]"
                else "[Voeding klaargezet in de app${if (a["foto"].waar == true) " (foto van de klant)" else if (tekst.isEmpty()) "" else ": $tekst"}; ${if (stand == "gesloten") "door de klant niet toegevoegd" else "nog niet toegevoegd"}]"
            }
            else -> when (stand) {
                "klaar" -> "[Training gelogd door de klant: ${r["naam"].tekst.orEmpty()}, ${kaal(r["sets"])} sets, ${rond(r["volume"])} kg volume]"
                "bezig" -> "[Training bezig in de app; nog niet afgerond]"
                else -> "[Training: de app toont de workouts van de klant; ${if (stand == "gesloten") "niet gestart" else "nog geen workout gekozen"}]"
            }
        }
    }

    fun fotoInfo(j: JsonElement?): JsonObject? {
        val soort = j["soort"].tekst?.takeIf { it in setOf("voeding", "training", "lichaam", "scherm", "anders") } ?: return null
        val tekst = j["beschrijving"].tekst?.replace(Regex("[\\[\\]]"), " ")?.replace(Regex("\\s+"), " ")?.trim()?.take(if (soort == "scherm") 4000 else 500)?.ifEmpty { null } ?: return null
        return buildJsonObject { put("soort", soort); put("beschrijving", tekst) }
    }

    /** De laatste berichten, te beginnen bij een vraag van de klant. Bij een kaart gaat één regel mee over wat er getoond is. */
    fun knip(lijst: List<Bericht>): JsonArray {
        val uit = lijst.filter { it.tekst.isNotBlank() }.map { b ->
            val foto = fotoInfo(b.foto)["beschrijving"].tekst
            b.rol to when {
                b.vanMij && foto != null -> {
                    val ruimte = VRAAG_TEKENS - b.tekst.length - 1; val regel = "[Foto van de klant, door de app beschreven: $foto]"
                    if (ruimte < 40) b.tekst else "${b.tekst}\n${if (regel.length <= ruimte) regel else regel.take(ruimte - 2) + "…]"}"
                }
                b.vanMij -> b.tekst
                else -> (listOf(b.tekst) + b.voorstellen.map { regel(it, it["soort"].tekst.orEmpty()) } + b.acties.map(::actieRegel)).joinToString("\n").take(ANTWOORD_TEKENS)
            }
        }.takeLast(BERICHTEN).dropWhile { it.first != "user" }
        return JsonArray(uit.map { (rol, tekst) -> buildJsonObject { put("role", rol); put("content", tekst) } })
    }

    fun voorstellen(j: JsonElement?) = j.lijst.filterIsInstance<JsonObject>().filter(::geldigVoorstel)
    fun acties(j: JsonElement?) = j.lijst.filterIsInstance<JsonObject>().filter(::geldigeActie)

    private fun geldigVoorstel(v: JsonObject): Boolean {
        val regels = v["regels"].lijst; val stand = v["stand"].tekst ?: "open"
        if (regels.isEmpty() || v["reden"].tekst == null || stand !in setOf("open", "toegepast", "geweigerd", "verouderd")) return false
        return when (v["soort"].tekst) {
            "doelen" -> v["waarden"] is JsonObject && v["basis"] is JsonObject && regels.all { it["label"].tekst != null && it["naar"].getal != null }
            "schema" -> (stand != "open" || v["programma"] is JsonObject) && v["programma_id"].tekst != null && v["basis_id"].id != null && v["schema"].tekst != null && v["workout"].tekst != null &&
                regels.all { it["oefening"].tekst != null && it["naar"].tekst != null }
            else -> false
        }
    }
    private fun geldigeActie(a: JsonObject): Boolean {
        val stand = a["stand"].tekst; val r = a["resultaat"]
        fun eindig(j: JsonElement?) = j.getal?.let { it >= 0 } == true
        return when (a["soort"].tekst) {
            "voeding" -> a["tekst"].tekst?.let { it.length <= 600 } == true && stand in setOf("open", "gelogd", "gesloten") && (a["maaltijd"] == null || Maaltijd.entries.any { it.sleutel == a["maaltijd"].tekst }) &&
                (stand != "gelogd" || r["naam"].tekst != null && Maaltijd.entries.any { it.sleutel == r["maaltijd"].tekst } && eindig(r["kcal"]) && eindig(r["eiwit"]))
            "training" -> stand in setOf("kies", "bezig", "klaar", "gesloten") && (a["workout"] == null || a["workout"].tekst?.let { it.length <= 120 } == true) &&
                (stand !in setOf("bezig", "klaar") || a["programId"].tekst != null && a["workoutId"].tekst != null && Progressie.geldig(a["datum"].tekst.orEmpty())) &&
                (stand != "klaar" || r["naam"].tekst != null && eindig(r["sets"]) && eindig(r["volume"]))
            "overname" -> ChatOvername.geldig(a)
            else -> false
        }
    }

    // Voedingsdoelen
    private class DoelVeld(val sleutel: String, val label: String, val max: Int, val heel: Boolean, val oud: String?)
    private val doelen = listOf(
        DoelVeld("target_kcal", "Energie (kcal per dag)", 15_000, true, null), DoelVeld("target_eiwit_g", "Eiwit (g per dag)", 1500, false, "target_eiwit"),
        DoelVeld("target_kh_g", "Koolhydraten (g per dag)", 3000, false, "target_kh"), DoelVeld("target_vet_g", "Vet (g per dag)", 1000, false, "target_vet"), DoelVeld("target_vezels_g", "Vezels (g per dag)", 300, false, "target_vezels"),
    )
    /** De huidige vijf doelen, ook als ze onder een oude naam bewaard zijn. */
    private fun huidig(data: JsonElement?): Map<String, Double?> = doelen.associate { v -> v.sleutel to (data[v.sleutel]?.takeUnless { it.tekst == "" } ?: v.oud?.let { data[it] }).getal }
    fun doelenOngewijzigd(voorstel: JsonObject, data: JsonElement?): Boolean = huidig(data).all { (veld, nu) -> voorstel["basis"][veld].getal == nu }

    /** De nieuwe versie van de doelenrij: de vijf doelen met de nieuwe waarden op hun plaats; al de rest gaat ongewijzigd mee. */
    fun nieuweDoelen(voorstel: JsonObject, vorige: JsonElement?): JsonObject {
        val nu = huidig(vorige); val waarden = voorstel["waarden"] as? JsonObject
        val data = (vorige as? JsonObject).orEmpty().toMutableMap()
        data -= "authored_by"
        var iets = false
        for (v in doelen) {
            val n = if (waarden?.containsKey(v.sleutel) == true) waarden[v.sleutel].getal else nu[v.sleutel]
            if (n != null && (n < 0 || n > v.max || v.heel && n != Math.rint(n))) throw AppFout(t(if (v.heel) "{veld}: kies een getal tussen 0 en {max} zonder decimalen." else "{veld}: kies een getal tussen 0 en {max}.", "veld" to t(v.label), "max" to v.max))
            val waarde = n?.let { getalJson(Math.round(it * 10) / 10.0) } ?: JsonNull
            data[v.sleutel] = waarde
            if (v.oud != null && v.oud in data) data[v.oud] = waarde
            if (n != null) iets = true
        }
        if (!iets) throw AppFout(t("Vul minstens één voedingsdoel in."))
        return JsonObject(data)
    }

    // Trainen via de chat
    class Keuze(val programma: Programma, val workout: Workout)

    /** De trainingen van de actieve schema's, de recentste versie per schema; zonder actief schema die van een schema op pauze. */
    fun workouts(rijen: List<JsonElement>, naam: String?): List<Keuze> {
        val laatste = rijen.filter { it["data"]["program_id"].id != null }.map { Programma(it["data"]) }.distinctBy { it.id }
        val bron = laatste.filter { it.status == "actief" }.ifEmpty { laatste.filter { it.status == "pauze" } }
        val alle = bron.flatMap { p -> p.workouts.filter { it.oefeningen.isNotEmpty() }.map { Keuze(p, it) } }
        // Noemde de klant een training, dan staat die vooraan.
        val doel = VoedingZoek.normaliseer(naam.orEmpty()).ifEmpty { return alle }
        return alle.sortedByDescending { val n = VoedingZoek.normaliseer(it.workout.naam); if (n == doel) 2 else if (n.contains(doel) || doel.contains(n)) 1 else 0 }
    }

    // Eten loggen via de chat
    val waarden = linkedMapOf("kcal" to "Kcal", "eiwit" to "Eiwit", "vet" to "Vet", "kh" to "Koolhydraten", "vezels" to "Vezels")

    /** Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee. */
    fun wijzigItem(item: JsonObject, veld: String, waarde: Double): JsonObject {
        val oud = item["grams"].getal
        val geschaald = if (veld == "grams" && waarde > 0 && oud != null && oud > 0) waarden.keys.mapNotNull { w -> item[w].getal?.let { w to getalJson(Math.floor(it * waarde / oud * 10 + 0.5) / 10) } } else emptyList()
        return JsonObject(item + geschaald + mapOf(veld to getalJson(waarde), "edited" to JsonPrimitive(true)))
    }

    fun schatting(items: List<JsonObject>) = when (val n = items.count { it["edited"].waar != true }) {
        0 -> t("Je hebt alle porties zelf gecontroleerd.")
        1 -> t("Eén portie is een schatting. Controleer ze en pas aan waar nodig.")
        else -> t("{n} porties zijn schattingen. Controleer ze en pas aan waar nodig.", "n" to n)
    }

    /** De rij zoals mealTextPayload ze maakt. */
    fun maaltijdRij(datum: String, maaltijd: Maaltijd, naam: String, items: List<JsonObject>, onthoud: Boolean, zekerheid: String): JsonObject {
        if (items.isEmpty()) throw AppFout(t("Er is geen ingrediënt om toe te voegen."))
        val schoon = items.map { item ->
            val n = item["name"].tekst.orEmpty().trim()
            if (n.isEmpty() || n.length > 200) throw AppFout(t("Geef elk product een naam van maximaal 200 tekens."))
            buildJsonObject {
                put("name", n); put("source", "openai"); put("confidence", zekerheid.ifEmpty { "medium" }); put("edited", item["edited"].waar == true)
                for (veld in listOf("grams") + waarden.keys) {
                    val w = item[veld].getal
                    if (w == null || w < 0 || w > 50_000 || veld == "grams" && w == 0.0) throw AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt."))
                    put(veld, getalJson(w))
                }
            }
        }
        val titel = naam.trim().ifEmpty { schoon[0]["name"].tekst.orEmpty() }
        if (titel.length > 200) throw AppFout(t("Geef je maaltijd een naam van maximaal 200 tekens."))
        return buildJsonObject { put("datum", datum); put("maaltijd", maaltijd.sleutel); putJsonArray("items") { schoon.forEach(::add) }; put("photoUrl", JsonNull); put("remember", onthoud); put("name", titel); put("bron", "tekst") }
    }
}
