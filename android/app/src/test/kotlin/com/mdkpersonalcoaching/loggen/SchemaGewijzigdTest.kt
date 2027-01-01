package com.mdkpersonalcoaching.loggen

import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * De coach wijzigt het schema terwijl een klant traint: de sets blijven bij hun oefening (27/12/2026). Dezelfde gevallen als op
 * web (tests/schema-gewijzigd.test.mjs), met het echte model van de training en een nagebootste server.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SchemaGewijzigdTest {
    private val nep = Nep(); private val geheugen = GeheugenInGeheugen(); private val dag = "2026-12-27"
    private val kern by lazy {
        val map = testMap(); val http = Http(nep.basis())
        Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
    }

    @Before fun begin() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        val lijst = listOf("ex_016" to "Lat Pulldown", "ex_020" to "Deadlift", "ex_025" to "Back Squat", "ex_028" to "Leg Press", "ex_110" to "Machine Chest Press", "ex_338" to "Lopen")
        nep.bij("/db/rest/v1/") { json("[]") }
        nep.bij("/data/exercises.json") { json(lijst.joinToString(",", """{"exercises":[""", "]}") { (id, naam) -> """{"id":"$id","name_nl":"$naam","cardio":${id == "ex_338"}}""" }) }
        nep.bij("/data/oefening-extra.json") { json("""{"namen":{"chestpress machine":"ex_110"}}""") }
        runBlocking { kern.sessie.start() }
    }
    @After fun klaar() { nep.close(); Dispatchers.resetMain() }

    /** Een oefening zoals ze in een schema staat. Zonder id: de coach typte enkel de naam. */
    private fun oef(id: String?, naam: String?, sets: Int = 3): String {
        val velden = listOf("exercise_id" to id, "exercise_name" to naam).mapNotNull { (veld, waarde) -> waarde?.let { "\"$veld\":\"$it\"" } }
        return (velden + "\"sets\":$sets" + "\"reps_target\":\"8\"").joinToString(",", "{", "}")
    }
    private val lat = oef("ex_016", "Lat Pulldown"); private val leg = oef("ex_028", "Leg Press"); private val squat = oef("ex_025", "Back Squat")
    private val dead = oef("ex_020", "Deadlift"); private val lopen = oef("ex_338", "Lopen", 1)
    private val leeg = SetInvoer()

    private fun training(vararg oefeningen: String) = Workout("p1", leesJson("""{"workout_id":"w1","workout_name":"Upper A","exercises":[${oefeningen.joinToString(",")}]}"""))
    /** De app gaat opnieuw open: het schema van nu, met wat er van de training op het toestel staat. */
    private fun open(vararg oefeningen: String): TrainingModel {
        val model = TrainingModel(kern, training(*oefeningen), dag)
        runBlocking { withTimeout(10_000) { while (!model.geladen) delay(5) } }
        return model
    }
    private fun vul(m: TrainingModel, i: Int, vararg rij: SetInvoer) = rij.forEachIndexed { n, set ->
        if (n >= m.sets(m.slots[i]).size) m.voegSetToe(m.slots[i])
        m.zetSet(m.slots[i], n, set)
    }
    private val sleutel = Concept.sleutel("u1", training(), dag)
    private val opToestel get() = Concept.lees(geheugen.lees(sleutel))!!
    /** Wat er naar het logboek gaat, met de functie die de app daar zelf voor gebruikt. */
    private fun gelogd(m: TrainingModel) = TrainingRegels.bouw(m.slots, m.concept)
    private fun kort(m: TrainingModel) = gelogd(m).map { "${it["exercise_name"].tekst} ${it["set_num"].id}: ${it["weight_kg"].id} x ${it["reps"].id}" }
    private fun namen(m: TrainingModel) = m.slots.map { it.oefening.naam }

    @Test fun `komt er een oefening voor, dan blijven de sets bij hun oefening`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80"), SetInvoer("7", "80")); vul(voor, 1, SetInvoer("10", "50"))
        val was = listOf("Back Squat 1: 80 x 8", "Back Squat 2: 80 x 7", "Lat Pulldown 1: 50 x 10"); assertEquals(was, kort(voor))
        val na = open(leg, squat, lat); assertEquals(was, kort(na)); assertEquals(listOf("Leg Press", "Back Squat", "Lat Pulldown"), namen(na))
        assertEquals("de nieuwe oefening is nog leeg", listOf(leeg, leeg, leeg), na.sets(na.slots[0]))
        // Ook als de klant de training daarna nog eens opent, of als de coach alles terugzet.
        assertEquals(was, kort(open(leg, squat, lat)))
        val terug = open(squat, lat); assertEquals(was, kort(terug)); assertEquals(listOf("Back Squat", "Lat Pulldown"), namen(terug))
    }

    @Test fun `wisselen twee oefeningen van plaats, dan wisselen hun sets mee`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80")); vul(voor, 1, SetInvoer("10", "50"))
        assertEquals(listOf("Lat Pulldown 1: 50 x 10", "Back Squat 1: 80 x 8"), kort(open(lat, squat)))
    }

    @Test fun `de notitie en een wissel van de klant verhuizen mee`() {
        val voor = open(squat, lat); voor.wissel(voor.slots[0], voor.boek.lijst["ex_020"]); vul(voor, 0, SetInvoer("9", "30"))
        voor.zetNotitie(voor.slots[0], "rek was bezet"); voor.zetNotitie(voor.slots[1], "brede greep")
        val was = gelogd(voor); val na = open(lat, leg, squat)
        assertEquals(listOf("Lat Pulldown" to null, "Leg Press" to null, "Deadlift" to "Back Squat"), na.slots.map { it.oefening.naam to it.origineelNaam })
        assertEquals(was, gelogd(na)); assertEquals("[Gewisseld van: Back Squat] rek was bezet", gelogd(na)[0]["notes"].tekst); assertEquals("brede greep", na.concept.notities["0"])
    }

    @Test fun `verdwijnt een oefening uit het schema, dan blijft staan wat de klant deed`() {
        val voor = open(squat, lat, leg); vul(voor, 0, SetInvoer("8", "80"), leeg, SetInvoer("6", "80"), leeg); vul(voor, 2, SetInvoer("10", "120"))
        val na = open(dead, leg); val was = listOf("Leg Press 1: 120 x 10", "Back Squat 1: 80 x 8", "Back Squat 3: 80 x 6")
        assertEquals("wat gedaan is, staat onderaan; wat leeg was, is weg", listOf("Deadlift", "Leg Press", "Back Squat"), namen(na)); assertEquals(was, kort(na))
        assertEquals("de klant voegde ze niet zelf toe: geen markering", listOf("", "", ""), gelogd(na).map { it["notes"].tekst })
        // De lege sets op het einde vragen niets meer: de coach haalde de oefening weg.
        assertEquals(3 to 3, na.slots[2].let { na.sets(it).size to it.sets })
        assertEquals("blijft staan", was, kort(open(dead, leg)))
        val terug = open(dead, squat, leg); assertEquals(listOf("Deadlift", "Back Squat", "Leg Press"), namen(terug))
        assertEquals(listOf("Back Squat 1: 80 x 8", "Back Squat 3: 80 x 6", "Leg Press 1: 120 x 10"), kort(terug))
    }

    @Test fun `een oefening die eruit ging, kan je nog afwerken en wisselen`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80"), SetInvoer("8", "80"))
        val na = open(lat); assertTrue(na.isKlaar(na.slots[1])); na.voegSetToe(na.slots[1]); assertFalse(na.isKlaar(na.slots[1]))
        na.wissel(na.slots[1], na.boek.lijst["ex_020"]); assertEquals("Deadlift" to "Back Squat", na.slots[1].let { it.oefening.naam to it.origineelNaam })
        na.wissel(na.slots[1], null); assertEquals("Back Squat" to null, na.slots[1].let { it.oefening.naam to it.origineelNaam })
        assertEquals("de set die de klant erbij zette, staat er straks nog", 3, open(lat).let { it.sets(it.slots[1]).size })
    }

    @Test fun `ook cardio die uit het schema verdwijnt, blijft in de training`() {
        val voor = open(lopen, squat); vul(voor, 0, SetInvoer(min = "20", km = "3"))
        assertEquals(listOf(listOf("ex_338", "20", "3")), gelogd(open(squat)).map { listOf(it["exercise_id"].id, it["duration_min"].id, it["distance_km"].id) })
    }

    @Test fun `staat dezelfde oefening er twee keer in, dan houdt elke haar eigen sets`() {
        val voor = open(squat, lat, squat); vul(voor, 0, SetInvoer("5", "90")); vul(voor, 2, SetInvoer("12", "60"))
        val na = open(leg, squat, lat, squat); assertEquals(listOf("", "90", "", "60"), na.slots.map { na.sets(it)[0].kg })
    }

    @Test fun `een oefening waarvan de coach enkel de naam typte, wordt aan die naam herkend`() {
        for (id in listOf("", null)) {
            geheugen.wisAlles(); val row = oef(id, "Mijn eigen row"); val hip = oef(id, "Mijn eigen hip thrust"); val was = listOf("Mijn eigen hip thrust 1: 100 x 8", "Mijn eigen row 1: 40 x 10")
            val voor = open(row, hip); vul(voor, 0, SetInvoer("10", "40")); vul(voor, 1, SetInvoer("8", "100")); assertEquals(listOf(false, false), voor.slots.map { it.bekend })
            assertEquals(was, kort(open(hip, row))); assertEquals(was, kort(open(hip, leg, row)))
        }
    }

    @Test fun `het id gaat voor op de naam`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80"))
        // De coach typt er dezelfde naam nog eens voor: de sets horen bij de oefening met het id.
        val na = open(oef("", "Back Squat"), squat, lat); assertEquals(listOf("", "80", ""), na.slots.map { na.sets(it)[0].kg })
        // En schrijft hij de naam anders, dan blijft het dezelfde oefening, ook voor de telling op het beginscherm.
        assertEquals(1 to 9, OpenTraining.tel(training(leg, oef("ex_025", "Squat met de stang"), lat), opToestel))
    }

    @Test fun `wordt een leeg id enkel anders opgeschreven, dan is er niets gewijzigd`() {
        val voor = open(oef("", ""), oef("", "Mijn eigen row"), lat); vul(voor, 0, SetInvoer("5", "20")); vul(voor, 2, SetInvoer("10", "50"))
        val was = opToestel; val na = open(oef(null, null), oef(null, " Mijn eigen row "), lat); assertEquals(3, na.slots.size); assertEquals(was, opToestel)
    }

    @Test fun `kiest de coach de getypte oefening nu uit de lijst, dan zijn het dezelfde sets`() {
        val voor = open(oef("", "chestpress  MACHINE"), lat); vul(voor, 0, SetInvoer("8", "80")); assertEquals(listOf("Machine Chest Press 1: 80 x 8"), kort(voor))
        val na = open(lat, oef("ex_110", "Machine Chest Press")); assertEquals(listOf("Lat Pulldown", "Machine Chest Press"), namen(na)); assertEquals(kort(voor), kort(na))
    }

    @Test fun `zet de coach in het schema waar de klant al naar wisselde, dan staan zijn sets daar`() {
        val voor = open(squat, lat); voor.wissel(voor.slots[0], voor.boek.lijst["ex_020"]); vul(voor, 0, SetInvoer("9", "30"))
        // Het blijft een wissel, want dat was het toen hij ze deed.
        val was = gelogd(voor); val na = open(lat, dead); assertEquals(listOf("Lat Pulldown", "Deadlift"), namen(na)); assertEquals(was, gelogd(na))
    }

    @Test fun `een training die al bezig was voor de app de plaatsen bijhield, blijft zoals ze is`() {
        geheugen.schrijf(sleutel, """{"sets":{"0":[{"reps":"8","kg":"80","rpe":"","min":"","km":""}],"1":[{"reps":"","kg":"","rpe":"","min":"","km":""}]},"notities":{"0":"goed"},"extra":[],"wissels":{},"aanvraag":"a-1"}""")
        val nu = open(squat, lat); assertEquals(listOf("Back Squat 1: 80 x 8"), kort(nu)); assertEquals("a-1" to "goed", nu.concept.aanvraag to nu.concept.notities["0"])
        // Vanaf nu weet de app wat waar stond.
        val na = open(leg, squat, lat); assertEquals(listOf("Back Squat 1: 80 x 8"), kort(na)); assertEquals("a-1", na.concept.aanvraag)
    }

    @Test fun `is er niets gewijzigd, dan verandert er niets, en wat de klant toevoegde blijft altijd staan`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80")); val x = voor.voegToe(voor.boek.lijst["ex_028"]!!); vul(voor, 2, SetInvoer("15", "20")); voor.zetNotitie(voor.slots[2], "nog zin in")
        val was = opToestel; open(squat, lat); assertEquals(was, opToestel)
        val na = open(lat, squat); assertEquals(listOf("Back Squat 1: 80 x 8", "Leg Press 1: 20 x 15"), kort(na)); assertEquals(x, na.slots[2].sleutel); assertEquals("[Extra oefening] nog zin in", gelogd(na)[1]["notes"].tekst)
        assertEquals("de klant wijzigde niets: het tijdstip en het aanvraag-id blijven", was.gewijzigd to was.aanvraag, opToestel.gewijzigd to opToestel.aanvraag)
    }

    @Test fun `het beginscherm telt dezelfde sets, en raakt de training op het toestel niet aan`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80"), SetInvoer("8", "80")); val was = geheugen.lees(sleutel)
        assertEquals(2 to 6, OpenTraining.tel(training(squat, lat), opToestel)); assertEquals(2 to 9, OpenTraining.tel(training(leg, squat, lat), opToestel))
        assertEquals("drie van het schema, en de twee die gedaan zijn", 2 to 5, OpenTraining.tel(training(lat), opToestel)); assertEquals(was, geheugen.lees(sleutel))
    }

    /** De knop "Wijzigingen bewaren" schrijft over de bewaarde training heen. */
    @Test fun `een bewaarde training die enkel verschoven is, is niet gewijzigd`() {
        val voor = open(squat, lat, leg); vul(voor, 0, SetInvoer("8", "80"), SetInvoer("7", "80")); vul(voor, 1, SetInvoer("10", "50")); vul(voor, 2, SetInvoer("10", "120"))
        voor.zetNotitie(voor.slots[0], "a|b"); geheugen.schrijf(sleutel, voor.concept.copy(afgerondId = "41", opgeslagen = TrainingRegels.vinger(gelogd(voor))).alsJson())
        for (schema in listOf(arrayOf(squat, lat, leg), arrayOf(lat, squat, leg), arrayOf(dead, squat, lat, leg), arrayOf(leg, lat))) { val na = open(*schema); assertFalse(namen(na).toString(), na.heeftWijzigingen); assertEquals(4, gelogd(na).size) }
        val na = open(lat, squat, leg); vul(na, 1, SetInvoer("8", "82,5")); assertTrue("een ander gewicht is wel een wijziging", na.heeftWijzigingen)
        vul(na, 1, SetInvoer("8", "80")); assertFalse(na.heeftWijzigingen); vul(na, 1, leeg); assertTrue("een set minder ook", na.heeftWijzigingen)
    }

    @Test fun `wacht de training nog op verbinding, dan is ze niet gewijzigd door een ander schema`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80")); geheugen.schrijf(sleutel, voor.concept.copy(gewijzigd = 1_000, ingediend = 1_000).alsJson())
        val na = open(leg, squat, lat); assertFalse(na.heeftWijzigingen); assertEquals(listOf("Back Squat 1: 80 x 8"), kort(na))
    }

    @Test fun `een nieuwe sessie begint met het schema van nu`() {
        val voor = open(squat, lat); vul(voor, 0, SetInvoer("8", "80"))
        val na = open(lat); assertEquals(listOf("Lat Pulldown", "Back Squat"), namen(na)); na.nieuweSessie(); assertEquals(listOf("Lat Pulldown"), namen(na)); assertEquals(emptyList<String>(), kort(na))
    }
}
