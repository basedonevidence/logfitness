// Loggen zonder verbinding, zoals de web-app (assets/services/outbox.js, assets/features/client/wachtrij.js) en de
// iPhone-app (Wachtrij.swift).
//
// Een log (voeding, training, dagboek, meting) dat niet bij de server raakt omdat er geen verbinding is, blijft op het
// toestel staan en gaat vanzelf opnieuw: bij het openen van de app, bij terugkeer naar voren, zodra de verbinding
// terugkomt, en ook als de app dicht is (VerzendTaak in Verzenden.kt). Een weigering van de server (400, 403, 500)
// gaat nooit stil verloren: de registratie blijft staan met de melding erbij, de volgende gaan gewoon door, en de
// klant kiest op Meer om opnieuw te versturen of te verwijderen.
//
// Geen dubbele rijen:
//   - voeding en training zijn losse registraties: elke nieuwe rij draagt haar eigen `request_id`, en de server geeft
//     bij een herhaalde aanvraag de eerst bewaarde rij terug. De plaats in de wachtrij is dat aanvraag-id, dus opnieuw
//     afronden van dezelfde training vervangt wat wacht.
//   - een meting is één rij per dag: de server overschrijft de rij van die dag. De plaats is de dag.
//   - het dagboek stuurt sinds versie 1.1 enkel de velden die wijzigden (POST dagboek). Per dag staan ze samen op één
//     plaats, "dagboek|<dag>", en vertrekken ze als één verzoek. Een volledige dag die versie 1.0 nog klaarzette
//     (plaats "daily_logs|<dag>"), gaat na de update gewoon mee zoals toen, en altijd vóór de losse velden van die dag.
//   - een rij met `id` (een bestaande rij bijwerken) gaat niet in de wachtrij, zoals in de web-app en de iPhone-app.
// Na het versturen onthoudt de wachtrij welke rij de server maakte (het bewijs): wie dezelfde registratie daarna nog
// eens bewaart, past die rij aan. Gaf de server een oudere versie terug (het antwoord ging verloren en de klant wijzigde
// intussen nog iets), dan volgt meteen een aanpassing met wat er nu staat. Wijzigde hij hier niets, dan paste hij de rij
// intussen ergens anders aan, bijvoorbeeld op zijn computer, en dan blijft dat staan.
//
// Anders dan op de iPhone staat een registratie al in de wachtrij vóór ze vertrekt: stopt de app midden in het
// versturen, dan gaat ze de volgende keer mee met hetzelfde aanvraag-id. Lukt het, dan gaat ze er weer uit. Alles wat
// naar de server gaat, loopt één voor één door hetzelfde slot: twee verzenders tegelijk sturen nooit hetzelfde.
//
// Per gebruiker in de eigen map van de app (geen back-up). Uitloggen wist alles (Kern.meldAf); een verlopen
// aanmelding niet: na opnieuw aanmelden gaat de wachtrij gewoon mee, zoals in de web-app.
package com.mdkpersonalcoaching.loggen

import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/**
 * Eén registratie die op verbinding wacht. `versie` wisselt bij elke nieuwe versie van dezelfde plaats. `gewijzigd`: er
 * vertrok al een oudere versie, en misschien kwam die aan zonder dat het antwoord terugkwam.
 */
data class WachtItem(val plaats: String, val tabel: String, val rij: JsonObject, val sinds: Long, val versie: String, val fout: String? = null, val gewijzigd: Boolean = false) {
    val dag get() = rij["log_date"].tekst.orEmpty()
    val requestId get() = rij["request_id"].tekst

    /** De velden van een dag in het dagboek die nog moeten vertrekken; leeg bij een volledige rij. */
    val velden get() = rij["velden"] as? JsonObject

    /** De soort zoals de pagina Meer van de web-app ze noemt. */
    val soort get() = when (tabel) { "workout_logs" -> t("Training"); "body_metrics" -> t("Metingen"); "daily_logs" -> t("Dagboek"); else -> t("Voeding") }

