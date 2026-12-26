package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Een half ingevuld blad gooit niets weg: het vraagt eerst of je wil stoppen, langs elke weg naar buiten (Max, 23/12/2026). */
class HalfIngevuldTest : VoedingProef() {
    private val vraag = "Stoppen zonder te bewaren?"
    /** `y`: waar de veeg begint. In het veld waarin je typt, verplaatst een vinger de cursor. */
    private fun wegen(blad: String, y: Float = 0.5f) = listOf("een veeg" to { veeg(y = y) }, "de knop van het toestel" to { systeemTerug() }, "naar beneden trekken" to { trekNeer(blad) }, "het kruisje" to { tikNaam("Sluiten") })

    private fun maaltijden() { toonVoeding(voeding()); plus("lunch"); tik("Mijn maaltijden"); tik("Maaltijden beheren of delen"); wacht("Ontbijtbowl") }
    private val naam get() = veld("Naam van de maaltijd")
    private fun dicht(hoe: String) { tot("dicht met $hoe") { !staatNaam("Naam van de maaltijd", false) }; assertFalse(hoe, staat(vraag)) }

    @Test fun `Maaltijd samenstellen vraagt het zodra er een naam staat`() {
        maaltijden()
        wegen("Maaltijd samenstellen").forEachIndexed { i, (hoe, weg) ->
            // Niets ingevuld: gewoon dicht.
            tik("Maaltijd samenstellen"); naam; weg(); dicht(hoe)
            tik("Maaltijd samenstellen"); naam.performTextInput("pasta van oma"); weg(); wacht(vraag); wacht("Wat je hier invulde, gaat verloren."); if (i == 0) bekijk("v58c-stoppen")
            tik("Verder invullen"); wachtWeg(vraag); naam.assert(hasText("pasta van oma"))
            weg(); wacht(vraag); tik("Niet bewaren"); dicht(hoe)
        }
        assertTrue(geschreven("personal_meals save").isEmpty())
    }

    @Test fun `ook met enkel een ingrediënt, en de vraag wegvegen is verder invullen`() {
        maaltijden(); tik("Maaltijd samenstellen"); veld("Ingrediënt zoeken").performTextInput("banaan"); tikNaam("Banaan toevoegen", deel = true); wacht("Samen 105 kcal")
        veeg(); wacht(vraag); veeg(); wachtWeg(vraag); wacht("Samen 105 kcal"); systeemTerug(); wacht(vraag); systeemTerug(); wachtWeg(vraag); wacht("Samen 105 kcal")
        // Alles er weer uit: dan valt er niets te verliezen.
        tikNaam("Verwijder Banaan", deel = true); wachtWeg("Samen 105 kcal"); veeg(); dicht("een veeg")
    }

    @Test fun `terwijl het bewaart doet een veeg niets, en het kruisje sluit zonder vraag`() {
        maaltijden(); tik("Maaltijd samenstellen"); naam.performTextInput("Fruit"); veld("Ingrediënt zoeken").performTextInput("banaan"); tikNaam("Banaan toevoegen", deel = true); wacht("Samen 105 kcal")
        wachtMetBewaren(); tik("Bewaar in Mijn maaltijden"); wacht("Bezig…"); veeg(); systeemTerug(); trekNeer("Maaltijd samenstellen"); assertTrue(staatNaam("Naam van de maaltijd", false)); assertFalse(staat(vraag))
        tikNaam("Sluiten"); dicht("het kruisje"); verder(); wacht("Fruit staat nu in Mijn maaltijden."); assertEquals("Fruit", geschreven("personal_meals save").single()["name"].tekst)
        // Mislukt het met het blad al dicht, dan staat dat in de balk.
        tik("Maaltijd samenstellen"); naam.performTextInput("Peer"); veld("Ingrediënt zoeken").performTextInput("banaan"); tikNaam("Banaan toevoegen", deel = true); wacht("Samen 105 kcal")
        zonder = true; wachtMetBewaren(); tik("Bewaar in Mijn maaltijden"); tikNaam("Sluiten"); dicht("het kruisje"); verder(); wacht("Dit kan alleen met internet.")
    }

    // --- Voedingsdoelen aanpassen

    private val kcal get() = veld("Energie (kcal per dag)")
    private fun lid() {
        val k = voeding(); adres("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":true}""") }; tabel("targets") { """[{"id":4,"valid_from":"2026-11-01","data":{"target_kcal":2300,"target_eiwit_g":165}}]""" }; toonVoeding(k)
    }
    private fun doelenDicht(hoe: String) { tot("dicht met $hoe") { !staatNaam("Energie (kcal per dag)", false) }; assertFalse(hoe, staat(vraag)) }

    @Test fun `Voedingsdoelen aanpassen vraagt het enkel als er iets anders staat`() {
        lid()
        (wegen("Voedingsdoelen aanpassen", 0.3f) + ("een tik ernaast" to { vinger { click(Offset(centerX, 4f)) }; regel.waitForIdle() })).forEachIndexed { i, (hoe, weg) ->
            tik("Doelen aanpassen"); kcal; if (i == 0) bekijk("30n-voedingsdoelen"); weg(); doelenDicht(hoe)
            tik("Doelen aanpassen"); kcal.performTextReplacement("2100"); weg(); wacht(vraag); if (i == 0) bekijk("30p-doelen-stoppen"); tik("Verder invullen"); wachtWeg(vraag); kcal.assert(hasText("2100"))
            // Terug naar wat er stond: niets gewijzigd.
            if (i == 0) { kcal.performTextReplacement("2300"); weg(); doelenDicht(hoe) } else { weg(); wacht(vraag); tik("Niet bewaren"); doelenDicht(hoe) }
        }
        assertTrue(geschreven("targets POST").isEmpty())
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `de vraag past ook op een smal toestel met de grootste letters`() {
        lid(); tik("Doelen aanpassen"); kcal.performTextReplacement("2100"); bekijk("30q-doelen-smal"); systeemTerug(); wacht(vraag); bekijk("30r-doelen-stoppen-smal")
    }
}
