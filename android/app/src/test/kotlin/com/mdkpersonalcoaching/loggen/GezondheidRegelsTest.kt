// Het rekenen met wat Health Connect geeft: alles met verzonnen metingen, zonder Android.
package com.mdkpersonalcoaching.loggen

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GezondheidRegelsTest {
    private val vandaag = LocalDate.parse("2026-12-22")
    /** Een moment in Brusselse tijd: "2026-12-22T07:00". */
    private fun om(tekst: String): Instant = LocalDateTime.parse(tekst).atZone(GezondheidRegels.ZONE).toInstant()
    private fun nacht(van: String, tot: String, vararg wakker: Pair<String, String>) = Slaap(om(van), om(tot), wakker.map { om(it.first) to om(it.second) })
    private fun dag(datum: String, ruw: GezondheidRuw, nu: LocalDate = vandaag) = GezondheidRegels.dagen(ruw, nu).firstOrNull { it.datum == datum }?.waarden.orEmpty()
    private fun slaap(dag: String, vararg nachten: Slaap) = GezondheidRegels.slaapMinuten(nachten.toList(), LocalDate.parse(dag))

    @Test fun `een dag is een kalenderdag in Brussel`() {
        // 23.30 uur in Londen is in Brussel al de volgende dag.
        val ruw = GezondheidRuw(gewicht = listOf(Meting(Instant.parse("2026-12-21T23:30:00Z"), 81.3)))
        assertEquals(mapOf(GezondheidSoort.GEWICHT to 81.3), dag("2026-12-22", ruw)); assertTrue(dag("2026-12-21", ruw).isEmpty())
        assertEquals(Instant.parse("2026-12-21T23:00:00Z"), GezondheidRegels.begin(vandaag))
        assertEquals(Instant.parse("2026-07-21T22:00:00Z"), GezondheidRegels.begin(LocalDate.parse("2026-07-22")))
    }

    @Test fun `van het gewicht telt de laatste weging van de dag, op een decimaal`() {
        val ruw = GezondheidRuw(gewicht = listOf(Meting(om("2026-12-22T19:00"), 81.96), Meting(om("2026-12-22T07:00"), 80.9), Meting(om("2026-12-21T07:10"), 81.24)))
        assertEquals(82.0, dag("2026-12-22", ruw)[GezondheidSoort.GEWICHT]!!, 0.0); assertEquals(81.2, dag("2026-12-21", ruw)[GezondheidSoort.GEWICHT]!!, 0.0)
    }

    @Test fun `rusthartslag en hartslagvariatie zijn het gemiddelde van de dag`() {
        val ruw = GezondheidRuw(
            rusthartslag = listOf(Meting(om("2026-12-22T03:00"), 52.0), Meting(om("2026-12-22T14:00"), 55.0)),
            hrv = listOf(Meting(om("2026-12-22T02:00"), 60.0), Meting(om("2026-12-22T03:00"), 61.0), Meting(om("2026-12-22T04:00"), 65.0)),
        )
        assertEquals(mapOf(GezondheidSoort.RUSTHARTSLAG to 54.0, GezondheidSoort.HRV to 62.0), dag("2026-12-22", ruw))
    }

    @Test fun `stappen komen zoals Health Connect ze samentelt, een dag zonder stappen blijft leeg`() {
        val ruw = GezondheidRuw(stappen = mapOf(vandaag to 8123L, vandaag.minusDays(1) to 0L, vandaag.minusDays(2) to 200_001L))
        assertEquals(listOf(GezondheidDag("2026-12-22", mapOf(GezondheidSoort.STAPPEN to 8123.0))), GezondheidRegels.dagen(ruw, vandaag))
    }

    @Test fun `een nacht hoort bij de dag waarop je wakker wordt, zonder de wakkere stukken`() {
        val nacht = nacht("2026-12-21T23:10", "2026-12-22T07:12", "2026-12-22T03:00" to "2026-12-22T03:20", "2026-12-22T06:58" to "2026-12-22T07:12")
        assertEquals(8 * 60 + 2 - 20 - 14, slaap("2026-12-22", nacht)); assertEquals(0, slaap("2026-12-21", nacht)); assertEquals(0, slaap("2026-12-23", nacht))
        // Een app die enkel begin en einde schrijft: de hele nacht telt.
        assertEquals(8 * 60, slaap("2026-12-22", nacht("2026-12-21T23:00", "2026-12-22T07:00")))
        // Wie na middernacht gaat slapen, en een dutje in de namiddag.
        assertEquals(6 * 60 + 45, slaap("2026-12-22", nacht("2026-12-22T00:30", "2026-12-22T06:30"), nacht("2026-12-22T14:00", "2026-12-22T14:45")))
    }

    @Test fun `twee apps die dezelfde nacht schrijven, tellen niet dubbel`() {
        val horloge = nacht("2026-12-21T23:00", "2026-12-22T07:00", "2026-12-22T03:00" to "2026-12-22T03:30")
        val ring = nacht("2026-12-21T23:20", "2026-12-22T07:10", "2026-12-22T03:05" to "2026-12-22T03:25")
        // Van 23.00 tot 07.10 uur; enkel van 03.05 tot 03.25 zeggen ze allebei "wakker".
        assertEquals(8 * 60 + 10 - 20, slaap("2026-12-22", horloge, ring)); assertEquals(8 * 60 + 10 - 20, slaap("2026-12-22", ring, horloge))
        assertEquals(8 * 60 - 30, slaap("2026-12-22", horloge, horloge))
    }

    @Test fun `de grens tussen twee slaapdagen ligt om 18 uur`() {
        val vroeg = nacht("2026-12-21T17:30", "2026-12-22T02:00")
        assertEquals(30, slaap("2026-12-21", vroeg)); assertEquals(8 * 60, slaap("2026-12-22", vroeg))
        val overdag = nacht("2026-12-22T08:00", "2026-12-22T16:00") // na een nachtdienst
        assertEquals(8 * 60, slaap("2026-12-22", overdag))
    }

    @Test fun `in de nacht dat de klok verspringt, telt de echte duur`() {
        assertEquals(9 * 60, slaap("2026-10-25", nacht("2026-10-24T23:00", "2026-10-25T07:00")))
        assertEquals(7 * 60, slaap("2026-03-29", nacht("2026-03-28T23:00", "2026-03-29T07:00")))
        assertEquals(listOf(25L, 23L), listOf("2026-10-25", "2026-03-29").map { d -> LocalDate.parse(d).let { (GezondheidRegels.begin(it.plusDays(1)).epochSecond - GezondheidRegels.begin(it).epochSecond) / 3600 } })
    }

    @Test fun `een waarde die de server zou weigeren, gaat niet mee`() {
        val ruw = GezondheidRuw(gewicht = listOf(Meting(om("2026-12-22T07:00"), 12.0), Meting(om("2026-12-21T07:00"), 401.0)), rusthartslag = listOf(Meting(om("2026-12-22T07:00"), 300.0)), hrv = listOf(Meting(om("2026-12-22T07:00"), 401.0)))
        assertTrue(GezondheidRegels.dagen(ruw, vandaag).isEmpty())
    }

    @Test fun `hoogstens vandaag en de dertig dagen ervoor`() {
        val dagen = GezondheidRegels.venster(vandaag)
        assertEquals(31, dagen.size); assertEquals("2026-11-22", dagen.first().toString()); assertEquals("2026-12-22", dagen.last().toString())
        val ruw = GezondheidRuw(stappen = (0L..40L).associate { vandaag.minusDays(it) to 5000 + it })
        assertEquals(31, GezondheidRegels.dagen(ruw, vandaag).size); assertEquals("2026-11-22", GezondheidRegels.dagen(ruw, vandaag).first().datum)
    }

    private val twee = listOf(
        GezondheidDag("2026-12-21", mapOf(GezondheidSoort.STAPPEN to 10480.0)),
        GezondheidDag("2026-12-22", mapOf(GezondheidSoort.STAPPEN to 8123.0, GezondheidSoort.SLAAP to 452.0, GezondheidSoort.GEWICHT to 76.4, GezondheidSoort.RUSTHARTSLAG to 54.0, GezondheidSoort.HRV to 61.0)),
    )

    @Test fun `het verzoek in de vorm die de server kent`() = assertEquals(
        """{"bron":"health-connect","dagen":[{"log_date":"2026-12-21","stappen":10480},{"log_date":"2026-12-22","stappen":8123,"slaap_min":452,"gewicht":76.4,"rhr":54,"hrv":61}]}""",
        GezondheidRegels.verzoek(twee).toString(),
    )

    @Test fun `enkel wat veranderde gaat opnieuw, en het toestel onthoudt geen metingen`() {
        val eerder = GezondheidRegels.merken(twee, "u1")
        assertEquals(6, eerder.size); assertTrue(GezondheidRegels.gewijzigd(twee, eerder, "u1").isEmpty())
        assertFalse(eerder.values.any { "8123" in it || "76" == it }); assertTrue(eerder.values.all { it.length == 12 })
        val later = listOf(twee[0], twee[1].copy(waarden = twee[1].waarden + (GezondheidSoort.STAPPEN to 9001.0)))
        assertEquals(listOf(GezondheidDag("2026-12-22", mapOf(GezondheidSoort.STAPPEN to 9001.0))), GezondheidRegels.gewijzigd(later, eerder, "u1"))
        // Een andere klant begint van nul.
        assertEquals(twee, GezondheidRegels.gewijzigd(twee, eerder, "u2"))
    }

    @Test fun `de laatste stand per soort, zoals ze op het scherm staat`() {
        val l = GezondheidRegels.laatste(listOf(twee[1].copy(datum = "2026-12-20"), twee[0]))
        assertEquals(GezondheidCijfer("10.480", "2026-12-21"), l[GezondheidSoort.STAPPEN]); assertEquals(GezondheidCijfer("7u32", "2026-12-20"), l[GezondheidSoort.SLAAP])
        assertEquals("76,4 kg", l[GezondheidSoort.GEWICHT]!!.waarde); assertEquals("54 slagen per minuut", l[GezondheidSoort.RUSTHARTSLAG]!!.waarde); assertEquals("61 ms", l[GezondheidSoort.HRV]!!.waarde)
    }

    @Test fun `het antwoord van de server als aantallen`() = assertEquals(
        GezondheidUitkomst(2, 1, 1),
        GezondheidRegels.uitkomst(leesJson("""{"bron":"health-connect","dagen":[{"log_date":"2026-12-22","bewaard":["stappen","slaap"],"overgeslagen":["gewicht"],"ongewijzigd":[]},{"log_date":"2026-12-21","bewaard":[],"overgeslagen":[],"ongewijzigd":["stappen"]}]}""")),
    )
}
