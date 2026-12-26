package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Het MDK'tje begint het gesprek (werklijst nr. 7), en vraagt in gewone taal om toestemming (nr. 13). */
class ChatOpeningTest : SchermProef() {
    private val vragen = java.util.concurrent.CopyOnWriteArrayList<JsonElement>()
    private var toestemming = true

    private fun begin(openingen: String?, gesprekken: String = "[]") {
        val kern = kern()
        tabel("mdktje_gesprekken") { gesprekken }; tabel("consents")
        if (openingen != null) api("log/opening") { """{"ok":true,"data":{"openingen":$openingen}}""" }
        api("vraag/status") { """{"ok":true,"data":{"beschikbaar":true,"toestemming":$toestemming,"voorstellen":false,"foto":true,"rest":9}}""" }
        api("vraag/chat") { vragen += it!!; """{"ok":true,"data":{"antwoord":"Dat is goed. Begin rustig.","rest":8}}""" }
        toon(kern); tikNaam("Jouw MDK’tje", deel = true)
    }
    private fun vraag(tekst: String) { veld("Jouw vraag").performTextInput(tekst); tikNaam("Verstuur") }

    private val dag = """[{"soort":"training","tekst":"Hey Sam, Full Body A is je volgende training. Past die vandaag?"},{"soort":"voeding","tekst":"Hey Sam, je hebt vandaag nog 1.449 kcal. Zal ik iets voorstellen voor vanavond?"},{"soort":"later","tekst":"Waarmee kan ik nog helpen, Sam?"}]"""

    @Test fun `het gesprek begint met één bericht, en dezelfde soort staat er maar één keer per dag`() {
        begin(dag); wacht("Full Body A is je volgende training"); doe(hasContentDescription("Eten loggen")); beeld("c1-opening")
        assertFalse(staat("Zal ik iets voorstellen")); assertTrue("er gaat niets weg voor de klant iets vraagt", vragen.isEmpty())
        // De openingszin gaat mee met de eerste vraag, zodat "ja" begrepen wordt. Daarna niet meer.
        vraag("Ja"); wacht("Begin rustig."); beeld("c2-antwoord")
        assertEquals("Hey Sam, Full Body A is je volgende training. Past die vandaag?", vragen.single()["opening"].tekst); assertEquals(1, vragen.single()["messages"].lijst.size)
        vraag("Hoe lang duurt het?"); tot("tweede vraag") { vragen.size == 2 }; assertFalse("opening" in (vragen[1] as JsonObject))
        // Een nieuw gesprek: het volgende onderwerp, en als alles getoond is de gewone zin.
        tik("Gesprekken"); tik("Nieuw gesprek"); wacht("je hebt vandaag nog 1.449 kcal")
        tikNaam("MDK Personal Coaching", deel = true); tikNaam("Jouw MDK’tje", deel = true); wacht("Waarmee kan ik nog helpen, Sam?")
    }

    @Test fun `een oudere server zonder openingszin - het welkom van voorheen, en geen onbekend veld in de vraag`() {
        begin(null); wacht("Hey Sam, ik ben jouw MDK’tje. Stel me je vraag over voeding of training."); vraag("Hoeveel eiwit?"); wacht("Begin rustig.")
        assertEquals(setOf("messages"), (vragen.single() as JsonObject).keys)
    }

    @Test fun `zonder toestemming staat er enkel de vraag, erna begint het gesprek`() {
        toestemming = false; begin(dag); wacht(vraagt("Mag ik je logboek lezen? Dan denk ik mee over je training en je eten.")); assertFalse(staat("Full Body A is je volgende"))
        toestemming = true; tik("MDK’tje aanzetten"); wacht("Full Body A is je volgende training"); assertEquals("ja", geschreven("consents POST").single()["data"]["ai_vraag"].tekst)
    }

    @Test fun `de uitleg opent de privacypagina, en Terug gaat naar Meer`() {
        toestemming = false; begin(dag); if (Toestemming.korteVraag) tik("Lees meer"); tik("Privacybeleid"); wacht("privacy"); beeld("c3-privacy")
        assertTrue(geschreven("consents POST").isEmpty())
    }

    @Test fun `welke zin er komt - de belangrijkste die er vandaag nog niet stond`() {
        val lijst = listOf(ChatOpening("training", "a"), ChatOpening("voeding", "b"), ChatOpening("later", "c"))
        assertEquals("a", ChatOpening.kies(lijst, emptySet())!!.tekst); assertEquals("b", ChatOpening.kies(lijst, setOf("training"))!!.tekst)
        assertEquals("c", ChatOpening.kies(lijst, setOf("training", "voeding", "later"))!!.tekst); assertNull(ChatOpening.kies(emptyList(), emptySet()))
        ChatOpening.onthoud(geheugen, "u1", "training", "2026-12-22"); ChatOpening.onthoud(geheugen, "u1", "voeding", "2026-12-22")
        assertEquals(setOf("training", "voeding"), ChatOpening.getoond(geheugen, "u1", "2026-12-22"))
        assertEquals("een nieuwe dag begint weer leeg", emptySet<String>(), ChatOpening.getoond(geheugen, "u1", "2026-12-23")); assertEquals(emptySet<String>(), ChatOpening.getoond(geheugen, "u2", "2026-12-22"))
    }

    @Test @Config(qualifiers = SMAL) fun `op een smal toestel past alles`() { begin(dag, """[{"id":"g1","titel":"Hoeveel eiwit heb ik nodig op een dag dat ik niet train?","updated_at":"2026-11-12T10:00:00Z"}]"""); wacht("Full Body A is je volgende"); beeld("c4-smal"); tik("Gesprekken"); wacht("12 november"); beeld("c5-smal-gesprekken") }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met grote letters`() {
        begin(dag); wacht("Full Body A is je volgende"); beeld("c6-groot"); vraag("Ja, dat past vandaag."); wacht("Begin rustig."); beeld("c7-groot-antwoord")
    }

    /** De titel van een gesprek mag met grote letters meer regels nemen; "Verwijder" staat er dan onder. */
    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `de gesprekken met de grootste letters`() {
        begin(dag, """[{"id":"g1","titel":"Hoeveel eiwit heb ik nodig op een rustdag?","updated_at":"2026-11-12T10:00:00Z"}]"""); wacht("Full Body A is je volgende"); tik("Gesprekken"); wacht("12 november"); beeld("c10-grootst-gesprekken")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `de vraag om toestemming op een smal toestel met grote letters`() {
        toestemming = false; begin(dag); wacht(vraagt("Mag ik je logboek lezen?")); beeld("c8-groot-toestemming")
        if (Toestemming.korteVraag) doe(hasText("Lees meer") and hasClickAction()).performScrollTo().performClick(); doe(hasText("MDK’tje aanzetten") and hasClickAction()).performScrollTo(); beeld("c9-groot-toestemming-open")
    }
}
