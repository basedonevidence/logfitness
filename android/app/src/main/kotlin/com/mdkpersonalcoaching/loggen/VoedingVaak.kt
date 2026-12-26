// "Zelfde als gisteren" en "Vaak bij je lunch" (22/12/2026, nr. 10). Dezelfde regels als op web
// (assets/features/client/eten-vaak-model.js).
//
// De server rekent uit wat de klant vaak eet (adres log/eten-vaak). Antwoordt hij niet, dan staat het laatste antwoord dat
// op het toestel bewaard is er; is dat er ook niet, dan kijkt de app in de dagen die al op het toestel staan (de kopieën
// van de voedingspagina): minder ver terug, wel meteen bruikbaar.
package com.mdkpersonalcoaching.loggen

import java.time.LocalDate
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** `inGram`: las de klant zijn porties in gram toen de server de regels schreef? Leeg: de regels komen van dit toestel. */
class VoedingVaak(val gisteren: Gisteren?, val vaak: List<Rij>, val inGram: Boolean? = null) {
    /** `rijen`: de data van elke rij van die dag, klaar om opnieuw te bewaren. */
    class Gisteren(val datum: String?, val titel: String, val rijen: List<JsonObject>) {
        val items get() = rijen.flatMap { items(it) }
        val kcal get() = kcal(items)
        /** De titel als de app hem zelf schrijft: de naam die de klant aan de maaltijd gaf, anders de producten. */
        val opsomming get() = VoedingNamen.opsommingVan(rijen)
    }

    /**
     * `onder`: "4 sneetjes, 280 kcal", zoals de server het schrijft. Leeg: het scherm rekent het zelf uit. `andere`: iets van
     * een andere maaltijd, omdat de klant bij deze nog weinig logde. Dat staat onder een eigen kop.
     */
    class Rij(val naam: String, val onder: String, val data: JsonObject, val andere: Boolean = false) {
        val items = items(data)
        val kcal = kcal(items)
    }

    /** Eén dag met haar rijen. In een lijst van dagen staat de nieuwste vooraan. */
    class Dag(val datum: String, val rijen: List<JsonElement>)

    val isLeeg get() = gisteren == null && vaak.isEmpty()
    /** Staat hier iets van deze maaltijd zelf, en niet enkel aanvulling van andere maaltijden? */
    val isVanDezeMaaltijd get() = gisteren != null || vaak.any { !it.andere }

