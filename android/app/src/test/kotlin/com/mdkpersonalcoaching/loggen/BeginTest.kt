// Het beginscherm (nrs. 4 en 5 van de werklijst, bijgestuurd door Max op 23/12/2026): het hoofddoel met zijn grote cijfer,
// de tegels, een training die bezig is, een server die niet antwoordt, en een smal toestel met grote letters. Beelden in
// build/schermen/b*.png.
package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Zoals de iPhone van Max (402 × 874): tussen de balk bovenaan en het menu blijft hier evenveel over als daar. */
private const val GEWOON = "w402dp-h779dp-420dpi"

class BeginTest : SchermProef() {
    private val schema = """[{"id":1,"created_at":"2026-12-01T09:00:00Z","data":{"program_id":"p-1","status":"actief","program_name":"Kracht","workouts":[
        {"workout_id":"w-a","workout_name":"Full Body A","exercises":[${(1..6).joinToString(",") { """{"exercise_id":"ex_00$it","exercise_name":"Oefening $it","sets":3,"reps":"6-8"}""" }}]},
        {"workout_id":"w-b","workout_name":"Full Body B","exercises":[]}]}}]"""

    private fun dag(gevuld: Boolean = true, training: String = "Full Body A"): Kern {
        val kern = kern()
        tabel("programs") { schema.replace("Full Body A", training) }
        tabel("workout_logs") { """[{"id":4,"log_date":"2026-12-13","data":{"program_id":"p-1","workout_id":"w-b"}}]""" }
        tabel("daily_logs") { if (gevuld) """[{"id":7,"log_date":"$vandaag","data":{"type":"daglog","energie":"4"}}]""" else "[]" }
        api("log/voeding-dag") { if (gevuld) """{"ok":true,"data":{"datum":"$vandaag","rijen":[{"id":1,"data":{"items":[]}}],"stand":{"kcal":{"gegeten":1515,"doel":2200}}}}""" else """{"ok":true,"data":{"datum":"$vandaag","rijen":[],"stand":{"kcal":{"gegeten":0,"doel":2200}}}}""" }
        doelen()
        return kern
    }
    private val gewicht = """{"soort":"gewicht","eenheid":"kg","doel":78,"huidig":80.8,"datum":"$vandaag","rest":2.8,"richting":"omlaag","deel":0.54}"""
    private fun doelen(hoofddoel: String = gewicht, derde: String = """,{"soort":"workouts","huidig":2,"doel":3}""") = api("log/doelen") {
        """{"ok":true,"data":{"doelen":[],"beginscherm":{"hoofddoel":$hoofddoel,"klein":[{"soort":"stappen","huidig":7600,"doel":10000},{"soort":"voeding","huidig":1500,"doel":2200}$derde]}}}"""
    }
    private fun plaats(naam: String) = regel.onNode(hasContentDescription(naam), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
    private fun tegel(naam: String) = tot("tegel $naam") { staat(hasContentDescription(naam)) }
    /** Alles staat er: de kaart met haar kleine doelen, en op elke tegel de regel van vandaag. */
    private fun geladen(training: String = "Training, Full Body A") {
        listOf("Stappen, 7.600, van 10.000", training, "Dagboek, Ingevuld", "Voeding, 1.515 van 2.200 kcal").forEach(::tegel); regel.waitForIdle()
    }
    /** Alles staat op één scherm: de pagina hoeft niet te schuiven, en de tegels lopen door tot net boven het menu. */
    private fun opEenScherm() {
        val schuift = regel.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].maxValue()
        assertEquals("zoveel schuift de pagina", 0f, schuift, 0f)
        val menu = regel.onNode(hasText("Meer") and hasClickAction()).fetchSemanticsNode().boundsInRoot.top; val tegel = plaats("Jouw MDK’tje, Stel je vraag").bottom
        assertTrue("$tegel tegen $menu", tegel <= menu && tegel > menu - 30 * regel.density.density)
    }
    /** Hoe breed (dp) de gele tekening op een tegel staat. De naam eronder is wit: daar houdt de tekening op. */
    private fun tekening(naam: String): Float {
        val vak = regel.onNode(hasContentDescription(naam), useUnmergedTree = true).fetchSemanticsNode().boundsInWindow
        val scherm = regel.runOnIdle { regel.activity.window.decorView.run { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { draw(Canvas(it)) } } }
        fun geel(x: Int, y: Int) = scherm.getPixel(x, y).let { Color.red(it) > 200 && Color.green(it) > 170 && Color.blue(it) < 110 }
        val rijen = (vak.top.toInt()..<vak.bottom.toInt()).map { y -> (vak.left.toInt()..<vak.right.toInt()).filter { geel(it, y) } }.dropWhile { it.isEmpty() }.takeWhile { it.isNotEmpty() }
        return (rijen.maxOf { it.last() } + 1 - rijen.minOf { it.first() }) / regel.density.density
    }
    /** De klant vulde één set van drie keer zes in, een uur geleden. */
    private fun bezig(uren: Int = 1) = geheugen.schrijf("wo-u1-p-1-w-a-$vandaag", Concept(mapOf("0" to listOf(SetInvoer("8", "87,5"), SetInvoer(), SetInvoer())), gewijzigd = System.currentTimeMillis() - uren * 3600_000L).alsJson())

