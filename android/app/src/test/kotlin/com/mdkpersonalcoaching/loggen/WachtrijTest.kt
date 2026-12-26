package com.mdkpersonalcoaching.loggen

import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * Een nagebootste log/save en log/dagboek met de regels van de server (lib/server/log-handler.mjs): een herhaalde
 * `request_id` geeft de eerst bewaarde rij terug, een rij met `id` past die rij aan, dagboek en meting zijn één rij per
 * dag. log/dagboek zet enkel de gestuurde velden van die dag; null of "" wist een veld.
 */
class NepLog(nep: Nep) {
    val rijen = CopyOnWriteArrayList<JsonObject>()
    val posts = CopyOnWriteArrayList<JsonObject>()
    private val teller = AtomicInteger(40)
    /** Geen verbinding: de server krijgt niets. */
    @Volatile var weg = false
    /** De server bewaart, maar het antwoord raakt niet terug. */
    @Volatile var verlies = false
    /** Rijen waarop de server 400 antwoordt. */
    @Volatile var weiger: (JsonObject) -> Boolean = { false }
    @Volatile var status401 = false
    @Volatile var traag = 0L
    /** De server ligt stil (500). */
    @Volatile var stuk = false
    /** Wat er achtereenvolgens op log/dagboek binnenkwam. */
    val dagen = CopyOnWriteArrayList<JsonObject>()
    /** Velden waarop log/dagboek 400 antwoordt. */
    @Volatile var weigerVeld: String? = null

    init {
        nep.bij("/api/v2/log/dagboek") { v ->
            // De kaart zelf (dagboek-kaart) hoort hier niet: die krijgt een antwoord in de test van het scherm.
            if (v.method != "POST") return@bij json("{}", 404)
            if (weg) return@bij MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            if (stuk) return@bij json("{}", 500)
            val body = leesJson(v.body!!.utf8()) as JsonObject; val velden = body["velden"] as JsonObject
            dagen += body
            if (traag > 0) Thread.sleep(traag)
            if (weigerVeld in velden.keys) return@bij json("""{"ok":false,"error":{"code":"VALIDATION","message":"Typ je gewicht in kg, bijvoorbeeld 81,3.","veld":"$weigerVeld"}}""", 400)
            val bewaard = synchronized(rijen) {
                val i = rijen.indexOfFirst { it["tabel"].tekst == "daily_logs" && it["log_date"] == body["log_date"] }
                val data = JsonObject(((if (i < 0) null else rijen[i]["data"] as JsonObject).orEmpty() + velden).filterValues { it !is JsonNull && it != JsonPrimitive("") })
                val rij = if (i < 0) buildJsonObject { put("id", teller.incrementAndGet()); put("user_id", "u1"); put("log_date", body["log_date"]!!); put("tabel", "daily_logs"); put("data", data) } else JsonObject(rijen[i] + ("data" to data))
                if (i < 0) rijen += rij else rijen[i] = rij
                rij
            }
            if (verlies) return@bij MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            json("""{"ok":true,"data":$bewaard}""")
        }
        nep.bij("/api/v2/log/save") { v ->
            if (weg) return@bij MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            if (status401) return@bij json("""{"ok":false,"error":{"message":"Log opnieuw in."}}""", 401)
            val body = leesJson(v.body!!.utf8())
            val tabel = body["table"].tekst!!; val rij = body["row"] as JsonObject
            posts += rij
            if (traag > 0) Thread.sleep(traag)
            if (weiger(rij)) return@bij json("""{"ok":false,"error":{"code":"VALIDATION","message":"Vul een geldige datum in."}}""", 400)
            val bewaard = synchronized(rijen) { bewaar(tabel, rij) }
            if (verlies) return@bij MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            json("""{"ok":true,"data":$bewaard}""")
        }
    }

