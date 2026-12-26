// De toestemmingen van de klant, zoals in de web-app (consent-model.js) en Toestemming in MeerToestemming.swift. Elke
// keuze is een nieuwe regel in `consents`; een regel wordt nooit overschreven en de recentste telt. De teksten hieronder
// zijn letterlijk die van de web-app: ze worden mee bewaard als bewijs van wat de klant las. Standaard staat alles uit.
package com.mdkpersonalcoaching.loggen

import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

object Toestemming {
    /** Waar de klant koos: de web-app schrijft 'app-meer' of 'app-account', de iPhone-app 'ios-app'. */
    private const val BRON = "android-app"
    private const val CONTEXT = "MDK Loggen · Android-app"

    // --- de AI-functies (de schakelaars achter "Wat het MDK'tje mag zien", en de vraag in de chat)

    private const val VERSIE = "2026-11-26-anthropic"
    const val MAALTIJD = "ai_maaltijd"; const val VRAAG = "ai_vraag"; const val BEWAREN = "mdktje_bewaren"
    val onderwerpen = linkedMapOf(
        MAALTIJD to "AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)",
        VRAAG to "MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)",
        BEWAREN to "MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam",
    )
    /**
     * De volledige uitleg bij de AI-functies, letterlijk die van de web-app (VENSTER_TEKST in ai-keuze-eens.js). Ze staat
     * achter "Lees meer" bij de vraag om toestemming en wordt mee bewaard als bewijs.
     */
    const val VOLLEDIG = "Met AI bekijkt de app je foto’s en schermafbeeldingen (maaltijden, training en gezondheidsgegevens zoals gewicht, stappen en slaap) en beantwoordt Jouw MDK’tje je vragen op basis van je logboek. Met Kompas krijg je er ook AI-advies en een schemavoorstel mee. Dat gebeurt via Claude van Anthropic (VS), zonder je naam of e-mailadres. Je kunt dit altijd wijzigen bij Meer."

    /**
     * De korte vragen (nr. 13 van de werklijst) gaan pas live als Maxime ze nagelezen heeft. Tot dan staat de volledige
     * uitleg er meteen. Zelfde schakelaar op web (KORTE_VRAAG in ai-keuze-eens.js) en iPhone (MeerToestemming.swift).
     */
    val korteVraag = false
    val MAALTIJD_UIT get() = t("AI-herkenning staat uit. Zet ze aan bij Meer, Wat het MDK’tje mag zien.")

    private fun jaNee(rij: JsonElement, key: String) = rij["data"][key].tekst?.takeIf { it == "ja" || it == "nee" }

    /** De stand per onderwerp. Een keuze van voor de overstap naar Anthropic telt niet voor wat daar nu naartoe gaat. */
    fun stand(rijen: List<JsonElement>): Map<String, Boolean> {
        val lijst = rijen.sortedByDescending { it["created_at"].tekst.orEmpty() }
        return onderwerpen.keys.associateWith { key ->
            lijst.firstOrNull { r -> jaNee(r, key) != null && (key == BEWAREN || r["data"]["versie"].tekst.orEmpty() >= VERSIE) }?.let { jaNee(it, key) } == "ja"
        }
    }

    /** De regel die een keuze voor een AI-functie vastlegt. `venster`: de uitleg die er op dat moment bij stond. */
    fun keuze(key: String, aan: Boolean, venster: String? = null): JsonObject = buildJsonObject {
        put("type", "ai-toestemming"); put(key, if (aan) "ja" else "nee"); put("versie", VERSIE); put("ronde", 2); put("bron", BRON); put("standaard", "uit")
        put("client_event_id", UUID.randomUUID().toString()); put("context", CONTEXT); putJsonObject("scope_text") { put(key, onderwerpen.getValue(key)) }
        venster?.let { put("venster_tekst", it) }
    }

    // --- de twee toestemmingen op "Account en gegevens"

    private const val ACCOUNT_VERSIE = "2026-09-09-v2-draft"
    private const val ACCOUNT_BRONVERSIE = "2026-06-10-draft"

