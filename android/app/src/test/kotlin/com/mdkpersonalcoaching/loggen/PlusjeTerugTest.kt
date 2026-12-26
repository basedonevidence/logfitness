package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Het plusje bij een maaltijd (Max, 23/12/2026). Uit elke keuze brengen de knop bovenaan, een veeg en de knop van het
 * toestel de klant weer bij de vier keuzes, met wat hij zocht er nog in. Pas daar sluit een veeg het blad.
 */
class PlusjeTerugTest : VoedingProef() {
    private fun wegen(naar: String = "Lunch") = wegenTerug(naar)
    private fun knop(tekst: String) = staat(hasText(tekst, ignoreCase = true) and hasClickAction(), false)
    private fun gezocht() = zoekveld().fetchSemanticsNode().config[SemanticsProperties.EditableText].text
    private val open get() = staat("Zoek een product")
    private fun lunch(k: Kern = voeding()): Kern { toonVoeding(k); plus("lunch"); return k }

    /** Het eerste scherm: de vier keuzes, en de ene letter die al in het zoekveld stond. Vanaf twee letters staan er producten. */
    private fun bijDeVier(na: String, foto: String = "Foto") {
        tot("de vier keuzes na $na") { listOf("Beschrijf het", foto, "Streepjescode", "Mijn maaltijden").all(::knop) && !staatNaam("Terug naar ") }; assertEquals(na, "k", gezocht())
    }

    @Test fun `uit elke keuze kom je langs drie wegen weer bij de vier keuzes`() {
        lunch(); zoekveld().performTextInput("k")
        for ((keuze, daar) in listOf("Beschrijf het" to "Wat heb je gegeten?", "Streepjescode" to "Cijfers onder de streepjes", "Mijn maaltijden" to "Ontbijtbowl")) for ((hoe, terug) in wegen()) {
            tik(keuze); wacht(daar); tot("‹ Lunch bij $keuze") { staatNaam("Terug naar Lunch", false) && staatNaam("Sluiten", false) }
            // Een halve veeg veert terug: de knop bovenaan staat er nog, en werkt.
            veeg(0.2f, traag = true); assertTrue(staat(daar)); terug(); bijDeVier("$keuze met $hoe")
        }
        // Het kruisje sluit van overal meteen alles.
        tik("Beschrijf het"); wacht("Wat heb je gegeten?"); tikNaam("Sluiten"); wachtWeg("Wat heb je gegeten?"); assertFalse(open)
    }

    @Test fun `pas vanaf de vier keuzes sluit een veeg het blad`() {
        toonVoeding(voeding())
        for ((hoe, dicht) in listOf("een veeg" to { veeg() }, "de knop van het toestel" to { systeemTerug() }, "naar beneden trekken" to { trekNeer("Toevoegen aan lunch") }, "het kruisje" to { tikNaam("Sluiten") })) {
            plus("lunch"); assertFalse(staatNaam("Terug naar ")); tik("Mijn maaltijden"); wacht("Ontbijtbowl"); veeg(); wacht("Zoek een product"); assertTrue(knop("Mijn maaltijden"))
            dicht(); tot("dicht met $hoe") { !open }; assertTrue("$hoe: nog op Voeding", staat(vast("Gegeten 851 van 2.300")))
        }
    }

    @Test fun `van een portie, een recept en een eigen maaltijd kom je terug bij wat je zocht`() {
        lunch(); zoekveld().performTextInput("kip")
        for ((rij, daar) in listOf("Kipfilet gerookt" to "Toevoegen aan dag", "Kip wrap" to "Medium", "Zelf een maaltijd invoeren" to "Portie (g)")) for ((hoe, terug) in wegen()) {
            wacht("Kippenbouillon"); tikRij(rij); wacht(daar); terug(); tot("de lijst na $rij met $hoe") { staat("Kippenbouillon") && !staatNaam("Terug naar ") }; assertEquals("kip", gezocht())
        }
        // Leeg je het veld, dan staan de vier keuzes er weer.
        zoekveld().performTextReplacement("k"); bijDeVier("het zoeken")
    }