    /** De naam van de training, de namen van de producten, anders "Registratie". */
    val detail: String get() {
        val data = rij["data"]
        data["workout_name"].tekst?.ifEmpty { null }?.let { return it }
        return data["items"].lijst.mapNotNull { it["name"].tekst?.ifEmpty { null } }.joinToString(", ").ifEmpty { t("Registratie") }
    }
}

sealed interface Uitkomst {
    /** De server bewaarde de rij; dit is de bewaarde rij. */
    class Bewaard(val rij: JsonElement) : Uitkomst
    /** Geen verbinding: de rij staat op het toestel en gaat later mee. */
    class Wacht(val item: WachtItem) : Uitkomst
}

/** Wat een ronde versturen opleverde. `nogOpen`: er bleef iets staan omdat er geen verbinding of aanmelding was. */
class Ronde(val verstuurd: Int, val nogOpen: Boolean)

/** Plant het versturen in voor wanneer de app dicht is (VerzendTaak). In de tests niets. */
interface Planner {
    fun plan()
    fun stop()
}

class Wachtrij(private val sessie: Sessie, private val map: File, private val planner: Planner? = null, private val nu: () -> Long = System::currentTimeMillis) {
    private val _items = MutableStateFlow<List<WachtItem>>(emptyList())
    /** Wat er voor de aangemelde gebruiker wacht, oudste eerst. */
    val items: StateFlow<List<WachtItem>> = _items.asStateFlow()
    private val _bezig = MutableStateFlow(false)
    val bezig: StateFlow<Boolean> = _bezig.asStateFlow()
    private val _verstuurd = MutableSharedFlow<Set<String>>(extraBufferCapacity = 16)
    /** De tabellen waarvan de wachtrij net iets verstuurde. Een scherm dat die soort toont, leest opnieuw. */
    val verstuurd: SharedFlow<Set<String>> = _verstuurd.asSharedFlow()

    private class Bewijs(val id: JsonElement, val op: Long)

    /** Eén verzender tegelijk: naar de server én naar het bestand. */
    private val slot = Mutex()
    @Volatile private var voor: String? = null
    @Volatile private var bewijzen: Map<String, Bewijs> = emptyMap()

    /** Leest de wachtrij van wie aangemeld is. Veilig om vaak op te roepen. */
    suspend fun koppel() = slot.withLock { zorg() }

    /**
     * Bewaren via de wachtrij. Met verbinding: meteen naar de server. Zonder: [Uitkomst.Wacht], en de rij gaat later
     * vanzelf mee. Een weigering van de server blijft een fout (de oproeper toont ze). Niet af te breken: verdwijnt het
     * scherm onderweg, dan loopt het bewaren door. `gewijzigd`: er vertrok al een andere versie van deze rij.
     */
    suspend fun bewaar(tabel: String, rij: JsonObject, gewijzigd: Boolean = false): Uitkomst = withContext(NonCancellable) {
        slot.withLock {
            zorg()
            val klaar = bereid(tabel, rij)
            val plaats = plaats(tabel, klaar)?.takeIf { voor != null && klaar["user_id"].tekst == voor }
            val vorige = plaats?.let { p -> _items.value.firstOrNull { it.plaats == p } }
            // Eerst op het toestel: stopt de app onderweg, dan gaat de registratie de volgende keer mee.
            val item = plaats?.let { WachtItem(it, tabel, klaar, vorige?.sinds ?: nu(), UUID.randomUUID().toString(), gewijzigd = gewijzigd || vorige != null && (vorige.gewijzigd || vorige.rij["data"] != klaar["data"])) }
            val opgeslagen = item?.let(::zet) == true
            try {
                val bewaard = stuur(tabel, klaar)
                // Een oudere versie die nog wachtte, is achterhaald. Ook als deze met haar nummer op de server bewaard werd:
                // anders ging die oudere versie er later nog overheen.
                val ouder = bewaard["request_id"].tekst?.let { "$tabel|$it" }
                _items.update { lijst -> lijst.filter { it.plaats != plaats && it.plaats != ouder } }
                schrijf()
                Uitkomst.Bewaard(bewaard)
            } catch (fout: AppFout) {
                if (item != null && opgeslagen && (geenVerbinding(fout) || fout.status == 401)) {
                    planner?.plan()
                    return@withLock Uitkomst.Wacht(item)
                }
                // Een weigering komt de wachtrij niet in. Wat er eerder op die plaats wachtte, blijft staan.
                if (item != null && opgeslagen) { _items.update { lijst -> lijst.mapNotNull { if (it.versie == item.versie) vorige else it } }; schrijf() }
                throw fout
            }
        }
    }

