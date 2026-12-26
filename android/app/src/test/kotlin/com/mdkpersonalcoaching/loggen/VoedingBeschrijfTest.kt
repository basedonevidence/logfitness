package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Eten beschrijven in een zin (nr. 31), met de vraag om toestemming ervoor: zonder ja gaat er niets weg. */
class VoedingBeschrijfTest : VoedingProef() {
    /** Wat er naar ai/meal vertrok. */
    private val weg = CopyOnWriteArrayList<JsonElement?>()
    @Volatile private var antwoord = """{"name":"Boterhammen met kaas","confidence":"medium","note":"De kaas is een gok.","items":[
        {"name":"Volkoren brood","grams":70,"kcal":168,"eiwit":7,"vet":2,"kh":29,"vezels":5},{"name":"Jonge kaas","grams":40,"kcal":150,"eiwit":10,"vet":12.4,"kh":0,"vezels":0}]}"""
    private fun open(): Kern { val k = voeding(); dienst("ai/meal") { weg += it; antwoord }; toonVoeding(k); plus("lunch"); tik("Beschrijf het"); wacht("Wat heb je gegeten?"); return k }
    private fun tekstveld() = veld("Beschrijf wat je gegeten of gedronken hebt")
    /** Wat er in het veld staat; het voorbeeld in een leeg veld telt niet. */
    private fun getypt() = tekstveld().fetchSemanticsNode().config[SemanticsProperties.EditableText].text

