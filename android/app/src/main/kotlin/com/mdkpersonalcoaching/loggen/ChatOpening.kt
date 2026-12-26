// Het bericht waarmee Jouw MDK'tje het gesprek begint (werklijst van 22/12/2026, nr. 7): je naam, één feit van vandaag
// en één vraag. De server maakt de zinnen (GET /api/v2/log/opening), de belangrijkste eerst en als laatste altijd een
// van de soort "later". Het toestel onthoudt per klant welke soort vandaag al getoond is, zodat je niet twee keer
// hetzelfde leest. Hier gaat niets naar een AI-dienst: het zijn vaste zinnen met een cijfer uit je logboek.
package com.mdkpersonalcoaching.loggen

import java.time.LocalTime
import java.time.ZoneId
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

data class ChatOpening(val soort: String, val tekst: String) {
    companion object {
        /** Hoogstens zoveel tekens gaan mee met de eerste vraag, zodat het MDK'tje een antwoord als "ja" begrijpt. */
        const val MAX_TEKENS = 300
        private const val LATER = "later"

        /** De zinnen voor nu. Leeg zonder verbinding of als de server ze niet kent: dan begint de chat zoals voorheen. */
        suspend fun haal(sessie: Sessie): List<ChatOpening> = try {
            val uur = LocalTime.now(ZoneId.of("Europe/Brussels")).hour
            Api(sessie).get("log/opening", mapOf("vandaag" to Opmaak.vandaag(), "uur" to "$uur", "taal" to Taal.code))["openingen"].lijst.mapNotNull { rij ->
                val soort = rij["soort"].tekst?.ifEmpty { null }; val tekst = ChatRegels.schoon(rij["tekst"].tekst.orEmpty())
                if (soort == null || tekst.isEmpty()) null else ChatOpening(soort, tekst)
            }
        } catch (_: AppFout) { emptyList() }

        /** De eerste waarvan de soort vandaag nog niet getoond is, anders "later". */
        fun kies(lijst: List<ChatOpening>, getoond: Set<String>): ChatOpening? =
            lijst.firstOrNull { it.soort !in getoond } ?: lijst.lastOrNull { it.soort == LATER } ?: lijst.lastOrNull()

        // Wat vandaag al getoond is, op dit toestel en per klant.
        private fun sleutel(wie: String) = "mdktje-opening-$wie"

        fun getoond(geheugen: Geheugen, wie: String, dag: String = Opmaak.vandaag()): Set<String> {
            val staat = geheugen.lees(sleutel(wie))?.let(::leesJson)
            return if (staat["dag"].tekst == dag) staat["soorten"].lijst.mapNotNull { it.tekst }.toSet() else emptySet()
        }

        fun onthoud(geheugen: Geheugen, wie: String, soort: String, dag: String = Opmaak.vandaag()) {
            val nu = getoond(geheugen, wie, dag) + soort
            geheugen.schrijf(sleutel(wie), buildJsonObject { put("dag", dag); putJsonArray("soorten") { nu.sorted().forEach { add(JsonPrimitive(it)) } } }.toString())
        }
    }
}
