// Eén plek voor alle verzoeken van de app.
//   - Api: de serverroutes van Loggen 2 (/api/v2/...). Schrijven en rekenen gebeurt daar.
//   - Rest: rechtstreeks lezen uit de databank met de aanmelding van de gebruiker, zoals de web-app doet.
//     De toegangsregels in de databank beslissen wat hij ziet.
// Beide proberen één keer opnieuw met een vernieuwd token wanneer de server 401 antwoordt.
// Het adres en de publieke sleutel van de databank staan niet in de app: ze komen uit /runtime-config.json.
package com.mdkpersonalcoaching.loggen

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** Een fout met een tekst die de klant mag lezen. `status` is leeg als er geen antwoord kwam. */
class AppFout(val tekst: String, val status: Int? = null, val code: String? = null) : Exception(tekst)

private val GEEN_VERBINDING get() = t("Geen verbinding. Kijk je internet na en probeer opnieuw.")
private val SERVER_WEG get() = t("De app kan de server niet bereiken. Probeer opnieuw.")
private val JSON_TYPE = "application/json".toMediaType()

class Antwoord(val status: Int, val tekst: String) {
    val goed get() = status in 200..299
}

class Config(val supabaseUrl: String, val sleutel: String)

class Http(basisAdres: String) {
    val basis: HttpUrl = basisAdres.toHttpUrl()
    val isLokaal get() = basis.host in setOf("10.0.2.2", "127.0.0.1", "localhost")

    private val client = OkHttpClient.Builder().callTimeout(25, TimeUnit.SECONDS).build()
    private val slot = Mutex()
    private var config: Config? = null

    /** `wacht`: hoeveel seconden een antwoord mag duren; een antwoord van de AI duurt langer dan een gewone vraag. */
    suspend fun doe(vraag: Request, wacht: Long = 25): Antwoord = try {
        (if (wacht == 25L) client else client.newBuilder().callTimeout(wacht, TimeUnit.SECONDS).readTimeout(wacht, TimeUnit.SECONDS).build()).newCall(vraag).wacht { Antwoord(it.code, it.body.string()) }
    } catch (_: IOException) {
        throw AppFout(GEEN_VERBINDING)
    }

    /** De ruwe inhoud van een bestand, of niets als het er niet is. */
    suspend fun bytes(vraag: Request): ByteArray? = try {
        client.newCall(vraag).wacht { if (it.code == 200) it.body.bytes() else null }
    } catch (_: IOException) {
        throw AppFout(GEEN_VERBINDING)
    }

    suspend fun config(): Config = slot.withLock {
        config ?: run {
            val antwoord = doe(Request.Builder().url(basis.newBuilder().addPathSegment("runtime-config.json").build()).build())
            val data = if (antwoord.status == 200) leesJson(antwoord.tekst) else null
            val url = data["supabaseUrl"].tekst
            val sleutel = data["supabasePublishableKey"].tekst
            if (url?.toHttpUrlOrNull() == null || sleutel.isNullOrEmpty()) throw AppFout(SERVER_WEG)
            Config(url.trimEnd('/'), sleutel).also { config = it }
        }
    }
}

private suspend fun <T> Call.wacht(lees: (Response) -> T): T = suspendCancellableCoroutine { verder ->
    verder.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) { if (verder.isActive) verder.resumeWithException(e) }
        override fun onResponse(call: Call, response: Response) {
            val uit = runCatching { response.use(lees) }
            if (verder.isActive) uit.fold({ verder.resume(it) }, { verder.resumeWithException(it) })
        }
    })
}

fun Request.Builder.json(methode: String, body: JsonElement?) = method(methode, body?.toString()?.toRequestBody(JSON_TYPE))

private suspend fun <T> Sessie.metToken(werk: suspend (String) -> T): T {
    val token = geldigToken()
    return try {
        werk(token)
    } catch (fout: AppFout) {
        if (fout.status != 401) throw fout
        werk(vernieuw(token))
    }
}

class Api(private val sessie: Sessie) {
    suspend fun get(pad: String, vraag: Map<String, String> = emptyMap()): JsonElement =
        stuur(pad, if (Taal.engels && KAARTEN.any(pad::startsWith) && "taal" !in vraag) vraag + ("taal" to "en") else vraag, null)
    suspend fun post(pad: String, body: JsonElement, wacht: Long = 25): JsonElement = stuur(pad, emptyMap(), metTaal(pad, body), wacht)

    /** Wie Engels koos, krijgt ook van de server en van de AI Engels: het verzoek zegt het erbij, zoals `aiVerzoek` op web. */
    private fun metTaal(pad: String, body: JsonElement): JsonElement =
        if (!Taal.engels || body !is JsonObject || "taal" in body || !(pad.startsWith("ai/") || pad == "vraag/chat" || pad == "log/dagboek")) body
        else JsonObject(body + ("taal" to JsonPrimitive("en")))

    /** De kaarten waarvan de server de zinnen schrijft. */
    private companion object { val KAARTEN = listOf("log/dagboek-kaart", "log/progressie", "log/opening", "log/eten-vaak") }

