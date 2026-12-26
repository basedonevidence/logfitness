// Aanmelden, net als in de web-app en de iPhone-app: een code per mail of een wachtwoord, via Supabase.
// De app maakt nooit zelf een account aan.
package com.mdkpersonalcoaching.loggen

import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request

data class Tokens(
    val access: String, val refresh: String, val verlooptOp: Long, val userId: String, val email: String,
    /** Aangemeld met een tijdelijk wachtwoord van de beheerder: eerst een eigen wachtwoord kiezen. */
    val tijdelijk: Boolean = false,
) {
    fun alsJson() = buildJsonObject {
        put("access", access); put("refresh", refresh); put("verlooptOp", verlooptOp); put("userId", userId); put("email", email); put("tijdelijk", tijdelijk)
    }.toString()

    companion object {
        fun lees(tekst: String?): Tokens? {
            val j = tekst?.let(::leesJson)
            return Tokens(
                j["access"].tekst ?: return null, j["refresh"].tekst ?: return null, j["verlooptOp"].getal?.toLong() ?: return null,
                j["userId"].tekst ?: return null, j["email"].tekst ?: return null, j["tijdelijk"].waar == true,
            )
        }
    }
}

enum class Stand { LADEN, UIT, KIES_WACHTWOORD, AAN }

/** Kleine dingen die geen geheim zijn, per gebruiker (de voornaam). */
interface Geheugen {
    fun lees(sleutel: String): String?
    fun schrijf(sleutel: String, waarde: String)
    fun wis(sleutel: String)
    fun sleutels(): Set<String>
    fun wisAlles()
}

class Sessie(val http: Http, private val opslag: Opslag, private val geheugen: Geheugen, private val nu: () -> Long = System::currentTimeMillis) {
    private val _stand = MutableStateFlow(Stand.LADEN)
    val stand: StateFlow<Stand> = _stand.asStateFlow()
    private val _voornaam = MutableStateFlow("")
    val voornaam: StateFlow<String> = _voornaam.asStateFlow()

    @Volatile var tokens: Tokens? = null
        private set
    private val vernieuwSlot = Mutex()
    private val gestart = AtomicBoolean(false)
    private val gelezen = CompletableDeferred<Unit>()

    /**
     * De aanmelding van het toestel lezen. Meer dan eens (het scherm, de taak die de wachtrij verstuurt): de tweede
     * wacht tot de aanmelding gelezen is.
     */
    suspend fun start() {
        if (!gestart.compareAndSet(false, true)) { gelezen.await(); return }
        val gelezen = try { withContext(Dispatchers.IO) { Tokens.lees(opslag.lees()) }.also { tokens = it } } finally { this.gelezen.complete(Unit) }
        if (gelezen == null) { _stand.value = Stand.UIT; return }
        // De voornaam van de vorige keer, zodat het beginscherm ze ook zonder verbinding toont.
        _voornaam.value = geheugen.lees("voornaam-${gelezen.userId}").orEmpty()
        try {
            geldigToken()
            toonAan()
            laadProfiel()
        } catch (fout: AppFout) {
            // Alleen een geweigerde aanmelding meldt af (dat deed vernieuw al). Zonder verbinding blijft de sessie staan.
            if (fout.status != 401) toonAan()
        }
    }

    // --- aanmelden

    suspend fun vraagCode(email: String) {
        val adres = adres(email)
        try {
            auth("otp", buildJsonObject { put("email", adres); put("create_user", false) })
        } catch (fout: AppFout) {
            when {
                fout.status == null -> throw fout
                // Eén code per minuut per adres: de vorige is dan net verstuurd. Dat antwoord komt enkel voor een adres
                // dat bekend is, dus het scherm gaat door naar de code, zonder melding, zoals bij elk ander adres.
                fout.code == ONDERWEG -> Unit
                fout.status == 429 -> throw AppFout(t("Te veel pogingen. Wacht even en probeer opnieuw."))
                fout.status >= 500 -> throw AppFout(t("De mailservice kan je code nu niet versturen. Probeer later opnieuw."))
                // Of een adres bij ons bekend is, blijft privé: het scherm gaat gewoon door naar de code.
            }
        }
    }

