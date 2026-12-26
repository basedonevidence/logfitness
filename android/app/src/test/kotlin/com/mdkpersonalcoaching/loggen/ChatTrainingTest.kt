package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Een training loggen in de chat van het MDK'tje: ook daar verdwijnt een set met een vak te weinig nooit stil (D1). */
class ChatTrainingTest : SchermProef() {
    private fun start() {
        val k = kern()
        tabel("mdktje_gesprekken")
        tabel("consents") { """[{"created_at":"2026-12-01T10:00:00Z","data":{"ai_vraag":"ja","ai_maaltijd":"ja","versie":"2026-11-26-anthropic"}}]""" }
        tabel("programs") { """[{"id":7,"data":{"program_id":"p","program_name":"Thuis","status":"actief","workouts":[{"workout_id":"a","workout_name":"Bovenlijf","exercises":[{"exercise_id":"ex_005","exercise_name":"Push-up","sets":2,"reps_target":"8-10","notes":"Buik aanspannen."},{"exercise_id":"ex_019","exercise_name":"Seated Cable Row","sets":1,"reps_target":"10-12","weight_target_kg":50}]}]}}]""" }
        nep.bij("/data/exercises.json") { json("""{"exercises":[{"id":"ex_005","name_nl":"Push-up","spiergroep":"borst"},{"id":"ex_019","name_nl":"Seated Cable Row","spiergroep":"rug"}]}""") }
        nep.bij("/data/oefening-extra.json") { json("""{"versie":1,"namen":{},"lichaamsgewicht":["ex_005"],"gelijk":{}}""") }
        nep.bij("/api/v2/vraag/status") { json("""{"ok":true,"data":{"beschikbaar":true,"toestemming":true,"voorstellen":true,"rest":9}}""") }
        toon(k)
        tikNaam("Jouw MDK’tje", deel = true); doe((hasText("Training starten") or hasContentDescription("Training starten")) and hasClickAction()).let { runCatching { it.performScrollTo() }; it.performClick() }
        wacht("Welke training doe je?"); tik("Bovenlijf", deel = true); wacht("oefening 1 van 2")
    }
    private fun vul(naam: String, tekst: String) = veld(naam).let { runCatching { it.performScrollTo() }; it.performTextReplacement(tekst) }

    private fun halveSet() {
        start(); wacht("Doel: 2 sets van 8 tot 10"); wacht("Nog geen registratie"); vul("Herhalingen, set 1", "9")
        assertTrue(staat(hasContentDescription("Gewicht, set 1") and hasStateDescription("vul in"))); assertTrue(staat(hasContentDescription("Herhalingen, set 2") and hasStateDescription("leeg, voorbeeld 8")))
    }

    @Test fun `ook in de chat vraagt de app wat er ontbreekt`() {
        halveSet(); beeld("t90-chat-vul-in")
        tik("Nu al afronden"); wacht("Set 1 heeft nog geen gewicht"); beeld("t91-chat-vraag"); assertEquals(0, geschreven("workout_logs save").size)
        doe(hasSetTextAction() and hasContentDescription("Set 1 heeft nog geen gewicht", substring = true)).performTextInput("0"); tik("Bewaren en afronden"); wacht("Training afgerond"); tik("Klaar"); wacht("Training gelogd"); wacht("Bovenlijf · 1 set")
        val set = geschreven("workout_logs save").single()["data"]["sets"].lijst.single(); assertEquals("9", set["reps"].id); assertEquals("0", set["weight_kg"].id)
    }

    /** Zoals op het blad van de oefening (24/12/2026). */
    @Test fun `ook in de chat staat de dikke gele rand enkel op het vak waar je in typt`() {
        halveSet(); assertEquals("één cijfer in Herhalingen", listOf(0, 2), listOf("Gewicht, set 1", "Herhalingen, set 1").map(::geleRand)); assertEquals("getypt is wit", 1f, zachter("Herhalingen, set 1"), 0.05f)
        zachter("Herhalingen, set 2").let { assertTrue("een voorbeeld is duidelijk zachter: $it", it >= 4f) }
        vul("Herhalingen, set 2", "8"); assertEquals("uit de set", listOf(1, 0, 0, 2), listOf("Gewicht, set 1", "Herhalingen, set 1", "Gewicht, set 2", "Herhalingen, set 2").map(::geleRand))
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `en het past op een smal toestel met grote letters`() { halveSet(); beeld("t92-chat-smal") }
}