    private suspend fun stuur(pad: String, vraag: Map<String, String>, body: JsonElement?, wacht: Long = 25): JsonElement = sessie.metToken { token ->
        val adres = sessie.http.basis.newBuilder().addPathSegments("api/v2/$pad")
        vraag.toSortedMap().forEach { (k, v) -> adres.addQueryParameter(k, v) }
        val antwoord = sessie.http.doe(
            Request.Builder().url(adres.build()).header("Authorization", "Bearer $token").header("Cache-Control", "no-store")
                .json(if (body == null) "GET" else "POST", body).build(), wacht
        )
        val mislukt = if (body == null) t("Gegevens ophalen is mislukt. Probeer opnieuw.") else t("Opslaan is mislukt. Probeer opnieuw.")
        val uit = leesJson(antwoord.tekst)
        if (antwoord.status != 200) throw AppFout(uit["error"]["message"].tekst ?: mislukt, antwoord.status, uit["error"]["code"].tekst)
        if (uit["ok"].waar != true) throw AppFout(mislukt, 502)
        uit["data"] ?: throw AppFout(mislukt, 502)
    }
}

class Rest(private val sessie: Sessie) {
    /** Rijen lezen. `vraag` zijn de filters van PostgREST, bv. "user_id" to "eq.<id>". */
    suspend fun lees(tabel: String, vraag: Map<String, String>): List<JsonElement> =
        stuur("rest/v1/$tabel", vraag, "GET", null, t("Gegevens ophalen is mislukt. Probeer opnieuw.")).lijst

    /** Een functie van de databank (rpc), bv. save_personal_meal. Geeft het antwoord terug. */
    suspend fun roep(functie: String, body: JsonElement): JsonElement? = stuur("rest/v1/rpc/$functie", emptyMap(), "POST", body, t("Opslaan is mislukt. Probeer opnieuw."))

    /** Eén rij toevoegen; geeft de bewaarde rij terug. */
    suspend fun voegToe(tabel: String, rij: JsonElement): JsonElement = eerste(stuur("rest/v1/$tabel", emptyMap(), "POST", rij, OPSLAAN, TERUG))

    /** De rij aanpassen die aan de filters voldoet; geeft de bewaarde rij terug. */
    suspend fun pasAan(tabel: String, vraag: Map<String, String>, velden: JsonElement): JsonElement = eerste(stuur("rest/v1/$tabel", vraag, "PATCH", velden, OPSLAAN, TERUG))

    private fun eerste(uit: JsonElement?) = uit.lijst.firstOrNull() ?: throw AppFout(t("Opslaan werd niet bevestigd. Probeer opnieuw."), 502)
    private companion object { val OPSLAAN get() = t("Opslaan is mislukt. Probeer opnieuw."); const val TERUG = "return=representation" }

    /** De aanmelding van de klant zelf, met zijn voorkeuren (user_metadata), en zo'n voorkeur bewaren. */
    suspend fun gebruiker(): JsonElement? = stuur("auth/v1/user", emptyMap(), "GET", null, t("Gegevens ophalen is mislukt. Probeer opnieuw."))
    suspend fun zetVoorkeur(naam: String, waarde: String): JsonElement? = zetVoorkeur(naam, JsonPrimitive(waarde))
    suspend fun zetVoorkeur(naam: String, waarde: JsonElement): JsonElement? =
        stuur("auth/v1/user", emptyMap(), "PUT", buildJsonObject { put("data", buildJsonObject { put(naam, waarde) }) }, OPSLAAN)

    /** Rijen verwijderen die aan de filters voldoen. Geeft het aantal verwijderde rijen. */
    suspend fun verwijder(tabel: String, vraag: Map<String, String>): Int =
        stuur("rest/v1/$tabel", vraag, "DELETE", null, t("Verwijderen is niet bevestigd. Probeer opnieuw."), "return=representation").lijst.size

    private suspend fun stuur(pad: String, vraag: Map<String, String>, methode: String, body: JsonElement?, mislukt: String, voorkeur: String? = null): JsonElement? = sessie.metToken { token ->
        val config = sessie.http.config()
        val adres = "${config.supabaseUrl}/$pad".toHttpUrl().newBuilder()
        vraag.toSortedMap().forEach { (k, v) -> adres.addQueryParameter(k, v) }
        val antwoord = sessie.http.doe(
            Request.Builder().url(adres.build()).header("apikey", config.sleutel).header("Authorization", "Bearer $token")
                .apply { voorkeur?.let { header("Prefer", it) } }.json(methode, body).build()
        )
        when {
            antwoord.status == 401 -> throw AppFout(t("Log opnieuw in."), 401)
            antwoord.status == 403 -> throw AppFout(t("Je hebt geen toegang tot deze actie."), 403, leesJson(antwoord.tekst)["message"].tekst)
            !antwoord.goed -> throw AppFout(mislukt, antwoord.status, leesJson(antwoord.tekst)["message"].tekst)
        }
        leesJson(antwoord.tekst)
    }
}

/** Een log bewaren (training, dagboek, voeding, meting). Geeft de bewaarde rij terug. */
suspend fun Api.bewaar(tabel: String, rij: JsonElement): JsonElement = post("log/save", buildJsonObject { put("table", tabel); put("row", rij) })
