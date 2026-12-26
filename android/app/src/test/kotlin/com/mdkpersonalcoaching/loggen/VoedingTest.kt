package com.mdkpersonalcoaching.loggen

import java.io.File
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Assume.assumeTrue
import org.junit.Test

class VoedingTest {
    private fun product(naam: String, gram: Double, kcal: Double, eiwit: Double = 0.0, aliassen: String = "") =
        Voedingsmiddel.lees(leesJson("""{"name":"$naam","aliases":[$aliassen],"portie":{"grams":$gram,"unit":"g","display":"${Getal.kaal(gram)}g"},"macros":{"kcal":$kcal,"eiwit":$eiwit,"vet":1,"kh":2,"vezels":0.5}}"""), naam)!!

    @Test fun `een portie heeft kcal zonder decimalen, grammen op één decimaal, gewicht van 1 tot 2000`() {
        val kip = product("Kipfilet", 100.0, 110.0, 23.0)
        assertEquals(Macro(165.0, 34.5, 1.5, 3.0, 0.8), VoedingReken.portie(kip.per100, 150))
        assertEquals(1, VoedingReken.portieGram(0.4)); assertEquals(2000, VoedingReken.portieGram(2500.0)); assertEquals(1, VoedingReken.portieGram(-5.0)); assertEquals(13, VoedingReken.portieGram(12.5))
        // De standaardportie houdt de waarden van de lijst; een andere portie is aangepast.
        val item = kip.item(100); assertEquals("""{"name":"Kipfilet","grams":100,"kcal":110,"eiwit":23,"vet":1,"kh":2,"vezels":0.5,"source":"mdk","confidence":"high","edited":false,"sourceId":null}""", item.toString())
        assertEquals(true, kip.item(150)["edited"].waar)
    }

    @Test fun `de dag met som, stand tegenover de doelen en per maaltijd`() {
        val rijen = leesJson("""[{"data":{"maaltijd":"ontbijt","items":[{"kcal":350,"eiwit":"20,5","kh":40,"vet":10,"vezels":6}]}},
            {"data":{"maaltijd":"brunch","items":[{"kcal":"1900","eiwit":150,"kh":10,"vet":75,"vezels":30},{"kcal":"x"}]}}]""").lijst
        val doelen = VoedingReken.doelen(leesJson("""{"target_kcal":2200,"target_eiwit_g":160,"target_vet_g":0,"target_vezels_g":30}"""))
        assertEquals(VoedingDoelen(2200.0, 160.0, null, null, 30.0), doelen)
        val s = VoedingReken.stand(VoedingReken.somVanRijen(rijen), doelen)
        assertEquals(KcalStand(2250.0, 2200.0, -50.0, 1.0, "over"), s.kcal)
        assertEquals(MacroStand(170.5, 160.0, 100.0, "over"), s.eiwit)
        assertEquals(MacroStand(36.0, 30.0, 100.0, "groen"), s.vezels)
        assertEquals(MacroStand(50.0, null, 0.0, "neutraal"), s.kh)
        // Een onbekende maaltijd telt als snack.
        assertEquals(2 to Macro(1900.0, 150.0, 75.0, 10.0, 30.0), VoedingReken.perMaaltijd(rijen)[Maaltijd.SNACK])
    }

    @Test fun `wat wacht telt mee, tot de server het aanvraag-id kent`() {
        val dag = VoedingDag.lees(leesJson("""{"datum":"2026-12-16","doelen":{"kcal":2000},"stand":{"kcal":{"gegeten":500,"doel":2000,"rest":1500,"deel":0.25,"toon":"accent"}},"rijen":[{"id":1,"request_id":"a","data":{"items":[{"kcal":500}]}}]}"""))!!
        val rij = leesJson("""{"user_id":"u1","log_date":"2026-12-16","request_id":"b","data":{"maaltijd":"lunch","items":[{"name":"Skyr","kcal":120}]}}""") as JsonObject
        val wacht = listOf(WachtItem("nutrition_logs|b", "nutrition_logs", rij, 0, "v"), WachtItem("nutrition_logs|a", "nutrition_logs", JsonObject(rij + ("request_id" to JsonPrimitive("a"))), 0, "w"))
        val met = dag.met(wachtendeVoeding(wacht, "2026-12-16", dag.rijen))
        assertEquals(620.0, met.stand.kcal.gegeten, 0.0); assertEquals(1380.0, met.stand.kcal.rest!!, 0.0)
        assertEquals(true, met.rijen.last()["wacht"].waar)
        assertTrue(wachtendeVoeding(wacht, "2026-12-15", dag.rijen).isEmpty())
    }

