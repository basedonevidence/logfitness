// Tekent de schermen zoals op een telefoon en loopt door de app met een nagebootste server. De beelden komen in
// build/schermen/ (./gradlew :app:recordRoborazziDebug).
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.remember
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.github.takahirom.roborazzi.captureRoboImage
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi", application = android.app.Application::class)
class SchermTest {
    @get:Rule val regel = createComposeRule()
    private val nep = Nep()
    @After fun klaar() = nep.close()

    private val map = testMap()
    private val geheugen = GeheugenInGeheugen()
    private fun kern(tekst: String? = null): Kern { val http = Http(nep.basis()); return Kern(Sessie(http, OpslagInGeheugen(tekst), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie"))) }
    /** Wachten op iets buiten het scherm. Het scherm moet intussen verder kunnen: een antwoord komt terug op de hoofddraad. */
    private fun wachtTot(klaar: () -> Boolean) = regel.waitUntil(10_000) { regel.waitForIdle(); klaar() }
    private fun beeld(naam: String) { regel.onRoot().captureRoboImage("build/schermen/$naam.png") }
    /** "-2,8 kg" staat met een harde spatie op het scherm (`samen`): die telt hier als een gewone. */
    private fun wacht(tekst: String) = try { regel.waitUntil(10_000) { listOf(tekst, samen(tekst)).any { regel.onAllNodes(androidx.compose.ui.test.hasText(it, substring = true, ignoreCase = true)).fetchSemanticsNodes().isNotEmpty() } } }
        catch (f: androidx.compose.ui.test.ComposeTimeoutException) { beeld("fout-" + tekst.take(20).replace(Regex("[^A-Za-z0-9]"), "_")); throw AssertionError("Niet gevonden: $tekst", f) }

    private fun gevuld() {
        val v = Opmaak.vandaag()
        nep.bij("/db/auth/v1/token") { json(Nep.tokens()) }
        nep.bij("/db/auth/v1/logout") { json("{}") }
        nep.bij("/db/rest/v1/profiles") { json("""[{"voornaam":"Sam"}]""") }
        nep.bij("/db/rest/v1/daily_logs") { json("""[{"log_date":"$v","data":{"type":"daglog","energie":"4"}}]""") }
        nep.bij("/db/rest/v1/workout_logs") { json("""[{"log_date":"2026-12-13","data":{"program_id":"p","workout_id":"b"}}]""") }
        nep.bij("/db/rest/v1/programs") { json("""[{"data":{"program_id":"p","status":"actief","workouts":[{"workout_id":"b","workout_name":"Full Body B"},{"workout_id":"c","workout_name":"Full Body C"}]}}]""") }
        nep.bij("/api/v2/log/voeding-dag") { json("""{"ok":true,"data":{"rijen":[{}],"stand":{"kcal":{"gegeten":1515,"doel":2200}}}}""") }
        nep.bij("/api/v2/log/doelen") { json("""{"ok":true,"data":{"doelen":[],"beginscherm":{"hoofddoel":{"soort":"gewicht","eenheid":"kg","doel":78,"huidig":80.8,"datum":"2026-12-16","rest":2.8,"richting":"omlaag","deel":0.54},"klein":[{"soort":"stappen","huidig":7600,"doel":10000},{"soort":"voeding","huidig":1500,"doel":2200},{"soort":"workouts","huidig":0,"doel":3}]}}}""") }
    }

    @Test fun `inloggen met een wachtwoord tot op het beginscherm, en weer uitloggen`() {
        gevuld()
        regel.setContent { Wortel(remember { kern() }) }
        wacht("Vul je e-mailadres in."); beeld("01-inloggen")
        zodra(androidx.compose.ui.test.hasText("INLOGGEN MET WACHTWOORD", ignoreCase = true)).performScrollTo().performClick()
        regel.onNodeWithText("Typ eerst je e-mailadres, bijvoorbeeld jouw@email.be.").assertExists()
        regel.onNode(hasSetTextAction()).performTextInput("sam@mdk.example.test")
        zodra(androidx.compose.ui.test.hasText("INLOGGEN MET WACHTWOORD", ignoreCase = true)).performScrollTo().performClick()
        regel.onNode(hasSetTextAction()).performTextInput("geheim-voor-test"); beeld("02-wachtwoord")
        zodra(androidx.compose.ui.test.hasText("INLOGGEN", ignoreCase = true)).performScrollTo().performClick()
        wacht("-2,8 kg te gaan"); wacht("WELKOM SAM")
        regel.waitUntil(10_000) { regel.onAllNodes(androidx.compose.ui.test.hasContentDescription("Training, Full Body C")).fetchSemanticsNodes().isNotEmpty() }
        beeld("03-beginscherm")
        regel.onNodeWithContentDescription("Dagboek, Ingevuld").assertIsDisplayed()
        // De kcal onder het hoofddoel is die van de tegel Voeding.
        regel.onNodeWithText("1.515", useUnmergedTree = true).assertExists(); regel.onNodeWithText("van 2.200 kcal", useUnmergedTree = true).assertExists()
        open("Jouw MDK’tje"); wacht("JOUW MDK’TJE")
        menu("Meer"); wacht("sam@mdk.example.test"); beeld("05-meer")
        zodra(androidx.compose.ui.test.hasText("UITLOGGEN", ignoreCase = true)).performScrollTo().performClick(); wacht("Vul je e-mailadres in.")
    }

    @Test fun `een demo-adres gaat met Doorgaan naar het wachtwoord, een gewoon adres krijgt een code`() {
        gevuld(); nep.bij("/db/auth/v1/otp") { json("{}") }
        regel.setContent { Wortel(remember { kern() }) }
        wacht("Vul je e-mailadres in.")
        regel.onNode(hasSetTextAction()).performTextInput("Sam@MDK.example.test")
        tik("DOORGAAN"); wacht("Inloggen als")
        assertEquals(0, nep.aantal("/db/auth/v1/otp"))
        tik("INLOGGEN MET EEN CODE"); wacht("Vul je e-mailadres in.")
        regel.onNode(hasSetTextAction()).performTextReplacement("sam@elders.example")
        tik("DOORGAAN"); wacht("Is sam@elders.example bekend bij MDK, dan krijg je nu een code per mail."); beeld("02-code")
        assertEquals(1, nep.aantal("/db/auth/v1/otp"))
        tik("INLOGGEN MET WACHTWOORD"); wacht("Inloggen als")
    }

    @Test fun `zonder antwoord van de server staat er wat er misging`() {
        nep.bij("/api/v2/log/doelen") { json("{}", 500) }
        val s = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        regel.setContent { Wortel(remember { kern(s) }) }
        wacht("Opnieuw proberen"); beeld("06-fout")
        gevuld(); zodra(androidx.compose.ui.test.hasText("Opnieuw proberen")).performClick(); wacht("-2,8 kg te gaan")
    }

    @Test @Config(qualifiers = "w320dp-h568dp-320dpi", fontScale = 1.3f) fun `klein scherm met grote letters`() {
        gevuld()
        val s = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        regel.setContent { Wortel(remember { kern(s) }) }
        wacht("-2,8 kg te gaan"); beeld("07-klein-scherm")
    }

    /** Het element met deze kenmerken, zodra het er staat: op een drukke Mac is dat niet altijd meteen. */
    private fun zodra(wat: androidx.compose.ui.test.SemanticsMatcher, los: Boolean = false): androidx.compose.ui.test.SemanticsNodeInteraction {
        regel.waitUntil(10_000) { regel.onAllNodes(wat, los).fetchSemanticsNodes().isNotEmpty() }
        return regel.onNode(wat, los)
    }
    private fun tik(tekst: String) = zodra(androidx.compose.ui.test.hasText(tekst, ignoreCase = true), true).performScrollTo().performClick()
    private fun open(naam: String) = zodra(androidx.compose.ui.test.hasContentDescription(naam, substring = true, ignoreCase = true)).performScrollTo().performClick()

    @Test fun `wat wacht staat op Meer, en uitloggen vraagt het eerst`() {
        gevuld()
        nep.bij("/api/v2/log/save") { json("""{"ok":false,"error":{"code":"VALIDATION","message":"Vul een geldige datum in."}}""", 400) }
        val s = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        val k = kern(s)
        regel.setContent { Wortel(remember { k }) }
        wacht("JOUW HOOFDDOEL")
        // Twee registraties op het toestel: een die de server weigerde, en een die nog op verbinding wacht.
        kotlinx.coroutines.runBlocking {
            k.wachtrij.koppel()
            nep.bij("/api/v2/log/save") { mockwebserver3.MockResponse.Builder().onResponseStart(mockwebserver3.SocketEffect.CloseSocket()).build() }
            k.wachtrij.bewaar("daily_logs", leesJson("""{"user_id":"u1","log_date":"2026-12-15","data":{"gewicht":"80,1"}}""") as kotlinx.serialization.json.JsonObject)
            k.wachtrij.bewaar("workout_logs", leesJson("""{"user_id":"u1","log_date":"2026-12-16","data":{"workout_name":"Full Body A","sets":[]}}""") as kotlinx.serialization.json.JsonObject)
            nep.bij("/api/v2/log/save") { json("""{"ok":false,"error":{"code":"VALIDATION","message":"Vul een geldige datum in."}}""", 400) }
            k.wachtrij.verstuur()
        }
        wacht("2 registraties wachten op verbinding."); beeld("08-beginscherm-wacht")
        menu("Meer"); wacht("Nog niet verstuurd"); wacht("Vul een geldige datum in."); beeld("09-meer-wacht")
        regel.onNodeWithText("15 december", useUnmergedTree = true).assertExists(); regel.onNodeWithText("16 december, Full Body A", useUnmergedTree = true).assertExists()
        zodra(androidx.compose.ui.test.hasText("UITLOGGEN", ignoreCase = true)).performScrollTo().performClick(); wacht("Toch uitloggen?"); beeld("09b-uitloggen-vraag")
        zodra(androidx.compose.ui.test.hasText("Annuleren")).performClick(); wacht("Nog niet verstuurd")
        zodra(androidx.compose.ui.test.hasContentDescription("Dagboek van 15 december verwijderen")).performScrollTo().performClick(); wacht("Ze staat alleen op dit toestel")
        zodra(androidx.compose.ui.test.hasText("Verwijderen")).performClick()
        wachtTot { k.wachtrij.items.value.size == 1 }
        zodra(androidx.compose.ui.test.hasText("UITLOGGEN", ignoreCase = true)).performScrollTo().performClick(); wacht("Toch uitloggen?")
        regel.onNode(androidx.compose.ui.test.hasText("Uitloggen") and androidx.compose.ui.test.hasClickAction()).performClick(); wacht("Vul je e-mailadres in.")
        org.junit.Assert.assertTrue(k.wachtrij.items.value.isEmpty()); org.junit.Assert.assertFalse(map.resolve("wachtrij").exists())
    }

    @Test fun `de balk zegt wanneer er geen verbinding is en wanneer ze terug is`() {
        gevuld()
        val s = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        val k = kern(s)
        regel.setContent { Wortel(remember { k }) }
        wacht("JOUW HOOFDDOEL")
        k.online.value = false; wacht("Geen verbinding."); beeld("24-geen-verbinding")
        k.online.value = true; wacht("Je hebt weer verbinding. Tik om te verversen.")
        zodra(androidx.compose.ui.test.hasText("Je hebt weer verbinding. Tik om te verversen.")).performClick()
        regel.waitUntil(5_000) { regel.onAllNodes(androidx.compose.ui.test.hasText("Je hebt weer verbinding", substring = true)).fetchSemanticsNodes().isEmpty() }
    }

    /** Een tabblad in het menu (een tekst met een actie: niet het kleine doel met dezelfde naam). */
    private fun menu(naam: String) {
        val knop = androidx.compose.ui.test.hasText(naam, ignoreCase = true) and androidx.compose.ui.test.hasClickAction()
        // Op een drukke Mac staat het scherm er na het opstarten nog niet meteen.
        regel.waitUntil(10_000) { regel.onAllNodes(knop).fetchSemanticsNodes().isNotEmpty() }
        regel.onNode(knop).performClick()
    }
}
