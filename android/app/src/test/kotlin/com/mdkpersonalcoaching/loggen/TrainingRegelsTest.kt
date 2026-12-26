package com.mdkpersonalcoaching.loggen

import java.time.LocalDate
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * De regels van versie 1.1, met dezelfde gevallen als op web: tests/set-regels.test.mjs (D1 en D4),
 * tests/oefening-op-naam.test.mjs (D2) en tests/volgende-training.test.mjs (D5).
 */
class TrainingRegelsTest {
    private val pushup = Oefening("ex_1", "Push-up", spiergroep = "borst")
    private val squat = Oefening("ex_2", "Back Squat", spiergroep = "benen")
    private val lopen = Oefening("ex_c", "Lopen", spiergroep = "cardio", cardio = true)
    private val boek = Oefenboek(listOf(pushup, squat, lopen).associateBy { it.id }, OefeningExtra(lichaamsgewicht = setOf("ex_1")))
    private val workout = Workout("p1", leesJson("""{"workout_id":"w1","workout_name":"Full Body A","exercises":[{"exercise_id":"ex_1","exercise_name":"Push-up","sets":3},{"exercise_id":"ex_2","exercise_name":"Back Squat","sets":3},{"exercise_id":"ex_c","exercise_name":"Lopen","sets":1}]}"""))
    private fun json(tekst: String) = leesJson(tekst)!!

    // --- D1, een set waar iets aan ontbreekt

    @Test fun `kilo leeg, herhalingen leeg, en allebei leeg is gewoon niet gedaan`() {
        assertEquals(Vak.KG, SetInvoer("15").mist(false)); assertEquals(Vak.REPS, SetInvoer(kg = "85").mist(false)); assertEquals(Vak.KG, SetInvoer("15", "  ").mist(false))
        assertNull(SetInvoer().mist(false)); assertNull(SetInvoer("8", "85").mist(false))
        assertNull("0 kilo is een antwoord: enkel je eigen gewicht", SetInvoer("15", "0").mist(false))
        assertNull("enkel hoe zwaar is geen set", SetInvoer(rpe = "8").mist(false))
        // Cardio kent geen kilo's: minuten zijn genoeg, en bij enkel kilometers vraagt de app de minuten.
        assertNull(SetInvoer(min = "20").mist(true)); assertNull(SetInvoer(min = "20", km = "4").mist(true)); assertEquals(Vak.MIN, SetInvoer(km = "4").mist(true)); assertNull(SetInvoer().mist(true))
        for ((set, cardio) in listOf(SetInvoer("8", "0") to false, SetInvoer("8") to false, SetInvoer(kg = "5") to false, SetInvoer() to false, SetInvoer(min = "5") to true, SetInvoer(km = "3") to true)) assertFalse(set.ingevuld(cardio) && set.mist(cardio) != null)
    }

    @Test fun `een onvolledige set wordt gevraagd in de volgorde van het scherm, en bewaard wordt enkel wat er staat`() {
        val c = Concept(sets = mapOf("0" to listOf(SetInvoer("15"), SetInvoer("12", "0"), SetInvoer()), "1" to listOf(SetInvoer("8", "85"), SetInvoer(kg = "85"), SetInvoer()), "2" to listOf(SetInvoer(min = "20"))))
        val slots = TrainingRegels.slots(workout, boek, c)
        assertEquals(listOf(HalveSet("0", 0, Vak.KG), HalveSet("1", 1, Vak.REPS)), TrainingRegels.halve(slots, c))
        // De klant vult in, of laat de set weg.
        val af = c.copy(sets = c.sets + mapOf("0" to listOf(SetInvoer("15", "0"), SetInvoer("12", "0"), SetInvoer()), "1" to listOf(SetInvoer("8", "85"), SetInvoer(), SetInvoer())))
        assertEquals(emptyList<HalveSet>(), TrainingRegels.halve(slots, af))
        assertEquals("Push-up 1 15 0 | Push-up 2 12 0 | Back Squat 1 8 85 | Lopen 1 20", TrainingRegels.bouw(slots, af).joinToString(" | ") { s -> listOfNotNull(s["exercise_name"].tekst, s["set_num"].id, s["reps"].id, s["weight_kg"].id, s["duration_min"].id).joinToString(" ") })
        assertEquals(emptyList<HalveSet>(), TrainingRegels.halve(slots, Concept(sets = mapOf("0" to List(3) { SetInvoer() }))))
    }

