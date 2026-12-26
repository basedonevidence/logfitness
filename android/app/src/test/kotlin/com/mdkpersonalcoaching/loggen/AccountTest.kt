package com.mdkpersonalcoaching.loggen

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Je account beheren in de app (nr. 31): enkel tegen een nagebootste server, nooit tegen een echte. */
class AccountTest : SchermProef() {
    private val oud = """[{"id":2,"created_at":"2026-12-11T08:42:00Z","data":{"type":"consent","consent_1":"ja","consent_2_export":"nee","versie":"2026-09-09-v2-draft","context":"MDK Loggen","scope_text":{"consent_1":"De tekst van toen."}}},{"id":1,"created_at":"2026-12-01T10:00:00Z","data":{"type":"ai-toestemming","ai_vraag":"ja","versie":"2026-11-26-anthropic","scope_text":{"ai_vraag":"MDK’tje gebruikt mijn logboek"}}}]"""
    private fun open(): Kern { val k = kern(); tabel("consents") { oud }; toon(k); tik("Meer"); tik("Account en gegevens", true); wacht("Toegestaan, 11 december 2026, 09:42"); return k }

    @Test fun `gegevens downloaden vraagt waar, en schrijft het bestand daar`() {
        open(); beeld("a1-account")
        api("account/export") { """{"ok":true,"data":{"gemaakt":"2026-12-22T10:00:00Z","account":{"email":"sam@mdk.example.test"},"tabellen":{"workout_logs":[{"id":1}]}}}""" }
        tik("Mijn gegevens downloaden", true)
        tot("vraagt waar") { shadowOf(regel.activity).peekNextStartedActivityForResult() != null }
        val vraag = shadowOf(regel.activity).nextStartedActivityForResult.intent
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, vraag.action); assertEquals("application/json", vraag.type); assertEquals("mdk-gegevens-2026-12-22.json", vraag.getStringExtra(Intent.EXTRA_TITLE))
        val plek = Uri.parse("content://mdk.example.test/mijn-gegevens"); val uit = ByteArrayOutputStream(); shadowOf(regel.activity.contentResolver).registerOutputStream(plek, uit)
        shadowOf(regel.activity).receiveResult(vraag, Activity.RESULT_OK, Intent().setData(plek)); wacht("Je gegevens zijn bewaard op je toestel.")
        assertEquals("sam@mdk.example.test", leesJson(uit.toString())["account"]["email"].tekst); assertTrue("leesbaar opgemaakt", uit.toString().contains("\n"))
        assertTrue("niets op het toestel achtergebleven", map.walk().none { it.isFile && it.readText().contains("verantwoordelijke") })
    }

    @Test fun `downloaden zonder verbinding zegt wat je kan doen`() {
        open(); weg("/api/v2/account/export"); tik("Mijn gegevens downloaden", true); wacht("Dit lukte nu niet. Kijk je verbinding na en probeer opnieuw."); beeld("a2-download-fout")
        assertNull(shadowOf(regel.activity).peekNextStartedActivityForResult())
    }

    @Test fun `verwijderen vraagt het woord, en meldt daarna af`() {
        val k = open(); var gevraagd: String? = null
        api("account/verwijder") { b -> gevraagd = b["bevestig"].tekst; """{"ok":true,"data":{"verwijderd":true}}""" }
        tik("Account verwijderen"); wacht("Dat kan je niet terugdraaien. Typ VERWIJDER om door te gaan.")
        val knop = hasText("Definitief verwijderen") and hasClickAction()
        doe(knop).assertIsNotEnabled(); veld("Typ VERWIJDER").performTextInput("verwijde"); doe(knop).assertIsNotEnabled(); assertNull(gevraagd)
        doe(knop).performScrollTo(); beeld("a3-verwijderen")
        veld("Typ VERWIJDER").performTextReplacement("VERWIJDER "); doe(knop).assertIsEnabled(); doe(knop).performScrollTo().performClick(); wacht("Vul je e-mailadres in.")
        assertEquals("VERWIJDER", gevraagd); assertNull(k.sessie.tokens); assertTrue(geheugen.alles.isEmpty())
    }

    @Test fun `weigert de server, dan blijft het account en staat zijn zin er`() {
        val k = open(); api("account/verwijder", 403) { """{"ok":false,"error":{"code":"ACCOUNT_STAF","message":"Een coachaccount verwijder je niet in de app. Vraag het aan MDK."}}""" }
        tik("Account verwijderen"); veld("Typ VERWIJDER").performTextInput("VERWIJDER"); tik("Definitief verwijderen"); wacht("Een coachaccount verwijder je niet in de app."); assertTrue(k.sessie.tokens != null)
        api("account/verwijder", 500) { "{}" }; tik("Definitief verwijderen"); wacht("Dit lukte nu niet. Probeer later opnieuw.")
        tik("Annuleren"); wachtWeg("Typ VERWIJDER"); assertFalse(staat("Dit lukte nu niet"))
    }

    @Test fun `je toestemming wijzigen bewaart een nieuwe regel, met wat je introk`() {
        open()
        regel.onAllNodes(hasText("Geen toestemming") and isSelectable())[0].performScrollTo().performClick(); tik("Mijn keuzes bewaren"); wacht("Je keuzes zijn bewaard.")
        val d = geschreven("consents POST").single()["data"]
        assertEquals("nee", d["consent_1"].tekst); assertEquals("nee", d["consent_2_export"].tekst); assertEquals(listOf("consent_1"), d["withdrawn_scopes"].lijst.map { it.tekst }); assertEquals("2026-09-09-v2-draft", d["versie"].tekst); assertEquals("android-app", d["bron"].tekst)
        assertTrue(d["scope_text"]["consent_1"].tekst!!.startsWith("Mijn coach mag mijn voedings-")); wacht("Ingetrokken, 22 december 2026")
        tik("Je eerdere keuzes"); wacht("MDK’tje gebruikt mijn logboek"); regel.onAllNodesWithText("De tekst die je toen las")[1].performScrollTo().performClick(); wacht("De tekst van toen."); wacht("Bij deze keuze is de tekst niet mee bewaard."); beeld("a4-geschiedenis")
    }

    @Test fun `een verloren antwoord bij je toestemming wordt eerst nagekeken`() {
        open(); var kwijt: String? = null
        nep.bij("/db/rest/v1/consents") { r ->
            if (r.method == "GET") json(kwijt?.let { """[{"id":3,"created_at":"2026-12-22T09:00:00Z","data":$it},${oud.removePrefix("[")}""" } ?: oud)
            else { kwijt = leesJson(r.body!!.utf8())["data"].toString(); mockwebserver3.MockResponse.Builder().onResponseStart(mockwebserver3.SocketEffect.CloseSocket()).build() }
        }
        tik("Mijn keuzes bewaren"); wacht("Je keuzes zijn bewaard.")
        // Nu is ook het nakijken niet mogelijk: eerst opnieuw laden, dan pas weer bewaren.
        weg("/db/rest/v1/consents"); tik("Mijn keuzes bewaren"); wacht("We weten niet of je keuzes bewaard zijn."); doe(hasText("Laad eerst opnieuw") and hasClickAction()).assertIsNotEnabled(); beeld("a5-weten-niet")
        tabel("consents") { oud }; tik("Opnieuw laden"); doe(hasText("Mijn keuzes bewaren") and hasClickAction()).assertIsEnabled()
    }

    @Test fun `een wachtwoord kiezen`() {
        open(); var gezet: String? = null
        nep.bij("/db/auth/v1/user") { r -> if (r.method == "PUT") gezet = leesJson(r.body!!.utf8())["password"].tekst; json("""{"id":"u1","email":"sam@mdk.example.test"}""") }
        tik("Wachtwoord", true); wacht("Kies een wachtwoord, dan kan je ook zonder mailcode inloggen.")
        veld("Nieuw wachtwoord").performTextInput("proefwachtwoord"); veld("Herhaal je wachtwoord").performTextInput("iets anders"); tik("Wachtwoord bewaren"); wacht("niet gelijk"); assertNull(gezet); beeld("a6-wachtwoord")
        veld("Herhaal je wachtwoord").performTextReplacement("proefwachtwoord"); tik("Wachtwoord bewaren"); wacht("Je wachtwoord is bewaard."); assertEquals("proefwachtwoord", gezet)
        tikNaam("Terug naar Account en gegevens"); wacht("Je toestemming")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `account op een smal toestel met grote letters`() {
        open(); beeld("a7-account-smal"); tik("Account verwijderen"); doe(hasText("Annuleren") and hasClickAction()).performScrollTo(); beeld("a8-verwijderen-smal")
    }
}
