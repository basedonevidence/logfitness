package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * De staven van je voeding, de lange lijnen van "Van begin tot nu" en de schaal ernaast. De verwachte waarden zijn met de
 * hand uitgerekend; onderaan ligt daar de uitkomst van de echte rekenregels van de iPhone-app naast.
 */
class ProgressieRekenenTest {
    private val v = "2026-12-23" // een woensdag
    private fun eten(datum: String, vararg kcal: Int) = leesJson("""{"log_date":"$datum","data":{"items":[${kcal.joinToString(",") { """{"kcal":$it,"eiwit":${it / 10.0},"kh":${it / 8.0},"vet":${it / 30.0},"vezels":${it / 100.0}}""" }}]}}""")!!
    private fun training(datum: String, kg: Int, reps: Int = 10) = leesJson("""{"log_date":"$datum","data":{"sets":[{"weight_kg":$kg,"reps":$reps}]}}""")!!
    private fun terug(n: Int) = Progressie.terug(v, n)

    @Test fun `Mijn maand telt per training afgerond, zoals de pagina Training`() {
        // 3 keer 12,8 kg is 38,4: vijf trainingen zijn samen 190 kg, niet 192. Een cardio-set telt als set, zonder kilo's.
        val rijen = (0..4).map { leesJson("""{"log_date":"${terug(it)}","data":{"sets":[{"exercise_name":"Curl","weight_kg":12.8,"reps":3},{"exercise_name":"Lopen","duration_min":20,"weight_kg":10,"reps":1}]}}""")!! }
        assertEquals(listOf("5" to "trainingen", "10" to "sets", "190" to "kg getild"), DeelKaart.maak(DeelSoort.MAAND, rijen, v, emptyMap(), null)!!.cijfers)
    }

    @Test fun `een staaf is een dag, een week of een maand, naar hoe ver je terugkijkt`() {
        assertEquals(listOf(PStap.DAG, PStap.DAG, PStap.WEEK, PStap.WEEK, PStap.MAAND, PStap.MAAND), listOf(1, 31, 32, 183, 184, 420).map(Progressie::voedingStap))
    }

    @Test fun `alles begint bij je eerste gelogde dag`() {
        val rijen = listOf(eten(v, 500), eten(terug(9), 400), eten(terug(400)), eten("2026-13-40", 900), eten(terug(-3), 900))
        assertEquals(10, Progressie.voedingDagen(rijen, v)); assertEquals(1, Progressie.voedingDagen(listOf(eten(v, 500)), v)); assertEquals(0, Progressie.voedingDagen(listOf(eten(v)), v))
    }

    @Test fun `het gemiddelde telt enkel gelogde dagen, en vandaag pas als er niets anders is`() {
        val rijen = listOf(eten(v, 300), eten(terug(1), 1000, 500), eten(terug(1), 500), eten(terug(3), 1801), eten(terug(4)), eten(terug(40), 9000))
        // (2.000 + 1.801) / 2 = 1.900,5, en een halve gaat naar boven. Eiwit: (200 + 180,1) / 2 = 190,05.
        assertEquals(PMacros(1901.0, 190.0, 238.0, 63.0, 19.0), Progressie.voedingGemiddeld(rijen, v, 30))
        assertEquals(300.0, Progressie.voedingGemiddeld(listOf(eten(v, 300)), v, 30)!!.kcal, 0.0); assertNull(Progressie.voedingGemiddeld(listOf(eten(v)), v, 30))
    }

    @Test fun `per dag staat elke dag er, ook een lege`() {
        val staven = Progressie.voedingStaven(listOf(eten(v, 300), eten(terug(2), 1000, 801)), v, 4)
        assertEquals(listOf(terug(3), terug(2), terug(1), v), staven.map { it.start }); assertEquals(listOf(0.0, 1801.0, 0.0, 300.0), staven.map { it.macros.kcal })
        assertEquals(listOf(false, true, false, true), staven.map { it.gelogd }); assertEquals(listOf(false, false, false, true), staven.map { it.nu })
    }

