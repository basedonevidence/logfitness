package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

private const val VRAAG = "Stoppen zonder te bewaren?"

/** Het blad waarop een Kompas-lid zijn doelen zelf instelt: weggaan met iets wat nog niet bewaard is, vraagt het eerst. */
class ProgressieDoelenTest : ProgressieProef() {
    private fun open(kern: Kern = server()) { toon(kern); naarOnder(); tik("Jouw doelen"); tik("Pas je doelen aan"); wacht("Laat een veld leeg") }
    private val gewicht get() = veld("Doelgewicht (kg)").performScrollTo()
    private fun staatEr() = gewicht.fetchSemanticsNode().config[SemanticsProperties.EditableText].text
    private fun wijzig() = gewicht.performTextReplacement("77,5")
    /** Het blad aan zijn streepje naar beneden trekken. */
    private fun trek() { regel.onNode(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, "Jouw doelen"), true).performTouchInput { swipe(Offset(centerX, 11.dp.toPx()), Offset(centerX, 311.dp.toPx()), 250) }; regel.waitForIdle() }
    private fun wegen() = listOf<Pair<String, () -> Unit>>("het kruisje" to { tikNaam("Sluiten"); regel.waitForIdle() }, "de terugknop" to { dicht() }, "naar beneden trekken" to { trek() })

    @Test fun `staat er niets anders dan bij het openen, dan gaat het blad gewoon dicht`() {
        open(); beeld("71-doelen-kruisje")
        wegen().forEachIndexed { i, (naam, weg) ->
            if (i > 0) { tik("Pas je doelen aan"); wacht("Laat een veld leeg") }
            // Iets typen en weer terugzetten is niets wijzigen.
            wijzig(); gewicht.performTextReplacement("78,2"); weg(); tot("$naam sluit") { !staat("Laat een veld leeg") }; assertFalse(naam, staat(VRAAG))
        }
    }

    @Test fun `wijzigde je iets, dan vraagt elke weg naar buiten het eerst`() {
        open(); wijzig()
        wegen().forEachIndexed { i, (naam, weg) ->
            weg(); tot("$naam vraagt het") { staat(VRAAG) }; assertTrue(staat("Wat je hier invulde, gaat verloren.")); if (i == 0) beeld("71-doelen-stoppen")
            // Verder invullen, met de knop of door de vraag weg te doen: het blad staat er nog, met wat je typte.
            if (i == 0) tik("Verder invullen") else dicht()
            wachtWeg(VRAAG); assertEquals(naam, "77,5", staatEr())
        }
        tikNaam("Sluiten"); tik("Niet bewaren"); wachtWeg("Laat een veld leeg"); assertFalse(staat(VRAAG)); assertTrue(geschreven("targets POST").isEmpty())
        // De volgende keer staat er weer wat er bewaard was.
        tik("Pas je doelen aan"); wacht("Laat een veld leeg"); assertEquals("78,2", staatEr())
    }

    /** Een server die pas bewaart als het mag. */
    private fun traag(mag: CountDownLatch) = server().also {
        nep.bij("/db/rest/v1/targets") { r ->
            if (r.method != "POST") return@bij json("[$doelRij]")
            mag.await(20, TimeUnit.SECONDS)
            if (stuk) json("""{"message":"even niet"}""", 500) else { bewaard += "targets POST" to leesJson(r.body!!.utf8())!!; json("""[{"id":5}]""", 201) }
        }
    }
    private var stuk = false

    @Test fun `terwijl het bewaart, werkt enkel het kruisje, en het bewaren loopt door`() {
        val mag = CountDownLatch(1); open(traag(mag)); wijzig(); tik("Doelen bewaren"); wacht("Doelen bewaren…")
        wegen().drop(1).forEach { (naam, weg) -> weg(); assertTrue(naam, staat("Laat een veld leeg")); assertFalse(naam, staat(VRAAG)) }
        tikNaam("Sluiten"); wachtWeg("Laat een veld leeg"); assertFalse(staat(VRAAG))
        // Een blad dat je intussen opnieuw opende, blijft staan.
        tik("Pas je doelen aan"); wacht("Laat een veld leeg"); mag.countDown(); tot("bewaard") { geschreven("targets POST").size == 1 }
        repeat(10) { Thread.sleep(30); regel.waitForIdle(); assertTrue(staat("Laat een veld leeg")) }
    }

    @Test fun `lukt het bewaren niet, dan staat dat op het blad, of op de pagina als het blad al dicht is`() {
        stuk = true; val mag = CountDownLatch(1); open(traag(mag)); wijzig(); tik("Doelen bewaren"); wacht("Doelen bewaren…"); tikNaam("Sluiten"); wachtWeg("Laat een veld leeg"); assertFalse(staat("Doelen opslaan is mislukt."))
        mag.countDown(); wacht("Doelen opslaan is mislukt."); beeld("70-doelen-mislukt")
        tik("Pas je doelen aan"); wacht("Laat een veld leeg"); assertFalse(staat("Doelen opslaan is mislukt.")); wijzig(); tik("Doelen bewaren"); wacht("Doelen opslaan is mislukt."); assertTrue(staat("Laat een veld leeg")); assertEquals("77,5", staatEr()); beeld("71-doelen-mislukt")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `de titel, het kruisje en de vraag passen ook bij letters van 200 procent`() {
        open(); beeld("71-doelen-heel-groot"); wijzig(); doe(hasContentDescription("Sluiten")).performScrollTo(); tikNaam("Sluiten"); wacht(VRAAG); beeld("71-doelen-stoppen-heel-groot"); tik("Niet bewaren"); wachtWeg("Laat een veld leeg")
    }

    @Test fun `de vraag staat er ook in het Engels`() {
        val zinnen = listOf(VRAAG, "Wat je hier invulde, gaat verloren.", "Verder invullen", "Niet bewaren"); val app = org.robolectric.RuntimeEnvironment.getApplication()
        Taal.zet(app, "en"); try { assertEquals(listOf("Stop without saving?", "What you entered here will be lost.", "Keep editing", "Do not save"), zinnen.map { t(it) }) } finally { Taal.zet(app, "nl") }
    }
}
