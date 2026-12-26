package com.mdkpersonalcoaching.loggen

import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CountDownLatch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class SessieTest {
    private val nep = Nep()
    private val opslag = OpslagInGeheugen()
    private val geheugen = GeheugenInGeheugen()
    private fun sessie() = Sessie(Http(nep.basis()), opslag, geheugen)
    private val verlopen = Tokens("a0", "r0", 0, "u1", "sam@mdk.example.test").alsJson()

    @After fun klaar() = nep.close()

    private fun fout(werk: suspend () -> Unit): AppFout = runBlocking {
        try { werk() } catch (f: AppFout) { return@runBlocking f }
        fail("hier hoort een fout"); throw IllegalStateException()
    }

    @Test fun `met een wachtwoord aanmelden bewaart de sessie en haalt de voornaam`() = runBlocking {
        nep.bij("/db/auth/v1/token?grant_type=password") { json(Nep.tokens()) }
        nep.bij("/db/rest/v1/profiles") { json("""[{"voornaam":"Sam Peeters"}]""") }
        val s = sessie(); s.start()
        assertEquals(Stand.UIT, s.stand.value)
        s.meldAan(" Sam@MDK.example.test ", "geheim-voor-test")
        assertEquals(Stand.AAN, s.stand.value); assertEquals("Sam", s.voornaam.value)
        assertEquals("a1", Tokens.lees(opslag.tekst)?.access)
        val vraag = nep.vragen.first { it.target.contains("grant_type=password") }
        assertEquals("sam@mdk.example.test", leesJson(vraag.body!!.utf8())["email"].tekst)
        assertEquals("publiek", vraag.headers["apikey"])
    }

    @Test fun `een fout wachtwoord en te veel pogingen geven de tekst van de web-app`() {
        nep.bij("/db/auth/v1/token") { json("{}", 400) }
        assertEquals("E-mailadres of wachtwoord klopt niet.", fout { sessie().meldAan("sam@mdk.example.test", "x") }.tekst)
        nep.bij("/db/auth/v1/token") { json("{}", 429) }
        assertEquals("Te veel pogingen. Wacht even en probeer opnieuw.", fout { sessie().meldAan("sam@mdk.example.test", "x") }.tekst)
        assertEquals("Vul een geldig e-mailadres in.", fout { sessie().meldAan("sam", "x") }.tekst)
    }

    @Test fun `een code vragen verraadt niet of een adres bekend is en maakt nooit een account`() = runBlocking {
        nep.bij("/db/auth/v1/otp") { json("{}", 422) }
        sessie().vraagCode("onbekend@mdk.example.test")
        assertEquals(false, leesJson(nep.vragen.first { it.target.contains("/otp") }.body!!.utf8())["create_user"].waar)
        // Wie binnen de minuut een tweede code vraagt voor een bekend adres, krijgt van de server een ander antwoord: ook dat verklapt niets.
        nep.bij("/db/auth/v1/otp") { json("""{"code":429,"error_code":"over_email_send_rate_limit","msg":"For security purposes, you can only request this after 43 seconds."}""", 429) }
        sessie().vraagCode("sam@mdk.example.test")
        // De algemene limiet geldt voor elk adres en mag dus wel gemeld worden.
        nep.bij("/db/auth/v1/otp") { json("""{"code":429,"error_code":"over_email_send_rate_limit","msg":"email rate limit exceeded"}""", 429) }
        assertEquals("Te veel pogingen. Wacht even en probeer opnieuw.", fout { sessie().vraagCode("sam@mdk.example.test") }.tekst)
        nep.bij("/db/auth/v1/otp") { json("{}", 500) }
        assertTrue(fout { sessie().vraagCode("sam@mdk.example.test") }.tekst.startsWith("De mailservice"))
    }

    @Test fun `een code van 6 tot 8 cijfers, met spaties ertussen`() = runBlocking {
        nep.bij("/db/auth/v1/verify") { json(Nep.tokens()) }
        assertTrue(fout { sessie().bevestigCode("sam@mdk.example.test", "123") }.tekst.startsWith("Vul de code"))
        val s = sessie(); s.bevestigCode("sam@mdk.example.test", "123 456")
        assertEquals("123456", leesJson(nep.vragen.first { it.target.contains("/verify") }.body!!.utf8())["token"].tekst)
        assertEquals(Stand.AAN, s.stand.value)
    }

    @Test fun `tien vragen tegelijk vernieuwen het token maar een keer`() = runBlocking {
        opslag.tekst = verlopen
        nep.bij("/db/auth/v1/token?grant_type=refresh_token") { Thread.sleep(100); json(Nep.tokens(2)) }
        nep.bij("/api/v2/log/doelen") { if (it.headers["Authorization"] == "Bearer a2") json("""{"ok":true,"data":{"doelen":[]}}""") else json("{}", 401) }
        val s = sessie(); s.start()
        (1..10).map { async(Dispatchers.IO) { Api(s).get("log/doelen") } }.awaitAll()
        assertEquals(1, nep.aantal("/db/auth/v1/token?grant_type=refresh_token"))
        assertEquals("r2", Tokens.lees(opslag.tekst)?.refresh)
    }

    @Test fun `een 401 van de server vernieuwt en probeert een keer opnieuw`() = runBlocking {
        nep.bij("/db/auth/v1/token?grant_type=password") { json(Nep.tokens(1)) }
        nep.bij("/db/auth/v1/token?grant_type=refresh_token") { json(Nep.tokens(2)) }
        nep.bij("/api/v2/log/doelen") { if (it.headers["Authorization"] == "Bearer a2") json("""{"ok":true,"data":{"vandaag":"x"}}""") else json("{}", 401) }
        val s = sessie(); s.meldAan("sam@mdk.example.test", "x")
        assertEquals("x", Api(s).get("log/doelen")["vandaag"].tekst)
        assertEquals(2, nep.aantal("/api/v2/log/doelen"))
    }

    @Test fun `geweigerd vernieuwen meldt af, geen verbinding niet`() = runBlocking {
        opslag.tekst = verlopen; geheugen.schrijf("voornaam-u1", "Sam")
        nep.bij("/db/auth/v1/token") { json("{}", 503) }
        val s = sessie(); s.start()
        assertEquals(Stand.AAN, s.stand.value); assertEquals("Sam", s.voornaam.value); assertNotNull(opslag.tekst)
        nep.bij("/db/auth/v1/token") { json("{}", 400) }
        val t = sessie(); t.start()
        assertEquals(Stand.UIT, t.stand.value); assertNull(opslag.tekst)
    }

    @Test fun `uitloggen tijdens het vernieuwen brengt de sessie niet terug`() = runBlocking {
        opslag.tekst = verlopen
        val bezig = CountDownLatch(1); val verder = CountDownLatch(1)
        nep.bij("/db/auth/v1/token") { bezig.countDown(); verder.await(); json(Nep.tokens(2)) }
        val s = sessie()
        val start = launch(Dispatchers.IO) { s.start() }
        bezig.await(); s.meldAf(); verder.countDown(); start.join()
        assertEquals(Stand.UIT, s.stand.value); assertNull(opslag.tekst); assertNull(s.tokens)
    }

    @Test fun `een scherm dat onderweg verdwijnt, verliest het nieuwe token niet`() = runBlocking {
        opslag.tekst = verlopen
        val bezig = CountDownLatch(1); val verder = CountDownLatch(1)
        nep.bij("/db/auth/v1/token") { bezig.countDown(); verder.await(); json(Nep.tokens(2)) }
        val s = sessie()
        val scherm = launch(Dispatchers.IO) { s.start() }
        bezig.await(); scherm.cancel(); verder.countDown(); scherm.join()
        assertEquals("r2", Tokens.lees(opslag.tekst)?.refresh)
    }

    @Test fun `na een tijdelijk wachtwoord eerst een eigen wachtwoord kiezen`() = runBlocking {
        nep.bij("/db/auth/v1/token") { json(Nep.tokens(tijdelijk = true)) }
        val s = sessie(); s.meldAan("sam@mdk.example.test", "x")
        assertEquals(Stand.KIES_WACHTWOORD, s.stand.value)
        assertEquals("De twee wachtwoorden zijn niet gelijk.", fout { s.kiesWachtwoord("12345678", "12345679") }.tekst)
        nep.bij("/db/auth/v1/user") { json("""{"error_code":"same_password"}""", 422) }
        assertEquals("Kies een ander wachtwoord dan je huidige.", fout { s.kiesWachtwoord("12345678", "12345678") }.tekst)
        nep.bij("/db/auth/v1/user") { json("""{"id":"u1"}""") }
        s.kiesWachtwoord("12345678", "12345678")
        assertEquals(Stand.AAN, s.stand.value); assertFalse(Tokens.lees(opslag.tekst)!!.tijdelijk)
    }

    @Test fun `de voornaam komt ook als het inlogscherm intussen verdwijnt`() = runBlocking {
        nep.bij("/db/auth/v1/token") { json(Nep.tokens()) }
        val bezig = CountDownLatch(1); val verder = CountDownLatch(1)
        nep.bij("/db/rest/v1/profiles") { bezig.countDown(); verder.await(); json("""[{"voornaam":"Sam"}]""") }
        val s = sessie()
        val scherm = launch(Dispatchers.IO) { s.meldAan("sam@mdk.example.test", "x") }
        bezig.await(); scherm.cancel(); verder.countDown(); scherm.join()
        assertEquals("Sam", s.voornaam.value)
    }
}