    @Test fun `per week is een staaf het gemiddelde van de gelogde dagen, zonder vandaag`() {
        val rijen = listOf(eten(v, 100), eten("2026-12-22", 2000), eten("2026-12-21", 1500), eten("2026-12-09", 1801), eten("2026-12-07", 1800))
        val staven = Progressie.voedingStaven(rijen, v, 90)
        // De lege week van 14 december blijft staan; de lege weken voor de eerste gelogde vallen weg.
        assertEquals(listOf("2026-12-07", "2026-12-14", "2026-12-21"), staven.map { it.start }); assertEquals(listOf(1801.0, 0.0, 1750.0), staven.map { it.macros.kcal })
        assertEquals(listOf(true, false, true), staven.map { it.gelogd }); assertEquals(listOf(false, false, true), staven.map { it.nu })
        // Is er enkel vandaag, dan telt vandaag wel.
        assertEquals(listOf(PVoedingStaaf("2026-12-21", PMacros(100.0, 10.0, 13.0, 3.0, 1.0), gelogd = true, nu = true)), Progressie.voedingStaven(listOf(eten(v, 100)), v, 90))
    }

    @Test fun `logde je deze week of maand enkel vandaag, dan is de staaf leeg maar niet zonder iets`() {
        val maandag = "2026-12-21"; val eerste = "2026-12-01"
        val week = Progressie.voedingStaven(listOf(eten(maandag, 300), eten("2026-12-15", 1000)), maandag, 90); val maand = Progressie.voedingStaven(listOf(eten(eerste, 300), eten("2026-11-15", 1000)), eerste, 200)
        val vorige = PMacros(1000.0, 100.0, 125.0, 33.0, 10.0)
        assertEquals(listOf(PVoedingStaaf("2026-12-14", vorige, gelogd = true, nu = false), PVoedingStaaf(maandag, PMacros(), gelogd = false, nu = true, nogNiet = true)), week)
        assertEquals(listOf(PVoedingStaaf("2026-11-01", vorige, gelogd = true, nu = false), PVoedingStaaf(eerste, PMacros(), gelogd = false, nu = true, nogNiet = true)), maand)
        fun nogNiet(vandaag: String, dagen: Int, vararg gelogd: String) = Progressie.voedingStaven(gelogd.map { eten(it, 500) }, vandaag, dagen).map { it.nogNiet }
        // Een andere dag van deze week telt wel, en dan staat er een staaf. Zonder vandaag is een lege week gewoon leeg.
        assertEquals(listOf(false, false), nogNiet("2026-12-22", 90, "2026-12-22", maandag, "2026-12-15")); assertEquals(listOf(false, false), nogNiet(maandag, 90, "2026-12-15"))
        // Een lege week van vroeger is ook gewoon leeg, enkel deze week wacht op vandaag.
        assertEquals(listOf(false, false, true), nogNiet(maandag, 90, maandag, "2026-12-08"))
        // Is vandaag de enige dag van heel de periode, dan telt vandaag wel. En per dag staat vandaag er gewoon.
        assertEquals(listOf(false), nogNiet(maandag, 90, maandag)); assertEquals(listOf(false), nogNiet(eerste, 200, eerste)); assertTrue(nogNiet(maandag, 30, maandag, "2026-12-15").none { it })
    }

    @Test fun `boven een half jaar is een staaf een maand`() {
        val staven = Progressie.voedingStaven(listOf(eten("2026-12-01", 1000), eten("2026-12-02", 2000), eten("2026-10-31", 1700), eten("2026-05-20", 1600)), v, 218)
        assertEquals(listOf("2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"), staven.map { it.start })
        assertEquals(listOf(1600.0, 0.0, 0.0, 0.0, 0.0, 1700.0, 0.0, 1500.0), staven.map { it.macros.kcal }); assertEquals("2026-12-01", staven.single { it.nu }.start)
        assertTrue(Progressie.voedingStaven(emptyList(), v, 200).isEmpty())
    }