    @Test fun `de vraag bij het afronden, en enkel bij eigen gewicht de uitleg over 0`() {
        fun vraag(mist: Vak, i: Int, set: SetInvoer, naam: String, eigen: Boolean = false) = HalveSet("0", i, mist).let { listOf(TrainingTekst.vraagTitel(it), TrainingTekst.vraagRegel(it, set, naam, eigen)) }
        assertEquals(listOf("Set 1 heeft nog geen gewicht", "Push-up, 15 herhalingen. Enkel je eigen gewicht? Vul 0 in."), vraag(Vak.KG, 0, SetInvoer("15"), "Push-up", true))
        assertEquals(listOf("Set 3 heeft nog geen gewicht", "Deadlift, 1 herhaling."), vraag(Vak.KG, 2, SetInvoer("1"), "Deadlift"))
        assertEquals(listOf("Set 2 heeft nog geen herhalingen", "Back Squat, 82,5 kg."), vraag(Vak.REPS, 1, SetInvoer(kg = "82.5"), "Back Squat", true))
        assertEquals(listOf("Set 1 heeft nog geen minuten", "Lopen, 4,2 km."), vraag(Vak.MIN, 0, SetInvoer(km = "4.2"), "Lopen"))
        assertEquals("wat geen getal is, blijft staan zoals het getypt is", "Push-up, acht herhalingen.", vraag(Vak.KG, 0, SetInvoer("acht"), "Push-up")[1])
        assertTrue(boek.eigenGewicht("ex_1")); assertFalse(boek.eigenGewicht("ex_2"))
    }

    @Test fun `een getalveld aanvaardt enkel wat in een getal kan`() {
        assertEquals("107,5", Getal.typ("107,5 kg")); assertEquals("15", Getal.typ("1,5", heel = true)); assertEquals("1000000", Getal.typ("1000000000"))
        assertEquals(42.5, Vak.KG.lees("42,5")!!, 0.0); assertEquals(0.0, Vak.KG.lees("0")!!, 0.0)
        for (fout in listOf("", " ", ",", "1,2,3", "-5", "1501")) assertNull("kg $fout", Vak.KG.lees(fout))
        for (fout in listOf("", "0", "5,5", "1001")) assertNull("herhalingen $fout", Vak.REPS.lees(fout))
    }

    // --- D4, het doel in één zin en "Zelfde invullen"

    private fun zin(sets: Int, reps: String?, kg: Double? = null, cardio: Boolean = false) = TrainingTekst.doelzin(Slot("0", if (cardio) lopen else squat, sets = sets, repsDoel = reps, kgDoel = kg))

    @Test fun `het doel staat in een gewone zin`() {
        assertEquals("3 sets van 6 tot 8, met 85 kg", zin(3, "6-8", 85.0)); assertEquals("3 sets van 6 tot 8, met 82,5 kg", zin(3, "6–8", 82.5)); assertEquals("4 sets van 8 tot 10", zin(4, "8 tot 10"))
        assertEquals("3 sets van 10", zin(3, "10")); assertEquals("1 set van 10", zin(1, "10")); assertEquals("1 set, AMRAP", zin(1, "AMRAP"))
        assertEquals("3 sets van 30 seconden", zin(3, "30 sec")); assertEquals("3 sets van 30 seconden", zin(3, "30s")); assertEquals("2 sets van 30 tot 45 seconden", zin(2, "30-45 seconden"))
        assertEquals("3 sets, 10 per kant", zin(3, "10 per kant")); assertEquals("3 sets, AMRAP, met 20 kg", zin(3, "AMRAP", 20.0))
        assertEquals("3 sets", zin(3, "")); assertEquals("3 sets, met 40 kg", zin(3, null, 40.0)); assertEquals("een doel van 0 kg is geen doel", "3 sets van 8", zin(3, "8", 0.0))
        // Cardio houdt zijn eigen vorm, zonder kilo's.
        assertEquals("20 min", zin(1, "20", 10.0, cardio = true)); assertEquals("4 × 5 min", zin(4, "5", cardio = true)); assertEquals("", zin(1, null, cardio = true))
        assertEquals("een eigen oefening heeft geen doel", "", TrainingTekst.doelzin(Slot("x-1", squat, extra = true)))
    }

