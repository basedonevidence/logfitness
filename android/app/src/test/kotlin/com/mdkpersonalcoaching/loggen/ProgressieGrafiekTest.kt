package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tikken op een grafiek kiest, nog eens tikken wist, en een veeg doet geen van beide. Alle cijfers zijn verzonnen. */
class ProgressieGrafiekTest : SchermProef() {
    private var waarden by mutableStateOf(listOf(120.0, 0.0, 180.0, 140.0)); private var dagen by mutableStateOf(listOf("maandag", "dinsdag", "woensdag", "donderdag"))
    private var geveegd = 0f
    private fun staven() = regel.setContent {
        // Zoals in de schil: rond de grafiek zit wat op een veeg opzij wacht.
        Box(Modifier.draggable(rememberDraggableState { geveegd += it }, Orientation.Horizontal).padding(16.dp)) { GroteStaven(waarden.mapIndexed { i, w -> Staaf(w, if (w > 0) "${w.toInt()} g" else "niets gelogd", dagen[i], nu = i == waarden.lastIndex) }, "Eiwit per dag", "maandag", "donderdag", doel = 160.0) }
    }
    private val grafiek get() = regel.onNode(hasContentDescription("Eiwit per dag"))
    private fun vakje() = regel.runOnIdle { grafiek.fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription) }
    private fun raak(doe: TouchInjectionScope.() -> Unit) { grafiek.performTouchInput(doe); regel.waitForIdle() }

    @Test fun `elke staaf is tikbaar over de hele kolom, ook een lege dag`() {
        staven(); assertEquals("", vakje())
        raak { click(percentOffset(0.1f, 0.3f)) }; assertEquals("120 g, maandag", vakje())
        // Een lege dag heeft bijna geen staaf: hoog in de kolom tikken volstaat.
        raak { click(percentOffset(0.4f, 0.1f)) }; assertEquals("niets gelogd, dinsdag", vakje()); beeld("77-staaf-leeg")
        raak { click(percentOffset(0.95f, 0.7f)) }; assertEquals("140 g, donderdag", vakje())
    }

    @Test fun `nog eens tikken op dezelfde staaf, en het vakje is weg`() { staven(); raak { click(percentOffset(0.6f, 0.5f)) }; assertEquals("180 g, woensdag", vakje()); raak { click(percentOffset(0.7f, 0.2f)) }; assertEquals("", vakje()) }

    @Test fun `een veeg kiest niets, opzij niet en omlaag niet`() {
        staven()
        raak { swipe(percentOffset(0.1f, 0.5f), percentOffset(0.8f, 0.5f), 200) }; assertEquals("", vakje()); assertTrue("de grafiek eet de veeg op", geveegd > 400)
        raak { swipe(percentOffset(0.3f, 0.2f), percentOffset(0.3f, 0.9f), 200) }; assertEquals("", vakje())
        // Ook niet als de veeg halfweg terugkomt tot waar ze begon.
        raak { down(percentOffset(0.6f, 0.5f)); moveBy(Offset(200f, 0f)); moveBy(Offset(-190f, 0f)); up() }; assertEquals("", vakje())
        // Wat gekozen is, blijft staan tijdens een veeg.
        raak { click(percentOffset(0.1f, 0.5f)) }; raak { swipe(percentOffset(0.6f, 0.5f), percentOffset(0.9f, 0.5f), 200) }; assertEquals("120 g, maandag", vakje())
    }

    @Test fun `andere waarden bij dezelfde dagen laten de keuze staan, andere dagen niet`() {
        staven(); raak { click(percentOffset(0.6f, 0.5f)) }; assertEquals("180 g, woensdag", vakje())
        waarden = listOf(1.0, 2.0, 3.0, 4.0); assertEquals("3 g, woensdag", vakje()); dagen = dagen.reversed(); assertEquals("", vakje())
    }

    @Test fun `een schermlezer hoort eerst de zin en gaat dan van waarde naar waarde`() {
        staven(); val knoop = grafiek.fetchSemanticsNode().config; assertEquals(listOf("Eiwit per dag"), knoop[SemanticsProperties.ContentDescription]); assertTrue(SemanticsActions.SetProgress in knoop)
        grafiek.performSemanticsAction(SemanticsActions.SetProgress) { it(3f) }; assertEquals("140 g, donderdag", vakje()); grafiek.performSemanticsAction(SemanticsActions.SetProgress) { it(2f) }; assertEquals("180 g, woensdag", vakje())
    }

    @Test fun `een schermlezer kan ook een lege dag kiezen, en dan staat er enkel de dag`() {
        val reeksen = PStof.macros.map { s -> Reeks(s.id, s.naam, s.kleur, listOf(100.0, null, 130.0, 90.0)) }
        regel.setContent { Box(Modifier.padding(16.dp)) { GroteLijnen(reeksen, dagen, "g", "Eiwit per dag", "maandag", "donderdag") { "${it.toInt()} g" } } }
        grafiek.performSemanticsAction(SemanticsActions.SetProgress) { it(1f) }; assertEquals("dinsdag", vakje())
        // Echt tekenen: een fout in de grafiek zelf valt pas dan op.
        regel.runOnIdle { regel.activity.window.decorView.run { draw(Canvas(Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888))) } }; beeld("77-lijnen-lege-dag")
    }

    @Test fun `vier lijnen samen geven een kaartje met de datum en alle waarden, en een lege dag wordt overgeslagen`() {
        val reeksen = PStof.macros.mapIndexed { nr, s -> Reeks(s.id, s.naam, s.kleur, listOf(100.0 + nr, null, 130.0 + nr, 90.0 + nr)) }
        regel.setContent { Box(Modifier.padding(16.dp)) { GroteLijnen(reeksen, dagen, "g", "Eiwit per dag", "maandag", "donderdag", uitgelicht = "kh") { "${it.toInt()} g" } } }
        raak { click(percentOffset(0.99f, 0.5f)) }; assertEquals("donderdag, Eiwit 90 g, Koolhydraten 91 g, Vet 92 g, Vezels 93 g", vakje()); beeld("77-lijnen-rechts")
        // Dinsdag is leeg: de dichtste dag waar iets staat, is woensdag of maandag.
        raak { click(percentOffset(0.36f, 0.5f)) }; assertEquals("maandag, Eiwit 100 g, Koolhydraten 101 g, Vet 102 g, Vezels 103 g", vakje()); beeld("77-lijnen-links")
        raak { click(percentOffset(0.2f, 0.5f)) }; assertEquals("", vakje())
    }
}