    @Test fun `bij zoeken wint een heel woord vooraan wint, meervoud als laatste redmiddel, accenten tellen niet`() {
        val l = listOf(product("Kippenbouillon", 100.0, 5.0), product("Kipfilet", 100.0, 110.0), product("Gebakken kip", 100.0, 190.0), product("Krielaardappel gekookt", 100.0, 80.0), product("Crème fraîche", 100.0, 300.0), product("Witte rijst, gekookt", 100.0, 130.0, aliassen = "\"rijst nat\""))
        assertEquals(listOf("Kipfilet", "Kippenbouillon", "Gebakken kip"), VoedingZoek.zoek(l, "kip").map { it.naam })
        assertEquals(listOf("Krielaardappel gekookt"), VoedingZoek.zoek(l, "krielaardappelen").map { it.naam })
        assertEquals(listOf("Crème fraîche"), VoedingZoek.zoek(l, "CREME fraiche").map { it.naam })
        assertEquals("Witte rijst, gekookt", VoedingZoek.zoek(l, "rijst nat").first().naam)
        assertTrue(VoedingZoek.zoek(l, "   ").isEmpty())
    }

    private fun fout(werk: () -> Unit): String { try { werk() } catch (f: AppFout) { return f.tekst }; fail("hier hoort een fout"); return "" }

    @Test fun `Mijn maaltijden in de vorm van de databank, porties en totalen`() {
        val m = BewaardeMaaltijd.lees(leesJson("""{"id":5,"data":{"name":" ","items":[{"name":"Havermout","grams":60,"kcal":230,"eiwit":8,"vet":4,"kh":38,"vezels":6},{"name":"Bowl (Medium)","grams":null,"kcal":400,"eiwit":30,"vet":null,"kh":40,"vezels":0}]}}"""))!!
        assertEquals("Havermout", m.naam)
        // Sinds 1.1: komma's, "koolhydraten" voluit, en een waarde die niet bekend is telt als 0.
        assertEquals("38\u00A0g\u00A0eiwit, 78\u00A0g\u00A0koolhydraten, 4\u00A0g\u00A0vet, 6\u00A0g\u00A0vezels", VoedingTekst.macros(m.totalen(1.0)))
        val dag = m.itemsVoorDag(1.5)
        assertEquals(90.0, dag[0]["grams"].getal!!, 0.0); assertEquals("Bowl (Medium) × 1,5", dag[1]["name"].tekst); assertNull(dag[1]["grams"]); assertEquals("saved", dag[1]["source"].tekst); assertEquals(true, dag[0]["edited"].waar)
        assertEquals(Macro(945.0, 57.0, 6.0, 117.0, 9.0), m.totalen(1.5))
        assertEquals("Deze maaltijd bevat geen geldige ingrediënten.", fout { BewaardeMaaltijd.normaal("x", emptyList()) })
        assertEquals("Controleer de portie en voedingswaarden.", fout { BewaardeMaaltijd.normaal("x", listOf(leesJson("""{"name":"a","kcal":"12"}""")!!)) })
        assertTrue(BewaardeMaaltijd.geldigePorties(0.25)); assertTrue(!BewaardeMaaltijd.geldigePorties(0.0)); assertTrue(!BewaardeMaaltijd.geldigePorties(21.0))
        assertTrue(m.past("HAVER")); assertTrue(!m.past("kip"))
    }

    @Test fun `de tekst van de web-app`() {
        val nu = java.time.LocalDate.parse(Opmaak.vandaag())
        assertEquals(listOf("Vandaag", "Gisteren", "Morgen"), listOf(0L, -1L, 1L).map { VoedingTekst.dagLabel(nu.plusDays(it).toString()) })
        assertEquals("3 maart 2024", VoedingTekst.dagLabel("2024-03-03"))
        assertEquals("1.850", VoedingTekst.heel(1849.6)); assertEquals("12,5", VoedingTekst.komma(12.46)); assertEquals("1.850 kcal", VoedingTekst.kcal(1849.6))
    }

