package com.mdkpersonalcoaching.loggen

import android.content.Intent
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** De Kookboek-kaart en hoe ze opent: aangemeld, langs dezelfde weg als op de iPhone (kookboek/handoff). */
class KookboekTest : VoedingProef() {
    private val goed = "https://kookboek.meerdankrachttraining.com/?op=handoff&token_hash=abc123&type=magiclink"

    @Test fun `alleen een echt inlogadres gaat open`() {
        assertEquals(goed, KookboekWeg.geldig(goed)); assertEquals("http://127.0.0.1:4173/?op=handoff&token_hash=x", KookboekWeg.geldig("http://127.0.0.1:4173/?op=handoff&token_hash=x"))
        for (fout in listOf(null, "", "javascript:alert(1)", "http://kookboek.example.test/?op=handoff&token_hash=x", "https://kookboek.example.test/?op=handoff", "https://kookboek.example.test/?op=iets&token_hash=x", "https://kookboek.example.test/?op=handoff&token_hash=")) assertNull(fout, KookboekWeg.geldig(fout))
    }

    @Test fun `de kaart opent het kookboek in de browser, aangemeld`() {
        val vragen = AtomicInteger(); val k = voeding(); dienst("kookboek/handoff") { vragen.incrementAndGet(); """{"url":"$goed"}""" }; toonVoeding(k)
        tikNaam("Makkelijk doelgericht koken. Kookboek"); wacht("Het kookboek opent nu."); beeld("v49-kookboek")
        val app = shadowOf(RuntimeEnvironment.getApplication()); app.nextStartedActivity.let { assertEquals(Intent.ACTION_VIEW, it.action); assertEquals(goed, it.dataString) }
        assertEquals(1, vragen.get()); tik("Kookboek opnieuw openen"); tot("tweede keer") { vragen.get() == 2 }; tot("weer open") { app.nextStartedActivity?.dataString == goed }
        tik("Terug naar vandaag"); wachtWeg("Het kookboek opent nu."); menu("Voeding"); wacht("Havermout, magere kwark, banaan")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `lukt het niet, dan is er altijd een uitweg`() {
        val k = voeding(); weigert("kookboek/handoff", "KOOKBOEK_NOT_CONFIGURED", "Niet ingesteld.", 503); toonVoeding(k); tikNaam("Makkelijk doelgericht koken. Kookboek"); wacht("Probeer het straks opnieuw."); bekijk("v49b-kookboek-niet-klaar")
        tik("Open het kookboek"); assertEquals("https://kookboek.meerdankrachttraining.com/login.html", shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity.dataString)
        assertTrue(KookboekWeg.melding("RATE_LIMITED").titel.isNotEmpty())
    }

    @Test fun `zonder verbinding en met een fout adres gaat er niets open`() {
        val k = voeding(); dienst("kookboek/handoff") { """{"url":"https://kookboek.example.test/zomaar"}""" }; toonVoeding(k); tikNaam("Makkelijk doelgericht koken. Kookboek"); wacht("Logde je al eerder in het kookboek in"); assertNull(shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity)
        tik("Terug naar vandaag"); menu("Voeding"); zonder = true; tikNaam("Makkelijk doelgericht koken. Kookboek"); wacht("Controleer je internetverbinding en probeer opnieuw."); assertNull(shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity)
    }
}
