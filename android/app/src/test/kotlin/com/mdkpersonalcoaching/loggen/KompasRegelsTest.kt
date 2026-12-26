package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** De regels van de schemabouwer (Kompas), naast die van de web-app: vergelijking/kompas.mjs maakt de schema's en de uitkomst. */
class KompasRegelsTest {
    private fun oefening(j: kotlinx.serialization.json.JsonElement?) = Oefening(j["id"].tekst!!, j["name_nl"].tekst!!, null, j["spiergroep"].tekst, emptyList(), j["equipment"].tekst, j["cardio"].waar == true)

    @Test fun `openen, wijzigen en klaarzetten geeft hetzelfde als in de web-app`() {
        val alles = leesJson(javaClass.getResource("/kompas.json")!!.readText()); val lijst = alles["oefenlijst"].lijst.map(::oefening); val velden = alles["oefenvelden"].lijst.map { it.tekst!! }
        assertTrue(alles["uit"].lijst.size > 100)
        alles["uit"].lijst.forEachIndexed { nr, geval ->
            var k = KompasConcept.open(geval["geladen"])
            for (s in geval["stappen"].lijst) {
                val veld = s["veld"].tekst.orEmpty(); val w = s["wi"].getal?.toInt()?.let { k.trainingen[it] }; val x = s["xi"].getal?.toInt()?.let { w!!.oefeningen[it] }
                fun lees() = veld to KompasRegels.lees(veld, s["tekst"].tekst.orEmpty())
                k = when (s["soort"].tekst) {
                    "schema" -> k.copy(data = k.data.met(lees()))
                    "training" -> k.met(w!!.sleutel) { it.copy(data = it.data.met(lees())) }
                    "oefening" -> k.met(w!!.sleutel) { t -> t.met(x!!.sleutel) { it.copy(data = it.data.met(lees())) } }
                    "weg" -> k.met(w!!.sleutel) { it.copy(oefeningen = it.oefeningen - x!!) }
                    "schuif" -> k.met(w!!.sleutel) { it.copy(oefeningen = it.oefeningen.toMutableList().apply { add(s["naar"].getal!!.toInt(), removeAt(indexOf(x!!))) }) }
                    "kies" -> k.met(w!!.sleutel) { it.copy(oefeningen = it.oefeningen + KompasRegels.voorschrift(lijst[s["item"].getal!!.toInt()])) }
                    else -> k.met(w!!.sleutel) { t -> t.met(x!!.sleutel) { KompasRegels.voorschrift(lijst[s["item"].getal!!.toInt()], x) } }
                }
                // Tussendoor sluit Android de app: het schema komt van het toestel terug zoals het was.
                k = KompasConcept.lees(leesJson(k.alsKlad().toString()))!!
            }
            val alle = k.trainingen.flatMap { it.oefeningen }; val wat = "$nr: ${geval["stappen"]}"
            assertEquals(wat, geval["zinnen"].lijst.map { it.tekst }, alle.map { KompasRegels.zin(it.data) })
            assertEquals(wat, geval["vakken"].lijst.map { rij -> rij.lijst.map { it.tekst } }, alle.map { x -> velden.map { KompasRegels.toon(it, x.data[it]) } })
            // De web-app zet de naam van een training letterlijk in de melding, ook met een spatie op het einde.
            val plek = KompasRegels.foutPlek(k); val web = geval["plek"]
            assertEquals(wat, web["veld"].tekst, plek?.veld); assertEquals(wat, web["melding"].tekst?.replace(" ”", "”"), plek?.melding)
            assertEquals(wat, web["wi"].getal?.toInt(), plek?.training?.let { s -> k.trainingen.indexOfFirst { it.sleutel == s } })
            assertEquals(wat, web["xi"].getal?.toInt(), plek?.oefening?.let { s -> k.trainingen.first { it.sleutel == plek.training }.oefeningen.indexOfFirst { it.sleutel == s } })
            // Null en niet aanwezig zijn hier niet hetzelfde: een veld dat er niet stond, komt er niet bij.
            val klaar = try { KompasRegels.klaar(k) } catch (_: AppFout) { null }
            assertEquals(wat, geval["klaar"].takeIf { it !is JsonNull }, klaar)
        }
    }