    /** Zelfde regel als TrainingRegels.swift: langer dan 80 tekens, dan enkel de eerste twee zinnen. */
    @Test fun `een lange tip in het kort`() {
        val drie = "Zak rustig tot je dijen gelijk staan met de vloer. Duw jezelf op uit het midden van je voet. Hou je buik de hele tijd gespannen."
        assertEquals("Zak rustig tot je dijen gelijk staan met de vloer. Duw jezelf op uit het midden van je voet.", TrainingTekst.kortTip(drie)); assertEquals(TrainingTekst.kortTip(drie), TrainingTekst.kortTip("  $drie\n"))
        // Tot en met 80 tekens staat hij er helemaal, net als twee zinnen of één lange zin.
        val kort = "Rustig zakken. Even stil. Snel omhoog. Adem uit."
        assertNull(TrainingTekst.kortTip(kort)); assertNull(TrainingTekst.kortTip("Een. Twee. " + "a".repeat(69))); assertEquals("Een. Twee.", TrainingTekst.kortTip("Een. Twee. A" + "a".repeat(69)))
        assertNull(TrainingTekst.kortTip("Zak rustig tot je dijen gelijk staan met de vloer. Duw jezelf op uit het midden van je voet.")); assertNull(TrainingTekst.kortTip("zak rustig ".repeat(12)))
        // Een getal met een komma en een afkorting zijn geen einde van een zin, een nieuwe regel wel.
        assertEquals("Neem 12,5 kg, bv. twee van 6. of iets lichter als het moet! Hou drie tellen vast?", TrainingTekst.kortTip("Neem 12,5 kg, bv. twee van 6. of iets lichter als het moet! Hou drie tellen vast? Daarna pas de volgende set."))
        assertEquals("schouders laag\nellebogen dicht bij je lijf", TrainingTekst.kortTip("schouders laag\nellebogen dicht bij je lijf\n\npas daarna de stang naar je borst, en hou hem daar een tel"))
        assertEquals("Één tel wachten. Één tel omhoog.", TrainingTekst.kortTip("Één tel wachten. Één tel omhoog. Écht traag zakken, want daar zit het meeste werk van deze oefening in."))
    }

    @Test fun `een doel als 8-10 overnemen vult 8 in`() {
        assertEquals(listOf(8.0, 8.0, 10.0, 82.5, 3.0, null, null), listOf("8-10", "8–12", "10", "82,5", "3 x 12", "AMRAP", null).map(TrainingDoel::eerste))
        val slot = Slot("0", squat, sets = 3, repsDoel = "8-10", kgDoel = 60.0)
        assertEquals(SetInvoer("8", "60"), TrainingRegels.neemOver(SetInvoer(), TrainingRegels.hint(slot, null, 0)))
        assertEquals("de app vult nooit zelf 0 in", SetInvoer("8"), TrainingRegels.hint(slot.copy(kgDoel = 0.0), null, 0))
    }

    @Test fun `na een wissel hoort het gewicht van het schema er niet meer bij, de sets en de herhalingen wel`() {
        val w = Workout("p1", json("""{"workout_id":"w1","workout_name":"Full Body A","exercises":[{"exercise_id":"ex_2","exercise_name":"Back Squat","sets":3,"reps_target":"6-8","weight_target_kg":85}]}"""))
        val schema = TrainingRegels.slots(w, boek, Concept())[0]; val gewisseld = TrainingRegels.slots(w, boek, Concept(wissels = mapOf("0" to Wissel("ex_1", "Push-up", false, "ex_2", "Back Squat"))))[0]
        assertEquals(SetInvoer("6", "85"), TrainingRegels.hint(schema, null, 0)); assertEquals("3 sets van 6 tot 8, met 85 kg", TrainingTekst.doelzin(schema))
        assertEquals(SetInvoer("6"), TrainingRegels.hint(gewisseld, null, 0)); assertEquals("3 sets van 6 tot 8", TrainingTekst.doelzin(gewisseld))
        // Deed je de andere oefening al eens, dan staan haar eigen cijfers er.
        assertEquals(SetInvoer("12", "20"), TrainingRegels.hint(gewisseld, Sessieregel("2026-12-17", json("""[{"reps":12,"weight_kg":20}]""").lijst), 0))
    }