    private fun bewaar(tabel: String, rij: JsonObject): JsonObject {
        fun met(id: Int) = JsonObject(rij - "id" + ("id" to JsonPrimitive(id)) + ("tabel" to JsonPrimitive(tabel)))
        rij["id"]?.let { id -> val i = rijen.indexOfFirst { it["id"].id == id.id }; val nieuw = JsonObject(rijen[i] + ("data" to rij["data"]!!)); rijen[i] = nieuw; return nieuw }
        rij["request_id"].tekst?.let { r -> rijen.firstOrNull { it["request_id"].tekst == r }?.let { return it } }
        if (tabel in setOf("daily_logs", "body_metrics")) rijen.indexOfFirst { it["tabel"].tekst == tabel && it["log_date"] == rij["log_date"] }.takeIf { it >= 0 }?.let { i ->
            val nieuw = JsonObject(rijen[i] + ("data" to rij["data"]!!)); rijen[i] = nieuw; return nieuw
        }
        return met(teller.incrementAndGet()).also { rijen += it }
    }
}

class WachtrijTest {
    private val nep = Nep()
    private val log = NepLog(nep)
    private val map = testMap("wachtrij")
    private val tokens = OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson())
    private val gepland = AtomicInteger(0)
    private val planner = object : Planner { override fun plan() { gepland.incrementAndGet() }; override fun stop() {} }
    private fun sessie() = Sessie(Http(nep.basis()), tokens, GeheugenInGeheugen()).also { runBlocking { it.start() } }
    private fun wachtrij(s: Sessie = sessie()) = Wachtrij(s, map, planner)

    @After fun klaar() = nep.close()

    private fun training(aanvraag: String, kg: Double = 100.0, sets: Int = 1) = buildJsonObject {
        put("user_id", "u1"); put("log_date", "2026-12-16"); put("request_id", aanvraag)
        putJsonObject("data") { put("workout_name", "Full Body A"); putJsonArray("sets") { repeat(sets) { add(buildJsonObject { put("exercise_id", "ex_025"); put("reps", 5); put("weight_kg", kg) }) } } }
    }
    private fun dag(datum: String, gewicht: String) = buildJsonObject { put("user_id", "u1"); put("log_date", datum); putJsonObject("data") { put("gewicht", gewicht) } }

    @Test fun `zonder verbinding wacht een training op het toestel en gaat precies één keer mee, ook na een herstart`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        val uit = w.bewaar("workout_logs", training("11111111-1111-4111-8111-111111111111"))
        assertTrue(uit is Uitkomst.Wacht)
        assertEquals(1, w.items.value.size); assertEquals("Training", w.items.value[0].soort); assertEquals("Full Body A", w.items.value[0].detail)
        assertTrue(gepland.get() > 0)
        // Opnieuw afronden zonder verbinding vervangt wat wacht.
        w.bewaar("workout_logs", training("11111111-1111-4111-8111-111111111111", kg = 102.5))
        assertEquals(1, w.items.value.size)
        // De app stopt en start opnieuw: de wachtrij staat nog op het toestel.
        log.weg = false
        val opnieuw = wachtrij()
        opnieuw.koppel(); assertEquals(1, opnieuw.items.value.size)
        val ronde = opnieuw.verstuur()
        assertEquals(1, ronde.verstuurd); assertFalse(ronde.nogOpen)
        assertEquals(1, log.rijen.size); assertEquals(102.5, log.rijen[0]["data"]["sets"].lijst[0]["weight_kg"].getal!!, 0.0)
        assertTrue(opnieuw.items.value.isEmpty())
        assertEquals(log.rijen[0]["id"].id, opnieuw.bewijs("11111111-1111-4111-8111-111111111111"))
        // Nog eens versturen doet niets.
        assertEquals(0, opnieuw.verstuur().verstuurd); assertEquals(1, log.posts.size)
        // Bewaart het scherm dezelfde training daarna nog eens, dan past dat dezelfde rij aan.
        opnieuw.bewaar("workout_logs", training("11111111-1111-4111-8111-111111111111", sets = 2))
        assertEquals(1, log.rijen.size); assertEquals(2, log.rijen[0]["data"]["sets"].lijst.size); assertNull(log.posts.last()["request_id"])
    }

    @Test fun `ging het antwoord verloren, dan komt er geen tweede rij, ook niet als de training intussen wijzigde`() = runBlocking {
        log.verlies = true
        val w = wachtrij()
        assertTrue(w.bewaar("workout_logs", training("22222222-2222-4222-8222-222222222222")) is Uitkomst.Wacht)
        assertEquals(1, log.rijen.size)
        // De klant zet er nog een set bij en rondt opnieuw af, nog altijd zonder antwoord.
        w.bewaar("workout_logs", training("22222222-2222-4222-8222-222222222222", sets = 3))
        log.verlies = false
        w.verstuur()
        assertEquals(1, log.rijen.size)
        assertEquals("de nieuwste versie staat in de rij", 3, log.rijen[0]["data"]["sets"].lijst.size)
        assertTrue(w.items.value.isEmpty())
    }

    @Test fun `een oudere versie die nog wacht, gaat niet over wat je daarna bewaart`() = runBlocking {
        val aanvraag = "77777777-7777-4777-8777-777777777777"
        val w = wachtrij(); log.verlies = true
        w.bewaar("workout_logs", training(aanvraag)); w.bewaar("workout_logs", training(aanvraag, sets = 2))
        assertEquals(1, w.items.value.size)
        // Het scherm las de training intussen op de server en bewaart de derde set met het nummer van die rij.
        log.verlies = false
        w.bewaar("workout_logs", JsonObject(training(aanvraag, sets = 3) - "request_id" + ("id" to log.rijen.single()["id"]!!)))
        w.verstuur()
        assertEquals("de laatste versie blijft staan", 3, log.rijen.single()["data"]["sets"].lijst.size)
        assertTrue(w.items.value.isEmpty())
    }

    @Test fun `ging het antwoord verloren en paste je de rij intussen elders aan, dan blijft dat staan`() = runBlocking {
        log.verlies = true
        wachtrij().bewaar("workout_logs", training("66666666-6666-4666-8666-666666666666"))
        // Op de computer komt er een set bij. De telefoon wijzigde niets en stuurt na een herstart nog eens hetzelfde.
        log.rijen[0] = JsonObject(log.rijen[0] + ("data" to training("x", sets = 4)["data"]!!)); log.verlies = false
        val opnieuw = wachtrij(); opnieuw.verstuur()
        assertTrue(opnieuw.items.value.isEmpty()); assertEquals(1, log.rijen.size); assertEquals(4, log.rijen[0]["data"]["sets"].lijst.size)
        // Wijzigt de klant ze daarna op de telefoon, dan telt dat wel.
        opnieuw.bewaar("workout_logs", training("66666666-6666-4666-8666-666666666666", sets = 2))
        assertEquals(1, log.rijen.size); assertEquals(2, log.rijen[0]["data"]["sets"].lijst.size)
    }

    @Test fun `een weigering blijft staan met de melding en houdt de rest niet tegen`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        w.bewaar("daily_logs", dag("2026-12-14", "80,1"))
        w.bewaar("workout_logs", training("33333333-3333-4333-8333-333333333333"))
        log.weg = false
        log.weiger = { it["log_date"].tekst == "2026-12-14" }
        val ronde = w.verstuur()
        assertEquals(1, ronde.verstuurd)
        assertEquals(listOf("Vul een geldige datum in."), w.items.value.map { it.fout })
        assertEquals("Dagboek", w.items.value[0].soort)
        // Op Meer: opnieuw geeft de fout, verwijderen haalt ze weg.
        try { w.opnieuw(w.items.value[0]); fail() } catch (f: AppFout) { assertEquals(400, f.status) }
        w.gooiWeg(w.items.value[0])
        assertTrue(w.items.value.isEmpty())
        assertTrue(wachtrij().also { it.koppel() }.items.value.isEmpty())
    }

    @Test fun `twee verzenders tegelijk sturen alles precies één keer`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        val aanvragen = (1..5).map { "44444444-4444-4444-8444-00000000000$it" }
        aanvragen.forEach { w.bewaar("workout_logs", training(it)) }
        w.bewaar("body_metrics", dag("2026-12-15", "79,8"))
        log.weg = false; log.traag = 60
        // De taak van Android, de app die naar voren komt, de knop op het beginscherm, en een nieuwe registratie.
        val rondes = (1..3).map { async(Dispatchers.Default) { w.verstuur() } }
        val nieuw = async(Dispatchers.Default) { w.bewaar("workout_logs", training("55555555-5555-4555-8555-555555555555")) }
        rondes.awaitAll(); assertTrue(nieuw.await() is Uitkomst.Bewaard)
        assertEquals(7, log.rijen.size)
        assertEquals("elke aanvraag één keer verstuurd", 7, log.posts.size)
        assertTrue(w.items.value.isEmpty())
    }

    @Test fun `dagboek en meting hebben één plaats per dag, de nieuwste versie gaat mee`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        w.bewaar("daily_logs", dag("2026-12-16", "80,4")); w.bewaar("daily_logs", dag("2026-12-16", "80,2")); w.bewaar("daily_logs", dag("2026-12-15", "80,9"))
        assertEquals(2, w.items.value.size)
        log.weg = false; w.verstuur()
        assertEquals(listOf("80,2", "80,9"), log.rijen.map { it["data"]["gewicht"].tekst })
    }

    @Test fun `een geweigerde bewaring komt de wachtrij niet in en laat de vorige versie staan`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        w.bewaar("daily_logs", dag("2026-12-16", "80,4"))
        log.weg = false; log.weiger = { it["data"]["gewicht"].tekst == "fout" }
        try { w.bewaar("daily_logs", dag("2026-12-16", "fout")); fail() } catch (f: AppFout) { assertEquals("Vul een geldige datum in.", f.tekst) }
        assertEquals(listOf("80,4"), w.items.value.map { it.rij["data"]["gewicht"].tekst })
        // Een update van een bestaande rij komt er nooit in.
        log.weg = true
        val bijwerken = JsonObject(training("x") - "request_id" + ("id" to JsonPrimitive(7)))
        try { w.bewaar("workout_logs", bijwerken); fail() } catch (f: AppFout) { assertNull(f.status) }
        assertEquals(1, w.items.value.size)
    }

    private fun velden(vararg v: Pair<String, Any?>) = JsonObject(v.associate { (naam, waarde) -> naam to when (waarde) { null -> JsonNull; is Number -> JsonPrimitive(waarde); else -> JsonPrimitive("$waarde") } })
    private fun rijVan(dag: String) = log.rijen.single { it["log_date"].tekst == dag }["data"]

    @Test fun `losse velden van het dagboek wachten per dag samen en vertrekken als één verzoek`() = runBlocking {
        val w = wachtrij()
        assertTrue(w.dagboek("2026-12-22", velden("slaap" to "7u10")) is Uitkomst.Bewaard)
        assertTrue(w.items.value.isEmpty())
        log.weg = true
        assertTrue(w.dagboek("2026-12-22", velden("energie" to 8)) is Uitkomst.Wacht)
        w.dagboek("2026-12-21", velden("energie" to 4))
        w.dagboek("2026-12-22", velden("gewicht" to "81.3", "notities" to "Druk"))
        w.dagboek("2026-12-22", velden("energie" to 10, "notities" to null))
        assertEquals(listOf("2026-12-22", "2026-12-21"), w.items.value.map { it.dag })
        assertEquals(velden("energie" to 10, "gewicht" to "81.3", "notities" to null), w.dagboekWacht("2026-12-22"))
        assertTrue(gepland.get() > 0)
        // De app stopt en start opnieuw. Eén verzoek per dag, en wat er al stond, blijft staan.
        log.weg = false; log.dagen.clear()
        val opnieuw = wachtrij(); opnieuw.koppel()
        assertEquals(2, opnieuw.items.value.size); assertEquals("Dagboek", opnieuw.items.value[0].soort)
        assertFalse(opnieuw.verstuur().nogOpen)
        assertEquals(2, log.dagen.size); assertTrue(log.posts.isEmpty())
        assertEquals(velden("slaap" to "7u10", "energie" to 10, "gewicht" to "81.3"), rijVan("2026-12-22"))
        assertEquals(velden("energie" to 4), rijVan("2026-12-21"))
        assertTrue(opnieuw.items.value.isEmpty()); assertTrue(wachtrij().also { it.koppel() }.items.value.isEmpty())
    }

    /** Zo zette versie 1.0 een volledige dag klaar: het bestand van toen, letterlijk. */
    private fun bewaarZoals10(dag: String, data: String) = map.resolve("u1.json").writeText(
        """{"items":[{"plaats":"daily_logs|$dag","tabel":"daily_logs","rij":{"user_id":"u1","log_date":"$dag","data":$data},"sinds":1766300000000,"versie":"0b8f9a52-6f3e-4d0c-9a51-6f1d6f0a1c11"}],"bewijzen":{}}"""
    )

    @Test fun `een dag uit de wachtrij van versie 1_0 vertrekt na de update nog altijd`() = runBlocking {
        bewaarZoals10("2026-12-21", """{"type":"daglog","datum":"2026-12-21","gewicht":"81.6","energie":"7","helderheid":"6","notities":"Lange dag"}""")
        val w = wachtrij(); w.koppel()
        assertEquals("Dagboek", w.items.value.single().soort); assertEquals("81.6", w.dagboekWacht("2026-12-21")["gewicht"].tekst)
        val ronde = w.verstuur()
        assertEquals(1, ronde.verstuurd); assertFalse(ronde.nogOpen); assertTrue(w.items.value.isEmpty())
        // Zoals versie 1.0 ze zelf zou sturen: de volledige rij, langs log/save.
        assertEquals(1, log.posts.size); assertTrue(log.dagen.isEmpty())
        assertEquals("Lange dag", rijVan("2026-12-21")["notities"].tekst); assertEquals("6", rijVan("2026-12-21")["helderheid"].tekst)
    }

    @Test fun `een dag van versie 1_0 gaat vóór de nieuwe velden van die dag, nooit erover`() = runBlocking {
        bewaarZoals10("2026-12-21", """{"type":"daglog","datum":"2026-12-21","gewicht":"81.6","energie":"4"}""")
        // Eerst nog zonder verbinding: de twee wachten naast elkaar, en de kaart ziet de nieuwste waarde.
        log.weg = true
        val w = wachtrij()
        assertTrue(w.dagboek("2026-12-21", velden("energie" to 8)) is Uitkomst.Wacht)
        assertEquals(2, w.items.value.size)
        assertEquals("8", w.dagboekWacht("2026-12-21")["energie"].id); assertEquals("81.6", w.dagboekWacht("2026-12-21")["gewicht"].tekst)
        // Met verbinding, langs een nieuwe tik: de oude rij gaat eerst mee.
        log.weg = false
        assertTrue(w.dagboek("2026-12-21", velden("stress" to 3)) is Uitkomst.Bewaard)
        assertTrue(w.items.value.isEmpty())
        assertEquals("8", rijVan("2026-12-21")["energie"].id); assertEquals("3", rijVan("2026-12-21")["stress"].id); assertEquals("81.6", rijVan("2026-12-21")["gewicht"].tekst)
    }

    @Test fun `een tik tijdens het versturen staat meteen op het toestel en gaat mee`() = runBlocking {
        val w = wachtrij(); w.koppel()
        log.traag = 250
        val eerste = async(Dispatchers.Default) { w.dagboek("2026-12-22", velden("energie" to 6)) }
        while (log.dagen.isEmpty()) kotlinx.coroutines.delay(5)
        val tweede = async(Dispatchers.Default) { w.dagboek("2026-12-22", velden("energie" to 8)) }
        val derde = async(Dispatchers.Default) { w.dagboek("2026-12-22", velden("gewicht" to "81.3")) }
        while (w.dagboekWacht("2026-12-22").size < 2) kotlinx.coroutines.delay(5)
        // De eerste is nog onderweg, en de rest staat al in het bestand.
        assertFalse(eerste.isCompleted)
        assertTrue(map.resolve("u1.json").readText().contains("81.3"))
        assertTrue(listOf(eerste, tweede, derde).awaitAll().all { it is Uitkomst.Bewaard })
        assertEquals(velden("energie" to 8, "gewicht" to "81.3"), rijVan("2026-12-22"))
        assertTrue(w.items.value.isEmpty())
        assertEquals("wat samen klaarstond, ging in één verzoek", 2, log.dagen.size)
    }

    @Test fun `een geweigerd veld houdt de andere velden van die dag niet tegen`() = runBlocking {
        val w = wachtrij()
        log.weigerVeld = "gewicht"
        // Alleen: een fout voor het scherm, en niets in de wachtrij.
        try { w.dagboek("2026-12-22", velden("gewicht" to "900")); fail() } catch (f: AppFout) { assertEquals("Typ je gewicht in kg, bijvoorbeeld 81,3.", f.tekst) }
        assertTrue(w.items.value.isEmpty())
        // Iets dat al wachtte en geweigerd wordt, blijft staan met de melding; de nieuwe tik is bewaard.
        log.weg = true; w.dagboek("2026-12-22", velden("gewicht" to "900")); log.weg = false
        assertTrue(w.dagboek("2026-12-22", velden("energie" to 8)) is Uitkomst.Bewaard)
        assertEquals("8", rijVan("2026-12-22")["energie"].id)
        assertEquals(velden("gewicht" to "900"), w.items.value.single().velden); assertEquals("Typ je gewicht in kg, bijvoorbeeld 81,3.", w.items.value.single().fout)
        // Een nieuw gewicht vervangt het.
        log.weigerVeld = null
        w.dagboek("2026-12-22", velden("gewicht" to "81.3"))
        assertTrue(w.items.value.isEmpty()); assertEquals("81.3", rijVan("2026-12-22")["gewicht"].tekst)
    }

    @Test fun `ligt de server even stil, dan wacht het dagboek zoals zonder verbinding`() = runBlocking {
        val w = wachtrij()
        log.stuk = true
        assertTrue(w.dagboek("2026-12-22", velden("energie" to 8)) is Uitkomst.Wacht)
        log.stuk = false; w.verstuur()
        assertTrue(w.items.value.isEmpty()); assertEquals("8", rijVan("2026-12-22")["energie"].id)
    }

    @Test fun `zonder geldige aanmelding stopt het versturen en blijft alles staan`() = runBlocking {
        log.weg = true
        val w = wachtrij()
        w.bewaar("nutrition_logs", buildJsonObject { put("user_id", "u1"); put("log_date", "2026-12-16"); putJsonObject("data") { putJsonArray("items") { add(buildJsonObject { put("name", "Skyr") }) } } })
        assertEquals("Skyr", w.items.value[0].detail); assertEquals(36, w.items.value[0].requestId!!.length)
        log.weg = false; log.status401 = true
        nep.bij("/db/auth/v1/token") { json("{}", 400) }
        val ronde = w.verstuur()
        assertTrue(ronde.nogOpen)
        // De aanmelding is verlopen: niets geschreven, het bestand blijft staan voor na het aanmelden.
        tokens.tekst = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        log.status401 = false
        val opnieuw = wachtrij()
        opnieuw.koppel(); assertEquals(1, opnieuw.items.value.size)
        opnieuw.verstuur(); assertEquals(1, log.rijen.size)
    }

    @Test fun `uitloggen wist de wachtrij, een andere gebruiker ziet niets`() = runBlocking {
        log.weg = true
        val s = sessie(); val w = wachtrij(s)
        w.bewaar("workout_logs", training("66666666-6666-4666-8666-666666666666"))
        nep.bij("/db/auth/v1/logout") { json("{}") }
        s.meldAf(); w.wis()
        assertTrue(w.items.value.isEmpty()); assertFalse(map.exists())
        tokens.tekst = Tokens("b", "r", Long.MAX_VALUE, "u2", "alex@mdk.example.test").alsJson()
        assertTrue(wachtrij().also { it.koppel() }.items.value.isEmpty())
    }
}