    @Test fun `de tegels zeggen in een gewone zin wat er vandaag is`() {
        toon(dag())
        tegel("Training, Full Body A"); tegel("Dagboek, Ingevuld"); tegel("Voeding, 1.515 van 2.200 kcal"); tegel("Jouw MDK’tje, Stel je vraag")
        tegel("Stappen, 7.600, van 10.000"); tegel("Voeding, 1.515, van 2.200 kcal"); tegel("Training, 2, van 3 deze week"); wacht("Welkom Sam")
        // Het cijfer groot, eronder "Huidig", ernaast het doel. Geen datum meer.
        wacht("80,8 kg"); wacht("Huidig"); wacht("Doel 78 kg"); wacht("-2,8 kg te gaan"); assertFalse(staat("gelogd"))
        beeld("b1-begin")
    }

    @Test @Config(qualifiers = "w360dp-h740dp-420dpi") fun `op een gewone telefoon staat alles op één scherm`() {
        toon(dag()); geladen(); beeld("b8-begin-gewoon"); opEenScherm()
    }

    // Bijgestuurd door Max op 24/12/2026: de knoppen op het beginscherm en het MDK'tje zo groot als op de webpagina. Daar is
    // de halter 60 breed en het figuurtje 76.
    @Test @Config(qualifiers = GEWOON) fun `de tekeningen op de tegels zijn zo groot als op de webpagina`() {
        toon(dag()); geladen(); beeld("b14-begin-tegels")
        assertEquals(60f, tekening("Training, Full Body A"), 1f); assertEquals(75f, tekening("Jouw MDK’tje, Stel je vraag"), 2f); opEenScherm()
    }

    @Test @Config(qualifiers = GEWOON) fun `met een training die bezig is blijven ze groot`() {
        val training = "Training, Full Body A, Bezig, 1 van 18 sets"
        bezig(); toon(dag()); geladen(training); beeld("b14-begin-tegels-bezig")
        val halter = tekening(training); val figuur = tekening("Jouw MDK’tje, Stel je vraag")
        assertTrue("halter $halter", halter > 50); assertTrue("figuur $figuur", figuur > 62); opEenScherm()
    }

    @Test @Config(qualifiers = GEWOON) fun `neemt een lange naam een regel meer, dan worden ze net genoeg kleiner`() {
        val lang = "Dag 1: borst, schouders en triceps (Nippard)"; val training = "Training, $lang, Bezig, 1 van 18 sets"
        bezig(); toon(dag(training = lang)); geladen(training); beeld("b14-begin-tegels-lang")
        val halter = tekening(training); assertTrue("halter $halter", halter > 42); opEenScherm()
    }