    @Test fun `zelfde invullen vult enkel lege vakken, set per set, en laat hoe zwaar leeg`() {
        fun keer(tekst: String) = Sessieregel("2026-12-17", json(tekst).lijst)
        val vorige = keer("""[{"reps":8,"weight_kg":87.5,"rpe":9},{"reps":7,"weight_kg":87.5,"rpe":9.5}]""")
        val eens = TrainingRegels.zelfde(listOf(SetInvoer(), SetInvoer("6"), SetInvoer()), vorige, false)
        assertEquals("minder sets toen: de laatste herhaalt zich", listOf(SetInvoer("8", "87,5"), SetInvoer("6", "87,5"), SetInvoer("7", "87,5")), eens)
        assertEquals("een tweede tik verandert niets", eens, TrainingRegels.zelfde(eens, vorige, false))
        assertEquals(listOf(SetInvoer(min = "25")), TrainingRegels.zelfde(listOf(SetInvoer()), keer("""[{"duration_min":25,"distance_km":null,"rpe":6}]"""), true))
        assertEquals(listOf(SetInvoer()), TrainingRegels.zelfde(listOf(SetInvoer()), keer("[]"), false)); assertEquals(listOf(SetInvoer()), TrainingRegels.zelfde(listOf(SetInvoer()), null, false))
        // Een oude set op lichaamsgewicht: 0 kg is een echt cijfer. Zonder gewicht in het logboek blijft het vak leeg.
        assertEquals(listOf(SetInvoer("12", "0")), TrainingRegels.zelfde(listOf(SetInvoer()), keer("""[{"reps":12,"weight_kg":0}]"""), false))
        assertEquals(listOf(SetInvoer("12")), TrainingRegels.zelfde(listOf(SetInvoer()), keer("""[{"reps":12,"weight_kg":null}]"""), false))
    }

    @Test fun `de sets van vorige keer in een regel`() {
        fun regel(tekst: String) = TrainingTekst.sets(json(tekst).lijst)
        assertEquals("87,5 kg × 7", regel("""[{"reps":7,"weight_kg":87.5},{"reps":7,"weight_kg":87.5}]"""))
        assertEquals("87,5 kg × 8, 7, 7", regel("""[{"reps":8,"weight_kg":87.5},{"reps":7,"weight_kg":87.5},{"reps":7,"weight_kg":87.5}]"""))
        assertEquals("15 herhalingen / 12 herhalingen", regel("""[{"reps":15,"weight_kg":0},{"reps":12,"weight_kg":0}]"""))
        assertEquals("25 min · 4,2 km", regel("""[{"duration_min":25,"distance_km":4.2}]"""))
    }

    // --- D2, een oefening op naam

    private val catalogus = listOf(
        Oefening("ex_010", "Machine Chest Press", "Machine Chest Press", "borst"), Oefening("ex_011", "Shrug (Dumbbell)", "Dumbbell Shrug", "rug"),
        Oefening("ex_012", "Push-up", "Push Up", "borst"), Oefening("ex_013", "Dumbbell Shrug", "Iets anders", "rug"),
    ).associateBy { it.id }
    private val extra = OefeningExtra.lees(json("""{"versie":1,"namen":{"chestpress machine":"ex_010","oude naam":"ex_999"},"lichaamsgewicht":["ex_012"],"gelijk":{"ex_010":["ex_012","ex_999","ex_011","ex_013"]}}"""))
    private fun vind(id: String, naam: String, boek: Oefenboek = Oefenboek(catalogus, extra)) = TrainingRegels.uitSchema(json("""{"exercise_id":"$id","exercise_name":"$naam"}"""), boek)

    @Test fun `een getypte naam vindt haar oefening, eerst in de lijst met namen en dan exact in de oefenlijst`() {
        assertEquals("chestpress machine", OefeningExtra.norm("  Chestpress   MACHINE "))
        vind("", "Chestpress  Machine").let { assertEquals("ex_010", it.oefening.id); assertEquals("Machine Chest Press", it.oefening.naam); assertEquals("Chestpress  Machine", it.getypt); assertTrue(it.bekend) }
        assertEquals("de naam staat soms in het veld van het id", "ex_011", TrainingRegels.uitSchema(json("""{"exercise_id":"Shrug (Dumbbell)"}"""), Oefenboek(catalogus, extra)).oefening.id)
        assertEquals("de Nederlandse naam gaat voor de Engelse van een andere", "ex_013", vind("", "dumbbell shrug").oefening.id)
        vind("ex_012", "Chestpress machine").let { assertEquals("een bekend id blijft wat het is", "ex_012", it.oefening.id); assertNull(it.getypt) }
        // Niet gevonden, of een naam die naar een oefening wijst die er niet meer is: niets verzinnen.
        for (naam in listOf("Chest supported row", "Bench Press Supine - Plateloaded", "Oude naam")) vind("", naam).let { assertFalse(naam, it.bekend); assertEquals(naam, it.oefening.naam); assertEquals("", it.oefening.id) }
        assertEquals(listOf("ex_012", "ex_011", "ex_013"), Oefenboek(catalogus, extra).gelijk("ex_010").map { it.id })
    }

