package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** De kalender op Progressie, het scherm van een dag, het zoeken en de volledige historiek (schets van Max, 26/12/2026). Alles is verzonnen. */
class ProgressieKalenderTest : ProgressieProef() {
    private fun metInname() = kaarten().replace(
        "\"voeding\":{",
        """"voeding":{"inname":[{"stof":"kcal","gemiddeld":1300,"doel":2000},{"stof":"eiwit","gemiddeld":120,"doel":200},{"stof":"kh","gemiddeld":60,"doel":80},{"stof":"vet","gemiddeld":10,"doel":60},{"stof":"vezels","gemiddeld":30,"doel":null}],""",
    )
    private fun open(): Kern {
        val kern = server(); api("log/progressie") { ok(metInname()) }
        tabel("programs") { """[{"id":7,"data":{"program_id":"p","program_name":"Sterker","status":"actief","workouts":[]}}]""" }
        tabel("workout_logs") { rijen(trainingsdagen.map { training(it).replace("\"workout_id\"", "\"program_id\":\"p\",\"workout_id\"") }) }
        return toon(kern)
    }
    private fun gelogd() = tot("alles van vandaag") { staat(hasContentDescription("Vandaag, Training, Voeding, Beweging")) }
    /** De strook met dagen. Er liggen er elf klaar, waarvan je er zeven ziet. */
    private val strook = SemanticsMatcher.keyIsDefined(SemanticsProperties.HorizontalScrollAxisRange) and hasAnyAncestor(hasContentDescription("Kalender"))
    private val dagBreed get() = doe(strook).fetchSemanticsNode().size.width / 11f
    /** Training, voeding of beweging onder de strook, met wat er die dag gelogd is. */
    private fun vak(naam: String, waarde: String) = doe(hasText(naam) and hasText(waarde)).fetchSemanticsNode().boundsInRoot

    @Test @Config(qualifiers = LANG) fun `de kalender staat boven de kaarten, en de voeding toont vijf stoffen naast hun doel`() {
        open(); naarProgressie(); gelogd(); wacht("Gem. inname per dag"); listOf("Kcal", "1.300 / 2.000", "Eiwitten", "120 / 200", "Koolhydraten", "60 / 80", "10 / 60", "Vezels").forEach(::wacht)
        assertFalse("de zin bovenaan is weg", staat("ging in drie maanden")); assertFalse(staat("142 g eiwit")); wacht(Datum.voluit(dag(0))); wacht("Full Body A"); wacht("9.120 stappen"); beeld("80-kalender-week")
        tikNaam("Maand"); tot("de maand") { staat(hasContentDescription("Jaar")) }; beeld("80-kalender-maand"); tikNaam("Jaar"); wacht("Gemiddeld in"); wacht("9.120 stappen per dag"); beeld("80-kalender-jaar")
        tikNaam("Week"); gelogd()
    }

    @Test @Config(qualifiers = LANG) fun `een dag opent een apart scherm met alles van die dag, en terug sta je weer op Progressie`() {
        open(); naarProgressie(); gelogd(); tikNaam("Vandaag, Training, Voeding, Beweging"); wacht("1 training gelogd"); wacht("Voeding gelogd"); wacht("Dagboek gelogd"); beeld("81-dag")
        tik("Sterker", true); wacht("Bench Press (Barbell)"); wacht("87,5 kg × 7"); tik("g koolhydraten", true); wacht("Kip met rijst"); tik("Gevoel", true); wacht("Goed geslapen."); beeld("81-dag-open")
        tikNaam("Jaar"); tot("het jaar") { staat(hasContentDescription("Vorig jaar")) }; beeld("81-dag-jaar"); terug("Progressie"); gelogd()
    }

    @Test @Config(qualifiers = LANG) fun `door de dagen vegen, en pas waar je landt staat naast elkaar wat er gelogd is`() {
        open(); naarProgressie(); gelogd(); vak("Training", "Full Body A"); val breed = dagBreed; val eergisteren = Datum.voluit(dag(2))
        // Met de vinger er nog op: de kop zegt waar je bent, en van wat er gelogd is staat er nog niets.
        doe(strook).performTouchInput { down(center); moveBy(Offset(viewConfiguration.touchSlop, 0f)); repeat(23) { moveBy(Offset(breed / 10, 0f)) } }
        wacht(eergisteren); assertFalse(staat(hasText("Voeding") and hasText("kcal", substring = true), los = false)); beeld("85-onderweg")
        doe(strook).performTouchInput { advanceEventTime(500); move(); up() }
        val vakken = listOf(vak("Training", "Full Body B"), vak("Voeding", "2.174 kcal"), vak("Beweging", "niet gelogd")); regel.waitForIdle(); beeld("85-geland")
        doe(hasContentDescription("$eergisteren, Training, Voeding")).assertIsSelected()
        assertTrue("naast elkaar: $vakken", vakken.all { it.top == vakken[0].top } && vakken[0].right <= vakken[1].left && vakken[1].right <= vakken[2].left)
        // En in een veeg terug naar vandaag: verder kan niet.
        doe(strook).performTouchInput { swipe(center, center - Offset(breed * 3, 0f), 120) }; vak("Training", "Full Body A"); wacht(Datum.voluit(dag(0)))
    }