    class Onderwerp(val key: String, val titel: String, val tekst: String)
    val account = listOf(
        Onderwerp("consent_1", "Gegevens voor je coaching", "Mijn coach mag mijn voedings-, trainings-, gewichts-, slaap- en welzijnsgegevens, waaronder gezondheidsgegevens, gebruiken voor mijn coaching. Hieronder valt computerondersteuning met AI voor samenvattingen en aandachtspunten. Mijn coach bepaalt de opvolging."),
        Onderwerp("consent_2_export", "Gegevens voor systeemverbetering", "MDK Coaching BV mag een gepseudonimiseerde kopie van mijn logs gebruiken voor verbetering van het coachingsysteem en algemene statistieken. Deze kopie bevat geen naam, e-mailadres, telefoonnummer, foto’s of vrije tekst. Alleen mijn coach kan de code aan mij koppelen. Deze keuze staat los van mijn coaching."),
    )

    /** `waarde` is "ja", "nee" of leeg; `rij` is de regel waarin dat staat. */
    class Keuze(val waarde: String?, val label: String, val rij: JsonElement?)

    /** De stand per onderwerp, uit de regels met de recentste eerst (zoals `consentState`). */
    fun accountStand(rijen: List<JsonElement>): Map<String, Keuze> = account.associate { o ->
        val plek = rijen.indexOfFirst { jaNee(it, o.key) != null }
        o.key to if (plek < 0) Keuze(null, t("Nog geen keuze gemaakt"), null) else {
            val rij = rijen[plek]; val waarde = jaNee(rij, o.key)
            val ingetrokken = waarde == "nee" && (isIngetrokken(rij, o.key) || rijen.drop(plek + 1).any { jaNee(it, o.key) == "ja" })
            Keuze(waarde, if (waarde == "ja") t("Toegestaan") else if (ingetrokken) t("Ingetrokken") else t("Niet toegestaan"), rij)
        }
    }

    fun isIngetrokken(rij: JsonElement, key: String) = rij["data"]["withdrawn_scopes"].lijst.any { it.tekst == key }

    /** De regel die de twee keuzes vastlegt (zoals `consentEvent`). */
    fun accountKeuze(keuzes: Map<String, String>, stand: Map<String, Keuze>, id: String): JsonObject {
        if (account.any { keuzes[it.key] != "ja" && keuzes[it.key] != "nee" }) throw AppFout(t("Kies voor beide onderwerpen of je toestemming geeft."))
        return buildJsonObject {
            put("type", "consent"); put("versie", ACCOUNT_VERSIE); put("source_versie", ACCOUNT_BRONVERSIE); put("bron", BRON); put("client_event_id", id); put("context", CONTEXT)
            account.forEach { put(it.key, keuzes.getValue(it.key)) }
            put("withdrawn_scopes", JsonArray(account.filter { stand[it.key]?.waarde == "ja" && keuzes[it.key] == "nee" }.map { JsonPrimitive(it.key) }))
            putJsonObject("scope_text") { account.forEach { put(it.key, it.tekst) } }
        }
    }

    // --- lezen en schrijven

    /** Alle regels van de klant, de recentste eerst. */
    suspend fun rijen(sessie: Sessie): List<JsonElement> {
        val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
        val alles = mutableListOf<JsonElement>()
        while (true) {
            val deel = Rest(sessie).lees("consents", mapOf("user_id" to "eq.$wie", "select" to "*", "order" to "created_at.desc,id.desc", "limit" to "$PAGINA", "offset" to "${alles.size}"))
            alles += deel
            if (deel.size < PAGINA) return alles
        }
    }
    private const val PAGINA = 500

    /** De stand van de AI-functies. */
    suspend fun lees(sessie: Sessie): Map<String, Boolean> = stand(rijen(sessie))

    suspend fun bewaar(sessie: Sessie, key: String, aan: Boolean, venster: String? = null): JsonElement = bewaar(sessie, keuze(key, aan, venster))

    /** Een keuze als nieuwe regel bewaren. Geeft de bewaarde regel terug. */
    suspend fun bewaar(sessie: Sessie, data: JsonObject): JsonElement {
        val wie = sessie.tokens?.userId ?: throw AppFout(t("Log opnieuw in."), 401)
        return Rest(sessie).voegToe("consents", buildJsonObject { put("user_id", wie); put("data", data) })
    }

    /** "11 december 2026, 09:42". Altijd met het jaar: het is een bewijs. */
    fun stempel(iso: String?): String {
        val op = iso?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.recoverCatching { _ -> Instant.parse(iso) }.getOrNull() } ?: return t("Datum onbekend")
        return op.atZone(ZoneId.of("Europe/Brussels")).format(DateTimeFormatter.ofPattern("d MMMM yyyy, HH:mm", Taal.locale))
    }
}