    suspend fun bevestigCode(email: String, code: String) {
        val adres = adres(email)
        val cijfers = code.filter(Char::isDigit)
        if (cijfers.length !in 6..8) throw AppFout(t("Vul de code uit je mail in (6 tot 8 cijfers)."))
        try {
            neem(auth("verify", buildJsonObject { put("type", "email"); put("email", adres); put("token", cijfers) }), adres)
        } catch (fout: AppFout) {
            throw if (fout.status == null) fout else AppFout(t("Code onjuist of verlopen. Vraag zo nodig een nieuwe code aan."))
        }
    }

    suspend fun meldAan(email: String, wachtwoord: String) {
        val adres = adres(email)
        if (wachtwoord.isEmpty()) throw AppFout(t("Vul je wachtwoord in."))
        try {
            neem(auth("token?grant_type=password", buildJsonObject { put("email", adres); put("password", wachtwoord) }), adres)
        } catch (fout: AppFout) {
            throw when (fout.status) {
                null -> fout
                429 -> AppFout(t("Te veel pogingen. Wacht even en probeer opnieuw."))
                else -> AppFout(t("E-mailadres of wachtwoord klopt niet."))
            }
        }
    }

    /** Na een tijdelijk wachtwoord. Zelfde regels en meldingen als de web-app (auth-core.js). */
    suspend fun kiesWachtwoord(nieuw: String, herhaal: String) {
        if (nieuw.length < 8) throw AppFout(t("Kies een wachtwoord van minstens 8 tekens."))
        if (nieuw.length > WACHTWOORD_MAX) throw AppFout(t("Kies een wachtwoord van hoogstens 72 tekens."))
        if (nieuw != herhaal) throw AppFout(t("De twee wachtwoorden zijn niet gelijk."))
        val config = http.config()
        val antwoord = http.doe(
            Request.Builder().url("${config.supabaseUrl}/auth/v1/user").header("apikey", config.sleutel).header("Authorization", "Bearer ${geldigToken()}")
                .json("PUT", buildJsonObject { put("password", nieuw); putJsonObject("data") { put("wachtwoord_tijdelijk", false); put("wachtwoord_gekozen", true) } }).build()
        )
        val uit = leesJson(antwoord.tekst)
        if (!antwoord.goed || uit["id"].tekst == null) throw AppFout(
            when (uit["error_code"].tekst ?: uit["code"].tekst) {
                "same_password" -> t("Kies een ander wachtwoord dan je huidige.")
                "weak_password" -> t("Dit wachtwoord is te zwak. Kies een langer wachtwoord.")
                "reauthentication_needed" -> t("Log eerst opnieuw in en probeer het dan nog eens.")
                else -> t("Je wachtwoord kon niet worden bewaard. Probeer opnieuw.")
            }
        )
        tokens?.let { bewaar(it.copy(tijdelijk = false)) }
        toonAan()
    }

    suspend fun meldAf() = withContext(NonCancellable) {
        val weg = tokens
        // Eerst het toestel leegmaken: ook zonder verbinding is de klant meteen afgemeld.
        wis()
        geheugen.wisAlles()
        if (weg != null) runCatching {
            val config = http.config()
            http.doe(
                Request.Builder().url("${config.supabaseUrl}/auth/v1/logout?scope=local").header("apikey", config.sleutel)
                    .header("Authorization", "Bearer ${weg.access}").json("POST", buildJsonObject { }).build()
            )
        }
        Unit
    }

    // --- token

    /** Een token dat nog minstens een minuut geldt; anders eerst vernieuwen. */
    suspend fun geldigToken(): String {
        val huidig = tokens ?: throw AppFout(t("Log opnieuw in."), 401)
        return if (huidig.verlooptOp - nu() > 60_000) huidig.access else vernieuw(huidig.access)
    }

    /**
     * Vernieuwen. Wie tegelijk komt, wacht en krijgt het nieuwe token mee: een vernieuwtoken werkt maar één keer.
     * Niet af te breken: verdwijnt het scherm onderweg, dan moet het nieuwe token toch bewaard worden.
     */
    suspend fun vernieuw(oud: String): String = withContext(NonCancellable) {
        vernieuwSlot.withLock {
            val huidig = tokens ?: throw AppFout(t("Log opnieuw in."), 401)
            if (huidig.access != oud) return@withLock huidig.access
            val data = try {
                auth("token?grant_type=refresh_token", buildJsonObject { put("refresh_token", huidig.refresh) })
            } catch (fout: AppFout) {
                if (fout.status == null || fout.status !in 400..403) throw fout
                if (tokens === huidig) wis()
                throw AppFout(t("Log opnieuw in."), 401)
            }
            // Intussen afgemeld: dan komt deze aanmelding niet terug.
            if (tokens !== huidig) throw AppFout(t("Log opnieuw in."), 401)
            leesTokens(data, huidig.email).also { bewaar(it) }.access
        }
    }

