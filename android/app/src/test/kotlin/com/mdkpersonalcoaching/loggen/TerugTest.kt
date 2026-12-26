package com.mdkpersonalcoaching.loggen

import android.content.pm.PackageManager
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.File
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** De weg terug in de hele app (Max, 23/12/2026): altijd één stap, tot de klant weer bij Vandaag is. Het plusje: PlusjeTerugTest. */
class TerugTest : VoedingProef() {
    private val data = File(System.getenv("MDK_DATA") ?: "../../data")
    private val schema = """[{"id":7,"created_at":"2026-12-01T09:00:00Z","data":{"program_id":"p","program_name":"Kracht","status":"actief","workouts":[
        {"workout_id":"a","workout_name":"Full Body A","workout_focus":"Squat","duration_min":60,"exercises":[{"exercise_id":"ex_025","exercise_name":"Back Squat","sets":2,"reps_target":"6-8","weight_target_kg":85},{"exercise_id":"ex_001","exercise_name":"Bench Press (Barbell)","sets":2,"reps_target":"8","weight_target_kg":60}]},
        {"workout_id":"b","workout_name":"Full Body B","workout_focus":"Trekken","duration_min":60,"exercises":[{"exercise_id":"ex_021","exercise_name":"Romanian Deadlift","sets":2,"reps_target":"8","weight_target_kg":80}]}]}}]"""

