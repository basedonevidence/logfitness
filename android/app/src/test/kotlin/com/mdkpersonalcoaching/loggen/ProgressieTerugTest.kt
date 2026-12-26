package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** De weg terug: waar hij naartoe gaat, en hoe een pagina zich gedraagt als ze tijdens een veeg onder een andere ligt. */
class ProgressieTerugTest : ProgressieProef() {
    @Test fun `elke pagina weet waar ze vandaan komt`() {
        assertNull(progressieOuder(""))
        for (p in listOf("gewicht", "kracht", "training", "voeding", "doelen", "dagboek", "feedback", "spieren", METING, METINGEN)) assertEquals(p, "", progressieOuder(p))
        for (p in listOf("kracht/oefeningen", "kracht/records", "kracht/spieren", "kracht/trainingen")) assertEquals(p, "kracht", progressieOuder(p))
        assertEquals("kracht/trainingen", progressieOuder("kracht/training/t12"))
        assertEquals("gewicht", progressieOuder("gewicht/$METING")); assertEquals("gewicht", progressieOuder("gewicht/$METINGEN"))
        // Een andere dag bij "Meting" is dezelfde pagina; een dag uit de lijst gaat terug naar de lijst.
        assertEquals("gewicht", progressieOuder("gewicht/$METING/2026-12-01")); assertEquals("", progressieOuder("$METING/2026-12-01")); assertEquals("gewicht/$METINGEN", progressieOuder("gewicht/$METINGEN/2026-12-01"))
    }

    /** Twee pagina's over elkaar, zoals tijdens een veeg: `onder` is waar de klant naar teruggaat, null als er niet geveegd wordt. */
    private var onder by mutableStateOf<String?>(null)
    private var boven by mutableStateOf("")
    private val gegaan = mutableListOf<String>()
    private var naarDoelen = 0; private var naarSchema = 0
    private fun toonSamen(terug: String? = null): Kern = server().also { kern ->
        regel.setContent {
            LaunchedEffect(Unit) { kern.sessie.start() }
            BladenPlek { Box(Modifier.fillMaxSize().background(Kleur.bg)) {
                if (kern.sessie.stand.collectAsState().value != Stand.AAN) return@Box
                val ga = { p: String -> gegaan += p; onder = null; boven = p }
                // Elke plek is een eigen compositie, zoals in de schil. De bovenste ligt opzij, zodat beide te zien zijn.
                listOfNotNull(onder, boven).forEach { pad -> key(pad) {
                    Box(Modifier.fillMaxSize().offset(x = if (pad != boven || onder == null) 0.dp else 200.dp).background(Kleur.bg)) { CompositionLocalProvider(LocalOnder provides (pad != boven), LocalNaarDoelen provides { naarDoelen++ }, LocalNaarSchema provides { naarSchema++ }) { ProgressieTab(kern, pad, ga, { }, terug) } }
                } }
            } }
        }
    }
    private fun stil(vanaf: Int) { Thread.sleep(300); regel.waitForIdle(); assertEquals("", nep.vragen.drop(vanaf).joinToString { it.target }); assertTrue(gegaan.isEmpty()) }
    private fun rust() { regel.waitForIdle(); tot("alles gelezen") { nep.vragen.any { it.target.startsWith("/data/spierkaart/") } && nep.vragen.any { it.target.startsWith("/db/rest/v1/nutrition_logs") } }; Thread.sleep(300); regel.waitForIdle() }

    @Test fun `na een halve veeg die terugveert, werkt de knop terug nog altijd`() {
        toonSamen(); wacht("142 g eiwit"); rust(); boven = "kracht"; wacht("Alle 6 oefeningen")
        for (keer in 1..3) { onder = ""; wacht("142 g eiwit"); if (keer == 1) beeld("78-halve-veeg"); onder = null; wachtWeg("142 g eiwit"); assertTrue(staat(hasContentDescription("Terug naar Progressie"))); assertTrue(staat("Alle 6 oefeningen")) }
        assertTrue(gegaan.isEmpty()); terug("Progressie"); assertEquals(listOf(""), gegaan); wacht("142 g eiwit")
        // Ook de terugknop van het toestel, en dieper: van een oefenlijst naar Kracht.
        boven = "kracht/oefeningen"; wacht("Andere oefeningen"); onder = "kracht"; wacht("Alle 6 oefeningen"); onder = null; wachtWeg("Alle 6 oefeningen"); dicht(); assertEquals(listOf("", "kracht"), gegaan); wacht("Alle 6 oefeningen")
    }

    @Test fun `vanaf Training heet de knop zo, ook na een halve veeg`() {
        toonSamen(terug = "Training"); boven = "training"; wacht("Mijn training-data"); assertTrue(staat(hasContentDescription("Terug naar Training"))); onder = ""; regel.waitForIdle(); onder = null; regel.waitForIdle(); terug("Training"); assertEquals(listOf(""), gegaan)
    }

    @Test fun `Voedingsdoelen aanpassen opent het blad van je doelen op Voeding, ook vanaf Voeding zelf`() {
        toonSamen(terug = "Voeding"); boven = "voeding"; tik("Voedingsdoelen aanpassen"); assertEquals(1, naarDoelen); assertTrue(gegaan.isEmpty()); assertTrue(staat(hasContentDescription("Terug naar Voeding")))
    }

    @Test fun `onder Mijn training-data bouw je je eigen schema, of werk je het af`() {
        toonSamen(); boven = "training"; tik("Schema bouwen"); assertEquals(1, naarSchema); assertFalse(staat("nog niet af")); beeld("68-eigen-schema")
        tabel("programs") { """[{"program_id":"p1","source":"kompas","status":"concept"},{"program_id":"p2","source":"coach","status":"actief"}]""" }
        boven = ""; wacht("142 g eiwit"); boven = "training"; tik("Werk je schema af"); assertEquals(2, naarSchema); assertTrue(staat("Je hebt een schema dat nog niet af is.")); assertTrue(gegaan.isEmpty()); beeld("68-eigen-schema-concept")
    }

    @Test fun `een pagina die eronder ligt, vraagt niets en opent niets`() {
        toonSamen(); wacht("142 g eiwit"); rust(); tikNaam("Delen"); wacht("Bewaren"); boven = "kracht"; onder = ""
        // Het blad van het hoofdscherm stond open. Het komt niet mee onder de vinger.
        wacht("Alle 6 oefeningen"); wachtWeg("Bewaren"); wacht("142 g eiwit"); val eerst = nep.vragen.size
        repeat(3) { onder = null; regel.waitForIdle(); onder = ""; wacht("142 g eiwit") }; stil(eerst)
        // Een pagina die nog nooit open was: ze staat er, maar pas als de veeg af is, leest ze.
        onder = null; boven = "gewicht/$METINGEN/${dag(60)}"; wacht("Alle metingen"); wacht("Taille"); Thread.sleep(300); regel.waitForIdle(); val tweede = nep.vragen.size
        onder = "gewicht/$METINGEN"; regel.waitForIdle(); stil(tweede); boven = "gewicht/$METINGEN"; onder = null; wacht("85,2 kg")
    }
}