    /**
     * Enkele velden van één dag in het dagboek bewaren (POST dagboek). `null` of "" wist een veld; de rest van de dag
     * blijft staan. De velden staan meteen op het toestel, samen met wat er voor die dag al wachtte, ook als er net iets
     * anders aan het vertrekken is: wie na zijn tik de app sluit, is niets kwijt. Nog eens sturen kan geen kwaad.
     * [Uitkomst.Wacht]: geen verbinding of de server ligt even stil, ze gaan later vanzelf mee. Een weigering is een
     * fout voor het scherm; wat er eerder wachtte, blijft dan staan.
     */
    suspend fun dagboek(dag: String, velden: JsonObject): Uitkomst = withContext(NonCancellable) {
        if (voor == null || voor != sessie.tokens?.userId) koppel()
        if (!legKlaar(dag, velden)) return@withContext slot.withLock { Uitkomst.Bewaard(stuurVelden(dag, velden)) }
        slot.withLock {
            zorg()
            val plaats = "$DAGBOEK|$dag"
            // Een volledige dag van versie 1.0 gaat eerst: anders zet ze straks terug wat nu gekozen is.
            _items.value.firstOrNull { it.plaats == "daily_logs|$dag" }?.let { oud ->
                try { stuur(oud.tabel, oud.rij); klaar(oud) } catch (fout: AppFout) {
                    if (later(fout)) { planner?.plan(); return@withLock Uitkomst.Wacht(oud) }
                    merk(oud, fout)
                }
            }
            // Weg: een vorige verzending nam ze al mee.
            val item = _items.value.firstOrNull { it.plaats == plaats } ?: return@withLock Uitkomst.Bewaard(JsonObject(emptyMap()))
            try {
                Uitkomst.Bewaard(stuur(item.tabel, item.rij)).also { klaar(item) }
            } catch (fout: AppFout) {
                if (later(fout)) { planner?.plan(); return@withLock Uitkomst.Wacht(item) }
                haalWeg(plaats, velden)
                val rest = _items.value.firstOrNull { it.plaats == plaats } ?: throw fout
                // Er wachtte nog iets anders voor die dag, en dat kan de weigering zijn: wat nu gekozen is, gaat alleen.
                try { Uitkomst.Bewaard(stuurVelden(dag, velden)).also { merk(rest, fout) } } catch (nog: AppFout) {
                    planner?.plan()
                    if (!later(nog) || !legKlaar(dag, velden)) throw nog
                    Uitkomst.Wacht(rest)
                }
            }
        }
    }

    /** Wat er voor een dag in het dagboek nog moet vertrekken: eerst een volledige dag van versie 1.0, daarover de losse velden. */
    fun dagboekWacht(dag: String): JsonObject = wachtend("daily_logs", dag).sortedBy { it.velden != null }
        .fold(JsonObject(emptyMap())) { samen, item -> JsonObject(samen + (item.velden ?: item.rij["data"] as? JsonObject).orEmpty()) }

