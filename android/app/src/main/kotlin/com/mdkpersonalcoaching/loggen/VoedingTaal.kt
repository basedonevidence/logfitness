// De voedingslijst in het Engels (nr. 34, 22/12/2026). Dezelfde regels als op web
// (assets/features/client/voedingslijst-taal.js en food-search.js) en als op de iPhone (VoedingTaal.swift).
//
// Bewaard wordt altijd de Nederlandse naam: de coach, de maten en "Vaak bij je lunch" herkennen een product daaraan.
// Hier komt enkel de naam voor op het scherm, en de Engelse zoekwoorden naast de Nederlandse. Wie Nederlands koos, haalt
// het Engelse bestand nooit op.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

object VoedingTaal {
    class Woorden(val naam: String, val vlak: String, val alias: List<String>)

    /** Nederlandse naam uit de lijst, met haar Engelse naam en zoekwoorden. Leeg tot het bestand geladen is; de schermen tekenen dan opnieuw. */
    private var lijst by mutableStateOf<Map<String, Woorden>>(emptyMap())

    /** Het Engelse bestand ophalen, van de server of van de kopie op het toestel. In het Nederlands gebeurt er niets. */
    suspend fun laad(statisch: Statisch) {
        if (!Taal.engels || lijst.isNotEmpty()) return
        val bestand = statisch.haal("data/voedingsmiddelen-en.json") ?: return
        lijst = withContext(Dispatchers.Default) { runCatching { lees(leesJson(bestand.readText())) }.getOrNull() } ?: return
    }

    fun neem(json: JsonElement?) { lijst = lees(json) }

    /** {items: {"Nederlandse naam": ["English name", "zoekwoord", ...]}}. */
    private fun lees(json: JsonElement?): Map<String, Woorden> = buildMap {
        for ((nl, rij) in (json["items"] as? JsonObject).orEmpty()) {
            val woorden = rij.lijst.mapNotNull { it.tekst?.trim()?.ifEmpty { null } }
            val naam = woorden.firstOrNull() ?: continue
            put(nl, Woorden(naam, VoedingZoek.normaliseer(naam), woorden.drop(1).map(VoedingZoek::normaliseer)))
        }
    }

    fun woorden(nl: String): Woorden? = if (Taal.engels) lijst[nl] else null

    /** De naam op het scherm. Een naam die niet in de lijst staat (een merk, een recept, wat de klant typte) blijft zoals ze is. */
    fun toon(nl: String): String = woorden(nl)?.naam ?: nl

    /**
     * De naam van een bewaarde maaltijd. Gaf de klant geen naam, dan zette de app de producten achter elkaar
     * ("Kipfilet gegrild, Witte rijst, gekookt"): bestaat de hele naam uit producten van de lijst, dan komt elk deel in
     * het Engels.
     */
    fun maaltijd(naam: String): String {
        if (!Taal.engels || lijst.isEmpty()) return naam
        lijst[naam]?.let { return it.naam }
        val stukken = naam.split(", ")
        if (stukken.size < 2) return naam
        val uit = ArrayList<String>()
        var i = 0
        while (i < stukken.size) {
            // Een naam uit de lijst kan zelf een komma dragen: eerst het langste stuk proberen.
            val tot = (stukken.size downTo i + 1).firstOrNull { lijst.containsKey(stukken.subList(i, it).joinToString(", ")) } ?: return naam
            uit += lijst.getValue(stukken.subList(i, tot).joinToString(", ")).naam
            i = tot
        }
        return uit.joinToString(", ")
    }
}
