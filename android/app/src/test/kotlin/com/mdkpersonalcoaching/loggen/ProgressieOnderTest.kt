package com.mdkpersonalcoaching.loggen

import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.MediaStore
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Wat onder de vier kaarten van Progressie staat, en het blad om een kaart te delen. Alle gegevens zijn verzonnen. */
class ProgressieOnderTest : ProgressieProef() {
    private val begin = "Van begin tot nu"
    /** De keuze boven de lijn; de kaart Gewicht heet net zo. */
    private fun kiesGewicht() = doe(hasText("Gewicht") and isSelectable()).performScrollTo().performClick()

    @Test @Config(qualifiers = LANG) fun `onder de kaarten staan je lijn, je spieren en je deelkaarten`() {
        start(); naarOnder(); wacht("142 g eiwit"); beeld("60-progressie-lang")
        // Vier spieren volstaan hier, elk met haar sets. Klein onderaan wat maar enkelen nodig hebben.
        assertEquals(4, regel.onAllNodes(hasText("sets", substring = true) and hasClickAction()).fetchSemanticsNodes().size); assertTrue(staat("Jouw doelen")); assertTrue(staat("Mijn dagboek-data"))
        assertFalse("de hele voeding wordt pas gehaald als iemand ze vraagt", nep.vragen.any { it.target.startsWith("/db/rest/v1/nutrition_logs") && alles(it) })
    }

    @Test fun `van begin tot nu, met de waarde en de dag waar je tikt`() {
        // Een punt per week, met vandaag als laatste: de eerste weging, 200 dagen geleden, hoort bij het punt van 196 dagen geleden.
        start(); naarOnder(); tot("eerst je volume") { staat(hasContentDescription("Volume, $begin")) }; kiesGewicht(); tikGrafiek("Gewicht, $begin", 0.13f); wachtVakje("Gewicht, $begin", "${ProgressieDetail.kort(dag(196))}, 85,2 kg"); beeld("60-begin-gewicht")
        tikGrafiek("Gewicht, $begin", 0.13f); wachtVakje("Gewicht, $begin", "")
        tik("Volume"); tikGrafiek("Volume, $begin", 0.7f); tot("het volume van die week") { regel.onNode(hasContentDescription("Volume, $begin")).fetchSemanticsNode().config.toString().contains("kg per week") }; beeld("60-begin-volume")
        tik("Trainingen"); tikGrafiek("Trainingen, $begin", 0.7f); tot("de trainingen van die week") { regel.onNode(hasContentDescription("Trainingen, $begin")).fetchSemanticsNode().config.toString().contains("3 per week") }; beeld("60-begin-trainingen")
    }

    @Test fun `wie zijn gewicht verbergt, ziet het ook hier niet`() {
        verborgen = true; start(); naarProgressie(); wacht(begin); assertTrue(knopStaat("Volume")); assertFalse(staat(hasContentDescription("Gewicht, $begin"))); assertFalse(knopStaat("Gewicht"))
    }

    @Test fun `twee trainingen en twee wegingen zijn nog geen lijn`() {
        val kern = server(); tabel("workout_logs") { rijen(listOf(0, 2).map(::training)) }; tabel("daily_logs") { "[]" }; tabel("body_metrics") { """[{"id":1,"log_date":"${dag(2)}","data":{"weight":81.1}},{"id":2,"log_date":"${dag(9)}","data":{"weight":81.6}}]""" }
        toon(kern); naarProgressie(); wacht("Alle spieren"); tot("de deelkaarten") { staat(hasContentDescription("Mijn maand delen")) }; // Zoeken kan al wel.
        assertFalse(staat(hasContentDescription(begin, substring = true))); assertTrue(staat(begin))
    }