    @Test fun `de schaal heeft ronde getallen en hoogstens vijf vakken`() {
        fun s(laag: Double, hoog: Double, nul: Boolean) = Progressie.schaal(laag, hoog, nul).map { it.toFloat() }
        assertEquals(listOf(0f, 500f, 1000f, 1500f, 2000f, 2500f), s(0.0, 2500.0, true)); assertEquals(listOf(78f, 80f, 82f, 84f, 86f), s(78.2, 85.2, false))
        assertEquals(listOf(0f, 50f, 100f, 150f, 200f, 250f), s(0.0, 217.0, true)); assertEquals(listOf(0f, 25f, 50f, 75f, 100f, 125f), s(0.0, 101.0, true))
        // Een halve als hulplijn (2,5 of 7,5) leest niet, dus springt de stap van 2 naar 5.
        assertEquals(listOf(0f, 5f, 10f, 15f), s(0.0, 12.0, true)); assertEquals(listOf(0f, 1f, 2f, 3f, 4f, 5f), s(0.0, 4.6, true))
        assertEquals(listOf(0f, 0.2f, 0.4f, 0.6f, 0.8f, 1f), s(0.0, 1.0, true))
    }

    @Test fun `schommelt je gewicht minder dan 2 kg, dan vult dat niet de hele hoogte`() {
        fun s(laag: Double, hoog: Double, nul: Boolean = false) = Progressie.schaal(laag, hoog, nul).map { it.toFloat() }
        // Rond het midden (81,2) komt er een kilo bij aan elke kant: van 80,2 tot 82,2.
        assertEquals(listOf(80f, 80.5f, 81f, 81.5f, 82f, 82.5f), s(81.0, 81.4)); assertEquals(listOf(70.5f, 71f, 71.5f, 72f, 72.5f, 73f), s(71.4, 71.9))
        // Elke week hetzelfde gewicht: de lijn ligt in het midden.
        assertEquals(listOf(79f, 79.5f, 80f, 80.5f, 81f), s(80.0, 80.0))
        // Vanaf 2 kg verandert er niets.
        assertEquals(listOf(80f, 80.5f, 81f, 81.5f, 82f), s(80.0, 82.0)); assertEquals(listOf(80f, 81f, 82f, 83f), s(80.3, 82.7)); assertEquals(listOf(78f, 80f, 82f, 84f, 86f), s(78.2, 85.2))
        // Een schaal vanaf nul blijft zoals ze was.
        assertEquals(listOf(0f, 0.1f, 0.2f, 0.3f, 0.4f), s(0.3, 0.4, nul = true))
    }

    @Test fun `een lange lijn krijgt een punt per week, met vandaag als laatste`() {
        assertEquals(listOf(v), Progressie.langeDagen(v, v)); assertEquals(listOf(v), Progressie.langeDagen("2026-12-17", v))
        assertEquals(listOf("2026-12-02", "2026-12-09", "2026-12-16", v), Progressie.langeDagen("2026-12-02", v)); assertEquals(3, Progressie.langeDagen("2026-12-03", v).size)
        assertTrue(Progressie.langeDagen("2027-01-02", v).isEmpty())
    }

    @Test fun `je gewicht is per week het gemiddelde van die week, en een week zonder weging breekt niets`() {
        val reeks = listOf(Punt("2026-11-25", 80.0), Punt("2026-12-03", 79.0), Punt("2026-12-09", 78.5), Punt("2026-12-22", 77.0))
        assertEquals(listOf(PLang("2026-11-25", 80.0), PLang("2026-12-02", null), PLang("2026-12-09", 78.75), PLang("2026-12-16", null), PLang(v, 77.0)), Progressie.langGewicht(reeks, v))
        // Met twee punten is er nog geen lijn.
        assertTrue(Progressie.langGewicht(reeks.takeLast(2), v).isEmpty()); assertTrue(Progressie.langGewicht(emptyList(), v).isEmpty())
    }

    @Test fun `je trainingen en je volume zijn het gemiddelde per week over de vier weken ervoor`() {
        // Zes weken lang elke maandag, met in de laatste week ook dinsdag. De eerste is op 16 november.
        val rijen = listOf("2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21").mapIndexed { i, d -> training(d, 10 * (i + 1)) } + training("2026-12-22", 100)
        val lang = Progressie.langTraining(rijen, v)
        // De lijn begint pas als je twee weken bezig bent: na een week zegt een gemiddelde per week nog niets.
        assertEquals(listOf("2026-12-02", "2026-12-09", "2026-12-16", v), lang.aantal.map { it.datum })
        // 2 december: 17 dagen bezig, dus 3 trainingen in 17/7 week. Vanaf 28 dagen telt een vast venster van vier weken.
        assertEquals(listOf(1.2, 1.2, 1.0, 1.3), lang.aantal.map { it.waarde })
        // Op 23 december: (300 + 400 + 500 + 600 + 1.000) / 4 weken, want het venster loopt van 26 november tot vandaag.
        assertEquals(listOf(247.0, 292.0, 350.0, 700.0), lang.volume.map { it.waarde })
    }

