package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Progressie, Voeding: de staven, de tegels en je macro's. Alle gegevens zijn verzonnen. */
class ProgressieVoedingTest : ProgressieProef() {
    private fun open() { naarProgressie(); kaart("Voeding", "142 g eiwit"); wacht("Calorieën per dag, week per week") }
    /** Een tegel: haar naam en haar getal samen. */
    private fun tegel(naam: String) = doe(hasText(naam) and hasText(" g", substring = true) and hasClickAction())
    private fun heel() = nep.vragen.count { it.target.startsWith("/db/rest/v1/nutrition_logs") && alles(it) }

    @Test @Config(qualifiers = LANG) fun `een tik op een tegel kiest die stof, en nog eens tikken gaat terug naar calorieën`() {
        lid = false; start(); open(); tegel("Eiwit").performScrollTo().performClick(); wacht("Eiwit per dag, week per week"); tegel("Eiwit").assertIsSelected(); assertTrue(staat(hasContentDescription("Eiwit per dag, week per week, gemiddeld 142 g, doel 165 g"))); assertFalse(staat("Calorieën per dag, week per week")); beeld("69-voeding-eiwit")
        // Het onderhoud hoort bij je calorieën, niet bij je eiwit.
        assertFalse(staat("onderhoud 2.500 kcal")); tegel("Koolhydraten").performClick(); wacht("Koolhydraten per dag, week per week"); tegel("Eiwit").assertIsNotSelected(); beeld("69-voeding-kh")
        tegel("Koolhydraten").performClick(); wacht("Calorieën per dag, week per week"); wacht("onderhoud 2.500 kcal")
    }

    @Test @Config(qualifiers = LANG) fun `een tik op een staaf en op de vier lijnen toont de waarden`() {
        lid = false; start(); open(); tikGrafiek("Calorieën per dag", 0.5f); tot("de week") { regel.onNode(hasContentDescription("Calorieën per dag", substring = true)).fetchSemanticsNode().config.toString().contains("kcal, week van") }
        tikGrafiek("Je macro’s: ", 0.7f); tot("vier waarden") { regel.onNode(hasContentDescription("Je macro’s: ", substring = true)).fetchSemanticsNode().config.toString().let { "Eiwit 142 g, Koolhydraten 204 g, Vet 53 g, Vezels 20 g" in it } }; beeld("69-voeding-getikt")
    }

    /** Deze week logde je enkel vandaag, zoals elke maandag. */
    private fun enkelVandaagDezeWeek(): Kern { lid = false; val kern = server(); tabel("nutrition_logs") { rijen((0..60).filter { it == 0 || dag(it) < Progressie.maandag(vandaag) }.map(::eten)) }; return kern }

    @Test @Config(qualifiers = LANG) fun `logde je deze week enkel vandaag, dan zegt de lege staaf dat vandaag nog niet meetelt`() {
        toon(enkelVandaagDezeWeek()); open(); tikGrafiek("Calorieën per dag", 0.97f); wachtVakje("Calorieën per dag", "vandaag telt nog niet mee, deze week"); beeld("69-voeding-vandaag")
        // Ook bij een andere stof. En de lijnen krijgen geen dip: deze week heeft daar geen punt.
        tegel("Vet").performScrollTo().performClick(); wachtVakje("Vet per dag, week per week", "vandaag telt nog niet mee, deze week")
        tikGrafiek("Je macro’s: ", 0.99f); tot("de week ervoor") { regel.onNode(hasContentDescription("Je macro’s: ", substring = true)).fetchSemanticsNode().config.toString().contains(ProgressieDetail.week(Progressie.terug(Progressie.maandag(vandaag), 7), false)) }
    }

    @Test @Config(qualifiers = LANG) fun `en dat staat er ook in het Engels`() {
        Taal.zet(RuntimeEnvironment.getApplication(), "en")
        try { toon(enkelVandaagDezeWeek()); tik("Progress"); kaart("Nutrition", "142 g eiwit"); wacht("Calories per day, week by week"); tikGrafiek("Calories per day", 0.97f); wachtVakje("Calories per day", "today doesn’t count yet, this week") }
        finally { Taal.zet(RuntimeEnvironment.getApplication(), "nl") }
    }

    @Test @Config(qualifiers = LANG) fun `All time haalt alles pas op als je het kiest, en onthoudt het`() {
        lid = false; start(); open(); regel.waitForIdle(); assertEquals(0, heel()); tik("All time"); wacht("Calorieën per dag, maand per maand"); assertEquals(1, heel()); wacht("deze maand"); wacht(ProgressieDetail.maand(dag(409), vandaag)); beeld("69-voeding-all-time")
        tik("30 dagen"); wacht("Calorieën per dag"); tik("All time"); wacht("maand per maand"); terug("Progressie"); kaart("Voeding", "142 g eiwit"); wacht("maand per maand"); assertEquals("alles is maar één keer gehaald", 1, heel())
    }

    @Test fun `wie al lang niets logde, krijgt de pagina toch, met alles van vroeger`() {
        lid = false; val kern = server(); tabel("nutrition_logs") { r -> if (alles(r)) rijen((130..410 step 3).map(::eten)) else "[]" }; toon(kern); naarProgressie(); kaart("Voeding", "142 g eiwit"); wacht("Geen eten gelogd in deze periode."); beeld("69-voeding-vroeger")
        tik("All time"); wacht("maand per maand"); wacht("Je macro’s")
    }

    @Test fun `wie nog nooit iets logde, leest wat er komt`() {
        val kern = server(); tabel("nutrition_logs") { "[]" }; toon(kern); naarProgressie(); kaart("Voeding", "142 g eiwit"); wacht("Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet."); beeld("69-voeding-leeg"); assertFalse(staat("All time")); tik("Naar je voeding"); tot("Voeding") { !staat("Log je eerste maaltijd") }
    }

    @Test fun `lukt All time niet, dan staan de andere periodes er nog`() {
        lid = false; val kern = server(); toon(kern); open(); weg("/db/rest/v1/nutrition_logs"); tik("All time"); wacht("Opnieuw proberen"); assertTrue(staat("30 dagen")); tik("30 dagen"); wacht("Je macro’s")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `bij letters van 200 procent past ook de langste zin in het vakje`() {
        toon(enkelVandaagDezeWeek()); naarProgressie(); wacht("142 g eiwit"); doe(hasText("Voeding") and hasText("142 g eiwit") and hasClickAction()).performScrollTo().performClick(); wacht("Calorieën per dag, week per week")
        tikGrafiek("Calorieën per dag", 0.97f); wachtVakje("Calorieën per dag", "vandaag telt nog niet mee, deze week"); beeld("69-voeding-heel-groot-vandaag")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `bij letters van 200 procent breekt geen naam middenin een woord`() {
        lid = false; start(); naarProgressie(); wacht("142 g eiwit"); doe(hasText("Voeding") and hasText("142 g eiwit") and hasClickAction()).performScrollTo().performClick(); wacht("Koolhydraten"); beeld("69-voeding-heel-groot"); tegel("Koolhydraten").performScrollTo(); beeld("69-voeding-heel-groot-tegels")
        doe(hasContentDescription("Je macro’s: ", substring = true)).performScrollTo(); tikGrafiek("Je macro’s: ", 0.8f); regel.waitForIdle(); beeld("69-voeding-heel-groot-lijnen")
    }
}
