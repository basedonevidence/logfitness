// De gegevens van een training, los van het scherm. De regels staan in TrainingRegels.kt, de zinnen in TrainingTekst.kt.
// Zelfde afspraken als de web-app (pagina-workout.js) en de iPhone-app (WorkoutModel.swift):
//   - een training staat tijdens het trainen alleen op het toestel; pas bij "Afronden" gaat ze naar de server;
//   - na het afronden bewaart dezelfde knop de wijzigingen in dezelfde rij (sets die er nog bij kwamen);
//   - alleen ingevulde sets worden bewaard; "vorige keer" is de laatste training waarin de oefening voorkomt;
//   - een gewisselde oefening geldt alleen voor vandaag: elke set draagt `[Gewisseld van: ...]` in de notitie en de
//     oorspronkelijke oefening in `original_exercise_*`.
package com.mdkpersonalcoaching.loggen

import java.util.UUID
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

data class Oefening(
    val id: String, val naam: String, val naamEn: String? = null, val spiergroep: String? = null, val secundair: List<String> = emptyList(),
    val materiaal: String? = null, val cardio: Boolean = false, val tekening: String? = null, val spieren: List<String> = emptyList(),
    val noot: String? = null, val bron: String? = null, val zonderBeeld: Boolean = false,
    /** Voor de spierkaart: de hulpspieren, en of de spieren per oefening gekend zijn (anders telt de spiergroep). */
    val hulpspieren: List<String> = emptyList(), val spierenGekend: Boolean = false,
) {
    companion object {
        fun lees(j: JsonElement?): Oefening? {
            fun lijst(veld: String) = j[veld].lijst.mapNotNull { it.tekst }
            return Oefening(
                j["id"].id?.ifEmpty { null } ?: return null, j["name_nl"].tekst ?: return null, j["name_en"].tekst, j["spiergroep"].tekst, lijst("secundair"),
                j["equipment"].tekst, j["cardio"].waar == true, j["art"].tekst, lijst("spieren"), j["image_note"].tekst, j["source"].tekst, j["needs_media"].waar == true,
                lijst("hulpspieren"), j["spieren"] is kotlinx.serialization.json.JsonArray,
            )
        }
    }
}

class Workout(val programmaId: String, val data: JsonElement?) {
    val id = data["workout_id"].tekst ?: "?"
    val naam = data["workout_name"].tekst ?: id
    val focus = data["workout_focus"].tekst?.trim()?.ifEmpty { null }
    val minuten = data["duration_min"].getal?.takeIf { it > 0 }
    val rpe = data["rpe_range"].id?.ifEmpty { null }
    val oefeningen = data["exercises"].lijst
}

class Programma(data: JsonElement?) {
    val id = data["program_id"].tekst ?: "?"
    val naam = data["program_name"].tekst ?: "Programma"
    val status = data["status"].tekst.orEmpty().lowercase()
    val workouts = data["workouts"].lijst.map { Workout(id, it) }

    companion object {
        /** Elke versie van een programma is een nieuwe rij: de nieuwste telt. Concepten blijven verborgen. */
        fun lijst(rijen: List<JsonElement>) = rijen.map { Programma(it["data"]) }.distinctBy { it.id }.filter { it.status in setOf("actief", "afgerond", "vorig", "pauze") }
    }
}

/**
 * Eén oefening in de training: uit het schema (eventueel gewisseld voor vandaag), of door de klant toegevoegd. De rusttijd
 * uit het schema toont de app nergens; ze blijft gewoon in het schema staan.
 */
data class Slot(
    val sleutel: String, val oefening: Oefening, val origineelId: String? = null, val origineelNaam: String? = null, val sets: Int = 1,
    val repsDoel: String? = null, val kgDoel: Double? = null, val uitleg: String? = null, val extra: Boolean = false,
    /** Kent de app deze oefening? Zo niet, dan staat er enkel de naam uit het schema: geen video, geen uitleg. */
    val bekend: Boolean = true,
    /** Herkend op de getypte naam: die naam. Wat vroeger gelogd is, draagt hem nog. */
    val getypt: String? = null,
) {
    val cardio get() = oefening.cardio
    val gewisseld get() = origineelId != null
}

