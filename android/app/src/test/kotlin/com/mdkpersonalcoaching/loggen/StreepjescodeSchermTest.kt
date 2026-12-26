package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.content.pm.PackageManager
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Een streepjescode overtypen of scannen (nr. 31). Het camerabeeld zelf is hier een stil vlak: dat vraagt een echt toestel. */
class StreepjescodeSchermTest : VoedingProef() {
    private val app get() = RuntimeEnvironment.getApplication()
    private val vragen = java.util.concurrent.CopyOnWriteArrayList<String>()
    private lateinit var gevonden: (String) -> Unit
    private lateinit var stuk: () -> Unit
    /** Hoeveel camerabeelden er nu staan, en hoeveel er ooit begonnen. */
    private var camera = 0; private var gestart = 0

    @Before fun camera() = shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true)

    private val reep = """{"status":"ok","item":{"id":"off_4006381333931","code":"4006381333931","name":"Chocoreep","brand":"Testmerk","source":"off","portie":{"grams":45,"unit":"g","display":"45 g"},"per100":{"kcal":500,"eiwit":6,"vet":28,"kh":55,"vezels":3},"macros":{"kcal":225,"eiwit":2.7,"vet":12.6,"kh":24.8,"vezels":1.4},"aliases":[]}}"""
    private fun open(antwoord: String = reep) {
        val k = voeding(); antwoordOpCode(antwoord)
        regel.setContent { CompositionLocalProvider(LocalCamerabeeld provides { m, g, s -> gevonden = g; stuk = s; DisposableEffect(Unit) { camera++; gestart++; onDispose { camera-- } }; Box(m.background(Color.DarkGray)) }) { Wortel(remember { k }) } }
        menu("Voeding"); plus("snacks"); tik("Streepjescode"); wacht("Cijfers onder de streepjes")
    }
    private fun antwoordOpCode(antwoord: String) = adres("/api/v2/food/product") { r -> vragen += r.url.queryParameter("code")!!; Nep.json("""{"ok":true,"data":$antwoord}""") }
    private fun cijfers() = veld("Cijfers onder de streepjes")

    @Test fun `de cijfers overtypen geeft het portieblad, en een foute code vraagt niets aan de server`() {
        open(); bekijk("v45-streepjescode"); cijfers().performTextInput("4006381333932"); tik("Product zoeken"); wacht("Deze streepjescode klopt niet. Kijk de cijfers na."); assertTrue(vragen.isEmpty()); bekijk("v45b-code-fout")
        cijfers().performTextReplacement("4 006381 333931"); tik("Product zoeken"); wacht("Chocoreep"); wacht("Bij je snacks, 225 kcal"); assertTrue(staat("1 portie")); assertTrue(staat("45 g")); assertEquals(listOf("4006381333931"), vragen.toList()); bekijk("v45c-gevonden")
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; gelogd[0]["data"]["items"].lijst.single().let { assertEquals(listOf("off", "4006381333931"), listOf("source", "sourceId").map { k -> it[k].tekst }); assertEquals(225.0, it["kcal"].getal!!, 0.0) }
    }

    @Test fun `staat het product er niet, dan vult de klant het etiket zelf in`() {
        open("""{"status":"not_found","item":null}"""); cijfers().performTextInput("96385074"); tik("Product zoeken"); wacht("Dit product staat niet in Open Food Facts. Vul het etiket zelf in."); bekijk("v46-niet-gevonden")
        antwoordOpCode("""{"status":"down","item":null}"""); tik("Product zoeken"); wacht("Merkproducten zoeken lukt nu niet.")
        zonder = true; tik("Product zoeken"); wacht("Dit kan alleen met internet."); assertFalse(staat("Etiket zelf invullen"))
        zonder = false; antwoordOpCode("""{"status":"incomplete","item":null}"""); tik("Product zoeken"); wacht("zonder bruikbare voedingswaarden"); tik("Etiket zelf invullen"); wacht("Eigen maaltijd")
    }

    @Test fun `scannen vraagt pas na een tik om de camera, en wie weigert kan verder`() {
        open(); tik("Streepjescode scannen"); antwoordCamera(false); wacht("De app mag de camera niet gebruiken."); bekijk("v47-geweigerd")
        tik("Open Instellingen"); assertEquals(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, shadowOf(app).nextStartedActivity.action)
        // Later mag het wel: het beeld komt, en een code die in het kader staat zoekt meteen het product.
        tik("Streepjescode scannen"); antwoordCamera(true); wacht("Hou de streepjescode in het kader."); beeld("v47b-camera")
        regel.runOnUiThread { gevonden("4006381333931") }; wacht("Chocoreep"); assertEquals(listOf("4006381333931"), vragen.toList())
    }

    @Test fun `een halve veeg laat de camera lopen, en terug van het product staat er geen bezig meer`() {
        shadowOf(app).grantPermissions(Manifest.permission.CAMERA); open(); tik("Streepjescode scannen"); wacht("Hou de streepjescode in het kader."); assertEquals(1, camera); assertEquals(1, gestart)
        veeg(0.2f, traag = true); wacht("Hou de streepjescode in het kader."); assertEquals("de camera loopt nog", 1, camera); assertEquals("en begon niet opnieuw", 1, gestart)
        regel.runOnUiThread { gevonden("4006381333931") }; wacht("Bij je snacks, 225 kcal"); assertEquals(0, camera)
        for ((hoe, terug) in wegenTerug("Streepjescode")) { terug(); wacht("Cijfers onder de streepjes"); assertFalse(hoe, staat("Product opzoeken…")); tik("Product zoeken"); wacht("Bij je snacks, 225 kcal") }
    }

    @Test fun `veegde je al terug, dan opent een product dat later gevonden wordt niet vanzelf`() {
        open(); val slot = CountDownLatch(1); adres("/api/v2/food/product") { slot.await(8, TimeUnit.SECONDS); Nep.json("""{"ok":true,"data":$reep}""") }
        cijfers().performTextInput("4006381333931"); tik("Product zoeken"); wacht("Product opzoeken…"); veeg(y = 0.9f); wacht("Mijn maaltijden"); slot.countDown(); Thread.sleep(400); regel.waitForIdle(); assertTrue(staat("Mijn maaltijden")); assertFalse(staat("Bij je snacks, 225 kcal"))
        tik("Streepjescode"); wacht("Cijfers onder de streepjes"); assertFalse(staat("Product opzoeken…"))
    }

    @Test fun `een camera die niet start zegt dat, en het kruisje sluit het beeld`() {
        shadowOf(app).grantPermissions(Manifest.permission.CAMERA); open(); tik("Streepjescode scannen"); wacht("Hou de streepjescode in het kader."); tikNaam("Camera sluiten"); wacht("Cijfers onder de streepjes")
        tik("Streepjescode scannen"); wacht("Hou de streepjescode"); regel.runOnUiThread { stuk() }; wacht("De camera start niet. Kies een foto van de streepjescode, of typ de cijfers over.")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `zonder camera, op een smal toestel met grote letters`() {
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, false); open(); wacht("Neem een scherpe foto van de streepjes"); assertFalse(staat("Streepjescode scannen")); bekijk("v48-zonder-camera-smal")
    }
}