    @Test fun `zonder ja gaat er niets weg, en daarna kijkt de klant de lijst na`() {
        open(); bekijk("v40-beschrijf"); tik("Verwerk mijn voeding"); wacht("Beschrijf eerst kort wat je gegeten hebt.")
        tekstveld().performTextInput("2 boterhammen met kaas"); tik("Verwerk mijn voeding"); wacht(vraagt("Mag AI je beschrijving lezen?")); bekijk("v41-vraag-ai")
        if (Toestemming.korteVraag) tik("Lees meer"); wacht("Claude van Anthropic"); bekijk("v41b-vraag-ai-voluit"); tik("Niet nu"); wacht("Verwerk mijn voeding"); assertEquals("2 boterhammen met kaas", getypt())
        assertTrue(weg.isEmpty()); assertTrue(geschreven("consents POST").isEmpty())
        // De volgende keer komt de vraag terug. Een ja wordt bewaard met de volledige uitleg erbij, en geldt voortaan.
        tik("Verwerk mijn voeding"); wacht(vraagt("Mag AI je beschrijving lezen?")); tik("Aanzetten"); wacht("Klopt dit?")
        val bewijs = geschreven("consents POST").single()["data"]; assertEquals("ja", bewijs["ai_maaltijd"].tekst); assertEquals("2026-11-26-anthropic", bewijs["versie"].tekst); assertEquals(Toestemming.VOLLEDIG, bewijs["venster_tekst"].tekst)
        (weg.single() as JsonObject).let { assertEquals(setOf("request_id", "text", "consent"), it.keys); assertEquals("2 boterhammen met kaas", it["text"].tekst); assertEquals(true, it["consent"].waar) }
        wacht("2 producten herkend"); wacht("2 porties zijn schattingen."); bekijk("v42-klopt-dit")

        // Cijfer per cijfer getypt: ook het vet klopt nog.
        veld("Gram Volkoren brood").let { it.performTextReplacement("1"); it.performTextInput("4"); it.performTextInput("0") }; wacht("336 kcal"); wacht("Eén portie is een schatting.")
        tik("Ingrediënt toevoegen"); zoekveld().performTextInput("tomaat"); wacht("1 stuk, 18 kcal"); bekijk("v42b-ingredient"); tikNaam("Tomaat toevoegen", deel = true); wacht("3 producten herkend"); wacht("Samen 504 kcal"); bekijk("v42c-klopt-dit-drie")
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }
        val d = gelogd[0]["data"]; assertEquals(listOf("lunch", "tekst", "Boterhammen met kaas"), listOf("maaltijd", "bron", "name").map { d[it].tekst }); assertEquals(true, d["remember"].waar)
        val (brood, kaas, tomaat) = d["items"].lijst; assertEquals(140.0, brood["grams"].getal!!, 0.0); assertEquals(4.0, brood["vet"].getal!!, 0.0); assertEquals(listOf(true, false, false), listOf(brood, kaas, tomaat).map { it["edited"].waar }); assertEquals(listOf("openai", "openai", "mdk"), listOf(brood, kaas, tomaat).map { it["source"].tekst })
        wacht("Zet terug"); ring("Kcal: 1.355 van 2.300 gegeten")
        // Alles is weer leeg voor de volgende keer.
        plus("lunch"); tik("Beschrijf het"); wacht("Wat heb je gegeten?"); assertEquals("", getypt())
    }

    @Test fun `ook in de chat gaat er zonder ja niets weg`() {
        val k = voeding(); dienst("ai/meal") { weg += it; antwoord }; kotlinx.coroutines.runBlocking { k.sessie.start() }
        val porties = PortieModel(k); var open by mutableStateOf(true); val bewaard = mutableListOf<JsonObject>()
        regel.setContent { BladenPlek { if (open) Blad({ open = false }, "Voeding loggen") { PortieBlad(porties, { open = false }, {}) { rij, nog -> bewaard += rij; if (nog) open = false } } } }
        regel.runOnUiThread { porties.begin("2 boterhammen met kaas", "lunch") }; wacht(vraagt("Mag AI je beschrijving lezen?")); beeld("v44e-chat-vraag-ai")
        tik("Niet nu"); wachtWeg(vraagt("Mag AI je beschrijving lezen?")); assertTrue(weg.isEmpty()); assertTrue(geschreven("consents POST").isEmpty())
        // Opnieuw geopend komt de vraag terug; na een ja staat de lijst er, voor de maaltijd die het MDK'tje doorgaf.
        open = true; regel.runOnUiThread { porties.begin("2 boterhammen met kaas", "lunch") }; wacht(vraagt("Mag AI je beschrijving lezen?")); tik("Aanzetten"); wacht("Klopt dit?"); assertEquals(1, weg.size)
        tik("Toevoegen aan dag"); tot("bewaard") { bewaard.size == 1 }; assertEquals("lunch", gelogd.single()["data"]["maaltijd"].tekst)
    }

    // --- "Klopt dit?" ligt een stap boven de beschrijving (Max, 23/12/2026)

    private val kaas = "2 boterhammen met kaas"
    private val eenBanaan = """{"name":"Banaan","confidence":"high","note":"","items":[{"name":"Banaan","grams":120,"kcal":105,"eiwit":1.3,"vet":0.4,"kh":27,"vezels":3.1}]}"""
    private fun verwerk(tekst: String? = null) { tekst?.let { tekstveld().performTextReplacement(it) }; tik("Verwerk mijn voeding"); wacht("Klopt dit?") }
    private fun bijTekst(na: String, tekst: String = kaas) { tot("de beschrijving na $na") { staatNaam("Beschrijf wat je gegeten of gedronken hebt", false) && !staat("Klopt dit?") }; assertEquals(na, tekst, getypt()) }
    private val aanvragen get() = weg.map { it["request_id"].tekst }.distinct().size
    /** Wacht met het antwoord van ai/meal tot de test het vrijgeeft. */
    private fun trageAI(): CountDownLatch { val slot = CountDownLatch(1); dienst("ai/meal") { val nu = antwoord; weg += it; slot.await(8, TimeUnit.SECONDS); nu }; return slot }

    @Test fun `van Klopt dit kom je terug bij je beschrijving, en de lijst wacht er met je porties`() {
        open(); magAI(); verwerk(kaas); veld("Gram Jonge kaas").performTextReplacement("20"); wacht("75 kcal")
        for ((hoe, terug) in wegenTerug("Wat heb je gegeten?", 0.9f) + ("Beschrijving aanpassen" to { tik("Beschrijving aanpassen") })) { terug(); bijTekst(hoe); verwerk(); wacht("75 kcal") }
        assertEquals("geen nieuwe aanvraag", 1, weg.size)
        // Altijd één stap: de beschrijving, de vier keuzes, en dan pas gaat het blad dicht.
        veeg(y = 0.9f); bijTekst("een veeg"); veeg(y = 0.9f); wacht("Zoek een product"); assertTrue(staat("Mijn maaltijden")); veeg(); wachtWeg("Zoek een product")
        // Ook daarna staat alles er nog, tot de maaltijd bewaard is. Andere woorden zijn een nieuwe aanvraag.
        plus("lunch"); tik("Beschrijf het"); bijTekst("het sluiten"); verwerk(); wacht("75 kcal"); assertEquals(1, weg.size); systeemTerug()
        antwoord = eenBanaan; verwerk("een banaan"); wacht("1 product herkend"); assertEquals(2, weg.size); assertEquals(2, aanvragen)
    }

    @Test fun `van een ingrediënt zoeken kom je terug bij je lijst, en de vier keuzes blijven zoals ze waren`() {
        open(); magAI(); verwerk(kaas)
        for ((hoe, terug) in wegenTerug("Klopt dit?") + ("het kruisje" to { tikNaam("Sluiten") })) {
            tik("Ingrediënt toevoegen"); assertEquals("", zoekveld().fetchSemanticsNode().config[SemanticsProperties.EditableText].text); zoekveld().performTextInput("tomaat"); wacht("1 stuk, 18 kcal")
            terug(); tot("de lijst na $hoe") { staat("2 producten herkend") && !staatNaam("Voedingsmiddel of recept zoeken", false) }
        }
        // De portie van een ingrediënt ligt weer een stap hoger.
        tik("Ingrediënt toevoegen"); zoekveld().performTextInput("tomaat"); tikRij("Tomaat"); wacht("Toevoegen aan maaltijd"); veeg(); wacht("1 stuk, 18 kcal"); tikRij("Tomaat"); tik("Toevoegen aan maaltijd"); wacht("3 producten herkend")
        veeg(y = 0.9f); bijTekst("een veeg"); veeg(y = 0.9f); wacht("Mijn maaltijden"); assertEquals("", zoekveld().fetchSemanticsNode().config[SemanticsProperties.EditableText].text); assertFalse(staat("1 stuk, 18 kcal"))
        tik("Beschrijf het"); verwerk(); wacht("3 producten herkend"); assertEquals(1, weg.size)
    }

    @Test fun `veegde je al terug, dan springt het scherm niet vooruit en vertrekt er geen tweede aanvraag`() {
        open(); magAI(); val slot = trageAI(); tekstveld().performTextInput(kaas); tik("Verwerk mijn voeding"); wacht("Bezig met verwerken…"); veeg(y = 0.9f); wacht("Mijn maaltijden")
        tik("Beschrijf het"); wacht("Bezig met verwerken…"); assertFalse("de knop wacht", staat(hasText("Bezig met verwerken…") and isEnabled(), false)); veeg(y = 0.9f); wacht("Mijn maaltijden")
        slot.countDown(); tot("het antwoord verwerkt") { runCatching { Thread.sleep(300) }; true }; assertFalse(staat("Klopt dit?")); assertTrue(staat("Mijn maaltijden"))
        tik("Beschrijf het"); wacht("Verwerk mijn voeding"); bijTekst("het antwoord"); verwerk(); wacht("2 producten herkend"); assertEquals(1, weg.size)
    }

    @Test fun `een laat antwoord op andere woorden raakt de lijst die je al nakeek niet aan`() {
        open(); magAI(); verwerk(kaas); veld("Gram Jonge kaas").performTextReplacement("20"); wacht("75 kcal"); systeemTerug(); bijTekst("terug")
        antwoord = eenBanaan; val slot = trageAI(); tekstveld().performTextReplacement("een banaan"); tik("Verwerk mijn voeding"); wacht("Bezig met verwerken…"); tekstveld().performTextReplacement(kaas); slot.countDown(); wacht("Verwerk mijn voeding"); bijTekst("het late antwoord")
        verwerk(); wacht("2 producten herkend"); wacht("75 kcal"); assertEquals(2, weg.size)
    }

    @Test fun `terwijl het bewaart ga je geen stap terug, en sluit je het blad, dan is daarna alles leeg`() {
        open(); magAI(); verwerk(kaas); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…")
        for ((hoe, terug) in wegenTerug("Wat heb je gegeten?", 0.9f)) { terug(); assertTrue(hoe, staat("Klopt dit?")); assertTrue(hoe, staat("Bezig…")) }
        tikNaam("Sluiten"); wachtWeg("Klopt dit?")
        // Wat hij intussen voor iets anders opende, sluit niet vanzelf.
        plus("diner"); tik("Mijn maaltijden"); wacht("Ontbijtbowl"); verder(); wacht("Toegevoegd"); assertTrue(staat("Ontbijtbowl")); veeg(); tik("Beschrijf het"); bijTekst("het bewaren", "")
        // Toevallig dezelfde woorden: een nieuwe aanvraag en een nieuwe registratie.
        verwerk(kaas); tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 2 }; assertEquals(2, aanvragen); assertEquals(2, gelogd.map { it["request_id"].tekst }.distinct().size); tot("twee rijen") { rijen.size == 5 }
    }

    @Test fun `begon je intussen aan een nieuwe beschrijving, dan blijft die staan`() {
        open(); magAI(); verwerk(kaas); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); wachtWeg("Klopt dit?")
        plus("diner"); tik("Beschrijf het"); bijTekst("het sluiten"); tekstveld().performTextReplacement("een banaan"); verder(); wacht("Toegevoegd"); bijTekst("het bewaren", "een banaan")
        antwoord = eenBanaan; verwerk(); wacht("1 product herkend"); assertEquals(2, aanvragen)
    }

    @Test fun `mislukt het bewaren met het blad al dicht, dan staat dat in de balk en wacht de lijst`() {
        open(); magAI(); verwerk(kaas); weigerNa = rijen.size; wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); wachtWeg("Klopt dit?"); verder(); wacht("Nog niet opgeslagen: Even wachten."); assertEquals(3, rijen.size)
        weigerNa = null; plus("lunch"); tik("Beschrijf het"); bijTekst("het mislukken"); verwerk(); tik("Toevoegen aan dag"); tot("bewaard") { rijen.size == 4 }; assertEquals(1, weg.size)
    }

    // --- hetzelfde in de chat

    private class Chatblad(val porties: PortieModel) { var open by mutableStateOf(true); var fout: String? = null; val bewaard = mutableListOf<JsonObject>() }
    private fun chatblad(tekst: String): Chatblad {
        val k = voeding(); magAI(); dienst("ai/meal") { weg += it; antwoord }; kotlinx.coroutines.runBlocking { k.sessie.start() }; val c = Chatblad(PortieModel(k)); val dicht = { c.porties.sluit(); c.open = false }
        regel.setContent { BladenPlek { if (c.open) Blad(dicht, "Voeding loggen") { PortieBlad(c.porties, dicht, { c.fout = it }) { rij, nog -> c.bewaard += rij; if (nog) dicht() } } } }
        regel.runOnUiThread { c.porties.begin(tekst, "lunch") }; wacht("Klopt dit?"); return c
    }

    @Test fun `ook in de chat ligt Klopt dit een stap boven de beschrijving`() {
        val c = chatblad(kaas); veld("Gram Jonge kaas").performTextReplacement("20"); wacht("75 kcal"); bekijk("v44f-chat-klopt-dit")
        for ((hoe, terug) in wegenTerug("Wat heb je gegeten?", 0.9f)) { terug(); bijTekst(hoe); verwerk(); wacht("75 kcal") }
        assertEquals(1, weg.size); veeg(y = 0.9f); bijTekst("een veeg"); assertTrue(c.open); veeg(y = 0.9f); tot("het gesprek") { !c.open }
    }

    @Test fun `in de chat hoort een lijst altijd bij haar eigen woorden`() {
        val c = chatblad(kaas); systeemTerug(); bijTekst("terug"); tekstveld().performTextReplacement("een banaan"); weigert("ai/meal", "AI_BUSY", "Het is even druk. Probeer het zo opnieuw.", 503)
        repeat(2) { tik("Verwerk mijn voeding"); wacht("Het is even druk."); bijTekst("de storing", "een banaan") }
        antwoord = eenBanaan; dienst("ai/meal") { weg += it; antwoord }; verwerk(); wacht("1 product herkend"); assertFalse(staat("Jonge kaas"))
        // Terwijl het bewaart geen stap terug. Daarna is alles leeg, en het blad gaat dicht.
        wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); for ((hoe, terug) in wegenTerug("Wat heb je gegeten?", 0.9f)) { terug(); assertTrue(hoe, staat("Klopt dit?")) }
        verder(); tot("dicht") { !c.open }; assertEquals("Banaan", c.bewaard.single()["name"].tekst); assertEquals("", c.porties.beschrijving.tekst); assertFalse(c.porties.klopt)
    }

    @Test fun `sluit je het blad in de chat terwijl het bewaart, dan sluit een volgend blad niet vanzelf`() {
        val c = chatblad(kaas); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); tot("dicht") { !c.open }
        antwoord = eenBanaan; regel.runOnUiThread { c.open = true; c.porties.begin("een banaan", "diner") }; wacht("1 product herkend"); verder(); tot("bewaard") { c.bewaard.size == 1 }; assertTrue(c.open); wacht("1 product herkend"); assertEquals("een banaan", c.porties.beschrijving.tekst)
        // Mislukt het met het blad dicht, dan hoort het gesprek dat.
        weigerNa = rijen.size; wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); verder(); tot("de melding") { c.fout?.startsWith("Nog niet opgeslagen: Even wachten.") == true }; assertEquals("een banaan", c.porties.beschrijving.tekst)
    }

    @Test fun `een vraag terug, een storing en geen internet laten de tekst staan`() {
        val k = open(); magAI(); antwoord = """{"needsClarification":true,"question":"Welk beleg lag erop?"}"""
        tekstveld().performTextInput("boterhammen"); tik("Verwerk mijn voeding"); wacht("Welk beleg lag erop?"); bekijk("v43-vraag-terug"); assertEquals("boterhammen", getypt())
        antwoord = """{"name":"","items":[]}"""; tik("Verwerk mijn voeding"); wacht("Er is geen eten herkend. Beschrijf het iets uitgebreider.")
        weigert("ai/meal", "AI_BUSY", "Het is even druk. Probeer het zo opnieuw.", 503); tik("Verwerk mijn voeding"); wacht("Het is even druk.")
        zonder = true; tik("Verwerk mijn voeding"); wacht("Dit kan alleen met internet. Kijk je verbinding na en probeer opnieuw."); bekijk("v43b-geen-internet")
        // Ook na het sluiten staat ze er nog, op dit toestel.
        tikNaam("Sluiten"); assertTrue(k.geheugen.sleutels().any { k.geheugen.lees(it) == "boterhammen" }); assertTrue(gelogd.isEmpty())
    }

    @Test fun `is de toestemming niet te lezen, dan vertrekt er niets`() {
        open(); nep.bij("/db/rest/v1/consents") { Nep.json("""{"message":"stuk"}""", 500) }
        tekstveld().performTextInput("een appel"); tik("Verwerk mijn voeding"); tot("een fout") { staatNaam("Fout: ") }; assertTrue(weg.isEmpty()); assertFalse(staat("Mag AI"))
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `beschrijven op een smal toestel met grote letters`() {
        open(); bekijk("v44-beschrijf-smal"); tekstveld().performTextInput("2 boterhammen met kaas"); tik("Verwerk mijn voeding"); wacht(vraagt("Mag AI")); bekijk("v44b-vraag-smal"); tik("Aanzetten"); wacht("Klopt dit?"); bekijk("v44c-klopt-smal")
        regel.onAllNodes(hasText("Voedingswaarden aanpassen") and hasClickAction())[0].performScrollTo().performClick(); tot("de velden") { staatNaam("Naam van Volkoren brood", false) }; bekijk("v44d-waarden-smal")
    }
}