    @Test @Config(qualifiers = LANG) fun `een tik op een balletje opent de dag die je daar ziet staan`() {
        // Drie dagen terug ligt op het wiel 2,643 dagen van het midden.
        open(); naarProgressie(); gelogd(); val breed = dagBreed; doe(strook).performTouchInput { click(Offset(centerX - 2.643f * breed, height - 26.dp.toPx())) }
        wacht("Geen training gelogd"); wacht(Datum.voluit(dag(3))); terug("Progressie"); doe(hasContentDescription("${Datum.voluit(dag(3))}, Voeding")).assertIsSelected()
    }

    @Test @Config(qualifiers = LANG) fun `op het scherm van een dag schuift de strook naar de dag die je aantikt`() {
        open(); naarProgressie(); gelogd(); tik("Meer zien"); wacht("1 training gelogd"); tikNaam("Week"); tikNaam("${Datum.voluit(dag(2))}, Training, Voeding"); wacht("Full Body B"); beeld("86-dag-strook")
        doe(hasContentDescription("${Datum.voluit(dag(2))}, Training, Voeding")).assertIsSelected()
    }

    @Test fun `meer zien opent de gekozen dag`() { open(); naarProgressie(); gelogd(); tik("Meer zien"); wacht("1 training gelogd"); terug("Progressie"); wacht("Meer zien") }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met grote letters past de kalender`() {
        open(); naarProgressie(); gelogd(); beeld("80-smal-week"); assertTrue("met grote letters onder elkaar", vak("Training", "Full Body A").bottom <= vak("Voeding", "1.900 kcal").top); tikNaam("Maand"); tot("de maand") { staat(hasContentDescription("Jaar")) }; beeld("80-smal-maand")
        tikNaam("Jaar"); wacht("Gemiddeld in"); beeld("80-smal-jaar"); tik("Meer zien"); wacht("1 training gelogd"); beeld("81-smal-dag")
    }

    @Test @Config(qualifiers = LANG) fun `de kalender in het Engels`() {
        Taal.zet(RuntimeEnvironment.getApplication(), "en")
        try { open(); tik("Progress"); wacht("9,120 steps"); beeld("80-engels"); tikNaam("Today, ", true); wacht("logged"); beeld("81-engels") } finally { Taal.zet(RuntimeEnvironment.getApplication(), "nl") }
    }

    @Test @Config(qualifiers = LANG) fun `zoeken opent een oefening, of tekent de lijn van een programma`() {
        open(); naarOnder(); val naam = "Zoek een oefening of programma"; val inBlad = hasAnyAncestor(SemanticsMatcher.keyIsDefined(SemanticsProperties.PaneTitle))
        veld(naam).performScrollTo().performClick(); wacht("Programma, "); beeld("82-zoeken"); veld(naam).performTextInput("ster"); tik("Sterker", true)
        tot("de lijn") { staat(hasContentDescription("Sterker, kg per week")) }; beeld("82-programma")
        veld(naam).performScrollTo().performClick(); veld(naam).performTextInput("bench"); tik("Bench Press", true); wacht("Je zwaarste set, elke keer."); beeld("83-oefening")
        doe(hasText("Volume") and isSelectable() and inBlad).performClick(); wacht("Alles wat je optilde, elke keer."); beeld("83-oefening-volume")
        assertFalse(staat("Ooit")); tik("Volledige historiek"); wacht("Ooit"); wacht("60 kg × 8"); beeld("83-historiek"); dicht()
        // Terug op Progressie staan het toetsenbord en de voorstellen er niet opnieuw.
        tot("het blad dicht") { !staat("Volledige historiek") }; assertFalse("de voorstellen blijven dicht", staat("Programma, "))
    }

    @Test @Config(qualifiers = LANG) fun `met je duim over de lijn van begin tot nu schuiven veegt het scherm niet weg`() {
        open(); naarOnder(); val lijn = "Volume, Van begin tot nu"
        doe(hasContentDescription(lijn)).performScrollTo().performTouchInput { swipe(percentOffset(0.15f, 0.5f), percentOffset(0.9f, 0.5f), 400) }; regel.waitForIdle()
        assertTrue(staat("Van begin tot nu")); tot("een waarde") { staat(hasContentDescription(lijn) and !hasStateDescription("")) }; beeld("84-schuiven"); doe(hasText("Volume") and isSelectable()).assertIsSelected()
    }
}
