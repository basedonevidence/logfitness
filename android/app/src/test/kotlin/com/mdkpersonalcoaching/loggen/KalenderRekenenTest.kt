package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** De kalender van Progressie, met dezelfde voorbeelden als tests/progressie-kalender-model.test.mjs van de web-app. */
class KalenderRekenenTest {
    private val vandaag = "2026-12-26"; private val k = KalenderRekenen
    private fun js(tekst: String): JsonElement = leesJson(tekst)!!
    private fun set(kg: String, reps: String, id: String = "ex_1") = """{"exercise_id":"$id","exercise_name":"Bench Press","reps":$reps,"weight_kg":$kg}"""
    private fun training(datum: String, vararg sets: String, programma: String = "p1") = js("""{"log_date":"$datum","data":{"program_id":"$programma","workout_name":"Push","sets":[${sets.joinToString(",")}]}}""")
    private fun eten(datum: String, kcal: Int) = js("""{"log_date":"$datum","data":{"maaltijd":"lunch","items":[{"name":"Rijst","kcal":$kcal,"eiwit":10,"kh":20,"vet":5}]}}""")
    private fun dagboek(datum: String, data: String) = js("""{"log_date":"$datum","data":$data}""")
    private fun dagen(trainingen: List<JsonElement> = emptyList(), voeding: List<JsonElement> = emptyList(), dagboek: List<JsonElement> = emptyList()) = k.perDag(trainingen, voeding, dagboek, vandaag)

    @Test fun `per dag wat er gelogd is, zonder de toekomst en zonder lege maaltijden`() {
        val d = dagen(
            listOf(training("2026-12-25", set("80", "5")), training("2026-12-27", set("80", "5"))),
            listOf(eten("2026-12-25", 600), eten("2026-12-25", 400), js("""{"log_date":"2026-12-24","data":{"items":[]}}""")), listOf(dagboek("2026-12-25", """{"stappen":"8.500"}""")),
        )
        val dag = d.getValue("2026-12-25"); assertTrue(KalBol.entries.all(dag::gelogd)); assertEquals(1000.0, dag.kcal!!, 0.0); assertEquals(8500.0, dag.stappen!!, 0.0)
        assertFalse("2026-12-24" in d); assertFalse("2026-12-27" in d)
    }

    @Test fun `enkel cijfers van een toestel is beweging, geen ingevuld dagboek`() {
        val d = dagen(dagboek = listOf(dagboek("2026-12-25", """{"stappen":"9000","_gezondheid":{"bron":"health-connect","velden":{"stappen":"9000"}}}"""), dagboek("2026-12-24", """{"stappen":"9000","energie":"8"}""")))
        assertFalse(d.getValue("2026-12-25").ingevuld); assertEquals(9000.0, d.getValue("2026-12-25").stappen!!, 0.0); assertTrue(d.getValue("2026-12-24").ingevuld)
    }

    @Test fun `de strook begint op een eerste van de maand, nooit verder dan 90 dagen`() {
        k.strook(vandaag).let { assertEquals("2026-10-01", it.first()); assertEquals(vandaag, it.last()); assertEquals(87, it.size) }
        k.strook("2026-08-31").let { assertEquals("2026-06-03", it.first()); assertEquals(90, it.size) }
    }

    @Test fun `waar de strook ligt als je de dagen voorbijveegt`() {
        for ((schuif, uit) in listOf(0f to KalPlek(0, true), 101f to KalPlek(2, true), 126f to KalPlek(3, false), 4449f to KalPlek(89, true), 4425.1f to KalPlek(89, false), 4500f to KalPlek(89, false), -30f to KalPlek(0, false)))
            assertEquals("$schuif", uit, k.strookPlek(schuif, 50f, 90))
        assertEquals("nog niet getekend", KalPlek(0, false), k.strookPlek(100f, 0f, 90))
    }

    @Test fun `de dagen liggen op een wiel, groot in het midden en klein aan de kant`() {
        for ((ver, uit) in listOf(
            0f to floatArrayOf(0f, 1f, 1f, 1f, 1f), 0.5f to floatArrayOf(0.0026f, 0.989f, 0.82f, 1.0366f, 0.9198f), 1f to floatArrayOf(-0.0059f, 0.9563f, 0.64f, 1.0938f, 0.8224f),
            -2f to floatArrayOf(0.0987f, 0.829f, 0.64f, 1.0938f, 0.713f), 3f to floatArrayOf(-0.3577f, 0.6293f, 0.64f, 1.0938f, 0.5412f), 40f to floatArrayOf(-36.6f, 0f, 0.64f, 1.0938f, 0f),
        )) k.opWiel(ver).let { assertArrayEquals("$ver", uit, floatArrayOf(it.schuif, it.diep, it.bol, it.cijfer, it.zicht), 0.0002f) }
    }

    @Test fun `onderweg over de dagen, en waar je landt is de gekozen dag`() {
        val s = KalStand(vandaag).copy(onderweg = "2026-12-20"); assertEquals("2026-12-20", s.midden); assertEquals("er is nog niets gekozen", vandaag, s.dag)
        s.kies("2026-12-19").let { assertEquals("2026-12-19", it.midden); assertNull(it.onderweg) }
        s.toon(KalStand.Weergave.MAAND).let { assertEquals("wie nog veegt, neemt die dag mee", "2026-12-20", it.dag); assertNull(it.onderweg) }
        assertNull("na middernacht", s.ververs(emptyMap(), "2026-12-27").onderweg)
    }

