package com.mdkpersonalcoaching.loggen

import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** "Zet terug" en verwijderen tegenover een nagebootste server: dezelfde gevallen als tests/terugzetten.test.mjs. */
class VoedingTerugTest {
    // Een `Kern` heeft een hoofddraad nodig; hier is er geen scherm.
    init { Dispatchers.setMain(Dispatchers.Unconfined) }
    private val nep = Nep(); private val log = NepLog(nep)
    private val map = testMap("terug")
    private val verwijderd = CopyOnWriteArrayList<String?>()
    private val dag = "2026-12-22"
    private val kern = run {
        val http = Http(nep.basis()); val geheugen = GeheugenInGeheugen()
        Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen).also { runBlocking { it.start() } }, geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
    }
    private val rijen = VoedingRijen(kern)

    init {
        fun dicht() = MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
        nep.bij("/api/v2/log/voeding-dag") { if (log.weg) dicht() else json("""{"ok":true,"data":{"datum":"$dag","rijen":[${log.rijen.joinToString(",")}]}}""") }
        nep.bij("/api/v2/log/delete") { r ->
            if (log.weg) return@bij dicht()
            val id = leesJson(r.body!!.utf8())["id"].id; verwijderd += id
            if (log.rijen.removeIf { it["id"].id == id }) json("""{"ok":true,"data":{"id":$id}}""") else json("""{"ok":false,"error":{"code":"WRITE_UNCONFIRMED","message":"Niet bevestigd."}}""", 409)
        }
    }
    @After fun klaar() { nep.close(); Dispatchers.resetMain() }

    private fun eten(vararg namen: String, extra: String = "") = leesJson("""{"datum":"$dag","maaltijd":"lunch","photoUrl":null,"remember":false$extra,"items":[${namen.joinToString(",") { """{"name":"$it","grams":60,"kcal":140}""" }}]}""") as JsonObject
    private suspend fun voeg(vararg namen: String, extra: String = "") = rijen.bewaar(eten(*namen, extra = extra), dag, UUID.randomUUID().toString())
    private fun opServer() = log.rijen.map { r -> r["data"]["items"].lijst.joinToString("+") { it["name"].tekst!! } }
    private fun wachtend() = kern.wachtrij.items.value.map { r -> r.rij["data"]["items"].lijst.joinToString("+") { it["name"].tekst!! } }
    /** De regel zoals het scherm ze kent: een rij van de server, of een die nog wacht. */
    private fun regel(plaats: Int, rij: Int = 0): VoedingRegel = VoedingRegel((log.rijen + wachtendeVoeding(kern.wachtrij.items.value, dag, log.rijen.toList()))[rij], plaats)
    private suspend fun mislukt(werk: suspend () -> Unit): AppFout = try { werk(); fail("hier hoort een fout"); throw IllegalStateException() } catch (f: AppFout) { f }

    @Test fun `terugzetten van iets op de server verwijdert precies die rij`() = runBlocking {
        voeg("Banaan"); val b = voeg("Banaan"); rijen.haalWeg(b)
        assertEquals(1, log.rijen.size); assertEquals(listOf(b.id.id), verwijderd.toList())
        // Staat ze er al niet meer, dan is dat geen fout.
        rijen.haalWeg(b); assertEquals(1, log.rijen.size)
    }

    @Test fun `zonder verbinding gaat ze uit de wachtrij en komt ze nooit bij de server`() = runBlocking {
        log.weg = true; val a = voeg("Banaan"); voeg("Kiwi"); assertNull(a.id); rijen.haalWeg(a); assertEquals(listOf("Kiwi"), wachtend())
        log.weg = false; kern.wachtrij.verstuur(); assertEquals(listOf("Kiwi"), opServer()); assertTrue(verwijderd.isEmpty())
    }

    @Test fun `intussen verstuurd vindt de app de rij terug`() = runBlocking {
        log.weg = true; val a = voeg("Banaan"); log.weg = false; kern.wachtrij.verstuur(); assertEquals(1, log.rijen.size)
        rijen.haalWeg(a); assertTrue(log.rijen.isEmpty())
        // Ook als dit toestel het bewijs niet meer heeft: dan vindt het aanvraag-id de rij.
        val c = voeg("Peer"); kern.wachtrij.wis(); rijen.haalWeg(VoedingBij(c.aanvraag, dag, null)); assertTrue(log.rijen.isEmpty())
    }

    @Test fun `kwam ze aan maar het antwoord niet, dan blijft een verwijderde maaltijd weg`() = runBlocking {
        log.verlies = true; voeg("Banaan"); log.verlies = false
        // Het scherm kent de rij van de server al, en de kopie op het toestel wacht nog.
        assertEquals(listOf("Banaan"), opServer()); assertEquals(listOf("Banaan"), wachtend())
        rijen.verwijder(VoedingRegel(log.rijen[0], 0), log.rijen.toList())
        kern.wachtrij.verstuur(); assertTrue(opServer().isEmpty()); assertTrue(wachtend().isEmpty())
    }

    @Test fun `net onderweg wacht de app op het antwoord en verwijdert dan de rij`() = runBlocking {
        log.weg = true; val a = voeg("Banaan"); log.weg = false; log.traag = 400
        val versturen = async(Dispatchers.IO) { kern.wachtrij.verstuur() }; while (log.posts.isEmpty()) delay(5)
        rijen.haalWeg(a); versturen.await(); assertTrue(log.rijen.isEmpty()); assertTrue(wachtend().isEmpty()); assertEquals(1, verwijderd.size)
    }

    @Test fun `geen verbinding is wel een fout, en een tweede poging lukt`() = runBlocking {
        val a = voeg("Banaan"); log.weg = true; assertTrue(Wachtrij.geenVerbinding(mislukt { rijen.haalWeg(a) })); assertEquals(1, log.rijen.size)
        log.weg = false; rijen.haalWeg(a); assertTrue(log.rijen.isEmpty())
    }

    @Test fun `een gewist product komt op zijn plaats terug, ook als er intussen iets bij kwam`() = runBlocking {
        voeg("Brood", "Kip", "Sla"); val weg = rijen.verwijder(regel(1), log.rijen.toList()); assertEquals(listOf("Brood+Sla"), opServer())
        val id = log.rijen[0]["id"]!!; kern.wachtrij.bewaar("nutrition_logs", JsonObject(log.rijen[0] - "request_id" + ("data" to eten("Brood", "Sla", "Appel"))))
        rijen.zetTerug(weg); assertEquals(listOf("Brood+Kip+Sla+Appel"), opServer()); assertEquals(id, log.rijen[0]["id"])
    }

    @Test fun `ging het antwoord op het terugzetten verloren, dan komt het product er geen twee keer in`() = runBlocking {
        voeg("Brood", "Kip"); val weg = rijen.verwijder(regel(1), log.rijen.toList()); log.verlies = true; mislukt { rijen.zetTerug(weg) }; assertEquals(listOf("Brood+Kip"), opServer())
        log.verlies = false; rijen.zetTerug(weg); assertEquals(listOf("Brood+Kip"), opServer())
    }

    @Test fun `was het het laatste product, dan komt het terug als nieuwe rij zonder de foto van toen`() = runBlocking {
        voeg("Pasta", extra = ""","name":"Pasta van mama","asset_id":"a1","photoPath":"u1/x.jpg","remember":true"""); val weg = rijen.verwijder(regel(0), log.rijen.toList()); assertTrue(log.rijen.isEmpty())
        rijen.zetTerug(weg); val d = log.rijen.single()["data"]; assertEquals("Pasta van mama", d["name"].tekst); assertNull(d["asset_id"]); assertNull(d["photoPath"]); assertEquals(false, d["remember"].waar); assertEquals("lunch", d["maaltijd"].tekst)
        // Nog eens tikken na een fout maakt niets dubbel: het aanvraag-id blijft hetzelfde.
        rijen.zetTerug(weg); assertEquals(1, log.rijen.size)
    }

    @Test fun `bestaat de maaltijd niet meer, dan komt het product er los van terug`() = runBlocking {
        voeg("Brood", "Kip", extra = ""","name":"Broodje kip""""); val weg = rijen.verwijder(regel(1), log.rijen.toList()); log.rijen.clear()
        rijen.zetTerug(weg); val d = log.rijen.single()["data"]; assertEquals(listOf("Kip"), opServer()); assertNull(d["name"])
    }

    @Test fun `wijzigen en verwijderen in wat nog wacht blijft op het toestel, en gaat daarna in één keer mee`() = runBlocking {
        log.weg = true; voeg("Brood", "Kip", "Sla")
        val weg = rijen.verwijder(regel(1), emptyList()); assertEquals(listOf("Brood+Sla"), wachtend()); rijen.zetTerug(weg); assertEquals(listOf("Brood+Kip+Sla"), wachtend())
        rijen.wijzig(regel(0), leesJson("""{"name":"Brood","grams":30,"kcal":70}""") as JsonObject, emptyList())
        log.weg = false; kern.wachtrij.verstuur(); assertEquals(1, log.rijen.size); assertEquals(70.0, log.rijen[0]["data"]["items"].lijst[0]["kcal"].getal!!, 0.0)
        // Het laatste product eruit: de registratie verdwijnt van het toestel, en komt met terugzetten terug zoals ze was.
        log.weg = true; voeg("Appel", extra = ""","name":"Tussendoor""""); val appel = rijen.verwijder(regel(0, 1), emptyList()); assertTrue(wachtend().isEmpty()); rijen.zetTerug(appel); assertEquals("Tussendoor", kern.wachtrij.items.value.single().rij["data"]["name"].tekst)
    }

    @Test fun `staat er op die plaats intussen iets anders, dan overschrijft de app niets`() = runBlocking {
        voeg("Brood", "Kip"); val regel = regel(1); val nu = listOf(JsonObject(log.rijen[0] + ("data" to eten("Brood", "Sla"))))
        assertEquals(409, mislukt { rijen.wijzig(regel, leesJson("""{"name":"Kip","kcal":1}""") as JsonObject, nu) }.status); assertEquals(listOf("Brood+Kip"), opServer())
    }
}
