// Nr. 4 van de werklijst (22/12/2026): een begonnen training is met één tik weer open. Dezelfde gevallen als op web
// (tests/open-training-model.test.mjs). Ids met streepjes, zoals ze in de databank staan, zodat de sleutel op het
// toestel niet op een streepje geknipt mag worden.
package com.mdkpersonalcoaching.loggen

import java.time.OffsetDateTime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class OpenTrainingTest {
    private val nu = ms("2026-12-22T18:30:00+01:00"); private val uur = 3600_000L
    private val klant = "3f1c2a44-1111-4222-8333-444455556666"
    private fun ms(tekst: String) = OffsetDateTime.parse(tekst).toInstant().toEpochMilli()

    private val rijen = leesJson("""[{"data":{"program_id":"p-1-2026","status":"actief","workouts":[
        {"workout_id":"w-a","workout_name":"Full Body A","exercises":[${(1..6).joinToString(",") { """{"exercise_id":"ex_00$it","sets":3}""" }}]},
        {"workout_id":"w-b","workout_name":"Full Body B","exercises":[{"exercise_id":"ex_001","sets":2}]}]}}]""")
    private val programmas = Programma.lijst(rijen.lijst)
    private val workout = programmas[0].workouts[0]
    private val leeg = SetInvoer(); private val vol = SetInvoer("8", "80")

    private fun concept(vararg sets: Pair<String, List<SetInvoer>>, op: Long? = nu - uur) = Concept(mapOf(*sets), gewijzigd = op)
    private fun bij(c: Concept, plaats: String = "p-1-2026-w-a", datum: String = "2026-12-22") = OpenTraining.Gevonden(plaats, datum, c)
    private fun open(vararg g: OpenTraining.Gevonden, op: Long = nu) = OpenTraining.kies(g.toList(), programmas, op)

    @Test fun `een begonnen training geeft haar naam, de stand en de weg ernaartoe`() {
        val o = open(bij(concept("0" to listOf(SetInvoer("8", "87,5"), leeg, leeg))))!!
        assertEquals("Full Body A", o.naam); assertEquals("Bezig, 1 van 18 sets", o.regel); assertEquals(listOf("p-1-2026", "w-a", "2026-12-22"), o.pad)
        assertEquals("Bezig, 0 van 1 set", o.copy(gedaan = 0, totaal = 1).regel)
    }

    @Test fun `een ingevuld vak is genoeg om bezig te zijn, een lege of enkel geopende training is dat niet`() {
        assertEquals("Bezig, 0 van 18 sets", open(bij(concept("0" to listOf(SetInvoer(reps = "8"), leeg))))!!.regel)
        assertNull(open(bij(concept("0" to listOf(leeg, leeg, leeg))))); assertNull(open(bij(concept())))
        assertNull(open(bij(concept("0" to listOf(SetInvoer(rpe = "8")))))) // enkel "Hoe zwaar" is nog geen set
        assertNull(open())
    }

    @Test fun `na 24 uur, of zodra ze bewaard is, is de training niet meer bezig`() {
        val c = concept("0" to listOf(vol))
        assertNotNull(open(bij(c.copy(gewijzigd = nu - 24 * uur + 1)))); assertNull(open(bij(c.copy(gewijzigd = nu - 24 * uur))))
        assertNull(open(bij(c.copy(afgerondId = "41"))))
        assertNull(open(bij(c.copy(ingediend = nu - uur / 2)))) // zonder verbinding afgerond: wacht in de wachtrij
        assertNotNull(open(bij(c.copy(ingediend = nu - 2 * uur)))) // daarna nog iets gewijzigd: weer bezig
    }

    @Test fun `weet het toestel niet of een bijwerking aankwam, dan is de training nog bezig`() {
        val c = concept("0" to listOf(vol)).copy(afgerondId = "41", ingediend = nu, opgeslagen = TrainingRegels.ONBEKEND)
        assertEquals("Bezig, 1 van 18 sets", open(bij(c))!!.regel); assertNull(open(bij(c.copy(gewijzigd = nu - 24 * uur))))
        assertNull(open(bij(c.copy(opgeslagen = "{}")))); assertFalse(TrainingRegels.zelfdeSets(emptyList(), TrainingRegels.ONBEKEND))
    }

    @Test fun `een concept van voor versie 1_1 heeft geen tijdstip, dan telt alleen dat van vandaag`() {
        val oud = concept("0" to listOf(vol), op = null)
        assertEquals(1, open(bij(oud))!!.gedaan); assertNull(open(bij(oud, datum = "2026-12-21")))
    }

    @Test fun `na middernacht gaat de training van gisteravond verder, met haar eigen datum`() {
        val na = ms("2026-12-23T00:20:00+01:00")
        assertEquals("2026-12-22", open(bij(concept("0" to listOf(vol), op = na - uur)), op = na)!!.pad[2])
    }

    @Test fun `staan er twee open, dan die waar de klant het laatst mee bezig was, en een schema dat weg is telt niet`() {
        val a = bij(concept("0" to listOf(vol), op = nu - 3 * uur)); val b = bij(concept("0" to listOf(vol)), "p-1-2026-w-b")
        assertEquals("Full Body B", open(a, b)!!.naam)
        assertEquals("Full Body A", open(bij(concept("0" to listOf(vol)), "p-weg-w-a"), a)!!.naam)
        assertNull(OpenTraining.kies(listOf(a), emptyList(), nu))
    }

    @Test fun `de stand telt extra sets, extra oefeningen en cardio mee`() {
        val c = concept("0" to listOf(vol, vol, vol, SetInvoer("6", "85")), "1" to listOf(SetInvoer(min = "20", km = "4"), leeg), "x-ex_050" to listOf(SetInvoer("12", "10"), leeg))
            .copy(extra = listOf(Extra("ex_050", "Face Pull", false)), wissels = mapOf("0" to Wissel("ex_099", "Leg Press", false, "ex_001", "Back Squat")))
        assertEquals(4 + 1 + 1 to 4 + 3 + 3 + 3 + 3 + 3 + 2, OpenTraining.tel(workout, c))
    }

    @Test fun `de concepten van het toestel, alleen die van deze klant en ook met streepjes in de ids`() {
        val g = GeheugenInGeheugen(); val c = concept("0" to listOf(vol)).alsJson()
        g.schrijf(Concept.sleutel(klant, workout, "2026-12-22"), c); g.schrijf(Concept.sleutel("andere-klant", workout, "2026-12-22"), c)
        g.schrijf("wo-$klant-rommel", "{"); g.schrijf("gezondheid-stand-$klant", "{}")
        assertEquals(listOf("p-1-2026-w-a" to "2026-12-22"), OpenTraining.concepten(g, klant).map { it.plaats to it.datum })
    }

    @Test fun `het tijdstip overleeft het bewaren, en alleen wat de klant zelf invult telt als wijziging`() {
        val c = concept("0" to listOf(vol)).copy(ingediend = 5)
        assertEquals(c, Concept.lees(c.alsJson()))
        // Lege sets die het scherm klaarzet, zijn geen wijziging.
        assertTrue(Concept().zelfdeInvoer(Concept(mapOf("0" to listOf(leeg, leeg))))); assertFalse(Concept().zelfdeInvoer(c))
        assertFalse(c.zelfdeInvoer(c.copy(notities = mapOf("0" to "Zwaar"))))
        // Een concept uit versie 1.0 leest gewoon verder.
        val oud = Concept.lees("""{"sets":{"0":[{"reps":"5","kg":"60","rpe":"","min":"","km":""}]},"notities":{},"extra":[],"wissels":{},"aanvraag":"a-1"}""")!!
        assertNull(oud.gewijzigd); assertTrue(oud.begonnen)
    }

    private val nep = Nep()
    @OptIn(ExperimentalCoroutinesApi::class) @Before fun begin() { Dispatchers.setMain(Dispatchers.Unconfined) }
    @OptIn(ExperimentalCoroutinesApi::class) @After fun klaar() { nep.close(); Dispatchers.resetMain() }

    @Test fun `zoeken op het toestel, zonder verbinding en met wat nog in de wachtrij staat`() = runBlocking {
        val g = GeheugenInGeheugen(); val map = testMap(); val http = Http(nep.basis())
        val kern = Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, klant, "sam@mdk.example.test").alsJson()), g), g, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
        kern.sessie.start()
        val c = concept("0" to listOf(vol)); g.schrijf(Concept.sleutel(klant, workout, "2026-12-22"), c.alsJson())
        assertNull(OpenTraining.zoek(kern, nu)) // de programma's staan nog niet op het toestel
        kern.kopie.bewaar(klant, "programmas", rijen!!)
        assertEquals("Bezig, 1 van 18 sets", OpenTraining.zoek(kern, nu)!!.regel)
        // Afgerond zonder verbinding door versie 1.0: het concept weet van niets, de wachtrij wel.
        nep.bij("/api/v2/log/save") { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
        kern.wachtrij.bewaar("workout_logs", leesJson("""{"user_id":"$klant","log_date":"2026-12-22","request_id":"${c.aanvraag}","data":{"sets":[]}}""") as JsonObject)
        assertEquals(1, kern.wachtrij.items.value.size); assertNull(OpenTraining.zoek(kern, nu))
        // Terug verbinding: ze is verstuurd en wacht dus niet meer, maar ze blijft afgerond.
        nep.bij("/api/v2/log/save") { Nep.json("""{"ok":true,"data":{"id":"41","request_id":"${c.aanvraag}","data":{"sets":[]}}}""") }
        kern.wachtrij.verstuur()
        assertEquals(0, kern.wachtrij.items.value.size); assertNull(OpenTraining.zoek(kern, nu))
    }
}
