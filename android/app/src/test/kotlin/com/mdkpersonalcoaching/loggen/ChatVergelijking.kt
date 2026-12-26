package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** Dezelfde verzonnen gesprekken door de regels van de web-app (android/vergelijking/chat.mjs) en door die van de app. */
class ChatVergelijking {
    private val bron = leesJson(javaClass.getResource("/chat.json")!!.readText())
    private fun gelijk(wat: String, web: JsonElement?, app: JsonElement?) = assertEquals(wat, web?.let(::vingerafdruk), app?.let(::vingerafdruk))

    @Test fun `wat naar de assistent gaat en de titel`() = bron["gesprekken"].lijst.forEachIndexed { i, g ->
        val lijst = g["in"].lijst.mapNotNull(Bericht::lees)
        gelijk("gesprek $i", g["uit"], ChatRegels.knip(lijst)); assertEquals("titel $i", g["titel"].tekst, ChatRegels.titel(lijst))
    }

    @Test fun `vaste teksten`() {
        bron["rest"].lijst.forEach { assertEquals(it["tekst"].tekst.orEmpty(), ChatRegels.rest(it["n"].getal?.toInt()).orEmpty()) }
        bron["welkom"].lijst.forEach { assertEquals(it["tekst"].tekst, ChatRegels.welkom(it["n"].tekst!!, it["v"].waar!!)) }
        bron["schoon"].lijst.forEach { assertEquals(it["uit"].tekst, ChatRegels.schoon(it["t"].tekst!!)) }
    }

    @Test fun `voorgestelde doelen`() = bron["doelen"].lijst.forEachIndexed { i, d ->
        val v = d["v"] as JsonObject; val nu = d["nu"]
        assertEquals("gelijk $i", d["gelijk"].waar, ChatRegels.doelenOngewijzigd(v, nu))
        val app = try { ChatRegels.nieuweDoelen(v, nu) } catch (f: AppFout) { js("fout ${f.tekst}") }
        gelijk("nieuw $i", d["nieuw"], app)
    }

    @Test fun `de workouts om uit te kiezen`() = bron["workouts"].lijst.forEachIndexed { i, w ->
        assertEquals("workouts $i", w["uit"].lijst.map { it.tekst }, ChatRegels.workouts(w["rijen"].lijst, w["naam"].tekst).map { "${it.programma.id}|${it.workout.id}|${it.workout.naam}" })
    }

    @Test fun `porties en de rij voor het logboek`() = bron["items"].lijst.forEachIndexed { i, r ->
        val item = r["item"] as JsonObject; val na = ChatRegels.wijzigItem(item, r["veld"].tekst!!, r["waarde"].getal!!)
        gelijk("portie $i", r["na"], na); assertEquals(r["schatting"].tekst, ChatRegels.schatting(listOf(na, item)))
        val web = r["rij"]
        val app = try { ChatRegels.maaltijdRij("2026-12-16", Maaltijd.LUNCH, web["name"].tekst?.takeIf { it == "Mijn lunch" }.orEmpty(), listOf(na, item.met("name" to js("Extra"))), web["remember"].waar ?: true, "medium") } catch (f: AppFout) { js("fout ${f.tekst}") }
        gelijk("rij $i", web, app)
    }
}