    /**
     * Met MDK_VOEDING (de uitkomst van android/scripts/voeding-vergelijk.mjs, met de echte modules food-search.js en
     * voeding-rekenen.js): zoeken, porties en dagen geven hetzelfde als de web-app.
     */
    @Test fun `zoeken en rekenen geven hetzelfde als de web-app`() {
        val pad = System.getenv("MDK_VOEDING"); assumeTrue(pad != null)
        val ruw = leesJson(File("../../data/voedingsmiddelen.json").readText())["items"].lijst
        val lijst = ruw.mapIndexedNotNull { i, j -> Voedingsmiddel.lees(j, "mdk-$i") }
        val web = leesJson(File(pad!!).readText())
        val anders = mutableListOf<String>()
        (web["zoek"] as JsonObject).forEach { (vraag, namen) ->
            val hier = VoedingZoek.zoek(lijst, vraag, 12).map { it.naam }; val daar = namen.lijst.map { it.tekst }
            if (hier != daar) anders += "zoek '$vraag': $hier / $daar"
        }
        fun gelijk(a: Double?, b: JsonElement?) = if (a == null) b == null || b is JsonNull else b.getal?.let { Math.abs(it - a) < 1e-9 } == true
        web["porties"].lijst.forEach { p ->
            val item = ruw[p["index"].getal!!.toInt()]
            val gram = VoedingReken.portieGram(VoedingReken.getal(p["gram"]))
            val m = VoedingReken.portie(VoedingReken.per100(item), gram); val u = p["uit"]
            if (!(gram.toDouble() == u["grams"].getal && gelijk(m.kcal, u["kcal"]) && gelijk(m.eiwit, u["eiwit"]) && gelijk(m.vet, u["vet"]) && gelijk(m.kh, u["kh"]) && gelijk(m.vezels, u["vezels"])))
                anders += "portie ${item["name"].tekst} ${p["gram"]}: $gram $m / $u"
        }
        web["dagen"].lijst.forEachIndexed { i, d ->
            val rijen = d["rijen"].lijst; val u = d["uit"]
            val som = VoedingReken.somVanRijen(rijen); val doelen = VoedingReken.doelen(d["doelenData"]); val s = VoedingReken.stand(som, doelen); val t = VoedingReken.afgerond(som)
            val goed = gelijk(t.kcal, u["totaal"]["kcal"]) && gelijk(t.eiwit, u["totaal"]["eiwit"]) && gelijk(t.kh, u["totaal"]["kh"]) && gelijk(t.vet, u["totaal"]["vet"]) && gelijk(t.vezels, u["totaal"]["vezels"]) &&
                gelijk(doelen.kcal, u["doelen"]["kcal"]) && gelijk(doelen.eiwit, u["doelen"]["eiwit"]) && gelijk(doelen.kh, u["doelen"]["kh"]) && gelijk(doelen.vet, u["doelen"]["vet"]) && gelijk(doelen.vezels, u["doelen"]["vezels"]) &&
                gelijk(s.kcal.gegeten, u["stand"]["kcal"]["gegeten"]) && gelijk(s.kcal.doel, u["stand"]["kcal"]["doel"]) && gelijk(s.kcal.rest, u["stand"]["kcal"]["rest"]) && gelijk(s.kcal.deel, u["stand"]["kcal"]["deel"]) && s.kcal.toon == u["stand"]["kcal"]["toon"].tekst &&
                listOf("eiwit" to s.eiwit, "kh" to s.kh, "vet" to s.vet, "vezels" to s.vezels).all { (k, m) -> val w = u["stand"][k]; gelijk(m.gegeten, w["gegeten"]) && gelijk(m.doel, w["doel"]) && gelijk(m.procent, w["procent"]) && m.toon == w["toon"].tekst } &&
                VoedingReken.perMaaltijd(rijen).entries.zip(u["maaltijden"].lijst).all { (e, w) -> e.key.sleutel == w["maaltijd"].tekst && e.value.first.toDouble() == w["aantal"].getal && gelijk(e.value.second.kcal, w["totaal"]["kcal"]) && gelijk(e.value.second.eiwit, w["totaal"]["eiwit"]) }
            if (!goed) anders += "dag $i: $t $doelen $s / $u"
        }
        println("vergeleken: ${(web["zoek"] as JsonObject).size} zoekvragen, ${web["porties"].lijst.size} porties, ${web["dagen"].lijst.size} dagen; anders: ${anders.size}")
        assertEquals("", anders.joinToString("\n"))
    }
}