    @Test fun `ook van wat je vaak eet kom je terug bij de vier keuzes`() {
        vaak = """{"gisteren":null,"vaak":[{"naam":"Banaan","onder":"1 stuk, 105 kcal","kcal":105,"data":{"maaltijd":"lunch","items":[$banaan]}}]}"""
        lunch(); zoekveld().performTextInput("k")
        for ((hoe, terug) in wegen()) { tikRij("Banaan"); wacht("Bij je lunch, 105 kcal"); terug(); bijDeVier("Banaan met $hoe"); assertTrue(staat("Vaak bij je lunch")) }
    }

    @Test fun `Eigen maaltijd ligt een stap boven Mijn maaltijden`() {
        lunch(); zoekveld().performTextInput("k")
        for ((i, weg) in wegen("Mijn maaltijden").withIndex()) {
            tik("Mijn maaltijden"); wacht("Ontbijtbowl"); tik("Zelf een maaltijd invoeren"); wacht("Portie (g)"); assertFalse(staatNaam("Terug naar Lunch"))
            // Wat je er invulde, staat er de volgende keer nog.
            if (i == 0) { veld("Naam").performTextInput("Lasagne"); veld("Kcal").performTextInput("520") } else { veld("Naam").assert(hasText("Lasagne")); veld("Kcal").assert(hasText("520")) }
            weg.second(); tot("Mijn maaltijden met ${weg.first}") { staat("Ontbijtbowl") && staatNaam("Terug naar Lunch", false) }
            // Ook een portie van een bewaarde maaltijd ligt daarboven.
            tikRij("Ontbijtbowl"); wacht("Bij je lunch, 378 kcal"); weg.second(); tot("Mijn maaltijden met ${weg.first}") { staat("Ontbijtbowl") && staatNaam("Terug naar Lunch", false) }
            wegen()[i].second(); bijDeVier("Mijn maaltijden met ${weg.first}")
        }
    }