    // --- intern

    private fun toonAan() { _stand.value = if (tokens?.tijdelijk == true) Stand.KIES_WACHTWOORD else Stand.AAN }

    /** Niet af te breken: zodra de stand wijzigt, verdwijnt het inlogscherm dat dit oproept, en de voornaam moet nog komen. */
    private suspend fun neem(data: JsonElement?, email: String) = withContext(NonCancellable) {
        bewaar(leesTokens(data, email))
        toonAan()
        laadProfiel()
    }

    private suspend fun laadProfiel() {
        val wie = tokens?.userId ?: return
        val rij = try {
            Rest(this).lees("profiles", mapOf("id" to "eq.$wie", "select" to "voornaam")).firstOrNull()
        } catch (_: AppFout) { return }
        if (tokens?.userId != wie) return
        val naam = rij["voornaam"].tekst.orEmpty().trim().substringBefore(' ')
        _voornaam.value = naam
        geheugen.schrijf("voornaam-$wie", naam)
    }

    private suspend fun bewaar(nieuw: Tokens) {
        tokens = nieuw
        withContext(Dispatchers.IO) { opslag.schrijf(nieuw.alsJson()) }
    }

    private suspend fun wis() {
        tokens = null
        _voornaam.value = ""
        withContext(Dispatchers.IO) { opslag.wis() }
        _stand.value = Stand.UIT
    }

    private fun leesTokens(a: JsonElement?, email: String): Tokens {
        val mislukt = AppFout(t("Aanmelden is mislukt. Probeer opnieuw."), 502)
        val gebruiker = a["user"]
        return Tokens(
            a["access_token"].tekst ?: throw mislukt, a["refresh_token"].tekst ?: throw mislukt,
            nu() + ((a["expires_in"].getal ?: throw mislukt) * 1000).toLong(), gebruiker["id"].tekst ?: throw mislukt,
            gebruiker["email"].tekst ?: email, gebruiker["user_metadata"]["wachtwoord_tijdelijk"].waar == true,
        )
    }

    private suspend fun auth(pad: String, body: JsonElement): JsonElement? {
        val config = http.config()
        val antwoord = http.doe(
            Request.Builder().url("${config.supabaseUrl}/auth/v1/$pad".toHttpUrl()).header("apikey", config.sleutel).json("POST", body).build()
        )
        if (!antwoord.goed) throw AppFout(t("Aanmelden is mislukt. Probeer opnieuw."), antwoord.status, ONDERWEG.takeIf { codeOnderweg(leesJson(antwoord.tekst)) })
        return leesJson(antwoord.tekst)
    }

    companion object {
        const val WACHTWOORD_MAX = 72
        private const val ONDERWEG = "CODE_ONDERWEG"
        private val NA_SECONDEN = Regex("""after \d+ seconds?""")

        /**
         * Het antwoord van de aanmeldserver als er voor dit adres net een code vertrok ("... after 43 seconds"): dezelfde
         * regel als `onderweg` in assets/services/auth-core.js. Een algemene limiet ("te veel pogingen") hoort er niet bij.
         * Naargelang de versie van de server heten de velden anders.
         */
        private fun codeOnderweg(uit: JsonElement?) = (uit["error_code"].tekst ?: uit["code"].tekst) == "over_email_send_rate_limit" &&
            NA_SECONDEN.containsMatchIn((uit["msg"].tekst ?: uit["message"].tekst).orEmpty().lowercase())

        private val ADRES = Regex("""^[^@\s]+@[^@\s]+\.[^@\s]+$""")
        fun isAdres(invoer: String) = invoer.trim().let { it.length <= 254 && ADRES.matches(it) }
        private fun adres(invoer: String): String =
            invoer.trim().lowercase().takeIf(::isAdres) ?: throw AppFout(t("Vul een geldig e-mailadres in."))
    }
}
