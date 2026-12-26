package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Inloggen (nr. 12): wie geen klant is, leest het meteen, en elke stap past ook op een smal toestel met grote letters. */
class InlogTest : SchermProef() {
    private fun begin() {
        nep.bij("/db/auth/v1/otp") { json("{}") }; nep.bij("/db/auth/v1/verify") { json("""{"msg":"Token has expired"}""", 403) }; nep.bij("/db/auth/v1/token") { json("""{"error_code":"invalid_credentials"}""", 400) }
        val http = Http(nep.basis()); toon(Kern(Sessie(http, OpslagInGeheugen(), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))); wacht("Vul je e-mailadres in. Je krijgt een code per mail, een wachtwoord heb je niet nodig.")
    }
    private val vak get() = doe(hasSetTextAction())

    @Test fun `wie geen klant is, leest het meteen, en het scherm zegt nooit of een adres bekend is`() {
        begin(); wacht("Nog geen klant? De app hoort bij de begeleiding van MDK Personal Coaching en bij het Kompas."); beeld("i1-adres")
        tik("Doorgaan"); wacht("Vul een geldig e-mailadres in."); vak.performTextInput("sam@elders.example"); tik("Doorgaan"); wacht("Is sam@elders.example bekend bij MDK, dan krijg je nu een code per mail."); assertFalse(staat("Vul je e-mailadres in."))
        wacht("Geen mail na een minuut? Kijk bij ongewenste mail, of laat het je coach weten."); beeld("i2-code")
        // Of dit adres bij een klant hoort, zegt het scherm nooit; een foute code krijgt wel een uitleg.
        vak.performTextInput("123456"); tik("Inloggen"); wacht("Code onjuist of verlopen. Vraag zo nodig een nieuwe code aan."); assertTrue(staat(hasSetTextAction() and isEnabled()))
        tik("Inloggen met wachtwoord"); wacht("Inloggen als sam@elders.example"); assertFalse(staat("Nog geen klant?")); vak.performTextInput("fout-voor-test"); tik("Inloggen"); wacht("E-mailadres of wachtwoord klopt niet."); beeld("i3-wachtwoord-fout")
        assertEquals(1, nep.aantal("/db/auth/v1/otp"))
    }

    /** Van de code en van het wachtwoord ga je terug naar je e-mailadres, en dat staat er nog (Max, 23/12/2026). */
    @Test fun `terug gaat naar je adres, met een veeg en met de knop van het toestel`() {
        begin(); vak.performTextInput("sam@elders.example"); fun adres(na: String) = tot("het adres na $na") { staat("Vul je e-mailadres in.") && !staat("Inloggen als") && !staat("bekend bij MDK") && staat(hasText("sam@elders.example") and hasSetTextAction(), false) }
        for ((hoe, terug) in listOf("een veeg" to { veeg(y = 0.95f) }, "de knop van het toestel" to { systeemTerug() })) {
            tik("Doorgaan"); wacht("Is sam@elders.example bekend bij MDK"); assertFalse("de vorige code staat er niet meer", staat(hasText("12") and hasSetTextAction())); vak.performTextInput("12"); terug(); adres(hoe)
            tik("Inloggen met wachtwoord"); wacht("Inloggen als sam@elders.example"); terug(); adres(hoe)
        }
        // Hier begint het: verder terug is er niet, en de knop van het toestel verlaat de app.
        veeg(y = 0.95f); adres("nog een veeg"); systeemTerug(); assertTrue(regel.activity.isFinishing)
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `past ook op een smal toestel met grote letters`() {
        begin(); beeld("i4-smal-adres"); vak.performTextInput("sam@elders.example"); tik("Doorgaan"); wacht("Is sam@elders.example bekend bij MDK"); beeld("i5-smal-code"); vak.performTextInput("12345678"); regel.waitForIdle(); beeld("i6-smal-code-ingevuld")
        runCatching { doe(androidx.compose.ui.test.hasText("Geen mail na een minuut", substring = true)).performScrollTo() }; beeld("i7-smal-code-onder")
        tik("Inloggen met wachtwoord"); wacht("Inloggen als"); beeld("i8-smal-wachtwoord")
    }
}
