package com.mdkpersonalcoaching.loggen

import android.provider.Settings
import android.window.BackEvent
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Een vinger die van links naar rechts gaat. `deel`: hoe ver, van de breedte. `traag`: hij staat stil voor hij loslaat, dus zonder vaart. `tussen`: ms per stukje. */
fun TouchInjectionScope.naarRechts(deel: Float, traag: Boolean = false, van: Float = 0.12f, y: Float = 0.5f, schuin: Float = 0f, los: Boolean = true, tussen: Long = 14) {
    down(Offset(width * van, height * y)); val stappen = 12
    repeat(stappen) { moveBy(Offset(width * deel / stappen, width * deel * schuin / stappen), if (traag) 40 else tussen) }
    if (traag) repeat(6) { move(40) }
    if (los) up()
}

/** Het onderdeel zelf, met verzonnen schermen. In de echte app: TerugTest en PlusjeTerugTest. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w400dp-h800dp-320dpi", application = android.app.Application::class)
class TerugVegenTest {
    @get:Rule val regel = createAndroidComposeRule<ComponentActivity>()
    private var plek by mutableIntStateOf(3)
    private var terug = 0; private var getikt = 0
    private var weiger = false; private var glijdt by mutableStateOf(true)
    private val vorige get() = (plek - 1).takeIf { it > 0 }

    private fun toon(inhoud: @Composable (Int) -> Unit = { n -> Box(Modifier.fillMaxSize().testTag("scherm $n")) }) = regel.setContent {
        TerugVegen(plek, vorige, (1..plek).toList(), { terug++; if (!weiger) plek-- }, glijdt = glijdt) { inhoud(it) }
    }
    private fun veeg(deel: Float, traag: Boolean = false, van: Float = 0.12f, y: Float = 0.5f, schuin: Float = 0f, los: Boolean = true) { vinger { naarRechts(deel, traag, van, y, schuin, los) }; if (los) regel.waitForIdle() }
    /** Op het hele scherm. Staat er een cursor in een veld, dan heeft die zijn eigen venstertje. */
    private fun vinger(doe: TouchInjectionScope.() -> Unit) = regel.onAllNodes(isRoot()).onFirst().performTouchInput(doe)
    private fun links(tag: String) = with(regel.density) { regel.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().positionInRoot.x.toDp().value }
    private fun staat(tag: String) = regel.onAllNodes(hasTestTag(tag), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()

    @Test fun `het scherm volgt de vinger, en het vorige ligt er al onder`() {
        toon(); assertFalse("niets eronder zolang er niets beweegt", staat("scherm 2"))
        veeg(0.5f, los = false); regel.waitForIdle()
        // Het vorige scherm komt van -28 % (van 400) naar 0.
        val nu = links("scherm 3"); assertTrue("$nu", nu in 160f..200f); assertEquals((nu - 400) * 0.28f, links("scherm 2"), 1.5f)
        vinger { up() }; regel.waitForIdle(); assertEquals(2, plek); assertEquals(0f, links("scherm 2"), 0f); assertFalse(staat("scherm 3"))
    }

    @Test fun `niet ver genoeg veert terug, en daarna werkt alles nog`() {
        toon { n -> Box(Modifier.fillMaxSize().testTag("scherm $n").clickable { getikt = n }) }
        veeg(0.28f, traag = true); assertEquals(3, plek); assertEquals(0, terug); assertEquals(0f, links("scherm 3"), 0f); assertFalse(staat("scherm 2"))
        regel.onNodeWithTag("scherm 3").performClick(); assertEquals(3, getikt)
        regel.runOnUiThread { regel.activity.onBackPressedDispatcher.onBackPressed() }; regel.waitForIdle(); assertEquals(2, plek); assertEquals(1, terug)
    }

    @Test fun `ver genoeg of snel genoeg gaat terug, altijd maar een stap`() {
        toon(); veeg(0.4f, traag = true); assertEquals(2, plek); veeg(0.85f); assertEquals(1, plek); assertEquals(2, terug)
        // Op het begin is er niets om naar terug te gaan.
        veeg(0.85f); assertEquals(1, plek); assertEquals(2, terug); assertEquals(0f, links("scherm 1"), 0f)
    }

    @Test fun `een korte snelle veeg telt ook`() { toon(); vinger { naarRechts(0.2f, tussen = 7) }; regel.waitForIdle(); assertEquals(2, plek) }

    @Test fun `schuin of op en neer scrollt de lijst, en naar links doet niets`() {
        lateinit var rol: LazyListState
        toon { n -> val stand = rememberLazyListState(); if (n == plek) rol = stand; LazyColumn(Modifier.fillMaxSize().testTag("scherm $n"), stand) { items(80) { BasicText("rij $it", Modifier.fillMaxWidth().height(48.dp)) } } }
        vinger { down(center); repeat(10) { advanceEventTime(16); moveBy(Offset(24f, -40f)) }; up() }; regel.waitForIdle(); assertEquals(3, plek); val eerst = rol.firstVisibleItemIndex; assertTrue("de lijst schoof", eerst > 0)
        vinger { down(center); repeat(10) { advanceEventTime(16); moveBy(Offset(-40f, 0f)) }; up() }; regel.waitForIdle(); assertEquals(3, plek)
        // Begon de vinger met scrollen, dan blijft het scrollen, ook als hij daarna opzij gaat.
        vinger { down(center); repeat(5) { advanceEventTime(16); moveBy(Offset(0f, 30f)) }; repeat(8) { advanceEventTime(16); moveBy(Offset(40f, 0f)) }; up() }; regel.waitForIdle(); assertEquals(3, plek); assertEquals(0, terug)
    }

    @Test fun `een veeg mag op een knop beginnen, en dan gaat die knop niet af`() {
        toon { n -> Box(Modifier.fillMaxSize().testTag("scherm $n").clickable { getikt++ }) }
        veeg(0.5f); assertEquals(2, plek); assertEquals(0, getikt); regel.onNodeWithTag("scherm 2").performClick(); assertEquals(1, getikt)
    }

    @Test fun `de lijst en het ingevulde van het vorige scherm staan er nog`() {
        toon { n ->
            val stand = rememberLazyListState(); var tekst by rememberSaveable { mutableStateOf("") }
            Column(Modifier.fillMaxSize().testTag("scherm $n")) { BasicTextField(tekst, { tekst = it }, Modifier.fillMaxWidth().height(50.dp).testTag("veld $n")); LazyColumn(Modifier.fillMaxSize().testTag("lijst $n"), stand) { items(80) { BasicText("$n-$it", Modifier.fillMaxWidth().height(48.dp)) } } }
        }
        regel.onNodeWithTag("veld 3").performTextInput("kwark"); vinger { down(center); repeat(10) { advanceEventTime(16); moveBy(Offset(0f, -60f)) }; up() }; regel.waitForIdle()
        val stond = regel.onAllNodes(hasText("3-0")).fetchSemanticsNodes(); assertTrue("ver naar beneden", stond.isEmpty())
        regel.runOnUiThread { plek = 4 }; regel.waitForIdle(); veeg(0.6f); assertEquals(3, plek)
        assertTrue("kwark staat er nog", regel.onAllNodes(hasText("kwark")).fetchSemanticsNodes().isNotEmpty()); assertTrue("en de lijst staat waar ze stond", regel.onAllNodes(hasText("3-0")).fetchSemanticsNodes().isEmpty())
        // Wie verder teruggaat en opnieuw komt, begint vers.
        veeg(0.6f); assertEquals(2, plek); regel.runOnUiThread { plek = 3 }; regel.waitForIdle(); assertTrue(regel.onAllNodes(hasText("kwark")).fetchSemanticsNodes().isEmpty())
    }

    @Test fun `niet vanaf een schuif, en niet vanaf een veld waarin je typt en waar iets in staat`() {
        toon { n ->
            var tekst by rememberSaveable { mutableStateOf("") }
            Column(Modifier.fillMaxSize().testTag("scherm $n")) { Box(Modifier.fillMaxWidth().height(60.dp).testTag("schuif $n").eigenVeeg()); BasicTextField(tekst, { tekst = it }, Modifier.fillMaxWidth().height(60.dp).typVeeg(tekst.isNotEmpty()).testTag("veld $n")) }
        }
        veeg(0.7f, y = 30f / 800); assertEquals("op de schuif", 3, plek)
        regel.onNodeWithTag("veld 3").performTextInput("havermout"); regel.onNodeWithTag("veld 3").assertIsFocused(); veeg(0.7f, y = 90f / 800); assertEquals("in het veld", 3, plek)
        veeg(0.7f); assertEquals("ernaast mag wel", 2, plek)
        // Een leeg veld, of een veld waar je niet in typt, houdt niets tegen.
        regel.onNodeWithTag("veld 2").performClick(); veeg(0.7f, y = 90f / 800); assertEquals("leeg veld", 1, plek)
    }

    @Test fun `twee vingers of een onderbroken veeg gaan niet terug`() {
        toon(); vinger { down(0, Offset(60f, 400f)); down(1, Offset(120f, 500f)); repeat(10) { advanceEventTime(16); updatePointerBy(0, Offset(40f, 0f)); updatePointerBy(1, Offset(40f, 0f)); move() }; up(0); up(1) }; regel.waitForIdle(); assertEquals(3, plek)
        veeg(0.6f, los = false); vinger { cancel() }; regel.waitForIdle(); assertEquals(3, plek); assertEquals(0, terug); assertEquals(0f, links("scherm 3"), 0f)
    }

    @Test fun `een tweede vinger tijdens de veeg laat het scherm niet half staan`() {
        toon { n -> Box(Modifier.fillMaxSize().testTag("scherm $n").clickable { getikt = n }) }
        // De eerste vinger beslist: hij gaat door en laat los, en het scherm is weg, ook al ligt de tweede er nog.
        veeg(0.4f, los = false); vinger { down(1, Offset(500f, 900f)); repeat(4) { advanceEventTime(16); updatePointerBy(0, Offset(30f, 0f)); updatePointerBy(1, Offset(-20f, 40f)); move() }; up(0) }; regel.waitForIdle()
        assertEquals(2, plek); assertEquals(1, terug); assertEquals(0f, links("scherm 2"), 0f); vinger { up(1) }; regel.waitForIdle(); assertEquals(2, plek); assertEquals("de tweede vinger tikt niets aan", 0, getikt)
        // Te vroeg losgelaten: het veert helemaal terug, en daarna werkt alles nog.
        veeg(0.2f, traag = true, los = false); vinger { down(1, Offset(500f, 900f)); advanceEventTime(200); up(0) }; regel.waitForIdle(); assertEquals(2, plek); assertEquals(0f, links("scherm 2"), 0f); vinger { up(1) }; regel.waitForIdle()
        regel.onNodeWithTag("scherm 2").performClick(); assertEquals(2, getikt); veeg(0.6f); assertEquals(1, plek)
    }

    @Test fun `gaat je vinger al terug naar links, dan blijf je`() {
        toon()
        // Voorbij de helft, en dan duidelijk terug: 12 pixels per 14 ms is ruim 400 dp per seconde.
        veeg(0.7f, los = false); vinger { repeat(8) { moveBy(Offset(-12f, 0f), 14) }; up() }; regel.waitForIdle(); assertEquals(3, plek); assertEquals(0, terug); assertEquals(0f, links("scherm 3"), 0f)
        // Een vinger die nauwelijks beweegt bij het loslaten, telt gewoon.
        veeg(0.7f, los = false); vinger { repeat(8) { moveBy(Offset(-1f, 0f), 14) }; up() }; regel.waitForIdle(); assertEquals(2, plek); assertEquals(1, terug)
    }

    @Test fun `wat eronder ligt, neemt het toetsenbord niet`() {
        var typt = 0
        toon { n -> val hier = remember { FocusRequester() }; LaunchedEffect(Unit) { hier.requestFocus() }; BasicTextField("", { }, Modifier.fillMaxSize().testTag("scherm $n").focusRequester(hier).onFocusChanged { if (it.isFocused) typt = n else if (typt == n) typt = 0 }) }
        regel.waitForIdle(); assertEquals(3, typt); veeg(0.4f, los = false); regel.waitForIdle(); assertTrue(staat("scherm 2")); assertEquals("het toetsenbord ging dicht", 0, typt)
        vinger { up() }; regel.waitForIdle(); assertEquals(2, plek); assertEquals("en het springt niet weer open", 0, typt); regel.onNodeWithTag("scherm 2").performClick(); assertEquals(2, typt)
    }

    @Test fun `een snelle tik na de veeg raakt het scherm eronder niet`() {
        toon { n -> Box(Modifier.fillMaxSize().testTag("scherm $n").clickable { getikt = n }) }
        regel.mainClock.autoAdvance = false
        vinger { naarRechts(0.5f) }; regel.mainClock.advanceTimeByFrame(); regel.mainClock.advanceTimeByFrame()
        vinger { click(center) }; regel.mainClock.advanceTimeByFrame(); assertEquals("nog onderweg: de tik telt niet", 0, getikt)
        regel.mainClock.autoAdvance = true; regel.waitForIdle(); assertEquals(2, plek); assertEquals(1, terug); assertEquals(0, getikt)
        regel.onNodeWithTag("scherm 2").performClick(); assertEquals(2, getikt)
    }

    @Test fun `wil het scherm niet weg, dan komt het terug`() {
        weiger = true; toon(); veeg(0.6f); assertEquals(3, plek); assertEquals(1, terug); assertEquals(0f, links("scherm 3"), 0f); weiger = false; veeg(0.6f); assertEquals(2, plek)
    }

    @Test fun `stelt een scherm eerst een vraag, dan veert het meteen terug`() {
        glijdt = false; weiger = true; toon(); veeg(0.6f); assertEquals(1, terug); assertEquals(3, plek); assertEquals(0f, links("scherm 3"), 0f)
    }

    @Test fun `zonder animaties gaat het terug zonder schuiven`() {
        Settings.Global.putFloat(regel.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        toon(); veeg(0.6f, los = false); regel.waitForIdle(); assertEquals("het scherm blijft staan", 0f, links("scherm 3"), 0f); assertFalse(staat("scherm 2")); vinger { up() }; regel.waitForIdle(); assertEquals(2, plek); assertEquals(1, terug)
        veeg(0.2f, traag = true); assertEquals("te kort", 2, plek)
        Settings.Global.putFloat(regel.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }

    // --- de knop en de veeg van het toestel

    private fun toestel(doe: OnBackPressedDispatcher.() -> Unit) { regel.runOnUiThread { regel.activity.onBackPressedDispatcher.doe() }; regel.waitForIdle() }
    private fun gebaar(ver: Float) = BackEventCompat(20f, 600f, ver, BackEvent.EDGE_LEFT)

    @Test fun `de systeemknop gaat evenveel stappen terug als de veeg`() {
        toon(); toestel { onBackPressed() }; assertEquals(2, plek); toestel { onBackPressed() }; assertEquals(1, plek); assertEquals(2, terug)
        assertFalse("op het begin sluit het toestel de app", regel.activity.onBackPressedDispatcher.hasEnabledCallbacks())
    }

    @Test fun `de systeemveeg beweegt mee, en is ook maar een stap`() {
        toon(); toestel { dispatchOnBackStarted(gebaar(0f)) }; toestel { dispatchOnBackProgressed(gebaar(0.4f)) }
        assertEquals(160f, links("scherm 3"), 2f); assertTrue("het vorige scherm ligt eronder", staat("scherm 2"))
        toestel { onBackPressed() }; assertEquals(2, plek); assertEquals(1, terug); assertEquals(0f, links("scherm 2"), 0f)
    }

    @Test fun `een afgebroken systeemveeg verandert niets, en de knop werkt daarna nog`() {
        toon(); toestel { dispatchOnBackStarted(gebaar(0f)) }; toestel { dispatchOnBackProgressed(gebaar(0.7f)) }; toestel { dispatchOnBackCancelled() }
        assertEquals(3, plek); assertEquals(0, terug); assertEquals(0f, links("scherm 3"), 0f); toestel { onBackPressed() }; assertEquals(2, plek); assertEquals(1, terug)
    }

    // --- in elkaar

    @Test fun `van binnen naar buiten, een stap per veeg en per druk op de knop`() {
        var binnen by mutableIntStateOf(2); var eigen = 0
        toon { n ->
            // Een eigen BackHandler op een pagina doet hier niets: anders telt een druk op de knop dubbel.
            BackHandler { eigen++ }
            if (n < 3) Box(Modifier.fillMaxSize().testTag("scherm $n"))
            else TerugVegen(binnen, (binnen - 1).takeIf { it > 0 }, (1..binnen).toList(), { binnen-- }, sleutel = { "b$it" }) { Box(Modifier.fillMaxSize().testTag("binnen $it")) }
        }
        veeg(0.6f); assertEquals("eerst de stap binnen het scherm", 1 to 3, binnen to plek); veeg(0.6f); assertEquals(1 to 2, binnen to plek); assertEquals(1, terug)
        regel.runOnUiThread { plek = 3; binnen = 2 }; regel.waitForIdle()
        toestel { onBackPressed() }; assertEquals(1 to 3, binnen to plek); toestel { onBackPressed() }; assertEquals(1 to 2, binnen to plek); assertEquals(2, terug); assertEquals(0, eigen)
    }
}