    // Met deze letters staat "1.515 van 2.200 kcal" op twee regels en de tegels erboven hebben er maar één.
    @Test @Config(qualifiers = "w402dp-h848dp-420dpi", fontScale = 1.3f) fun `heeft de onderste rij de meeste tekst, dan past het nog altijd`() {
        toon(dag()); geladen(); beeld("b14-begin-tegels-letters"); opEenScherm()
    }

    @Test @Config(qualifiers = "w360dp-h740dp-420dpi", fontScale = 1.15f) fun `en ook met letters een trap groter en een training die bezig is`() {
        bezig(); toon(dag()); tegel("Stappen, 7.600, van 10.000"); regel.waitForIdle(); beeld("b8-begin-gewoon-bezig")
        val menu = regel.onNode(hasText("Meer") and hasClickAction()).fetchSemanticsNode().boundsInRoot.top
        assertTrue(plaats("Jouw MDK’tje, Stel je vraag").top < menu)
    }

    @Test @Config(fontScale = 1.3f) fun `de drie kleine doelen staan op één lijn, ook als er een twee regels nodig heeft`() {
        toon(dag()); geladen(); beeld("b9-begin-letters")
        val drie = listOf("Stappen, 7.600, van 10.000", "Voeding, 1.515, van 2.200 kcal", "Training, 2, van 3 deze week").map(::plaats)
        assertEquals(1, drie.map { it.top }.distinct().size); assertEquals(1, drie.map { it.bottom }.distinct().size)
    }