    @Test fun `je spieren, met de oefeningen achter een tik en de hele lijst op haar pagina`() {
        start(); naarOnder(); doe(hasText("7 dagen")).assertIsSelected(); tik("Quadriceps"); wacht("in 7 dagen"); wacht("Back Squat"); beeld("60-spier"); dicht()
        tik("30 dagen"); tik("Quadriceps"); wacht("in 30 dagen"); dicht()
        tik("Alle spieren"); wacht("Vrouw"); doe(hasText("30 dagen")).assertIsSelected(); assertTrue(regel.onAllNodes(hasText("set", substring = true) and hasClickAction()).fetchSemanticsNodes().size > 4); beeld("66-alle-spieren")
        // Terug sta je weer waar je tikte.
        terug("Progressie"); doe(hasText("Alle spieren")).assertIsDisplayed()
    }

    @Test fun `trainde je deze week nog niet, dan staat de figuur meteen op 30 dagen`() {
        val kern = server(); tabel("workout_logs") { rijen(trainingsdagen.filter { it > 9 }.map(::training)) }; toon(kern); naarOnder(); doe(hasText("30 dagen")).assertIsSelected(); tik("7 dagen"); wacht("Geen training in deze periode."); beeld("60-spieren-leeg")
    }

    @Test fun `de vier kaarten staan er eerst, en een blok dat niet lukt blijft gewoon weg`() {
        val kern = server(); weg("/data/spierkaart/man.json"); weg("/db/rest/v1/daily_logs"); toon(kern); naarProgressie(); wacht("142 g eiwit"); tot("de deelkaarten") { staat(hasContentDescription("Mijn maand delen")) }
        assertFalse(staat("Alle spieren")); assertFalse(staat(hasContentDescription("Spieren delen"))); assertTrue(staat(hasContentDescription("Records delen"))); assertFalse(staat("Opnieuw proberen")); assertFalse(staat("lukt even niet")); assertTrue(staat("Jouw doelen"))
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `met letters van 200 procent op een smal toestel staat er niets over elkaar`() {
        zetApp(INSTAGRAM); zetApp("com.zhiliaoapp.musically"); start(); naarOnder(); kiesGewicht()
        tikGrafiek("Gewicht, $begin", 0.13f); wachtVakje("Gewicht, $begin", "${ProgressieDetail.kort(dag(196))}, 85,2 kg"); beeld("60-heel-groot-begin")
        tik("Quadriceps"); wacht("in 7 dagen"); beeld("60-heel-groot-spier"); dicht(); wachtWeg("in 7 dagen"); beeld("60-heel-groot-spieren")
        doe(hasContentDescription("Spieren delen")).performScrollTo(); regel.waitForIdle(); beeld("60-heel-groot-delen"); tikNaam("Records delen"); tot("het blad") { staat(hasContentDescription("Nieuwe records, ", substring = true)) }; knop("Meer").assertIsDisplayed(); beeld("74-heel-groot")
    }

    @Test @Config(qualifiers = LANG) fun `het hoofdscherm in het Engels`() {
        Taal.zet(RuntimeEnvironment.getApplication(), "en")
        try { start(); tik("Progress"); wacht("142 g eiwit"); wacht("From the start until now"); wacht("All muscles"); tot("de deelkaarten") { staat(hasContentDescription("Share Records")) }; tikGrafiek("Volume, From the start until now".takeIf { staat(hasContentDescription(it)) } ?: "Weight, From the start until now", 0.7f); beeld("60-progressie-engels") }
        finally { Taal.zet(RuntimeEnvironment.getApplication(), "nl") }
    }

    // Delen

    private val INSTAGRAM = "com.instagram.android"
    /** FileProvider onthoudt waar de map van de app staat; hier krijgt elke test een andere map. */
    @Before fun versDelen() = (FileProvider::class.java.getDeclaredField("sCache").apply { isAccessible = true }.get(null) as HashMap<*, *>).clear()
    private fun zetApp(pakket: String) = shadowOf(regel.activity.packageManager).let { pm ->
        val scherm = ComponentName(pakket, "$pakket.Deel"); pm.addActivityIfNotPresent(scherm)
        pm.addIntentFilterForActivity(scherm, IntentFilter(Intent.ACTION_SEND).apply { addCategory(Intent.CATEGORY_DEFAULT); addDataType("image/*") })
    }
    /** Een knop die al iets doet: tot de kaart getekend is, wacht het blad. */
    private fun knop(naam: String) = doe(hasText(naam) and hasClickAction() and isEnabled())
    private fun knopStaat(naam: String) = staat(hasText(naam) and hasClickAction(), los = false)
    private fun openDelen(kaart: String) { naarOnder(); tikNaam("$kaart delen"); tot("het blad") { staat(hasContentDescription(if (kaart == "Mijn maand") "Mijn maand, " else if (kaart == "Records") "Nieuwe records, " else "Mijn spieren, ", substring = true)) }; regel.waitForIdle() }
    private fun gestart() = tot("een andere app") { shadowOf(regel.activity).peekNextStartedActivity() != null }.let { shadowOf(regel.activity).nextStartedActivity }
    private fun fotos() = shadowOf(regel.activity.contentResolver).insertStatements
    /** Waar Foto's de kaarten laat schrijven, één plek per foto. */
    private fun zetFotos(plek: (Int) -> OutputStream = { ByteArrayOutputStream() }) = (1..3).forEach { shadowOf(regel.activity.contentResolver).registerOutputStream(Uri.parse("${MediaStore.Images.Media.EXTERNAL_CONTENT_URI}/$it"), plek(it)) }

    @Test fun `een kleine kaart opent het blad met die kaart`() {
        zetApp(INSTAGRAM); zetApp("com.ss.android.ugc.trill"); start(); openDelen("Records"); doe(hasText("Records") and hasClickAction()).assertIsSelected(); listOf("Instagram", "TikTok", "Bewaren", "Meer").forEach { assertTrue(it, knopStaat(it)) }; beeld("74-delen-knoppen")
        tik("Spieren"); tot("de spieren") { staat(hasContentDescription("Mijn spieren, ", substring = true)) }; beeld("74-delen-spieren"); tikNaam("Sluiten"); wachtWeg("Bewaren"); openDelen("Records"); dicht(); wachtWeg("Bewaren")
    }

    @Test fun `Instagram en TikTok staan er enkel als ze op het toestel staan`() {
        start(); openDelen("Mijn maand"); assertFalse(staat("Instagram")); assertFalse(staat("TikTok")); assertTrue(staat("Bewaren")); beeld("74-delen-zonder-apps")
    }

    @Test fun `een tik geeft de kaart rechtstreeks aan Instagram, en enkel die app mag ze lezen`() {
        zetApp(INSTAGRAM); start(); openDelen("Mijn maand"); knop("Instagram").performClick()
        val vraag = gestart(); assertEquals(Intent.ACTION_SEND, vraag.action); assertEquals("image/*", vraag.type); assertEquals(INSTAGRAM, vraag.`package`); assertTrue(vraag.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
        val kaart = IntentCompat.getParcelableExtra(vraag, Intent.EXTRA_STREAM, Uri::class.java)!!; assertEquals("content", kaart.scheme); assertEquals("${regel.activity.packageName}.delen", kaart.authority); assertEquals(kaart, vraag.clipData!!.getItemAt(0).uri)
        val beeld = BitmapFactory.decodeFile(deelMap(regel.activity).resolve("mdk-mijn-maand-$vandaag.png").path); assertEquals(1080 to 1350, beeld.width to beeld.height)
        // Niets in Foto's: daar vroeg de klant niet om.
        assertTrue(fotos().isEmpty())
    }

    @Test fun `TikTok heet niet in elk land hetzelfde`() {
        zetApp("com.ss.android.ugc.trill"); start(); openDelen("Mijn maand"); knop("TikTok").performClick(); assertEquals("com.ss.android.ugc.trill", gestart().`package`)
    }

    @Test fun `bewaren zet de kaart één keer in je foto's`() {
        val geschreven = List(3) { ByteArrayOutputStream() }; zetFotos { geschreven[it - 1] }; start(); openDelen("Mijn maand"); knop("Bewaren").performClick(); wacht("Bewaard"); assertEquals(1, fotos().size); beeld("74-delen-bewaard")
        BitmapFactory.decodeByteArray(geschreven[0].toByteArray(), 0, geschreven[0].size()).let { assertEquals(1080 to 1350, it.width to it.height) }
        val rij = fotos()[0].contentValues; assertEquals("mdk-mijn-maand-$vandaag.png", rij.getAsString(MediaStore.Images.Media.DISPLAY_NAME)); assertEquals("image/png", rij.getAsString(MediaStore.Images.Media.MIME_TYPE)); assertEquals("Pictures/MDK", rij.getAsString(MediaStore.Images.Media.RELATIVE_PATH))
        assertEquals(0, shadowOf(regel.activity.contentResolver).updateStatements.last().contentValues.getAsInteger(MediaStore.Images.Media.IS_PENDING))
        // Nog eens tikken geeft geen tweede foto; een andere kaart is nog niet bewaard.
        knop("Bewaard").performClick(); regel.waitForIdle(); assertEquals(1, fotos().size); tik("Records"); knop("Bewaren").performClick(); tot("de tweede foto") { knopStaat("Bewaard") }; assertEquals(2, fotos().size)
    }

    @Test fun `lukt bewaren niet, dan staat dat er en blijft er geen lege foto achter`() {
        zetFotos { object : OutputStream() { override fun write(b: Int): Unit = throw IOException("vol") } }; start(); openDelen("Mijn maand")
        knop("Bewaren").performClick(); wacht("De kaart kon niet bewaard worden. Probeer het opnieuw."); beeld("74-delen-fout"); assertEquals(1, shadowOf(regel.activity.contentResolver).deleteStatements.size); assertTrue(knopStaat("Bewaren")); assertFalse(knopStaat("Bewaard"))
    }

    @Test fun `gaat Instagram niet open, dan staat de kaart in je foto's`() {
        zetFotos(); zetApp(INSTAGRAM); start(); openDelen("Mijn maand"); shadowOf(regel.activity.packageManager).removePackage(INSTAGRAM); shadowOf(regel.activity.application as Application).checkActivities(true)
        knop("Instagram").performClick(); wacht("Instagram ging niet open. Je kaart staat in je foto’s."); assertEquals(1, fotos().size); wacht("Bewaard"); beeld("74-delen-ging-niet")
    }

    @Test fun `meer opent het deelmenu van het toestel`() {
        start(); openDelen("Spieren"); knop("Meer").performClick(); val menu = gestart(); assertEquals(Intent.ACTION_CHOOSER, menu.action); val vraag = IntentCompat.getParcelableExtra(menu, Intent.EXTRA_INTENT, Intent::class.java)!!
        assertEquals("image/png", vraag.type); assertNotNull(IntentCompat.getParcelableExtra(vraag, Intent.EXTRA_STREAM, Uri::class.java)); assertTrue(deelMap(regel.activity).resolve("mdk-spieren-$vandaag.png").exists())
    }

    // De kaart Records: elk cijfer hoort bij de naam erboven, ook met vier.

    @Test fun `de kaart Records met vier en met twee records`() {
        val tekening = DeelTekening(regel.activity)
        fun kaart(n: Int) = DeelKaart(DeelSoort.RECORDS, "Nieuwe records", "24 november tot 23 december 2026", records = listOf(listOf("Back Squat (barbell)", "87,5 kg × 7", "Zwaarste set", "14 december"), listOf("Seated Row", "55 kg × 10", "Zwaarste set", "14 december"), listOf("Leg Press", "160 kg × 10", "Zwaarste set", "11 december"), listOf("Lat Pulldown", "60 kg × 10", "Geschat maximum", "9 december")).take(n))
        for (n in listOf(4, 2)) java.io.File("build/schermen").apply { mkdirs() }.resolve("79-records-$n.png").outputStream().use { tekening.teken(kaart(n)).compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
    }
}