    @Test fun `zonder het extra bestand werkt alles verder`() {
        for (ruw in listOf("null", "[]", """{"namen":[1],"lichaamsgewicht":"x","gelijk":null}""")) {
            val boek = Oefenboek(catalogus, OefeningExtra.lees(leesJson(ruw)))
            assertEquals(emptyList<Oefening>(), boek.gelijk("ex_010")); assertFalse(boek.eigenGewicht("ex_012")); assertEquals("ex_011", vind("", "shrug (dumbbell)", boek).oefening.id)
        }
        // Laadde de oefenlijst zelf niet, dan geldt een id zoals het in het schema staat; een getypte naam zonder id blijft onbekend.
        assertTrue(vind("ex_010", "Shrug", Oefenboek()).bekend); assertFalse(vind("", "Shrug", Oefenboek()).bekend)
    }

    private fun log(id: Int, datum: String, vararg sets: String) = json("""{"id":$id,"log_date":"$datum","data":{"sets":[${sets.joinToString()}]}}""")
    private fun getypt(naam: String, reps: Int, kg: Double, id: String = "") = """{"exercise_id":"$id","exercise_name":"$naam","reps":$reps,"weight_kg":$kg}"""
    private fun vorige(historie: List<JsonElement>, naam: String, id: String = "") = vind(id, naam).let { s -> TrainingRegels.historiek(historie, Slot("0", s.oefening, bekend = s.bekend, getypt = s.getypt), null).map { it.datum to it.sets[0]["weight_kg"].getal }.toList() }

    @Test fun `vorige keer toont nooit de cijfers van een andere oefening zonder id`() {
        val rijen = listOf(log(2, "2026-12-20", getypt("Bench Press Supine - Plateloaded", 8, 100.0)), log(1, "2026-12-13", getypt("Chest supported row", 10, 40.0)))
        assertEquals(listOf("2026-12-13" to 40.0), vorige(rijen, "Chest supported row"))
        assertEquals("nog nooit gelogd: niets, en zeker niet die van een ander", emptyList<Any>(), vorige(rijen, "Hip Thrust")); assertEquals(emptyList<Any>(), vorige(rijen, ""))
    }

    @Test fun `vorige keer telt wat onder de getypte naam en wat onder het id gelogd is`() {
        val rijen = listOf(log(3, "2026-12-19", getypt("Machine Chest Press", 8, 62.5, "ex_010")), log(2, "2026-12-12", getypt("Chestpress machine", 8, 60.0)), log(1, "2026-12-05", getypt("Chest supported row", 10, 40.0)))
        assertEquals(listOf("2026-12-19" to 62.5, "2026-12-12" to 60.0), vorige(rijen, "Chestpress machine"))
    }

    @Test fun `het schema wijzigt niet, en de sets gaan met het gevonden id naar het logboek`() {
        val tekst = """{"workout_id":"w1","workout_name":"Upper","exercises":[{"exercise_id":"","exercise_name":"Chestpress machine","sets":2,"rest_seconds":90},{"exercise_name":"Chest supported row","sets":1}]}"""
        val w = Workout("p1", leesJson(tekst)); val c = Concept(sets = mapOf("0" to listOf(SetInvoer("8", "60"), SetInvoer()), "1" to listOf(SetInvoer("10", "40"))))
        assertEquals("ex_010 Machine Chest Press, Chest supported row", TrainingRegels.bouw(TrainingRegels.slots(w, Oefenboek(catalogus, extra), c), c).joinToString { "${it["exercise_id"].tekst} ${it["exercise_name"].tekst}".trim() })
        assertEquals(tekst, w.data.toString())
    }

    // --- D5, de volgende training