data class SetInvoer(val reps: String = "", val kg: String = "", val rpe: String = "", val min: String = "", val km: String = "") {
    operator fun get(vak: Vak) = when (vak) { Vak.REPS -> reps; Vak.KG -> kg; Vak.MIN -> min; Vak.KM -> km; Vak.ZWAAR -> rpe }
    fun met(vak: Vak, tekst: String) = when (vak) { Vak.REPS -> copy(reps = tekst); Vak.KG -> copy(kg = tekst); Vak.MIN -> copy(min = tekst); Vak.KM -> copy(km = tekst); Vak.ZWAAR -> copy(rpe = tekst) }

    /** Een set telt zodra herhalingen én gewicht ingevuld zijn (lichaamsgewicht = 0 kg); cardio zodra de minuten er staan. */
    fun ingevuld(cardio: Boolean) = if (cardio) min.isNotBlank() else reps.isNotBlank() && kg.isNotBlank()
    /** Zoals `ingevuld`, voor wie de soort oefening niet kent. */
    val volledig get() = ingevuld(true) || ingevuld(false)
    /** Eén ingevuld vak is genoeg om begonnen te zijn. "Hoe zwaar" alleen zegt niets over wat er gedaan is. */
    val begonnen get() = reps.isNotBlank() || kg.isNotBlank() || min.isNotBlank() || km.isNotBlank()
    /**
     * Welk vak ontbreekt er nog aan een begonnen set? Herhalingen zonder kg (0 is ook een antwoord), kg zonder herhalingen,
     * of kilometers zonder minuten. Kilometers mogen leeg blijven, en "Hoe zwaar" ook.
     */
    fun mist(cardio: Boolean): Vak? = when {
        cardio -> Vak.MIN.takeIf { km.isNotBlank() && min.isBlank() }
        reps.isBlank() == kg.isBlank() -> null
        else -> if (kg.isBlank()) Vak.KG else Vak.REPS
    }
}

data class Extra(val id: String, val naam: String, val cardio: Boolean)
data class Wissel(val id: String, val naam: String, val cardio: Boolean, val origineelId: String, val origineelNaam: String)

