package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Meer en de pagina's erachter (nr. 22, D15). Account staat in AccountTest. */
class MeerTest : SchermProef() {
    private val hulp = """{"versie":1,"mail":"hulp@mdk.example.test","vragen":[{"nl":{"v":"Hoe log ik een training?","a":"Open Training, tik op je training en vul je sets in."},"en":{"v":"How do I log a workout?","a":"Open Training."}},{"nl":{"v":"Wie ziet wat ik log?","a":"Jij en je coach."}}]}"""

    @Test fun `zeven rijen, elk met een korte regel`() {
        val k = kern(); tabel("feedback") { """[{"log_date":"2026-12-10"}]""" }; tabel("klant_kenmerken") { """[{"geslacht":"man","geboortejaar":1988,"beroep":"Leerkracht"}]""" }
        toon(k); tik("Meer"); wacht("Laatste bericht op 10 december"); wacht("Man, 1988"); beeld("m1-meer")
        listOf("Van je coach", "Hulp", "Over jou", "Gezondheidsgegevens", "Wat het MDK’tje mag zien", "Account en gegevens", "Privacy", "Uitloggen").forEach { assertTrue(it, staat(it)) }
        // Dagboek en Metingen staan er niet meer: enkel nog op het beginscherm en bij Progressie.
        assertFalse(staat("Metingen")); assertFalse(staat("Dagboek"))
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `Meer op een smal toestel met grote letters`() {
        val k = kern(); toon(k); tik("Meer"); wacht("Nog geen berichten"); beeld("m1b-meer-smal")
        doe(hasText("sam@mdk.example.test", substring = true)).performScrollTo(); beeld("m1c-meer-smal-onderaan")
    }

    @Test fun `de feedback van de coach gaat open vanuit Meer, en terug naar Meer`() {
        val k = kern(); tabel("feedback") { """[{"id":1,"log_date":"2026-12-10","status":"published","data":{"text":"Mooie week, Sam."}}]""" }
        toon(k); tik("Meer"); tik("Van je coach", true); wacht("Mooie week, Sam."); beeld("m2-coach"); tikNaam("Terug naar Meer"); wacht("Hoe werkt het, of iets werkt niet")
    }

    @Test fun `Hulp klapt een antwoord open en Mail ons opent de mailapp`() {
        val k = kern(); nep.bij("/data/hulp.json") { json(hulp) }
        toon(k); tik("Meer"); tik("Hulp", true); wacht("Wie ziet wat ik log?"); assertFalse(staat("vul je sets in"))
        tik("Hoe log ik een training?"); wacht("vul je sets in"); beeld("m3-hulp"); tik("Mail ons")
        val mail = shadowOf(regel.activity).nextStartedActivity
        assertEquals("mailto", mail.data!!.scheme); assertTrue(mail.dataString!!.startsWith("mailto:hulp@mdk.example.test?subject=Vraag%20over%20de%20app%20(Android"))
        assertFalse("geen knop naar Skool", staat("Skool"))
    }

    @Test fun `zonder de vragen staat er wat je kan doen, en Mail ons blijft`() {
        val k = kern(); toon(k); tik("Meer"); tik("Hulp", true); wacht("De vragen laden niet."); wacht("Mail ons"); beeld("m3b-hulp-fout")
        nep.bij("/data/hulp.json") { json(hulp) }; tik("Opnieuw proberen"); wacht("Hoe log ik een training?")
    }

    @Test fun `Hulp leest de taal van de app, met Nederlands als vangnet`() {
        val en = HulpInhoud.lees(hulp, "en")!!
        assertEquals(listOf("How do I log a workout?", "Wie ziet wat ik log?"), en.vragen.map { it.first }); assertEquals("hulp@mdk.example.test", en.mail)
        assertNull(HulpInhoud.lees("""{"vragen":[]}""")); assertNull(HulpInhoud.lees("geen json"))
        assertEquals(HulpInhoud.MAIL, HulpInhoud.lees("""{"mail":"geen adres","vragen":[{"nl":{"v":"a","a":"b"}}]}""", "nl")!!.mail)
    }

    @Test fun `Over jou kijkt je geboortejaar na en bewaart je rij`() {
        val k = kern(); var rij = "[]"
        nep.bij("/db/rest/v1/klant_kenmerken") { r ->
            if (r.method == "GET") json(rij) else { val b = r.body!!.utf8(); bewaard += "klant_kenmerken ${r.method}" to leesJson(b)!!; if (r.method == "PATCH" && rij == "[]") json("[]") else { rij = "[$b]"; json(rij, 201) } }
        }
        toon(k); tik("Meer"); tik("Over jou", true); veld("Geboortejaar").performTextInput("88"); tik("Vrouw"); tik("Bewaren"); wacht("Vul je geboortejaar in met vier cijfers, bijvoorbeeld 1990.")
        assertTrue(geschreven("klant_kenmerken POST").isEmpty())
        veld("Geboortejaar").performTextReplacement("1988"); veld("Beroep").performTextInput("  Verpleegkundige "); beeld("m4-over-jou"); tik("Bewaren"); wacht("Bewaard.")
        // Er was nog geen rij: eerst aanpassen (niets geraakt), dan toevoegen.
        val d = geschreven("klant_kenmerken POST").single(); assertEquals("vrouw", d["geslacht"].tekst); assertEquals(1988.0, d["geboortejaar"].getal!!, 0.0); assertEquals("Verpleegkundige", d["beroep"].tekst); assertEquals("u1", d["user_id"].tekst)
        tikNaam("Terug naar Meer"); wacht("Vrouw, 1988")
    }

    @Test fun `een schakelaar bewaart je keuze met de tekst die erbij stond, en springt terug als dat niet lukt`() {
        val k = kern(); tabel("consents") { """[{"id":1,"created_at":"2026-12-01T10:00:00Z","data":{"ai_vraag":"ja","ai_maaltijd":"ja","versie":"2026-11-26-anthropic"}}]""" }
        toon(k); tik("Meer"); tik("Wat het MDK’tje mag zien", true); wacht("MDK bewaart mijn gesprekken"); beeld("m5-mag-zien")
        val logboek = hasText("gebruiken mijn logboek", substring = true) and isToggleable()
        doe(logboek).performClick(); tot("keuze bewaard") { geschreven("consents POST").size == 1 }
        val d = geschreven("consents POST").single()["data"]; assertEquals("nee", d["ai_vraag"].tekst); assertEquals("2026-11-26-anthropic", d["versie"].tekst); assertNull(d["ai_maaltijd"].tekst)
        assertEquals(Toestemming.onderwerpen["ai_vraag"], d["scope_text"]["ai_vraag"].tekst)
        weg("/db/rest/v1/consents"); doe(hasText("AI bekijkt mijn foto", substring = true) and isToggleable()).performClick(); wacht("Geen verbinding"); beeld("m5b-mag-zien-fout")
        doe(hasText("AI bekijkt mijn foto", substring = true) and isToggleable() and androidx.compose.ui.test.isOn())
    }

    @Test fun `de privacytekst zonder verbinding zegt wat je kan doen`() {
        val k = kern(); toon(k); tik("Meer"); tik("Privacy", true); wacht("De privacytekst laadt niet."); beeld("m6-privacy-fout")
        assertTrue(privacyInApp("<html><head></head><main><h1>x</h1></main></html>").contains("h1,.terug{display:none}"))
    }

    @Test fun `kenmerken nakijken zoals op web`() {
        assertEquals(Kenmerken("man", 1990, "Kok"), Kenmerken.geldig("man", " 1990 ", " Kok ", 2026)); assertEquals(Kenmerken(), Kenmerken.geldig("", "", "  ", 2026))
        for (fout in listOf("19", "abcd", "2020", "1900")) assertTrue(fout, runCatching { Kenmerken.geldig("", fout, "", 2026) }.exceptionOrNull() is AppFout)
        assertEquals("Kok", Kenmerken(beroep = "Kok").regel); assertEquals("Geslacht, geboortejaar en beroep", Kenmerken().regel)
    }
}