    /** Android vraagt een foto uit de bibliotheek; de klant kiest er een. */
    private fun kiesFoto() {
        lateinit var vraag: Intent; tot("de bibliotheek") { shadowOf(regel.activity).nextStartedActivityForResult?.let { vraag = it.intent; true } ?: false }
        val bestand = File.createTempFile("foto", ".jpg", map).apply { outputStream().use { Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it) } }
        shadowOf(regel.activity).receiveResult(vraag, Activity.RESULT_OK, Intent().setData(Uri.fromFile(bestand)))
    }

    @Test fun `van je foto kom je terug bij de vier keuzes, en ze wacht daar op je`() {
        val k = voeding(); magAI(); val gelezen = AtomicInteger()
        dienst("media/reserve") { """{"id":"foto-1","path":"u1/foto-1.jpg","owner_id":"u1","state":"reserved"}""" }; dienst("media/complete") { """{"state":"ready"}""" }; adres("/db/storage/v1/object/nutrition-photos/") { Nep.json("{}") }
        dienst("ai/meal") { gelezen.incrementAndGet(); """{"name":"Pasta","confidence":"medium","note":"","items":[{"name":"Spaghetti","grams":250,"kcal":395,"eiwit":14.5,"vet":2.3,"kh":77,"vezels":4.5}]}""" }
        lunch(k); zoekveld().performTextInput("k"); tik("Foto"); kiesFoto(); wacht("Bevestig porties"); veld("Gram Spaghetti").performTextReplacement("200"); wacht("316 kcal")
        for ((hoe, terug) in wegen()) { terug(); bijDeVier("de foto met $hoe", "Foto (1)"); tik("Foto (1)"); wacht("Bevestig porties"); wacht("316 kcal") }
        assertEquals(1, gelezen.get()); tikNaam("Sluiten"); wachtWeg("Bevestig porties"); assertFalse(open)
        // Naar beneden trekken sluit alles in één keer: de foto komt niet als een apart blad terug, en wacht op de volgende keer.
        plus("lunch"); tik("Foto (1)"); wacht("Bevestig porties"); trekNeer("Toevoegen aan lunch"); wachtWeg("Bevestig porties"); assertFalse(staat("Je maaltijdfoto")); assertFalse(open)
        plus("lunch"); tik("Foto (1)"); wacht("316 kcal")
    }

    @Test fun `een traag antwoord van een vorige keer komt niet in het blad van een andere dag`() {
        // Vandaag antwoordt de server traag: dan rekent de app zelf uit wat je gisteren at. Dat hoort niet in het blad van gisteren.
        fun vaak(naam: String) = """{"gisteren":null,"vaak":[{"naam":"$naam","onder":"1 stuk, 105 kcal","kcal":105,"data":{"maaltijd":"lunch","items":[$banaan]}}]}"""
        val traag = CountDownLatch(1); val k = voeding { zet(3, gisteren, "lunch", eten("Witte rijst, gekookt", 180, 234, 4.9, 0.5, 50, 0.7)) }
        adres("/api/v2/log/eten-vaak") { r -> val nu = r.url.queryParameter("datum") == vandaag; if (nu) traag.await(8, TimeUnit.SECONDS); Nep.json("""{"ok":true,"data":${vaak(if (nu) "Van vandaag" else "Van gisteren")}}""") }
        lunch(k); tikNaam("Sluiten"); wachtWeg("Zoek een product"); tikNaam("Vorige dag"); wacht("Witte rijst"); plus("lunch"); wacht("Van gisteren")
        traag.countDown(); repeat(3) { Thread.sleep(200); regel.waitForIdle() }
        assertTrue(staat("Van gisteren")); assertFalse(staat("Van vandaag")); assertFalse(staat("Zelfde als"))
    }

    @Test fun `zonder ja op AI is een stap terug hetzelfde als Niet nu`() {
        lunch(); zoekveld().performTextInput("k")
        for ((hoe, terug) in wegen()) { tik("Foto"); kiesFoto(); wacht(vraagt("Mag AI je foto bekijken?")); terug(); bijDeVier("de vraag met $hoe") }
        assertTrue(geschreven("consents POST").isEmpty())
    }

    @Test fun `de vraag waar je foto vandaan komt wegvegen laat het blad staan`() {
        shadowOf(RuntimeEnvironment.getApplication().packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true); lunch(); zoekveld().performTextInput("k")
        for ((hoe, terug) in listOf("een veeg" to { veeg(y = 0.8f) }, "de knop van het toestel" to { systeemTerug() })) { tik("Foto"); wacht("Foto nemen"); terug(); wachtWeg("Foto nemen"); bijDeVier("de vraag met $hoe") }
    }

    @Test fun `van het camerabeeld ga je naar de cijfers, en dan naar de vier keuzes`() {
        val app = RuntimeEnvironment.getApplication(); shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true); shadowOf(app).grantPermissions(Manifest.permission.CAMERA)
        val k = voeding(); regel.setContent { CompositionLocalProvider(LocalCamerabeeld provides { m, _, _ -> Box(m.background(Color.DarkGray)) }) { Wortel(remember { k }) } }
        menu("Voeding"); plus("lunch"); zoekveld().performTextInput("k")
        for ((hoe, terug) in listOf("het kruisje op het beeld" to { tikNaam("Camera sluiten") }, "een veeg" to { veeg() }, "de knop van het toestel" to { systeemTerug() })) {
            tik("Streepjescode"); tik("Streepjescode scannen"); wacht("Hou de streepjescode in het kader."); terug(); tot("de cijfers na $hoe") { staat("Cijfers onder de streepjes") && !staat("Hou de streepjescode in het kader.") }
            if (hoe == "de knop van het toestel") systeemTerug() else veeg(); bijDeVier("Streepjescode met $hoe")
        }
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `de knop terug en het kruisje passen naast elkaar op een smal toestel met de grootste letters`() {
        lunch(); tik("Beschrijf het"); wacht("Wat heb je gegeten?"); bekijk("39-terug-smal"); tikNaam("Terug naar Lunch"); tik("Mijn maaltijden"); wacht("Ontbijtbowl"); tik("Zelf een maaltijd invoeren"); wacht("Portie (g)"); bekijk("39b-eigen-smal")
    }
}