    /**
     * Verstuurt wat wacht, één voor één. Zonder verbinding stopt hij bij de eerste poging; een weigering markeert die
     * ene registratie en gaat door met de volgende. Loopt er al een ronde, dan wacht deze en doet hij wat overblijft.
     */
    suspend fun verstuur(): Ronde = withContext(NonCancellable) {
        val tabellen = mutableSetOf<String>()
        var nogOpen = false
        var later = false
        slot.withLock { zorg() }
        _bezig.value = true
        try {
            for (plaats in _items.value.map { it.plaats }) {
                val stop = slot.withLock {
                    // Intussen verstuurd of vervangen? Dan telt wat er nu staat.
                    val item = _items.value.firstOrNull { it.plaats == plaats } ?: return@withLock false
                    if (voor == null) return@withLock true
                    try {
                        stuur(item.tabel, bereid(item.tabel, item.rij), item.gewijzigd)
                        klaar(item)
                        tabellen += item.tabel
                        false
                    } catch (fout: AppFout) {
                        if (geenVerbinding(fout) || fout.status == 401) return@withLock true
                        // Een storing van de server gaat later vanzelf opnieuw; een weigering wacht op de klant.
                        if ((fout.status ?: 0) >= 500) later = true
                        merk(item, fout)
                        false
                    }
                }
                if (stop) { nogOpen = true; break }
            }
        } finally { _bezig.value = false }
        if (tabellen.isNotEmpty()) _verstuurd.tryEmit(tabellen)
        if (nogOpen || later) planner?.plan() else if (_items.value.none { it.fout == null }) planner?.stop()
        Ronde(tabellen.size, nogOpen || later)
    }

    /** Eén registratie opnieuw (de knop op Meer). Gooit de fout van de server of "geen verbinding". */
    suspend fun opnieuw(item: WachtItem) = withContext(NonCancellable) {
        slot.withLock {
            zorg()
            val nu = _items.value.firstOrNull { it.plaats == item.plaats } ?: return@withLock
            try {
                stuur(nu.tabel, bereid(nu.tabel, nu.rij), nu.gewijzigd)
                klaar(nu)
            } catch (fout: AppFout) {
                if (!geenVerbinding(fout) && fout.status != 401) merk(nu, fout)
                throw fout
            }
        }
        _verstuurd.tryEmit(setOf(item.tabel))
    }

    /** Eén registratie weggooien: ze stond alleen op dit toestel en is daarna weg. */
    suspend fun gooiWeg(item: WachtItem) = withContext(NonCancellable) {
        slot.withLock { _items.update { lijst -> lijst.filter { it.plaats != item.plaats } }; schrijf() }
    }

    /** De klant verwijderde deze rij op de server: een kopie die nog wachtte, brengt ze niet terug. */
    suspend fun verwijderd(tabel: String, aanvraag: String?) = withContext(NonCancellable) {
        slot.withLock { if (_items.value.any { it.plaats == "$tabel|$aanvraag" }) { _items.update { lijst -> lijst.filter { it.plaats != "$tabel|$aanvraag" } }; schrijf() } }
    }

    /** Wat er voor één tabel wacht (bv. de voeding van een dag). */
    fun wachtend(tabel: String, dag: String? = null) = _items.value.filter { it.tabel == tabel && (dag == null || it.dag == dag) }

    /** Een scherm bewaarde iets terwijl het al uit beeld was: wie die soort toont (de tegels van Vandaag), leest opnieuw. */
    fun meldVerstuurd(tabel: String) { _verstuurd.tryEmit(setOf(tabel)) }

    /** Het id van de rij die de server maakte voor dit aanvraag-id, als de wachtrij ze verstuurde. */
    fun bewijs(requestId: String): String? = bewijzen[requestId]?.id?.id

    /** Wacht deze registratie nog, of verstuurde de wachtrij ze al? */
    fun kent(aanvraag: String) = bewijzen[aanvraag] != null || _items.value.any { it.requestId == aanvraag }

    /** Bij uitloggen: alles weg, van iedereen. Wat nog wachtte, is daarna verloren. */
    fun wis() {
        voor = null
        _items.value = emptyList()
        bewijzen = emptyMap()
        map.deleteRecursively()
        planner?.stop()
    }

    // --- intern

    /** Hier hoeft de klant niets voor te doen: geen verbinding, een verlopen aanmelding of een server die even stilligt. */
    private fun later(fout: AppFout) = geenVerbinding(fout) || fout.status == 401 || (fout.status ?: 0) >= 500

    /** Deze versie is vertrokken. Kwam er intussen iets bij, dan blijft de nieuwe versie staan. */
    private fun klaar(item: WachtItem) { _items.update { lijst -> lijst.filter { it.versie != item.versie } }; schrijf() }
    private fun merk(item: WachtItem, fout: AppFout) { _items.update { lijst -> lijst.map { if (it.versie == item.versie) it.copy(fout = fout.tekst) else it } }; schrijf() }

