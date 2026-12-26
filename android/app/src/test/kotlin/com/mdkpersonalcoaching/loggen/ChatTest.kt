package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.remember
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.github.takahirom.roborazzi.captureRoboImage
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonElement
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi", application = android.app.Application::class)
class ChatTest {
    @get:Rule val regel = createComposeRule()
    private val nep = Nep()
    @After fun klaar() = nep.close()
    private val map = testMap()
    private val geheugen = GeheugenInGeheugen()
    private val v = Opmaak.vandaag()
    private val bewaard = CopyOnWriteArrayList<Pair<String, JsonElement>>()
    private var gevraagd: JsonElement? = null
    private var toestemming = true

    private fun tabel(naam: String, lees: (RecordedRequest) -> String = { "[]" }) = nep.bij("/db/rest/v1/$naam") { r ->
        if (r.method == "GET") json(lees(r)) else if (r.method == "DELETE") { bewaard += "$naam DELETE" to js(r.target); json("""[{"id":"g1"}]""") }
        else { val b = leesJson(r.body!!.utf8())!!; bewaard += "$naam ${r.method}" to b; json("""[{"id":"g1","data":${b["data"]}}]""", 201) }
    }
    private fun rijen(soort: String) = bewaard.filter { it.first == soort }.map { it.second }

    private fun start(antwoord: String = """{"antwoord":"Reken op ongeveer 1,8 g per kilo.","rest":4}"""): Kern {
        val http = Http(nep.basis())
        val kern = Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
        nep.bij("/db/") { json("[]") }; nep.bij("/api/v2/log/") { json("""{"ok":false,"error":{"message":"niet in deze test"}}""", 500) }
        nep.bij("/db/rest/v1/profiles") { json("""[{"voornaam":"Sam"}]""") }
        tabel("mdktje_gesprekken") { r -> if (r.target.contains("id=eq.")) """[{"id":"g9","berichten":[{"role":"user","content":"Oude vraag"},{"role":"assistant","content":"Oud antwoord"}]}]""" else """[{"id":"g9","titel":"Oude vraag","updated_at":"2026-11-12T10:00:00Z"}]""" }
        tabel("consents") { """[{"created_at":"2026-12-01T10:00:00Z","data":{"ai_vraag":"ja","ai_maaltijd":"ja","versie":"2026-11-26-anthropic"}}]""" }
        tabel("targets") { """[{"id":4,"data":{"target_kcal":2200,"target_eiwit_g":150,"onderhoud_kcal":2500}}]""" }
        tabel("programs") { """[{"id":7,"data":{"program_id":"p","program_name":"Sterker","status":"actief","workouts":[{"workout_id":"a","workout_name":"Full Body A","exercises":[{"exercise_id":"ex_025","sets":2,"reps_target":"5","weight_target_kg":100},{"exercise_id":"ex_001","sets":1,"reps_target":"8","weight_target_kg":60}]},{"workout_id":"b","workout_name":"Beendag","exercises":[{"exercise_id":"ex_025","sets":2}]}]}}]""" }
        tabel("workout_logs") { """[{"id":3,"log_date":"2026-12-10","data":{"workout_name":"Full Body A","sets":[{"exercise_id":"ex_025","exercise_name":"Back Squat","reps":5,"weight_kg":97.5}]}}]""" }
        nep.bij("/data/exercises.json") { json("""{"exercises":[{"id":"ex_025","name_nl":"Back Squat","spiergroep":"benen"},{"id":"ex_001","name_nl":"Bench Press","spiergroep":"borst"}]}""") }
        nep.bij("/api/v2/log/save") { r -> val b = leesJson(r.body!!.utf8()); bewaard += b["table"].tekst!! to b["row"]!!; json("""{"ok":true,"data":{"id":12,"log_date":"$v","data":${b["row"]["data"]}}}""") }
        nep.bij("/api/v2/vraag/status") { json("""{"ok":true,"data":{"beschikbaar":true,"toestemming":$toestemming,"voorstellen":true,"rest":9}}""") }
        nep.bij("/api/v2/vraag/chat") { r -> gevraagd = leesJson(r.body!!.utf8()); json("""{"ok":true,"data":$antwoord}""") }
        nep.bij("/api/v2/ai/meal") { json("""{"ok":true,"data":{"name":"Boterhammen","confidence":"medium","note":"","items":[{"name":"Volkoren brood","grams":70,"kcal":168,"eiwit":7,"vet":2,"kh":29,"vezels":5},{"name":"Jonge kaas","grams":40,"kcal":150,"eiwit":10,"vet":12,"kh":0,"vezels":0}]}}""") }
        regel.setContent { Wortel(remember { kern }) }
        return kern
    }
    private fun naarChat() { doe(hasContentDescription("Jouw MDK’tje", substring = true)).performScrollTo().performClick(); doe(hasContentDescription("Jouw vraag")) }

