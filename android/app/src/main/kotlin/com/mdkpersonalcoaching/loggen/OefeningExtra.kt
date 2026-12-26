// Wat de app over een oefening weet buiten de oefenlijst zelf (data/oefening-extra.json van de server):
//   - `namen`: hoe een oefening in een schema getypt staat, met de oefening die erbij hoort;
//   - `lichaamsgewicht`: oefeningen waarbij 0 kg een gewoon antwoord is, zoals push-ups;
//   - `gelijk`: per oefening drie tot vijf die erop lijken, voor "Andere oefening".
// Het bestand blijft op het toestel staan zoals de andere lijsten (Statisch in Bestanden.kt). Laadt het niet, dan is
// alles leeg en werkt de app verder zonder.
package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

class OefeningExtra(val namen: Map<String, String> = emptyMap(), val lichaamsgewicht: Set<String> = emptySet(), val gelijk: Map<String, List<String>> = emptyMap()) {
    companion object {
        fun lees(j: JsonElement?) = OefeningExtra(
            (j["namen"] as? JsonObject).orEmpty().mapNotNull { (naam, id) -> id.id?.ifEmpty { null }?.let { norm(naam) to it } }.toMap(),
            j["lichaamsgewicht"].lijst.mapNotNull { it.id }.toSet(),
            (j["gelijk"] as? JsonObject).orEmpty().mapValues { (_, ids) -> ids.lijst.mapNotNull { it.id } },
        )

        // Ook een vaste spatie telt als spatie: die sluipt mee uit gekopieerde schema's.
        private val spaties = Regex("""[\s\u00A0]+""")

        /** Een naam om te vergelijken: kleine letters, geen spaties aan de randen, nooit twee spaties na elkaar. */
        fun norm(naam: String?) = naam.orEmpty().trim().lowercase().replace(spaties, " ")
    }
}

/** De oefenlijst met wat erbij hoort. */
class Oefenboek(val lijst: Map<String, Oefening> = emptyMap(), val extra: OefeningExtra = OefeningExtra()) {
    /** De Nederlandse namen gaan voor, de Engelse vullen aan. Bij twee dezelfde namen wint de eerste in de lijst. */
    private val namen: Map<String, Oefening> by lazy {
        buildMap {
            for (veld in listOf(Oefening::naam, Oefening::naamEn)) for (o in lijst.values) OefeningExtra.norm(veld.get(o)).let { if (it.isNotEmpty()) putIfAbsent(it, o) }
        }
    }

    /**
     * De oefening die bij een getypte naam hoort: eerst via de lijst met schrijfwijzen, dan exact op de Nederlandse of
     * Engelse naam. `null`: de app kent ze niet, dan verzint ze niets.
     */
    fun opNaam(naam: String?): Oefening? {
        val getypt = OefeningExtra.norm(naam).ifEmpty { return null }
        return extra.namen[getypt]?.let(lijst::get) ?: namen[getypt]
    }

    /** Bestaat dit id? Zolang de oefenlijst niet geladen is, weet de app dat niet: dan geldt het zoals het er staat. */
    fun kent(id: String) = id in lijst || lijst.isEmpty() && id.isNotEmpty()

    /** Kan je deze oefening met enkel je eigen gewicht doen? */
    fun eigenGewicht(id: String) = id in extra.lichaamsgewicht

    /** De oefeningen die erop lijken, de beste eerst. */
    fun gelijk(id: String): List<Oefening> = extra.gelijk[id].orEmpty().mapNotNull(lijst::get)
}