    /** Velden bij wat er voor die dag al wacht, en meteen op het toestel. Kort en zonder netwerk, dus buiten het slot. */
    private fun legKlaar(dag: String, velden: JsonObject): Boolean {
        val wie = voor?.takeIf { it == sessie.tokens?.userId } ?: return false
        val plaats = "$DAGBOEK|$dag"; val versie = UUID.randomUUID().toString()
        _items.update { lijst ->
            val oud = lijst.firstOrNull { it.plaats == plaats }
            val rij = buildJsonObject { put("user_id", wie); put("log_date", dag); put("velden", JsonObject(oud?.velden.orEmpty() + velden)) }
            val nieuw = WachtItem(plaats, "daily_logs", rij, oud?.sinds ?: nu(), versie)
            if (oud == null) lijst + nieuw else lijst.map { if (it.plaats == plaats) nieuw else it }
        }
        if (schrijf()) return true
        haalWeg(plaats, velden)
        return false
    }

    /** Deze velden wachten niet meer. Kreeg een veld intussen een nieuwe waarde, dan blijft die staan. */
    private fun haalWeg(plaats: String, velden: JsonObject) {
        _items.update { lijst ->
            lijst.mapNotNull { item ->
                if (item.plaats != plaats) return@mapNotNull item
                val rest = item.velden.orEmpty().filter { (veld, waarde) -> velden[veld] != waarde }
                if (rest.isEmpty()) null else item.copy(rij = JsonObject(item.rij + ("velden" to JsonObject(rest))))
            }
        }
        schrijf()
    }

    private suspend fun stuurVelden(dag: String, velden: JsonObject): JsonElement =
        Api(sessie).post("log/dagboek", buildJsonObject { put("log_date", dag); put("velden", velden) })

    /** Naar de server. Een nieuwe voeding of training laat haar bewijs achter. `bijwerken`: heeft de server al een andere versie, dan telt deze. */
    private suspend fun stuur(tabel: String, rij: JsonObject, bijwerken: Boolean = true): JsonElement {
        (rij["velden"] as? JsonObject)?.let { return stuurVelden(rij["log_date"].tekst.orEmpty(), it) }
        val api = Api(sessie)
        val bewaard = api.bewaar(tabel, rij)
        val aanvraag = rij["request_id"].tekst
        val id = bewaard["id"]
        if (aanvraag == null || tabel !in AANVULLEN || id == null) return bewaard
        bewijzen = bewijzen + (aanvraag to Bewijs(id, nu()))
        schrijf()
        // De server gaf een eerder bewaarde versie terug: wat er nu staat, komt in die rij.
        val nieuw = rij["data"]?.takeIf { bijwerken } ?: return bewaard
        if (vingerafdruk(nieuw) == vingerafdruk(bewaard["data"] ?: JsonObject(emptyMap()))) return bewaard
        return api.bewaar(tabel, JsonObject(rij - "request_id" + ("id" to id)))
    }

    /** Een nieuwe voeding of training krijgt een aanvraag-id; een die de wachtrij al verstuurde, wordt een aanpassing. */
    private fun bereid(tabel: String, rij: JsonObject): JsonObject {
        if (tabel !in AANVULLEN || rij["id"] != null) return rij
        val aanvraag = rij["request_id"].tekst?.ifEmpty { null } ?: UUID.randomUUID().toString()
        val bewijs = bewijzen[aanvraag] ?: return JsonObject(rij + ("request_id" to JsonPrimitive(aanvraag)))
        return JsonObject(rij - "request_id" + ("id" to bewijs.id))
    }

    /** Een nieuwe versie op haar plaats, en meteen op het toestel. Lukt het schrijven niet, dan niets. */
    private fun zet(item: WachtItem): Boolean {
        val oud = _items.value.firstOrNull { it.plaats == item.plaats }
        _items.update { lijst -> if (oud != null) lijst.map { if (it.plaats == item.plaats) item else it } else lijst + item }
        if (schrijf()) return true
        _items.update { lijst -> lijst.mapNotNull { if (it.versie == item.versie) oud else it } }
        return false
    }

