// Welke taal wint: dezelfde gevallen als tests/taal-account.test.mjs op web.
package com.mdkpersonalcoaching.loggen

import org.junit.Assert.assertEquals
import org.junit.Test

class TaalTest {
    @Test fun `een eigen keuze die nog wacht, wint`() {
        assertEquals(TaalBesluit(bewaarAccount = "en"), taalBesluit("en", "en", null))
        assertEquals(TaalBesluit(bewaarAccount = "en"), taalBesluit("en", "en", "nl"))
        assertEquals(TaalBesluit(bewaarAccount = "nl"), taalBesluit("nl", "nl", "en"))
        assertEquals(TaalBesluit(wisWacht = true), taalBesluit("en", "en", "en"))
    }

    @Test fun `anders wint het account`() {
        assertEquals(TaalBesluit(zetToestel = "en"), taalBesluit(null, null, "en"))
        assertEquals(TaalBesluit(), taalBesluit(null, null, "nl"))
        assertEquals(TaalBesluit(zetToestel = "en"), taalBesluit("nl", null, "en"))
        assertEquals(TaalBesluit(zetToestel = "nl"), taalBesluit("en", null, "nl"))
        assertEquals(TaalBesluit(), taalBesluit("en", null, "en"))
    }

    @Test fun `heeft het account nog niets, dan gaat de taal van het toestel erheen`() {
        assertEquals(TaalBesluit(bewaarAccount = "en"), taalBesluit("en", null, null))
        assertEquals(TaalBesluit(), taalBesluit(null, null, null))
    }

    @Test fun `een merkteken zonder de keuze erbij telt niet`() {
        assertEquals(TaalBesluit(wisWacht = true), taalBesluit(null, "en", "nl"))
        assertEquals(TaalBesluit(zetToestel = "en", wisWacht = true), taalBesluit("nl", "en", "en"))
    }
}