    private fun app(kompas: Boolean = false): Kern {
        val k = voeding(); magAI(); tabel("programs") { schema }; tabel("workout_logs"); tabel("daily_logs")
        for (pad in listOf("/data/oefen", "/data/exercise")) nep.bij(pad) { r -> data.resolve(r.url.encodedPath.removePrefix("/data/")).takeIf { it.isFile }?.let { MockResponse.Builder().body(Buffer().write(it.readBytes())).build() } ?: json("{}", 404) }
        adres("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":$kompas}""") }
        tabel("mdktje_gesprekken") { """[{"id":"g9","titel":"Oude vraag","updated_at":"2026-11-12T10:00:00Z"}]""" }
        dienst("vraag/status") { """{"beschikbaar":true,"toestemming":true,"voorstellen":true,"rest":9}""" }
        dienst("vraag/chat") { """{"antwoord":"Ik zet het voor je klaar.","rest":8,"acties":[{"soort":"voeding","tekst":"een banaan","maaltijd":"lunch","stand":"open"}]}""" }
        dienst("ai/meal") { """{"name":"Banaan","confidence":"high","note":"","items":[{"name":"Banaan","grams":120,"kcal":105,"eiwit":1.3,"vet":0.4,"kh":27,"vezels":3.1}]}""" }
        toon(k); wacht("Welkom Sam"); return k
    }
    private val wegen = listOf("een veeg" to { veeg() }, "de knop van het toestel" to { systeemTerug() })
    private fun op(tab: String, na: String, wat: () -> Boolean = { true }) = tot("$tab na $na") { staat(hasText(tab) and isSelected(), false) && wat() }
    private fun vandaag(na: String) = op("Vandaag", na) { staat("Welkom Sam") }
    private fun training(na: String) = op("Training", na) { staat("Liever een andere?") }
    private fun tegel(naam: String) = doe(hasContentDescription(naam, substring = true) and hasClickAction()).let { it.performScrollTo(); it.performClick() }
    private fun terugNaar(tekst: String) { veeg(); tot("terug bij $tekst") { !inChat() && staat(tekst) } }
    private fun inChat() = staat(hasContentDescription("Jouw vraag"), false)

    @Test fun `van tabblad naar tabblad ga je terug tot bij Vandaag, en daar doet een veeg niets`() {
        app()
        for ((hoe, terug) in wegen) {
            menu("Voeding"); op("Voeding", "een tik") { staat(vast("Gegeten 851 van 2.300")) }; menu("Training"); training("een tik"); menu("Meer"); op("Meer", "een tik")
            terug(); training(hoe); terug(); op("Voeding", hoe) { staat(vast("Gegeten 851 van 2.300")) }; terug(); vandaag(hoe)
        }
        veeg(); vandaag("nog een veeg"); veeg(0.9f, traag = true); vandaag("nog een veeg")
        // Een veeg die je niet afmaakt, laat je waar je was, en daarna werkt alles nog.
        menu("Training"); training("een tik"); veeg(0.2f, traag = true); training("een halve veeg"); tik("Start"); wacht("Begin met Back Squat"); veeg(0.2f, traag = true); tikNaam("Terug naar Training"); training("de knop terug"); systeemTerug(); vandaag("de knop van het toestel")
        // Op Vandaag verlaat de knop van het toestel de app, zoals altijd op Android.
        assertFalse(regel.activity.isFinishing); systeemTerug(); assertTrue(regel.activity.isFinishing)
    }

    @Test fun `van een oefening ga je stap per stap terug, en een blad schuift eerst weg`() {
        app()
        for ((hoe, terug) in wegen) {
            menu("Training"); tik("Start"); tik("Begin met Back Squat"); wacht("Wissel oefening"); tik("Wissel oefening"); wacht("Lijkt hierop")
            terug(); tot("het oefenblad na $hoe") { !staat("Lijkt hierop") && staat("Nog geen vorige keer.") }; terug(); tot("de lijst na $hoe") { !staat("Nog geen vorige keer.") }; wacht("Begin met Back Squat"); terug(); training(hoe); terug(); vandaag(hoe)
        }
    }

    @Test fun `vanaf een tegel op Vandaag ga je weer naar Vandaag`() {
        app()
        for ((hoe, terug) in wegen) {
            tegel("Training, Full Body A"); training("een tik op de tegel"); terug(); vandaag(hoe); tegel("Voeding, 851 van"); op("Voeding", "een tik op de tegel") { staat(vast("Gegeten 851 van 2.300")) }; terug(); vandaag(hoe)
        }
    }

    @Test fun `Dagboek en de chat gaan terug naar waar je vandaan kwam, en eerst gaat weg wat er openstaat`() {
        app()
        for ((hoe, terug) in wegen) {
            tegel("Dagboek"); wacht("Vul in"); tik("Slaap", deel = true); veld("Slaap, uur"); terug(); tot("het blad weg met $hoe") { !staatNaam("Slaap, uur", false) }; assertTrue(staat("Hoe voel je je vandaag?")); terug(); vandaag(hoe)
            // Gesprekken is een pagina boven de chat, met haar eigen knop terug.
            tegel("Jouw MDK’tje"); tot("de chat") { inChat() }; tik("Gesprekken"); wacht("Oude vraag"); assertTrue(staatNaam("Terug naar Jouw MDK’tje", false)); terug(); tot("de chat na $hoe") { inChat() }; terug(); vandaag(hoe)
        }
        // Van Slaap naar het MDK'tje voor een schermafbeelding: terug in het Dagboek ligt dat blad er niet nog eens bovenop.
        tegel("Dagboek"); wacht("Vul in"); tik("Slaap", deel = true); tik("Stuur een schermafbeelding", deel = true); tot("de chat") { inChat() }; terugNaar("Hoe voel je je vandaag?"); assertFalse(staatNaam("Slaap, uur", false)); veeg(); vandaag("een veeg")
        // Eten nakijken in de chat: eerst je beschrijving, dan het gesprek, dan pas Vandaag.
        tegel("Jouw MDK’tje"); tot("de chat") { inChat() }; veld("Jouw vraag").performTextInput("Ik at een banaan"); tikNaam("Verstuur"); wacht("Klopt dit?")
        veeg(y = 0.9f); tot("de beschrijving") { staat("Wat heb je gegeten?") && !staat("Klopt dit?") }; veeg(y = 0.9f); tot("het gesprek") { !staat("Wat heb je gegeten?") }; wacht("Ik zet het voor je klaar."); veeg(y = 0.3f); vandaag("een veeg")
    }

    /** De keuze en de oefening zijn kaarten in het gesprek zelf, geen stap: enkel wat eroverheen ligt, gaat eerst weg. Zo is het ook op de iPhone. */
    @Test fun `bij een training in de chat gaat enkel de vraag eroverheen eerst weg`() {
        app(); tegel("Jouw MDK’tje"); tot("de chat") { inChat() }; tikNaam("Training starten"); wacht("Welke training doe je?"); tik("Full Body B", deel = true); wacht("oefening 1 van 1")
        veld("Herhalingen, set 1").let { it.performScrollTo(); it.performTextInput("8") }
        for ((hoe, terug) in listOf("een veeg" to { veeg(y = 0.35f) }, "de knop van het toestel" to { systeemTerug() })) { tik("Training afronden"); wacht("Set 1 heeft nog geen gewicht"); terug(); tot("het gesprek na $hoe") { !staat("Set 1 heeft nog geen gewicht") && inChat() } }
        veeg(y = 0.15f); vandaag("een veeg")
    }

    @Test fun `een schermlezer hoort elk bericht van het gesprek apart`() {
        app(); dienst("vraag/chat") { """{"antwoord":"Reken op ongeveer 1,8 g per kilo.","rest":8}""" }; tegel("Jouw MDK’tje"); tot("de chat") { inChat() }; veld("Jouw vraag").performTextInput("Hoeveel eiwit?"); tikNaam("Verstuur"); wacht("Reken op ongeveer")
        // Wat een schermlezer aanraakt, is de samengevoegde boom: elk bericht is er een eigen stuk, met enkel zijn eigen tekst.
        for (bericht in listOf("Hoeveel eiwit?", "Reken op ongeveer 1,8 g per kilo.")) {
            val n = regel.onAllNodes(hasText(bericht, substring = true)).fetchSemanticsNodes().single(); assertEquals(bericht, n.config[SemanticsProperties.Text].joinToString { it.text })
            generateSequence(n.parent) { it.parent }.forEach { assertFalse("een ouder verbergt $bericht", it.config.isMergingSemanticsOfDescendants || it.config.isClearingSemantics) }
        }
    }

    @Test fun `Mijn training-data en Mijn voeding-data liggen bovenop hun eigen tabblad`() {
        app(kompas = true)
        for ((tab, rij) in listOf("Training" to "Mijn training-data", "Voeding" to "Mijn voeding-data")) for ((hoe, terug) in wegenTerug(tab, 0.3f)) {
            menu(tab); tik(rij); tot("$rij open") { staatNaam("Terug naar $tab", false) }; op(tab, "een tik op $rij"); terug(); tot("$tab na $hoe") { !staatNaam("Terug naar $tab", false) && staat(hasText(rij) and hasClickAction(), false) }; op(tab, hoe)
        }
        veeg(); training("een veeg"); veeg(); vandaag("een veeg")
    }

    @Test fun `op Meer ga je van je wachtwoord naar je account, en dan naar Meer`() {
        app()
        for ((hoe, terug) in wegen) {
            menu("Meer"); tik("Account en gegevens", deel = true); wacht("Wachtwoord"); tik("Wachtwoord", deel = true); tot("het wachtwoord") { staatNaam("Terug naar Account en gegevens", false) }
            terug(); tot("account na $hoe") { staatNaam("Terug naar Meer", false) }; terug(); tot("Meer na $hoe") { !staatNaam("Terug naar ") }; op("Meer", hoe); terug(); vandaag(hoe)
        }
    }

    @Test fun `een snelle tik net na het wegvegen van een blad sluit niets mee`() {
        shadowOf(RuntimeEnvironment.getApplication().packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true); app(); menu("Voeding"); plus("lunch"); tik("Foto"); wacht("Foto nemen")
        // Boven het blad is er enkel de donkere laag: een tik daar sluit het bovenste blad.
        regel.mainClock.autoAdvance = false; vinger { naarRechts(0.6f, y = 0.8f) }; repeat(3) { regel.mainClock.advanceTimeByFrame(); vinger { click(Offset(centerX, 4f)) } }; regel.mainClock.autoAdvance = true; regel.waitForIdle()
        assertFalse(staat("Foto nemen")); assertTrue("het blad eronder staat er nog", staat("Zoek een product")); veeg(); tot("dicht") { !staat("Zoek een product") }; op("Voeding", "een veeg")
        // Ook bij een pagina: een tik op wat er eronder tevoorschijn komt, telt pas als het stilstaat.
        menu("Training"); wacht("Liever een andere?"); val b = doe(hasContentDescription("Full Body B", substring = true) and hasClickAction()).fetchSemanticsNode().boundsInRoot.center
        tik("Start"); wacht("Begin met Back Squat"); regel.mainClock.autoAdvance = false; vinger { naarRechts(0.6f) }; repeat(3) { regel.mainClock.advanceTimeByFrame(); vinger { click(b) } }; regel.mainClock.autoAdvance = true; regel.waitForIdle()
        training("een veeg met een snelle tik"); tikNaam("Full Body B", deel = true); wacht("Begin met Romanian Deadlift")
    }
}