    private fun beeld(naam: String) { regel.waitForIdle(); regel.onRoot().captureRoboImage("build/schermen/$naam.png") }
    private fun tot(wat: String, klaar: () -> Boolean) = try { regel.waitUntil(10_000) { regel.waitForIdle(); klaar() } } catch (f: androidx.compose.ui.test.ComposeTimeoutException) { beeld("fout-chat"); throw AssertionError("Niet gehaald: $wat", f) }
    private fun doe(wat: SemanticsMatcher, los: Boolean = false) = run { tot(wat.description) { regel.onAllNodes(wat, los).fetchSemanticsNodes().isNotEmpty() }; regel.onNode(wat, los) }
    private fun wacht(tekst: String) = tot(tekst) { regel.onAllNodes(hasText(tekst, substring = true, ignoreCase = true), true).fetchSemanticsNodes().isNotEmpty() }
    private fun tik(tekst: String) = doe(hasText(tekst, ignoreCase = true) and hasClickAction()).performClick()
    private fun vraag(tekst: String) { doe(hasContentDescription("Jouw vraag")).performTextInput(tekst); doe(hasContentDescription("Verstuur")).performClick() }

    @Test fun `een gewone vraag, het gesprek bewaren en een oud gesprek openen`() {
        start(); naarChat(); doe(hasContentDescription("Eten loggen")); beeld("80-chat-begin")
        vraag("Hoeveel eiwit heb ik nodig?"); wacht("Reken op ongeveer"); wacht("Nog 4 vragen vandaag."); beeld("81-antwoord")
        assertEquals("Hoeveel eiwit heb ik nodig?", gevraagd["messages"].lijst.single()["content"].tekst)
        tot("gesprek bewaard") { rijen("mdktje_gesprekken POST").size == 1 }
        assertEquals("Hoeveel eiwit heb ik nodig?", rijen("mdktje_gesprekken POST")[0]["titel"].tekst)
        vraag("En na de training?"); tot("gesprek aangepast") { rijen("mdktje_gesprekken PATCH").size == 1 }
        assertEquals(3, gevraagd["messages"].lijst.size)
        tik("Gesprekken"); wacht("12 november"); beeld("82-gesprekken")
        tik("Nieuw gesprek"); doe(hasContentDescription("Eten loggen")); tik("Gesprekken")
        doe(hasText("Oude vraag") and hasClickAction()).performClick(); wacht("Oud antwoord")
    }

    @Test fun `begin je een nieuw gesprek terwijl het vorige nog bewaard wordt, dan blijven ze allebei staan`() {
        val slot = CountDownLatch(1); val nummer = AtomicInteger()
        start(); nep.bij("/db/rest/v1/mdktje_gesprekken") { r ->
            if (r.method == "GET") return@bij json("""[{"id":"g9","titel":"Oude vraag","updated_at":"2026-11-12T10:00:00Z"}]""")
            bewaard += "mdktje_gesprekken ${r.method}" to leesJson(r.body!!.utf8())!!
            val dit = nummer.incrementAndGet(); if (dit == 1) slot.await(8, TimeUnit.SECONDS)
            json("""[{"id":"n$dit"}]""", 201)
        }
        naarChat(); vraag("Hoeveel eiwit heb ik nodig?"); wacht("Reken op ongeveer"); tot("onderweg") { nummer.get() == 1 }
        tik("Gesprekken"); tik("Nieuw gesprek"); doe(hasContentDescription("Eten loggen")); vraag("Wat eet ik vanavond?"); wacht("Reken op ongeveer"); slot.countDown()
        tot("allebei bewaard") { nummer.get() == 2 }; assertEquals(listOf("Hoeveel eiwit heb ik nodig?", "Wat eet ik vanavond?"), rijen("mdktje_gesprekken POST").map { it["titel"].tekst })
        assertTrue("geen van beide overschreven", rijen("mdktje_gesprekken PATCH").isEmpty())
    }

    @Test fun `zonder toestemming vertrekt er niets, en aanzetten wordt vastgelegd`() {
        toestemming = false; start(); doe(hasContentDescription("Jouw MDK’tje", substring = true)).performScrollTo().performClick()
        // De vraag staat er in gewone taal, met de volledige uitleg erachter. Er is nog niets gevraagd aan het MDK'tje.
        wacht(vraagt("Mag ik je logboek lezen?")); beeld("83-toestemming"); if (Toestemming.korteVraag) tik("Lees meer"); wacht("Met AI bekijkt de app je foto"); wacht("gebruiken mijn logboek (Anthropic, VS)"); beeld("83-toestemming-open")
        toestemming = true; tik("MDK’TJE AANZETTEN"); doe(hasContentDescription("Jouw vraag"))
        val d = rijen("consents POST").single()["data"]
        assertEquals("ja", d["ai_vraag"].tekst); assertEquals("2026-11-26-anthropic", d["versie"].tekst); assertEquals("android-app", d["bron"].tekst); assertTrue(d["scope_text"]["ai_vraag"].tekst!!.contains("Anthropic"))
        // Bewaard wordt de volledige uitleg, niet de korte vraag.
        assertEquals(Toestemming.VOLLEDIG, d["venster_tekst"].tekst)
    }