/** Wat er van een training op het toestel staat tot ze afgerond is, en daarna om wijzigingen te kunnen bewaren. */
data class Concept(
    val sets: Map<String, List<SetInvoer>> = emptyMap(), val notities: Map<String, String> = emptyMap(), val extra: List<Extra> = emptyList(),
    val wissels: Map<String, Wissel> = emptyMap(),
    /** Eén aanvraag-id per training: opnieuw proberen na een mislukte verbinding maakt geen dubbele rij. */
    val aanvraag: String = UUID.randomUUID().toString(),
    val afgerondId: String? = null, val opgeslagen: String? = null,
    /** Wanneer de klant laatst iets invulde of weghaalde (OpenTraining.kt). Leeg bij een concept van voor versie 1.1. */
    val gewijzigd: Long? = null,
    /** Wanneer hij afrondde terwijl er geen verbinding was: de training wacht dan in de wachtrij, met `aanvraag`. */
    val ingediend: Long? = null,
) {
    /** Er staat minstens één ingevuld vak. */
    val begonnen get() = sets.values.any { l -> l.any(SetInvoer::begonnen) }

    /** Vulde de klant hetzelfde in? Lege sets die het scherm klaarzet, tellen niet mee. */
    fun zelfdeInvoer(ander: Concept): Boolean {
        fun gevuld(c: Concept) = c.sets.filterValues { l -> l.any { it != SetInvoer() } }
        return gevuld(this) == gevuld(ander) && notities == ander.notities && extra == ander.extra && wissels == ander.wissels
    }

    fun alsJson() = buildJsonObject {
        putJsonObject("sets") { sets.forEach { (k, l) -> putJsonArray(k) { l.forEach { s -> addJsonObject { put("reps", s.reps); put("kg", s.kg); put("rpe", s.rpe); put("min", s.min); put("km", s.km) } } } } }
        putJsonObject("notities") { notities.forEach { (k, v) -> put(k, v) } }
        putJsonArray("extra") { extra.forEach { e -> addJsonObject { put("id", e.id); put("naam", e.naam); put("cardio", e.cardio) } } }
        putJsonObject("wissels") { wissels.forEach { (k, w) -> putJsonObject(k) { put("id", w.id); put("naam", w.naam); put("cardio", w.cardio); put("origineelId", w.origineelId); put("origineelNaam", w.origineelNaam) } } }
        put("aanvraag", aanvraag); afgerondId?.let { put("afgerondId", it) }; opgeslagen?.let { put("opgeslagen", it) }
        gewijzigd?.let { put("gewijzigd", it) }; ingediend?.let { put("ingediend", it) }
    }.toString()

    companion object {
        fun lees(tekst: String?): Concept? {
            val j = tekst?.let(::leesJson) as? JsonObject ?: return null
            fun velden(naam: String) = (j[naam] as? JsonObject).orEmpty()
            return Concept(
                velden("sets").mapValues { (_, l) -> l.lijst.map { SetInvoer(it["reps"].tekst.orEmpty(), it["kg"].tekst.orEmpty(), it["rpe"].tekst.orEmpty(), it["min"].tekst.orEmpty(), it["km"].tekst.orEmpty()) } },
                velden("notities").mapValues { it.value.tekst.orEmpty() },
                j["extra"].lijst.mapNotNull { Extra(it["id"].tekst ?: return@mapNotNull null, it["naam"].tekst.orEmpty(), it["cardio"].waar == true) },
                velden("wissels").mapNotNull { (k, w) -> k to Wissel(w["id"].tekst ?: return@mapNotNull null, w["naam"].tekst.orEmpty(), w["cardio"].waar == true, w["origineelId"].tekst.orEmpty(), w["origineelNaam"].tekst.orEmpty()) }.toMap(),
                j["aanvraag"].tekst ?: return null, j["afgerondId"].tekst, j["opgeslagen"].tekst, j["gewijzigd"].getal?.toLong(), j["ingediend"].getal?.toLong(),
            )
        }

        /** Waar de concepten van een klant staan: "wo-<klant>-<programma>-<training>-<dag>". */
        fun voorvoegsel(wie: String) = "wo-$wie-"
        fun sleutel(wie: String, workout: Workout, datum: String) = "${voorvoegsel(wie)}${workout.programmaId}-${workout.id}-$datum"
    }
}

/** De eigen video van een oefening met haar tekst (data/exercise-video/index.json). */
class OefenVideo(val naam: String, val heeftUitleg: Boolean, tekst: JsonElement?) {
    private fun regels(j: JsonElement?) = j.lijst.mapNotNull { it.tekst?.trim()?.ifEmpty { null } }
    val titel = tekst["naam"].tekst.orEmpty().trim()
    val intro = tekst["intro"].tekst.orEmpty()
    val spieren = regels(tekst["spieren"])
    val hulpspieren = regels(tekst["hulpspieren"])
    val materiaal = tekst["materiaal"].tekst.orEmpty()
    val cues = regels(tekst["cues"])
    val fouten = regels(tekst["fouten"])
    val kortPad = "data/exercise-video/$naam.mp4"
    val uitlegPad = "data/exercise-video/uitleg/$naam.mp4"

    companion object {
        private val vorm = Regex("[a-z0-9]+(-[a-z0-9]+)*")

        /** De naam van de video van een oefening. Het kleine beeld ernaast draagt dezelfde naam (data/oefening-beeld). */
        fun naam(index: JsonElement?, oefening: String): String? = index["oefeningen"][oefening].tekst?.takeIf { vorm.matches(it) && index["videos"][it] != null }
    }
}