    private fun programma(vararg ids: String) = Programma(json("""{"program_id":"p1","program_name":"P","workouts":[${ids.joinToString { """{"workout_id":"$it","workout_name":"Full Body ${it.uppercase()}","workout_focus":"kracht"}""" }}]}"""))
    private fun gelogd(datum: String, workout: String, programma: String = "p1") = TrainingLog(datum, programma, workout)

    @Test fun `de volgende is die na de laatst gelogde`() {
        val p = programma("a", "b", "c")
        val logs = listOf(gelogd("2026-12-21", "x", "p2"), gelogd("2026-12-19", "b"), gelogd("2026-12-17", "a"), gelogd("2026-12-12", "c"), gelogd("2026-12-10", "b"))
        assertEquals("c", TrainingRegels.volgende(p, logs)!!.id); assertEquals(listOf("2026-12-17", "2026-12-19", "2026-12-12"), p.workouts.map { TrainingRegels.laatst(it, logs) })
        assertEquals("na de laatste begint het opnieuw", "a", TrainingRegels.volgende(p, listOf(gelogd("2026-12-19", "c")))!!.id)
        assertEquals("a", TrainingRegels.volgende(p, emptyList())!!.id); assertNull(TrainingRegels.volgende(programma(), logs)); assertEquals("a", TrainingRegels.volgende(programma("a"), logs)!!.id)
    }

    @Test fun `wat nog op verbinding wacht, telt al mee als laatste training`() {
        val server = json("""[{"id":4,"log_date":"2026-12-22","program_id":"p1","workout_id":"a"},{"id":3,"log_date":"2026-12-20","program_id":"p1","workout_id":"c"},{"id":2,"log_date":"2026-12-18","program_id":null,"workout_id":null}]""").lijst
        val wacht = json("""[{"log_date":"2026-12-21","data":{"program_id":"p1","workout_id":"c"}},{"log_date":"2026-12-22","data":{"program_id":"p1","workout_id":"b"}}]""").lijst
        assertEquals(listOf("b", "a", "c", "c"), TrainingRegels.logs(server, wacht).map { it.workoutId }); assertEquals("c", TrainingRegels.volgende(programma("a", "b", "c"), TrainingRegels.logs(server, wacht))!!.id)
    }

    @Test fun `wanneer je een training laatst deed, staat er in woorden bij`() {
        val vandaag = LocalDate.parse(Opmaak.vandaag()); val w = programma("a").workouts[0]
        fun laatst(dagen: Long) = TrainingTekst.laatst(w, listOf(gelogd("${vandaag.minusDays(dagen)}", "a")))
        assertEquals("Kracht, laatst vandaag", laatst(0)); assertEquals("Kracht, laatst gisteren", laatst(1)); assertEquals("Kracht, laatst op ${Opmaak.datumInZin("${vandaag.minusDays(9)}")}", laatst(9))
        assertEquals("nog nooit gedaan: enkel waar ze over gaat", "Kracht", TrainingTekst.laatst(w, emptyList()))
    }

    @Test fun `hoe lang een training duurt en hoeveel oefeningen erin zitten`() {
        fun w(velden: String) = Workout("p", leesJson("""{"workout_id":"a",$velden}"""))
        assertEquals("6 oefeningen, ongeveer 60 minuten", TrainingTekst.omvang(w(""""duration_min":60,"exercises":[{},{},{},{},{},{}]"""))); assertEquals("1 oefening", TrainingTekst.omvang(w(""""exercises":[{}]""")))
        assertEquals("Squat en drukken, ongeveer 60 minuten", TrainingTekst.ondertitel(w(""""workout_focus":"Squat en drukken","duration_min":60"""))); assertEquals("Ongeveer 45 minuten", TrainingTekst.ondertitel(w(""""duration_min":45"""))); assertNull(TrainingTekst.ondertitel(w(""""exercises":[]""")))
    }

    @Test fun `een onbekende waarde gooit een fout met de oefening en de set erbij`() {
        val c = Concept(sets = mapOf("0" to listOf(SetInvoer("15"))))
        try { TrainingRegels.bouw(TrainingRegels.slots(workout, boek, c), c.copy(sets = mapOf("0" to listOf(SetInvoer("abc", "5"))))); fail() } catch (f: AppFout) { assertTrue(f.tekst.startsWith("Push-up, set 1. ")) }
    }
}