    companion object {
        const val HOOGSTENS = 8
        private const val TE_WEINIG = 3

        fun items(data: JsonElement?): List<JsonObject> = data["items"].lijst.filterIsInstance<JsonObject>().filter { !it["name"].tekst.isNullOrBlank() }
        fun kcal(items: List<JsonElement>) = VoedingReken.rond(VoedingReken.som(items).kcal)

        /** Het antwoord van de server, nagekeken. Wat niet klopt valt weg; de rest blijft bruikbaar. `in_gram` zet de app er zelf bij. */
        fun lees(j: JsonElement?): VoedingVaak {
            val g = j["gisteren"]; val rijen = g["rijen"].lijst.filterIsInstance<JsonObject>().filter { items(it).isNotEmpty() }
            return VoedingVaak(
                if (rijen.isEmpty()) null else Gisteren(g["datum"].tekst?.takeIf { d -> runCatching { LocalDate.parse(d) }.isSuccess }, g["titel"].tekst.orEmpty(), rijen),
                j["vaak"].lijst.mapNotNull { een -> (een["data"] as? JsonObject)?.takeIf { items(it).isNotEmpty() }?.let { Rij(een["naam"].tekst.orEmpty(), een["onder"].tekst.orEmpty(), it, een["andere_maaltijd"].waar == true) } }.take(HOOGSTENS),
                j["in_gram"].waar,
            )
        }

        /**
         * Een bestaande registratie klaarmaken om opnieuw te bewaren: zelfde inhoud, op de gekozen dag en bij de gekozen
         * maaltijd. Alleen wat bij de inhoud hoort gaat mee: een foto hoort bij die ene maaltijd van toen, en wie ze logde
         * (de coach, een import) is nu iemand anders. Ze hoeft niet nog eens in Mijn maaltijden.
         */
        fun klaarOmTeBewaren(data: JsonElement?, dag: String, maaltijd: Maaltijd): JsonObject = rij(items(data), dag, maaltijd, data["name"].tekst)

        /** De data van een nieuwe registratie. Zonder `remember: false` bewaart de databank elke maaltijd ook in Mijn maaltijden. */
        fun rij(items: List<JsonObject>, dag: String, maaltijd: Maaltijd, naam: String? = null, bewaarOok: Boolean = false): JsonObject = buildJsonObject {
            put("datum", dag); put("maaltijd", maaltijd.sleutel); put("items", JsonArray(items)); put("photoUrl", JsonNull); put("remember", bewaarOok)
            if (!naam.isNullOrBlank()) put("name", naam)
        }

        // --- uit de dagen op het toestel

        fun gisterenVanToestel(dagen: List<Dag>, datum: String, maaltijd: Maaltijd): Gisteren? =
            dagen.firstOrNull { it.datum == datum }?.rijen.orEmpty().filter { VoedingReken.maaltijd(it) == maaltijd && items(it["data"]).isNotEmpty() }.map { it["data"] as JsonObject }.ifEmpty { null }?.let { Gisteren(datum, "", it) }

        /** Welk product het is: een merkproduct op zijn code, al de rest op zijn naam. */
        private fun sleutel(item: JsonObject): String {
            val code = item["sourceId"].tekst
            return if (item["source"].tekst == "off" && !code.isNullOrEmpty()) "off:$code" else "naam:" + item["name"].tekst.orEmpty().trim().lowercase()
        }

        private class Telling(val sleutel: String, var aantal: Int, val dag: Int, var item: JsonObject)

        /** Het vaakst eerst; bij gelijke stand wat het laatst gegeten is. Met de portie van de laatste keer. */
        private fun geteld(dagen: List<Dag>, welke: (Maaltijd) -> Boolean): List<Telling> {
            val telling = LinkedHashMap<String, Telling>()
            dagen.forEachIndexed { nummer, dag ->
                dag.rijen.filter { welke(VoedingReken.maaltijd(it)) }.flatMap { items(it["data"]) }.forEach { item ->
                    // De eerste dag die we tegenkomen is de nieuwste; binnen die dag telt de laatste rij.
                    val een = telling.getOrPut(sleutel(item)) { Telling(sleutel(item), 0, nummer, item) }
                    een.aantal++; if (een.dag == nummer) een.item = item
                }
            }
            return telling.values.sortedWith(compareByDescending<Telling> { it.aantal }.thenBy { it.dag })
        }

        /** Met minder dan drie producten bij deze maaltijd komen er producten van andere maaltijden bij, zoals op de server. */
        fun vaakVanToestel(dagen: List<Dag>, maaltijd: Maaltijd, hoogstens: Int = HOOGSTENS): List<Rij> {
            val hier = geteld(dagen) { it == maaltijd }; val al = hier.mapTo(HashSet()) { it.sleutel }
            val elders = if (hier.size < TE_WEINIG) geteld(dagen) { it != maaltijd }.filter { it.sleutel !in al } else emptyList()
            fun rij(een: Telling, andere: Boolean) = Rij(een.item["name"].tekst.orEmpty(), "", buildJsonObject { put("maaltijd", maaltijd.sleutel); put("items", JsonArray(listOf(een.item))) }, andere)
            return (hier.map { rij(it, false) } + elders.map { rij(it, true) }).take(hoogstens)
        }

        // --- de portie van vorige keer

        fun zelfde(p: Voedingsmiddel, item: JsonElement): Boolean {
            val bron = item["source"].tekst
            return when {
                p.recept != null -> bron == "kookboek" && item["sourceId"].tekst.orEmpty().startsWith(p.recept.id + ":")
                p.isMerk -> bron == "off" && p.bronId != null && item["sourceId"].tekst == p.bronId
                else -> bron != "off" && bron != "kookboek" && item["name"].tekst == p.naam
            }
        }

        /**
         * Wat de klant de laatste keer van dit product logde, bij om het even welke maaltijd: eerst de dagen op het toestel
         * (nieuwste eerst), dan wat de server als "vaak" gaf. Niets gevonden: niets.
         */
        fun vorigeKeer(p: Voedingsmiddel, dagen: List<Dag>, vaak: List<Rij> = emptyList()): JsonObject? =
            dagen.asSequence().flatMap { it.rijen.asReversed().asSequence() }.flatMap { items(it["data"]).asReversed().asSequence() }.plus(vaak.asSequence().flatMap { it.items.asSequence() }).firstOrNull { zelfde(p, it) }
    }
}