    @Test fun `terwijl het hoofddoel laadt, staan de tegels al op hun plaats`() {
        class Huis : ViewModelStoreOwner { override val viewModelStore = ViewModelStore() }
        val eerste = dag(); var start by mutableStateOf(eerste)
        regel.setContent { key(start) { CompositionLocalProvider(LocalViewModelStoreOwner provides remember { Huis() }) { Wortel(start) } } }
        tegel("Stappen, 7.600, van 10.000"); regel.waitForIdle(); val vast = plaats("Training, Full Body A").top
        // De app opnieuw gestart: de server doet er lang over.
        nep.bij("/api/v2/log/doelen") { Thread.sleep(4_000); json("""{"ok":false,"error":{"message":"te laat"}}""", 500) }
        start = Kern(Sessie(eerste.sessie.http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, eerste.statisch, Kopie(map.resolve("nieuw")))
        tot("tegels zonder doelen") { staat(hasContentDescription("Training", substring = true)) && !staat("te gaan") }
        assertEquals(vast, regel.onAllNodes(hasContentDescription("Training", substring = true), useUnmergedTree = true).fetchSemanticsNodes().first().boundsInRoot.top, 2f)
        beeld("b10-begin-laadt")
    }

    @Test fun `een ander doel, een lang getal en een doel zonder meting`() {
        dag().let { kern -> doelen("""{"soort":"oefening","naam":"Romanian Deadlift","eenheid":"kg","doel":142.5,"huidig":127.5,"datum":"$vandaag","rest":15,"richting":"omhoog","deel":0.6}""", ""); toon(kern) }
        wacht("Romanian Deadlift"); wacht("127,5 kg"); wacht("+15 kg te gaan"); beeld("b11-begin-oefening")
        doelen("""{"soort":"vet","eenheid":"%","doel":15,"huidig":null,"datum":null,"rest":null,"richting":null,"deel":null}"""); tik("Meer"); tik("Vandaag")
        wacht("Vetpercentage: nog niets gelogd"); wacht("Doel 15 %"); beeld("b12-begin-zonder-meting")
    }

    @Test fun `een dag zonder iets vraagt ernaar, en een cijfer van het toestel is geen ingevulde dag`() {
        val kern = dag(gevuld = false)
        tabel("daily_logs") { """[{"id":7,"log_date":"$vandaag","data":{"type":"daglog","stappen_gisteren":"8123","_gezondheid":{"velden":{"stappen_gisteren":8123}}}}]""" }
        api("log/doelen") { """{"ok":true,"data":{"doelen":[],"beginscherm":{"hoofddoel":null,"klein":[{"soort":"stappen","huidig":null,"doel":10000}]}}}""" }
        toon(kern)
        tegel("Dagboek, Hoe voel je je vandaag?"); tegel("Voeding, Wat heb je gegeten?")
        wacht("Nog geen hoofddoel ingesteld. Bekijk je progressie."); tegel("Stappen, Nog niets, van 10.000")
        beeld("b2-begin-leeg")
    }

    @Test fun `een training die bezig is, staat op de tegel en gaat met een tik verder`() {
        bezig(); toon(dag())
        tegel("Training, Full Body A, Bezig, 1 van 18 sets"); beeld("b3-begin-bezig")
        tikNaam("Training, Full Body A, Bezig, 1 van 18 sets")
        // De training zelf, op haar eigen dag.
        wacht("Oefening 6"); wacht("Full Body A"); assertFalse(staat("Welkom Sam"))
    }

    @Test fun `na een dag is ze niet meer bezig`() {
        bezig(uren = 25); toon(dag())
        tegel("Training, Full Body A"); assertFalse(staat("Bezig"))
        tikNaam("Training, Full Body A"); wacht("Alle programma’s")
    }

    @Test fun `laden de doelen niet, dan staat er wat je kan doen`() {
        val kern = dag(); api("log/doelen", 500) { """{"ok":false,"error":{"message":"Er liep iets mis. Probeer het zo opnieuw."}}""" }
        toon(kern); wacht("Er liep iets mis."); wacht("Opnieuw proberen"); tegel("Training, Full Body A"); beeld("b4-begin-fout")
        doelen(); tik("Opnieuw proberen"); wacht("-2,8 kg te gaan"); assertFalse(staat("Er liep iets mis."))
    }

    @Test fun `zonder verbinding staat de laatst geladen dag er nog, met van wanneer die is`() {
        val kern = dag(); toon(kern); tegel("Voeding, 1.515 van 2.200 kcal"); wacht("-2,8 kg te gaan")
        listOf("/api/v2/log/doelen", "/api/v2/log/voeding-dag", "/db/rest/v1/daily_logs", "/db/rest/v1/workout_logs", "/db/rest/v1/programs").forEach(::weg)
        tik("Meer"); wacht("Wat het MDK’tje mag zien"); tik("Vandaag")
        wacht("Je ziet de stand van vandaag om"); wacht("-2,8 kg te gaan"); tegel("Training, Full Body A"); tegel("Voeding, 1.515 van 2.200 kcal")
        beeld("b5-begin-zonder-verbinding")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met grote letters staat alles onder elkaar`() {
        bezig(); toon(dag()); tegel("Training, Full Body A, Bezig, 1 van 18 sets"); tegel("Voeding, 1.515, van 2.200 kcal")
        beeld("b6-begin-groot"); doe(hasContentDescription("Voeding, 1.515 van 2.200 kcal")).performScrollTo(); beeld("b6-begin-groot-tegels")
    }

    @Test @Config(qualifiers = SMAL) fun `op een smal toestel past alles naast elkaar`() {
        bezig(); toon(dag()); tegel("Training, Full Body A, Bezig, 1 van 18 sets"); tegel("Voeding, 1.515, van 2.200 kcal"); beeld("b7-begin-smal")
        // Hier past het nooit op één scherm: dan zijn de tekeningen zo groot als op de webpagina van een klein toestel.
        assertEquals(40f, tekening("Training, Full Body A, Bezig, 1 van 18 sets"), 1f)
    }

    @Test @Config(fontScale = 2f) fun `met de letters dubbel zo groot blijft het grote cijfer heel`() {
        toon(dag()); tegel("Stappen, 7.600, van 10.000"); beeld("b13-begin-dubbel")
        doe(hasContentDescription("Jouw MDK’tje, Stel je vraag")).performScrollTo(); beeld("b13-begin-dubbel-onder")
    }
}
