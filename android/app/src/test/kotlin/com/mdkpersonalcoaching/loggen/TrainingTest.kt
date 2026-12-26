package com.mdkpersonalcoaching.loggen

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Assume.assumeTrue
import org.junit.Test

class TrainingTest {
    private val squat = Oefening("ex_025", "Back Squat", spiergroep = "benen")
    private val fiets = Oefening("ex_900", "Fietsen", spiergroep = "cardio", cardio = true)
    private val press = Oefening("ex_028", "Leg Press", spiergroep = "benen")
    private val boek = Oefenboek(listOf(squat, fiets, press).associateBy { it.id })
    private val workout = Workout("p", leesJson("""{"workout_id":"a","workout_name":"Full Body A","exercises":[
        {"exercise_id":"ex_025","sets":3,"reps_target":"5","weight_target_kg":107.5,"rest_seconds":120,"rpe_target":8,"notes":"Rustig zakken"},
        {"exercise_id":"ex_900","sets":1,"reps_target":20},{"exercise_id":"weg","exercise_name":"Uit het schema","sets":0}]}"""))

    private fun fout(werk: () -> Unit): String { try { werk() } catch (f: AppFout) { return f.tekst }; fail("hier hoort een fout"); return "" }

    @Test fun `de oefeningen uit het schema, ook een die niet in de lijst staat`() {
        val s = TrainingRegels.slots(workout, boek, Concept())
        assertEquals(listOf("Back Squat", "Fietsen", "Uit het schema"), s.map { it.oefening.naam })
        assertEquals("3 sets van 5, met 107,5 kg", TrainingTekst.doelzin(s[0])); assertEquals("20 min", TrainingTekst.doelzin(s[1])); assertEquals(1, s[2].sets)
    }

    @Test fun `alleen ingevulde sets, met hun eigen nummer en hele getallen`() {
        val c = Concept(sets = mapOf("0" to listOf(SetInvoer("5", "107,5", "8,5"), SetInvoer("5", ""), SetInvoer("4", "0"))), notities = mapOf("0" to " ging goed "))
        val uit = TrainingRegels.bouw(TrainingRegels.slots(workout, boek, c), c)
        assertEquals(2, uit.size)
        assertEquals("""{"exercise_id":"ex_025","exercise_name":"Back Squat","set_num":1,"notes":"ging goed","original_exercise_id":"","original_exercise_name":"","reps":5,"weight_kg":107.5,"rpe":8.5}""", uit[0].toString())
        assertEquals(3.0, uit[1]["set_num"].getal!!, 0.0); assertEquals(0.0, uit[1]["weight_kg"].getal!!, 0.0); assertTrue(uit[1].containsKey("rpe")); assertNull(uit[1]["rpe"].id)
    }

    @Test fun `cardio telt met minuten, nul kilometer is geen afstand`() {
        val c = Concept(sets = mapOf("1" to listOf(SetInvoer(min = "25", km = "0"), SetInvoer(min = "10", km = "4,2"))))
        val uit = TrainingRegels.bouw(TrainingRegels.slots(workout, boek, c), c)
        assertNull(uit[0]["distance_km"].id); assertEquals(4.2, uit[1]["distance_km"].getal!!, 0.0); assertEquals("10 min · 4,2 km", TrainingTekst.set(uit[1]))
    }

    @Test fun `een waarde die niet klopt, zegt bij welke oefening en set`() {
        fun met(s: SetInvoer) = Concept(sets = mapOf("0" to listOf(SetInvoer("5", "100"), s))).let { c -> fout { TrainingRegels.bouw(TrainingRegels.slots(workout, boek, c), c) } }
        val reps = "Back Squat, set 2. Typ de herhalingen als een heel getal, bijvoorbeeld 10."; val kg = "Back Squat, set 2. Typ het gewicht in kg, bijvoorbeeld 42,5."
        assertEquals(reps, met(SetInvoer("0", "100"))); assertEquals(reps, met(SetInvoer("5,5", "100"))); assertEquals(reps, met(SetInvoer("8-10", "100")))
        assertEquals(kg, met(SetInvoer("5", "1501"))); assertEquals(kg, met(SetInvoer("5", "1,2,3")))
        assertEquals("Back Squat, set 2. Typ hoe zwaar het was, van 1 tot 10.", met(SetInvoer("5", "100", "11")))
    }

    @Test fun `een wissel en een extra oefening staan in de notitie`() {
        val c = Concept(
            sets = mapOf("0" to listOf(SetInvoer("10", "150")), "x-ex_025" to listOf(SetInvoer("5", "60"))), notities = mapOf("0" to "druk"),
            wissels = mapOf("0" to Wissel("ex_028", "Leg Press", false, "ex_025", "Back Squat")), extra = listOf(Extra("ex_025", "Back Squat", false)),
        )
        val s = TrainingRegels.slots(workout, boek, c); val uit = TrainingRegels.bouw(s, c)
        assertTrue(s[0].gewisseld); assertEquals("[Gewisseld van: Back Squat] druk", uit[0]["notes"].tekst); assertEquals("ex_028", uit[0]["exercise_id"].tekst); assertEquals("ex_025", uit[0]["original_exercise_id"].tekst)
        assertEquals("[Extra oefening]", uit[1]["notes"].tekst)
    }

