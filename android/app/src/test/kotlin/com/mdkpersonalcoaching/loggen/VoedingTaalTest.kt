package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment

/**
 * Voeding voor wie Engels koos (nr. 34): zoeken lukt met Engelse en met Nederlandse woorden, op het scherm staat de Engelse
 * naam, en bewaard blijft de Nederlandse. Daaraan herkennen de coach, de maten en "Vaak bij je lunch" een product.
 */
class VoedingTaalTest : VoedingProef() {
    @Before fun engels() {
        Taal.zet(RuntimeEnvironment.getApplication(), "en")
        VoedingTaal.neem(leesJson("""{"items":{"Kipfilet":["Chicken breast","chicken fillet"],"Tomaat":["Tomato"],"Volkoren brood (sneetje)":["Wholemeal bread (slice)","whole wheat bread"]}}"""))
    }
    @After fun nederlands() { VoedingTaal.neem(null); Taal.zet(RuntimeEnvironment.getApplication(), "nl") }

    private val lijst = listOf("Kippenbouillon", "Kipfilet", "Tomaat", "Volkoren brood (sneetje)").mapNotNull { Voedingsmiddel.lees(leesJson("""{"name":"$it","aliases":[],"portie":{"grams":100,"unit":"g"},"macros":{"kcal":100,"eiwit":10,"vet":1,"kh":5,"vezels":1}}"""), it) }
    private fun eerste(vraag: String) = VoedingZoek.zoek(lijst, vraag).firstOrNull()?.naam

    @Test fun `het Engelse en het Nederlandse woord vinden hetzelfde product`() {
        assertEquals(listOf("Kipfilet", "Kipfilet", "Kipfilet", "Tomaat", "Volkoren brood (sneetje)"), listOf("chicken breast", "chicken fillet", "kipfilet", "tomatoes", "whole wheat").map(::eerste))
        val maten = VoedingMaten.lees(leesJson("""{"producten":{"Volkoren brood (sneetje)":[{"nl":"sneetje","nl_meer":"sneetjes","en":"slice","en_meer":"slices","g":30}]}}"""))
        assertEquals(listOf("Chicken breast", "Wholemeal bread", "Kippenbouillon"), listOf("Kipfilet", "Volkoren brood (sneetje)", "Kippenbouillon").map(maten::vanItem))
        // Wie Nederlands koos, zoekt enkel in de Nederlandse namen.
        Taal.zet(RuntimeEnvironment.getApplication(), "nl"); assertNull(eerste("chicken breast")); assertEquals("Kipfilet", eerste("kipfilet")); assertEquals("Volkoren brood", maten.vanItem("Volkoren brood (sneetje)"))
    }

    @Test fun `op het scherm staat de Engelse naam, en bewaard blijft de Nederlandse`() {
        toon(voeding()); menu(t("Voeding")); tikNaam(t("Toevoegen aan {maaltijd}", "maaltijd" to Maaltijd.DINER.inZin))
        val veld = doe(hasContentDescription(t("Voedingsmiddel of recept zoeken")) and hasSetTextAction())
        // Twee keer hetzelfde product: een keer met het Engelse woord, een keer met het Nederlandse.
        for ((keer, woord) in listOf("chicken breast", "kipfilet").withIndex()) {
            veld.performTextReplacement(""); veld.performTextInput(woord)
            tikNaam(t("{naam} toevoegen, {onder}", "naam" to "Chicken breast", "onder" to ""), deel = true); tot("bewaard") { gelogd.size == keer + 1 }
            if (keer == 0) beeld("v63-engels-zoeken")
        }
        assertEquals(listOf("Kipfilet", "Kipfilet"), gelogd.map { namen(it).single() })
        tikNaam(t("Sluiten")); wacht("Chicken breast"); beeld("v63b-engels-dag")
    }
}