    private fun bestand(wie: String) = File(map, veilig(wie) + ".json")

    /** Een andere gebruiker dan gelezen: zijn wachtrij lezen (of een lege, na uitloggen). */
    private fun zorg() {
        val wie = sessie.tokens?.userId
        if (wie == voor) return
        voor = wie
        val j = wie?.let { runCatching { leesJson(bestand(it).readText()) }.getOrNull() }
        _items.value = j["items"].lijst.mapNotNull(::leesItem).filter { it.tabel in TABELLEN }.sortedBy { it.sinds }
        // Een bewijs is alleen nodig zolang een scherm dezelfde registratie nog kan bewaren: 14 dagen is ruim.
        val grens = nu() - 14 * 86_400_000L
        bewijzen = (j["bewijzen"] as? JsonObject).orEmpty().mapNotNull { (k, v) -> Bewijs(v["id"] ?: return@mapNotNull null, v["op"].getal?.toLong() ?: 0).takeIf { it.op > grens }?.let { k to it } }.toMap()
        if (_items.value.isNotEmpty()) planner?.plan()
    }

    /** Alleen voor wie nog aangemeld is: na uitloggen of een verlopen aanmelding schrijft een late ronde niets meer. */
    @Synchronized private fun schrijf(): Boolean {
        val wie = voor ?: return false
        if (sessie.tokens?.userId != wie) return false
        val tekst = buildJsonObject {
            putJsonArray("items") {
                _items.value.forEach { i ->
                    addJsonObject { put("plaats", i.plaats); put("tabel", i.tabel); put("rij", i.rij); put("sinds", i.sinds); put("versie", i.versie); i.fout?.let { put("fout", it) }; put("gewijzigd", i.gewijzigd) }
                }
            }
            putJsonObject("bewijzen") { bewijzen.forEach { (k, b) -> putJsonObject(k) { put("id", b.id); put("op", b.op) } } }
        }.toString()
        return runCatching { bestand(wie).schrijfGoed(tekst.toByteArray()) }.isSuccess
    }

    private fun leesItem(j: JsonElement): WachtItem? = WachtItem(
        j["plaats"].tekst ?: return null, j["tabel"].tekst ?: return null, j["rij"] as? JsonObject ?: return null,
        j["sinds"].getal?.toLong() ?: 0, j["versie"].tekst ?: UUID.randomUUID().toString(), j["fout"].tekst,
        // Van een vorige versie van de app is het niet geweten: dan zoals ze het deed, en telt wat hier staat.
        j["gewijzigd"].waar ?: true,
    )

    companion object {
        val TABELLEN = setOf("nutrition_logs", "workout_logs", "daily_logs", "body_metrics")
        private val AANVULLEN = setOf("nutrition_logs", "workout_logs")
        /** De plaats van losse velden in het dagboek: "dagboek|2026-12-22". */
        private const val DAGBOEK = "dagboek"

        /** De plaats in de wachtrij, of niets als deze rij er niet in mag. */
        fun plaats(tabel: String, rij: JsonObject): String? {
            if (tabel !in TABELLEN) return null
            if (tabel in AANVULLEN) return rij["request_id"].tekst?.ifEmpty { null }?.takeIf { rij["id"] == null }?.let { "$tabel|$it" }
            return rij["log_date"].tekst?.ifEmpty { null }?.let { "$tabel|$it" }
        }

        /** Geen verbinding: het verzoek raakte niet bij de server. Een antwoord met een status is een echte fout. */
        fun geenVerbinding(fout: AppFout) = fout.status == null && fout.code == null

        /** De melding van een scherm wanneer zijn registratie op het toestel wacht (letterlijk uit de web-app). */
        fun wachtTekst(tabel: String) = when (tabel) {
            "workout_logs" -> t("Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding.")
            "body_metrics" -> t("Geen verbinding. Je meting staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.")
            else -> t("Geen verbinding. Dit staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.")
        }

        /** "1 registratie wacht op verbinding." (wachtrij.js). */
        fun aantalTekst(n: Int) = meervoud(n, "{n} registratie wacht op verbinding.", "{n} registraties wachten op verbinding.")
    }
}