    @Test fun `het concept komt heelhuids terug van het toestel`() {
        val c = Concept(mapOf("0" to listOf(SetInvoer("5", "107,5", "8"), SetInvoer())), mapOf("0" to "zei \"oef\"\nen nog"), listOf(Extra("ex_1", "Push-up", false)), mapOf("1" to Wissel("a", "b", true, "c", "d")), afgerondId = "12", opgeslagen = "x")
        assertEquals(c, Concept.lees(c.alsJson())); assertNull(Concept.lees("onzin")); assertNull(Concept.lees(null))
    }

    private val historie = leesJson("""[{"id":9,"log_date":"2026-12-13","data":{"sets":[{"exercise_id":"ex_028","reps":10,"weight_kg":140,"rpe":8}]}},
        {"id":8,"log_date":"2026-12-11","data":{"sets":[{"exercise_id":"ex_025","reps":5,"weight_kg":105,"rpe":8},{"exercise_id":"ex_025","reps":4,"weight_kg":107.5,"rpe":null}]}},
        {"id":7,"log_date":"2026-12-04","data":{"sets":[{"exercise_id":"ex_025","reps":6,"weight_kg":107.5}]}}]""").lijst

    @Test fun `vorige keer, de voorbeeldwaarden en de zwaarste set`() {
        val slot = TrainingRegels.slots(workout, boek, Concept())[0]; val h = TrainingRegels.historiek(historie, slot, null).toList()
        assertEquals("105 kg × 5 / 107,5 kg × 4", TrainingTekst.sets(h[0].sets)); assertEquals("Hoe zwaar: 8", TrainingTekst.zwaarte(h[0].sets))
        // Waren er toen minder sets, dan geldt de laatste (vroeger viel de derde set terug op het doel).
        assertEquals(SetInvoer("4", "107,5"), TrainingRegels.hint(slot, h[0], 1)); assertEquals(SetInvoer("4", "107,5"), TrainingRegels.hint(slot, h[0], 2)); assertEquals(SetInvoer("5", "107,5"), TrainingRegels.hint(slot, null, 0))
        assertEquals("2026-12-04", TrainingRegels.zwaarste(h)!!.datum)
        assertEquals("2026-12-04", TrainingRegels.historiek(historie, slot, "8").first().datum)
        assertEquals(SetInvoer("5", "110"), TrainingRegels.neemOver(SetInvoer(kg = "110"), SetInvoer("5", "107,5")))
    }

    @Test fun `dezelfde sets geven dezelfde vingerafdruk, hoe de databank ze ook teruggeeft`() {
        val c = Concept(sets = mapOf("0" to listOf(SetInvoer("5", "100")))); val eigen = TrainingRegels.bouw(TrainingRegels.slots(workout, boek, c), c)
        val terug = leesJson("""[{"weight_kg":100.0,"reps":5,"notes":"","set_num":1,"exercise_name":"Back Squat","exercise_id":"ex_025","original_exercise_name":"","original_exercise_id":""}]""").lijst
        assertEquals(TrainingRegels.vinger(eigen), TrainingRegels.vinger(terug))
    }

    @Test fun `de nieuwste versie van een programma telt, concepten blijven verborgen`() {
        val p = Programma.lijst(leesJson("""[{"data":{"program_id":"a","program_name":"Nieuw","status":"actief"}},{"data":{"program_id":"a","program_name":"Oud","status":"actief"}},{"data":{"program_id":"b","status":"concept"}}]""").lijst)
        assertEquals(listOf("Nieuw"), p.map { it.naam })
    }

    @Test fun `een record staat in een gewone zin`() {
        fun r(t: String) = TrainingTekst.record(leesJson(t)!!)
        assertEquals("Zwaarste set: 107,5 kg × 5. Je vorige record was 105 kg.", r("""{"soort":"gewicht","kg":107.5,"reps":5,"waarde":107.5,"vorige":105}"""))
        assertEquals("Meeste volume: 1.613 kg. Je vorige record was 1.500 kg.", r("""{"soort":"volume","waarde":1612.5,"vorige":1500}"""))
        assertEquals("Meeste herhalingen: 12. Je vorige record was 10.", r("""{"soort":"reps","waarde":12,"vorige":10}"""))
    }

    /** Met MDK_ZOEK (de uitkomst van assets/features/oefening-zoek.js op dezelfde lijst): elke zoekvraag geeft hetzelfde. */
    @Test fun `zoeken vindt hetzelfde als de web-app`() {
        val pad = System.getenv("MDK_ZOEK"); assumeTrue(pad != null)
        val alles = leesJson(File("../../data/exercises.json").readText())["exercises"].lijst.mapNotNull(Oefening::lees)
        val anders = (leesJson(File(pad!!).readText()) as Map<*, *>).mapNotNull { (vraag, ids) ->
            val hier = TrainingZoek.zoek(alles, vraag as String).take(12).map { it.id }; val daar = (ids as kotlinx.serialization.json.JsonElement).lijst.map { it.tekst }
            if (hier == daar) null else "$vraag: $hier / $daar"
        }
        assertEquals("", anders.joinToString("\n"))
    }
}
