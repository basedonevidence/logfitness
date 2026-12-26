package com.mdkpersonalcoaching.loggen

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BeginModelTest {
    private fun doel(extra: String) = Doel.lees(leesJson("""{"soort":"gewicht","eenheid":"kg","doel":78,$extra}"""))!!

    @Test fun `het hoofddoel zoals op de iPhone`() {
        val d = doel(""""huidig":80.8,"datum":"2026-12-16","rest":2.8,"richting":"omlaag","deel":0.54""")
        assertEquals("80,8 kg", Opmaak.waarde(d.huidig, d.eenheid)); assertEquals("-2,8 kg te gaan", BeginTekst.teGaan(d)); assertEquals("Huidig", BeginTekst.wat(d))
        assertEquals("Vetpercentage", BeginTekst.wat(d.copy(soort = "vet"))); assertEquals("Back Squat", BeginTekst.wat(d.copy(soort = "oefening", naam = "Back Squat")))
        assertEquals("Doel gehaald", BeginTekst.teGaan(doel(""""huidig":78,"rest":0,"richting":"gehaald"""")))
        assertEquals("Gewicht: nog niets gelogd", BeginTekst.wat(doel(""""huidig":null""")))
        assertEquals("", BeginTekst.teGaan(doel(""""huidig":null""")))
        assertEquals("Trainingen dit jaar", BeginTekst.wat(Doel("workouts", null, 150.0, 96.0, null, 54.0, "omhoog", 0.64, null, 2026)))
    }

    @Test fun `de keuze van de coach gaat voor, een oudere server geeft het eerste lichaamsdoel`() {
        val oud = Doelen.lees(leesJson("""{"doelen":[{"soort":"stappen","doel":10000},{"soort":"vet","eenheid":"%","doel":15}]}"""))
        assertEquals("vet", oud.hoofddoel?.soort); assertEquals(0, oud.klein.size)
        val nieuw = Doelen.lees(leesJson("""{"doelen":[{"soort":"vet","doel":15}],"beginscherm":{"hoofddoel":{"soort":"oefening","naam":"Back Squat","doel":120},"klein":[{"soort":"stappen","huidig":7600,"doel":10000}]}}"""))
        assertEquals("Back Squat", BeginTekst.label(nieuw.hoofddoel!!)); assertEquals(0.76, nieuw.klein[0].deel, 1e-9)
        assertNull(Doelen.lees(leesJson("""{"doelen":[{"soort":"vet","doel":15}],"beginscherm":{"hoofddoel":null,"klein":[]}}""")).hoofddoel)
    }

    @Test fun `de kleine doelen`() {
        val stappen = KleinDoel("stappen", 7600.0, 10000.0)
        // Het woord staat niet op het scherm; wie met een schermlezer werkt, hoort het wel.
        assertEquals("Stappen, 7.600, van 10.000", BeginTekst.zin(stappen)); assertEquals("7.600" to "van 10.000", BeginTekst.stand(stappen) to BeginTekst.achter(stappen))
        assertEquals("Voeding, 1.515, van 2.200 kcal", BeginTekst.zin(KleinDoel("voeding", 1515.0, 2200.0)))
        assertEquals("Training, 0, van 3 deze week", BeginTekst.zin(KleinDoel("workouts", 0.0, 3.0)))
        assertEquals("Dagboek, 4, deze week", BeginTekst.zin(KleinDoel("checkin", 4.0, null)))
        // Niets geladen is geen nul.
        assertEquals("Stappen, Nog niets, vandaag", BeginTekst.zin(KleinDoel("stappen", null, null)))
        assertEquals(1.0, KleinDoel("stappen", 20000.0, 10000.0).deel, 0.0)
    }

    private fun lijst(tekst: String) = leesJson(tekst).lijst
    private val programmas = lijst("""[{"data":{"program_id":"p2","status":"pauze","workouts":[]}},{"data":{"program_id":"p1","status":"Actief","workouts":[{"workout_id":"a","workout_name":"Full Body A"},{"workout_id":"b","workout_name":"Full Body B"}]}},{"data":{"program_id":"p1","status":"actief","workouts":[]}}]""")

    @Test fun `de volgende training`() {
        assertEquals("Full Body A", volgendeWorkout(programmas, emptyList()))
        assertEquals("Full Body B", volgendeWorkout(programmas, lijst("""[{"data":{"program_id":"x","workout_id":"a"}},{"data":{"program_id":"p1","workout_id":"a"}}]""")))
        assertEquals("Full Body A", volgendeWorkout(programmas, lijst("""[{"data":{"program_id":"p1","workout_id":"b"}}]""")))
        assertNull(volgendeWorkout(lijst("""[{"data":{"program_id":"p","status":"klaar"}}]"""), emptyList()))
        assertNull(volgendeWorkout(lijst("""[{"data":{"program_id":"p","status":"actief","workouts":[]}}]"""), emptyList()))
    }

    @Test fun `de tekst op de tegels`() {
        val dag = Dag(geladen = true)
        assertEquals("1.515 van 2.200 kcal", dag.copy(kcal = 1515.0, doelKcal = 2200.0).voedingTekst); assertEquals("1.515 kcal vandaag", dag.copy(kcal = 1515.0).voedingTekst)
        assertEquals("Wat heb je gegeten?", dag.copy(kcal = 0.0, doelKcal = 2200.0).voedingTekst); assertEquals("Wat heb je gegeten?", dag.voedingTekst)
        assertEquals("Full Body C", dag.copy(volgende = "Full Body C").trainingTekst); assertEquals("Jouw programma’s", dag.trainingTekst)
        assertEquals("Vandaag getraind", dag.copy(getraind = true, volgende = "Full Body C").trainingTekst)
        assertEquals("Hoe voel je je vandaag?", dag.dagboekTekst); assertEquals("Ingevuld", dag.copy(ingevuld = true).dagboekTekst)
        // Zolang er niets geladen is, zegt een tegel niets: ook geen nul.
        assertEquals("", Dag().run { trainingTekst + dagboekTekst + voedingTekst })
    }

    @Test fun `een dag is ingevuld zodra de klant zelf iets invulde`() {
        fun ingevuld(data: String) = BeginRegels.ingevuld(leesJson(data))
        assertEquals(true, ingevuld("""{"type":"daglog","datum":"2026-12-22","energie":"4"}"""))
        assertEquals(true, ingevuld("""{"energie":4}"""))
        assertEquals(false, ingevuld("""{"type":"daglog","datum":"2026-12-22"}""")); assertEquals(false, ingevuld("null")); assertEquals(false, ingevuld("""{"energie":"","wins":" "}"""))
        // Wat het toestel schreef, telt niet; een cijfer dat de klant daarna aanpaste wel.
        val toestel = """"_gezondheid":{"velden":{"stappen_gisteren":8123,"slaap":"7u32"}}"""
        assertEquals(false, ingevuld("""{"stappen_gisteren":"8123","slaap":"7u32",$toestel}"""))
        assertEquals(true, ingevuld("""{"stappen_gisteren":"9000","slaap":"7u32",$toestel}"""))
        assertEquals(true, ingevuld("""{"stappen_gisteren":"8123","notitie":"Goed geslapen",$toestel}"""))
    }

    @Test fun `getallen die het dagboek als tekst bewaarde`() {
        assertEquals(76.5, leesJson("""{"g":"76,5"}""")["g"].getal!!, 0.0)
        assertNull(leesJson("""{"g":""}""")["g"].getal); assertNull(leesJson("""{"g":null}""")["g"].getal)
    }

    /** De tests draaien op een gewone Java, de app op Android. Deze schrijfwijzen kent alleen de eerste: de app valt erop uit. */
    @Test fun `geen patronen die Android niet kent`() {
        val bron = java.io.File("src/main/kotlin").walk().filter { it.extension == "kt" }.flatMap { f -> f.readLines().filter { !it.trim().startsWith("//") }.map { f.name to it } }
        val fout = bron.filter { (_, regel) -> Regex("""\(\?[a-zA-Z]*[Ud]|UNICODE_CHARACTER_CLASS|CANON_EQ|RegexOption\.(UNIX_LINES|CANON_EQ)""").containsMatchIn(regel) }.toList()
        assertEquals(emptyList<Any>(), fout)
    }
}