    private val schema = """{"program_id":"p1","program_name":"Mijn schema","status":"actief","source":"kompas","workouts":[{"workout_id":"w1","workout_name":"Full Body A","rpe_range":"7–9","exercises":[
        {"exercise_id":"ex_1","exercise_name":"Back Squat","sets":3,"reps_target":"6–8","weight_target_kg":85,"rest_seconds":120,"rpe_target":null,"tempo":"3-1-1"}]}]}"""

    @Test fun `een nieuw schema krijgt alle velden, en rusttijd nul seconden blijft nul`() {
        val i = KompasIntake(ervaring = "beginner", dagen = 2, materiaal = listOf("gym", "gym"), beperkingen = "  knie  ").gecontroleerd()
        assertEquals("""{"goal":"","experience":"beginner","days_per_week":2,"equipment":["gym"],"limitations":"knie","notes":""}""", i.alsJson().toString())
        assertEquals(i, KompasIntake.lees(i.alsJson()))
        assertThrows(AppFout::class.java) { KompasIntake(ervaring = "beginner").gecontroleerd() }; assertThrows(AppFout::class.java) { KompasIntake(materiaal = listOf("gym")).gecontroleerd() }
        val x = KompasRegels.voorschrift(Oefening("ex_1", "Back Squat", null, "benen", emptyList(), "barbell", false))
        assertEquals("3 sets van 8 tot 12", KompasRegels.zin(x.data)); assertEquals(setOf("exercise_id", "exercise_name", "spiergroep", "equipment", "sets", "reps_target", "weight_target_kg", "notes", "rest_seconds", "rpe_target"), x.data.keys)
        val k = KompasConcept.open(leesJson(schema.replace("120", "0"))); assertEquals("0", KompasRegels.klaar(k)["workouts"].lijst[0]["exercises"].lijst[0]["rest_seconds"].id)
    }

    @Test fun `verwisselen houdt sets, kg, rusttijd en wat we niet kennen, en verandert enkel de oefening`() {
        val k = KompasConcept.open(leesJson(schema)); val oud = k.trainingen[0].oefeningen[0]
        val nieuw = KompasRegels.voorschrift(Oefening("ex_2", "Front Squat", null, "benen", emptyList(), "barbell", false), oud); assertEquals(oud.sleutel, nieuw.sleutel)
        val uit = KompasRegels.klaar(k.met(k.trainingen[0].sleutel) { it.met(oud.sleutel) { nieuw } })["workouts"].lijst[0]["exercises"].lijst[0] as JsonObject
        assertEquals("ex_2", uit["exercise_id"].tekst); assertEquals("Front Squat", uit["exercise_name"].tekst)
        for (veld in listOf("sets", "reps_target", "weight_target_kg", "rest_seconds", "tempo")) assertEquals(veld, oud.data[veld], uit[veld])
    }

    @Test fun `een schema met iets kapot dat nergens te zien is, wordt niet bewaard`() {
        for (kapot in listOf("\"rest_seconds\":4000", "\"rest_seconds\":\"lang\"")) { val k = KompasConcept.open(leesJson(schema.replace("\"rest_seconds\":120", kapot))); assertNull(KompasRegels.foutPlek(k)); assertThrows(AppFout::class.java) { KompasRegels.klaar(k) } }
        assertThrows(AppFout::class.java) { KompasRegels.klaar(KompasConcept.open(leesJson(schema.replace("7–9", "9–7")))) }
        // Een gewicht met een komma stond er al: dat blijft letterlijk staan.
        assertEquals("62,5", KompasRegels.klaar(KompasConcept.open(leesJson(schema.replace(":85", ":\"62,5\""))))["workouts"].lijst[0]["exercises"].lijst[0]["weight_target_kg"].tekst)
    }

    @Test fun `per schema telt de nieuwste versie, en enkel eigen schema's`() {
        fun rij(id: String, bron: String, naam: String) = leesJson("""{"data":{"program_id":"$id","source":"$bron","program_name":"$naam"}}""")!!
        val uit = KompasRegels.laatste(listOf(rij("a", "kompas", "nieuw"), rij("b", "coach", "x"), rij("a", "kompas", "oud"), rij("c", "coach", "nu van de coach"), rij("c", "kompas", "vroeger eigen"), leesJson("""{"data":{}}""")!!))
        assertEquals(listOf("nieuw"), uit.map { it["data"]["program_name"].tekst })
        assertTrue(KompasRegels.uitvoerbaar("pauze")); assertFalse(KompasRegels.uitvoerbaar("concept")); assertFalse(KompasRegels.uitvoerbaar("raar"))
    }
}
