// Rijen blijven zoals de web-app ze schreef: velden die de app niet kent, gaan niet verloren.
package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

fun leesJson(tekst: String): JsonElement? = runCatching { Json.parseToJsonElement(tekst) }.getOrNull()

operator fun JsonElement?.get(sleutel: String): JsonElement? = (this as? JsonObject)?.get(sleutel)?.takeUnless { it is JsonNull }

val JsonElement?.lijst: List<JsonElement> get() = (this as? JsonArray) ?: emptyList()
val JsonElement?.tekst: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
val JsonElement?.waar: Boolean? get() = (this as? JsonPrimitive)?.takeUnless { it.isString }?.booleanOrNull

/** Een getal, ook als het als tekst bewaard is ("76,5"): het dagboek van de web-app bewaart wat in het veld stond. */
val JsonElement?.getal: Double?
    get() = (this as? JsonPrimitive)?.content?.trim()?.replace(',', '.')?.toDoubleOrNull()?.takeIf { it.isFinite() }

/** Een id van een rij: een getal in de databank, soms als tekst. */
val JsonElement?.id: String? get() = (this as? JsonPrimitive)?.takeUnless { it is JsonNull }?.content

/** Hele getallen als geheel getal schrijven: de server eist dat voor herhalingen en setnummers. */
fun getalJson(n: Double): JsonPrimitive = if (n == Math.rint(n) && Math.abs(n) < 1e15) JsonPrimitive(n.toLong()) else JsonPrimitive(n)

/** Dezelfde inhoud geeft dezelfde tekst, hoe de velden ook staan en of 60 nu als 60 of 60.0 binnenkomt. */
fun vingerafdruk(j: JsonElement): String = when (j) {
    is JsonObject -> j.toSortedMap().filterValues { it !is JsonNull }.entries.joinToString(",", "{", "}") { "${it.key}:${vingerafdruk(it.value)}" }
    is JsonArray -> j.joinToString(",", "[", "]") { vingerafdruk(it) }
    is JsonPrimitive -> if (j.isString) j.toString() else j.getal?.let { getalJson(it).content } ?: j.content
}
