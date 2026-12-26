package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Vegen en naar beneden trekken op de bladen van Progressie: "Jouw doelen" vraagt het eerst als je iets wijzigde, Delen gaat gewoon dicht. */
class ProgressieVeegTest : ProgressieProef() {
    private val vraag = "Stoppen zonder te bewaren?"; private val blad = "Laat een veld leeg"
    private val weg = listOf<Pair<String, () -> Unit>>("een veeg" to { veeg(0.7f) }, "naar beneden trekken" to { trekNeer("Jouw doelen") })
    private val gewicht get() = veld("Doelgewicht (kg)").performScrollTo()
    private fun open() { tik("Pas je doelen aan"); wacht(blad) }
    private fun opPlaats() = tot("terug op zijn plaats") { regel.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, "Jouw doelen"), true).fetchSemanticsNode().positionInRoot.x == 0f }

    @Test fun `niets gewijzigd, dan gaat het blad gewoon dicht`() {
        toon(server()); naarOnder(); tik("Jouw doelen")
        for ((hoe, doe) in weg) { open(); doe(); tot("dicht na $hoe") { !staat(blad) }; assertFalse(staat(vraag)); assertTrue(staat("Pas je doelen aan")) }
    }

    @Test fun `gewijzigd, dan komt eerst de vraag en staat het blad weer op zijn plaats`() {
        toon(server()); naarOnder(); tik("Jouw doelen"); open(); gewicht.performTextReplacement("77,5")
        for ((_, doe) in weg) {
            doe(); wacht(vraag); assertTrue(staat(blad)); opPlaats()
            tik("Verder invullen"); wachtWeg(vraag); assertEquals("77,5", gewicht.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
        }
        // Een veeg op de vraag zelf is verder invullen.
        veeg(0.7f); wacht(vraag); veeg(0.7f); wachtWeg(vraag); assertTrue(staat(blad))
        veeg(0.7f); wacht(vraag); tik("Niet bewaren"); wachtWeg(blad); assertTrue(geschreven("targets POST").isEmpty())
    }

    @Test fun `terwijl het bewaart, doen een veeg en trekken niets`() {
        val mag = CountDownLatch(1); val kern = server()
        nep.bij("/db/rest/v1/targets") { r -> if (r.method == "POST") { mag.await(20, TimeUnit.SECONDS); bewaard += "targets POST" to leesJson(r.body!!.utf8())!!; json("""[{"id":5}]""", 201) } else json("[$doelRij]") }
        toon(kern); naarOnder(); tik("Jouw doelen"); open(); gewicht.performTextReplacement("77,5"); tik("Doelen bewaren"); wacht("Doelen bewaren…")
        for ((_, doe) in weg) { doe(); assertTrue(staat(blad)); assertFalse(staat(vraag)); opPlaats() }
        mag.countDown(); wachtWeg(blad); assertEquals(1, geschreven("targets POST").size)
    }

    @Test fun `een veeg sluit het deelblad`() {
        toon(server()); naarOnder(); tikNaam("Delen"); tot("het blad") { staat(hasContentDescription("Sluiten")) }
        veeg(0.7f); tot("dicht") { !staat(hasContentDescription("Sluiten")) }
    }
}
