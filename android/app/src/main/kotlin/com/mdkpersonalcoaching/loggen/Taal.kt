// Taal van de app (22/12/2026), zelfde afspraak als assets/ui/taal.js op web: de Nederlandse zin is de sleutel.
// t("Uitloggen") geeft in het Nederlands letterlijk "Uitloggen" terug. Kiest de klant Engels, dan komt de vertaling uit
// en.json in de app (zelfde woordenboek als web, plus de zinnen die enkel hier staan). Ontbreekt een zin, dan blijft ze
// Nederlands. Plaatshouders als {naam} worden in beide talen ingevuld.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.Locale
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

object Taal {
    private const val SLEUTEL = "mdk2-taal"
    private const val WACHT = "mdk2-taal-wacht"

    /** "nl" of "en". Compose tekent opnieuw als dit verandert. */
    var code by mutableStateOf("nl")
        private set
    private var boek: Map<String, String> = emptyMap()

    val engels get() = code == "en"
    val locale: Locale get() = Locale.forLanguageTag(if (engels) "en-GB" else "nl-BE")

    private fun opslag(context: Context) = context.getSharedPreferences("taal", Context.MODE_PRIVATE)

    fun start(context: Context) = toon(context, bewaard(context) ?: "nl")

    /** De taal die op dit toestel gekozen is, of niets. */
    fun bewaard(context: Context): String? = opslag(context).getString(SLEUTEL, null)

    fun zet(context: Context, nieuw: String) {
        if (nieuw != "nl" && nieuw != "en") return
        opslag(context).edit().putString(SLEUTEL, nieuw).apply()
        toon(context, nieuw)
    }

    /** Een keuze die de klant hier maakte en die nog niet bij zijn account bewaard is (zie TaalKeuze.kt). */
    fun wacht(context: Context): String? = opslag(context).getString(WACHT, null)
    fun zetWacht(context: Context, code: String?) = opslag(context).edit().putString(WACHT, code).apply()

    /** De klant tikte op NL of EN. */
    fun kies(context: Context, code: String) { zetWacht(context, code); zet(context, code) }

    /** Na het uitloggen: terug naar het Nederlands, zoals op web. De taal van de klant staat bij zijn account. */
    fun wis(context: Context) { opslag(context).edit().clear().apply(); toon(context, "nl") }

    private fun toon(context: Context, nieuw: String) {
        boek = if (nieuw != "en") emptyMap() else runCatching {
            context.assets.open("en.json").bufferedReader().use { Json.parseToJsonElement(it.readText()).jsonObject.mapValues { (_, v) -> v.jsonPrimitive.content } }
        }.getOrDefault(emptyMap())
        code = if (nieuw == "en") "en" else "nl"
    }

    fun zoek(nl: String): String = if (code == "nl") nl else boek[nl] ?: nl
}

/** De zin in de gekozen taal: t("Nog {n} dagen", "n" to 3). */
fun t(nl: String, vararg waarden: Pair<String, Any?>): String =
    waarden.fold(Taal.zoek(nl)) { tekst, (naam, waarde) -> tekst.replace("{$naam}", waarde.toString()) }

/** Enkelvoud of meervoud naargelang n; {n} is het aantal: meervoud(3, "{n} set", "{n} sets"). */
fun meervoud(n: Int, een: String, meer: String, vararg waarden: Pair<String, Any?>): String =
    t(if (n == 1) een else meer, "n" to n, *waarden)