    @Test fun `een storing zet de vraag terug in het veld`() {
        start(); naarChat()
        nep.bij("/api/v2/vraag/chat") { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
        vraag("Mag ik fruit?"); wacht("Geen verbinding"); doe(hasText("Mag ik fruit?")); beeld("84-storing")
    }

    @Test fun `een voorstel voor de doelen toepassen of weigeren`() {
        val voorstel = """{"antwoord":"Ik stel dit voor.","voorstellen":[{"soort":"doelen","reden":"Je gewicht staat stil.","waarden":{"target_kcal":2050},"basis":{"target_kcal":2200,"target_eiwit_g":150,"target_kh_g":null,"target_vet_g":null,"target_vezels_g":null},"regels":[{"label":"Energie","van":2200,"naar":2050,"eenheid":"kcal"}]}]}"""
        start(voorstel); naarChat(); vraag("Minder kcal?"); wacht("2.200 → 2.050 kcal"); beeld("85-voorstel")
        assertTrue(rijen("targets POST").isEmpty())
        tik("Toepassen"); wacht("Toegepast.")
        val d = rijen("targets POST").single()["data"]; assertEquals(2050.0, d["target_kcal"].getal!!, 0.0); assertEquals(2500.0, d["onderhoud_kcal"].getal!!, 0.0)
        // Intussen wijzigde iemand de doelen: het volgende voorstel klopt niet meer.
        tabel("targets") { """[{"id":5,"data":{"target_kcal":1900,"target_eiwit_g":150}}]""" }
        vraag("Nog eens"); tik("Toepassen"); wacht("Niet meer geldig"); assertEquals(1, rijen("targets POST").size)
    }

    @Test fun `eten loggen via de chat`() {
        start("""{"antwoord":"Ik zet het voor je klaar.","acties":[{"soort":"voeding","tekst":"2 boterhammen met kaas","maaltijd":"lunch","stand":"open"}]}"""); naarChat()
        vraag("Ik at 2 boterhammen met kaas"); wacht("KLOPT DIT?".lowercase().replaceFirstChar(Char::uppercase)); wacht("Jonge kaas"); beeld("86-porties")
        doe(hasContentDescription("Gram Volkoren brood")).performScrollTo().performTextReplacement("1"); doe(hasContentDescription("Gram Volkoren brood")).performTextInput("40"); wacht("336 kcal")
        doe(hasText("TOEVOEGEN AAN DAG", substring = true, ignoreCase = true)).performScrollTo().performClick(); wacht("Toegevoegd aan je dag"); beeld("87-gelogd")
        val rij = rijen("nutrition_logs").single(); assertEquals("lunch", rij["data"]["maaltijd"].tekst); assertEquals("tekst", rij["data"]["bron"].tekst); assertEquals(140.0, rij["data"]["items"].lijst[0]["grams"].getal!!, 0.0)
        // Cijfer per cijfer getypt: ook de kleine waarden kloppen nog.
        assertEquals(4.0, rij["data"]["items"].lijst[0]["vet"].getal!!, 0.0)
        wacht("Lunch: Boterhammen, 486 kcal, 24 g eiwit")
    }

    @Test fun `een training volgen en afronden via de chat`() {
        start(); naarChat(); doe(hasContentDescription("Training starten")).performClick(); wacht("Welke training doe je?"); beeld("88-workout-kiezen")
        doe(hasText("Full Body A") and hasClickAction()).performScrollTo().performClick(); wacht("oefening 1 van 2"); wacht("Vorige keer: 97,5 kg × 5"); beeld("89-oefening")
        doe(hasText("Zelfde als vorige keer")).performScrollTo().performClick(); wacht("Volume tot nu: 975 kg")
        doe(hasContentDescription("Gewicht, set 1")).performScrollTo().performTextReplacement("100"); wacht("Volume tot nu: 988 kg")
        doe(hasText("Volgende oefening")).performScrollTo().performClick(); wacht("oefening 2 van 2"); wacht("Nog geen registratie")
        doe(hasText("Training afronden")).performScrollTo().performClick(); wacht("Training afgerond"); tik("Klaar"); wacht("Training gelogd"); beeld("90-training-gelogd")
        val rij = rijen("workout_logs").single(); assertEquals("[100.0, 97.5]", rij["data"]["sets"].lijst.map { it["weight_kg"].getal }.toString()); assertEquals("Full Body A", rij["data"]["workout_name"].tekst)
        wacht("Full Body A · 2 sets · 988 kg volume")
    }
}