    @Test fun `een maand begint op maandag, ook in een schrikkeljaar en over de jaargrens`() {
        assertEquals(listOf(null, "2026-12-01"), k.rooster("2026-12").take(2)); assertEquals(32, k.rooster("2026-12").size); assertEquals(6, k.rooster("2026-11").count { it == null })
        assertEquals(29, k.aantalDagen("2028-02")); assertEquals(28, k.aantalDagen("2026-02")); assertEquals("2025-12", k.erbij("2026-01", -1)); assertEquals("2027-01", k.erbij("2026-12", 1))
    }

    @Test fun `het gemiddelde van een maand telt enkel gelogde dagen, en vandaag niet bij de voeding`() {
        val d = dagen(
            listOf("02", "09", "16", "23").map { training("2026-12-$it", set("80", "5")) }, listOf(eten("2026-12-24", 2000), eten("2026-12-25", 1800), eten(vandaag, 300)),
            listOf(dagboek("2026-12-24", """{"stappen":"8000"}"""), dagboek("2026-12-25", """{"stappen":"10000"}""")),
        )
        assertEquals(KalGemiddelde(9000.0, 1.1, 1900.0), k.gemiddelde(d, "2026-12", vandaag)); assertEquals(KalGemiddelde(null, null, null), k.gemiddelde(d, "2026-11", vandaag))
        assertEquals(vandaag, k.dagIn(d, "2026-12", vandaag)); assertEquals("2026-11-01", k.dagIn(d, "2026-11", vandaag)); assertEquals(2024, k.eersteJaar(dagen(listOf(training("2024-05-05", set("1", "1")))), vandaag))
    }

    @Test fun `zoeken, elk woord telt, accenten niet, en wat ermee begint komt eerst`() {
        val lijst = listOf("Incline Bench Press", "Bench Press", "Squat", "Curl à la barre").map { Zoekbaar(false, it, it, vandaag) }; fun zoek(t: String) = k.zoek(lijst, t).map { it.naam }
        assertEquals(listOf("Bench Press", "Incline Bench Press"), zoek("bench")); assertEquals(listOf("Incline Bench Press"), zoek("press inc")); assertEquals(1, zoek("a la").size); assertEquals(0, zoek("zz").size); assertEquals(4, zoek(" ").size)
    }

    @Test fun `programma's, enkel wat nog bestaat en waarmee getraind is, en per week het volume`() {
        val rijen = listOf(training("2026-12-07", set("100", "5")), training("2026-12-09", set("50", "10")), training("2026-12-15", set("100", "6")), training("2026-12-16", set("10", "1"), programma = "weg"))
        val programmas = listOf(js("""{"data":{"program_id":"p1","program_name":"Programma 1"}}"""), js("""{"data":{"program_id":"p2","program_name":"Nooit gedaan"}}"""))
        assertEquals(listOf(Zoekbaar(true, "p1", "Programma 1", "2026-12-15")), k.programmas(rijen, programmas, vandaag))
        k.programmaLijn(rijen, "p1", vandaag).let { assertFalse(it.sets); assertEquals(listOf("2026-12-07" to 1000.0, "2026-12-14" to 600.0), it.punten.map { p -> p.datum to p.waarde }) }
        assertTrue(k.programmaLijn(listOf(training("2026-12-07", set("0", "12"), set("0", "10"))), "p1", vandaag).sets)
    }

    @Test fun `de volledige historiek, nieuwste eerst en zonder kapotte sets`() {
        val uit = k.historiek(listOf(training("2026-12-07", set("100", "5"), set("100", "0"), set("null", "\"x\"")), training("2026-12-15", set("102.5", "5"), set("60", "8", "ex_2"))), "ex_1")
        assertEquals(listOf("2026-12-15", "2026-12-07"), uit.map { it.datum }); assertEquals(listOf(102.5 to 5), uit[0].sets); assertEquals(listOf(512.5, 500.0), uit.map { it.volume })
    }

    @Test fun `de stand, een oude dag maakt in de strook plaats voor vandaag, en na middernacht schuift vandaag mee`() {
        val s = KalStand(vandaag); val d = dagen(listOf(training("2026-03-12", set("80", "5"))))
        s.toon(KalStand.Weergave.JAAR).kiesMaand("2026-03", d).let { assertEquals("2026-03-12", it.dag); assertTrue(it.verderTerug); assertEquals(vandaag, it.toon(KalStand.Weergave.WEEK).dag); assertEquals("2026-03-12", it.toon(KalStand.Weergave.MAAND).dag) }
        assertEquals("2026-12", s.kiesMaand("2027-02", d).maand); assertEquals("2026-12-27", s.ververs(d, "2026-12-27").dag); assertEquals("2026-12-20", s.kies("2026-12-20").ververs(d, "2026-12-27").dag)
        // De voeding van toen kwam later binnen: een dag die de app koos, gaat mee; een dag die de klant koos, niet.
        val later = d + dagen(voeding = listOf(eten("2026-03-20", 500))); assertEquals("2026-03-20", s.kiesMaand("2026-03", d).ververs(later, vandaag).dag); assertEquals("2026-03-12", s.kies("2026-03-12").ververs(later, vandaag).dag)
    }
}