    @Test fun `zonder kilo's is er geen volumelijn, en na een week is er nog geen lijn`() {
        val rijen = listOf("2026-11-17", "2026-11-24", "2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22").map { training(it, 0) }
        val lang = Progressie.langTraining(rijen, v); assertTrue(lang.volume.isEmpty()); assertEquals(4, lang.aantal.size)
        assertTrue(Progressie.langTraining(listOf(training(v, 50)), v).aantal.isEmpty()); assertTrue(Progressie.langTraining(emptyList(), v).volume.isEmpty())
    }

    /** android/vergelijking/progressie-regels/main.swift draait het echte Swift-bestand; hier moet hetzelfde uitkomen. */
    @Test fun `alles rekent hetzelfde als de iPhone-app`() {
        val bron = leesJson(javaClass.getResource("/progressie-regels.json")!!.readText()); var geteld = 0
        fun n(w: Double?) = w?.let(Getal::kaal) ?: "-"
        fun m(p: PMacros) = listOf(p.kcal, p.eiwit, p.kh, p.vet, p.vezels).joinToString("/") { n(it) }
        fun lijn(p: List<PLang>) = p.joinToString(" ") { "${it.datum}=${n(it.waarde)}" }
        fun rij(datum: JsonElement, veld: String, waarden: List<JsonElement>) = buildJsonObject { put("log_date", datum); put("data", buildJsonObject { put(veld, buildJsonArray { waarden.forEach(::add) }) }) }
        bron["gevallen"].lijst.forEachIndexed { nr, g ->
            val vandaag = g["vandaag"].tekst!!
            val voeding = g["voeding"].lijst.map { r -> rij(r.lijst[0], "items", r.lijst[1].lijst.map { i -> buildJsonObject { listOf("kcal", "eiwit", "kh", "vet", "vezels").forEachIndexed { k, naam -> put(naam, i.lijst[k]) } } }) }
            val training = g["training"].lijst.map { r -> rij(r.lijst[0], "sets", r.lijst[1].lijst.map { s -> buildJsonObject { put("weight_kg", s.lijst[0]); put("reps", s.lijst[1]) } }) }
            val gewicht = g["gewicht"].lijst.map { Punt(it.lijst[0].tekst!!, (it.lijst[1] as JsonPrimitive).getal!!) }.sortedBy { it.datum }
            val alles = Progressie.voedingDagen(voeding, vandaag); val lang = Progressie.langTraining(training, vandaag); val uit = mutableListOf("dagen $alles")
            for (d in listOf(30, 90, maxOf(1, alles))) {
                uit += "gemiddeld $d ${Progressie.voedingGemiddeld(voeding, vandaag, d)?.let(::m) ?: "-"}"
                uit += "staven $d ${Progressie.voedingStap(d)} " + Progressie.voedingStaven(voeding, vandaag, d).joinToString(" ") { "${it.start}:${m(it.macros)}:${it.gelogd}:${it.nu}:${it.nogNiet}" }
            }
            uit += listOf("gewicht " + lijn(Progressie.langGewicht(gewicht, vandaag)), "volume " + lijn(lang.volume), "aantal " + lijn(lang.aantal))
            g["uit"].lijst.map { it.tekst }.zip(uit).forEach { (hoort, is_) -> assertEquals("geval $nr", hoort, is_) }; assertEquals(g["uit"].lijst.size, uit.size); geteld += uit.size
        }
        bron["schalen"].lijst.forEach { s ->
            val (laag, hoog, nul, hoort) = s.lijst
            assertEquals("schaal van ${laag.getal} tot ${hoog.getal}", hoort.lijst.map { it.getal }, Progressie.schaal(laag.getal!!, hoog.getal!!, nul.waar == true)); geteld++
        }
        println("$geteld uitkomsten gelijk aan de iPhone-app")
    }
}
