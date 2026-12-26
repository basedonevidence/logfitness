// De koppeling met Health Connect, met een nagebootste bron en een nagebootste server. Alleen verzonnen cijfers.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContract
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonElement
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Health Connect zoals de test het wil: `toelaten` is wat de klant in het venster van Android aantikt. */
class NepBron(@Volatile var mag: Set<GezondheidSoort> = emptySet(), @Volatile var ruw: GezondheidRuw = GezondheidRuw()) : GezondheidBron {
    @Volatile var staat = BronStand.KLAAR
    @Volatile var toelaten: Set<GezondheidSoort> = GezondheidSoort.entries.toSet()
    @Volatile var gevraagd = 0
    @Volatile var gelezen = 0
    @Volatile var stuk = false
    /** Zet een lezing stil, om er halverwege tussen te komen. */
    @Volatile var wacht: CompletableDeferred<Unit>? = null
    override fun stand() = staat
    override val rechten = GezondheidSoort.entries.map { "lees-${it.sleutel}" }.toSet()
    override val vraag = object : ActivityResultContract<Set<String>, Set<String>>() {
        override fun createIntent(context: Context, input: Set<String>) = Intent()
        override fun parseResult(resultCode: Int, intent: Intent?) = emptySet<String>()
        // Meteen een antwoord, zonder venster: zo doet Android het ook zodra iemand twee keer weigerde.
        override fun getSynchronousResult(context: Context, input: Set<String>): SynchronousResult<Set<String>> { gevraagd++; mag = mag + toelaten; return SynchronousResult(emptySet()) }
    }
    override suspend fun mag(): Set<GezondheidSoort> { if (stuk) throw AppFout("Health Connect gaf geen antwoord."); return mag }
    override suspend fun lees(vandaag: LocalDate, wat: Set<GezondheidSoort>): GezondheidRuw {
        gelezen++; wacht?.await()
        return GezondheidRuw(
            if (GezondheidSoort.STAPPEN in wat) ruw.stappen else emptyMap(), if (GezondheidSoort.GEWICHT in wat) ruw.gewicht else emptyList(),
            if (GezondheidSoort.RUSTHARTSLAG in wat) ruw.rusthartslag else emptyList(), if (GezondheidSoort.HRV in wat) ruw.hrv else emptyList(), if (GezondheidSoort.SLAAP in wat) ruw.slaap else emptyList(),
        )
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class GezondheidKoppelingTest {
    private val nep = Nep()
    private val geheugen = GeheugenInGeheugen()
    private val verzoeken = CopyOnWriteArrayList<JsonElement?>()
    private var nu = Instant.parse("2026-12-22T13:05:00Z").toEpochMilli()
    private val vandaag = LocalDate.parse("2026-12-22")
    private val alles = GezondheidSoort.entries.toSet()

    @Before fun begin() { Dispatchers.setMain(Dispatchers.Unconfined) }
    @After fun klaar() { nep.close(); Dispatchers.resetMain() }

    private fun server() = nep.bij("/api/v2/log/gezondheid") { v ->
        val body = leesJson(v.body!!.utf8()); verzoeken += body
        json("""{"ok":true,"data":{"bron":"health-connect","dagen":[${body["dagen"].lijst.joinToString(",") { d -> """{"log_date":${d["log_date"]},"bewaard":[${(d as Map<*, *>).keys.filter { it != "log_date" }.joinToString(",") { "\"$it\"" }}],"overgeslagen":[],"ongewijzigd":[]}""" }}]}}""")
    }

    private suspend fun kern(wie: String = "u1"): Kern {
        val http = Http(nep.basis()); val map = testMap()
        val tokens = Tokens("a", "r", Long.MAX_VALUE, wie, "sam@mdk.example.test").alsJson()
        return Kern(Sessie(http, OpslagInGeheugen(tokens), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie"))).also { it.sessie.start() }
    }

    private fun bron() = NepBron(alles, GezondheidRuw(stappen = mapOf(vandaag to 8123L, vandaag.minusDays(1) to 10480L), gewicht = listOf(Meting(Instant.parse("2026-12-22T06:00:00Z"), 81.3))))
    private suspend fun klaarMet(k: GezondheidKoppeling) = withTimeout(10_000) { delay(20); while (k.bezig) delay(5) }

    @Test fun `zonder instemming leest de app niets`() = runBlocking {
        server(); val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        k.geopend(); k.kijk(); k.haalOp(true); klaarMet(k)
        assertFalse(k.aan); assertEquals(0, b.gelezen); assertEquals(0, verzoeken.size)
    }

    @Test fun `na een ja leest de app en stuurt ze per dag wat er is`() = runBlocking {
        server(); val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        // Alles was in Health Connect al toegestaan: dan hoeft Android niets meer te vragen.
        assertFalse(k.stemIn()); klaarMet(k)
        assertTrue(k.aan); assertEquals(1, b.gelezen)
        assertEquals("""[{"bron":"health-connect","dagen":[{"log_date":"2026-12-21","stappen":10480},{"log_date":"2026-12-22","stappen":8123,"gewicht":81.3}]}]""", verzoeken.toString())
        assertEquals(GezondheidCijfer("81,3 kg", "2026-12-22"), k.cijfers[GezondheidSoort.GEWICHT]); assertEquals(GezondheidUitkomst(3), k.uitkomst); assertEquals(nu, k.laatst)
        // Wanneer en waarop de klant ja zei, blijft op het toestel; de metingen niet.
        assertEquals("2026-12-22T13:05:00Z", leesJson(geheugen.lees("gezondheid-akkoord-u1")!!)["op"].tekst)
        assertFalse(geheugen.alles.values.any { "8123" in it || "81.3" in it || "81,3" in it })
    }

    @Test fun `hoogstens om het kwartier, en dan enkel wat veranderde`() = runBlocking {
        server(); val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        k.stemIn(); klaarMet(k)
        nu += 14 * 60_000; k.geopend(); klaarMet(k); assertEquals(1, b.gelezen)
        nu += 60_000; k.geopend(); klaarMet(k); assertEquals(2, b.gelezen)
        // Er was niets nieuws: geen verzoek.
        assertEquals(1, verzoeken.size); assertEquals(GezondheidUitkomst(), k.uitkomst); assertEquals(nu, k.laatst)
        b.ruw = GezondheidRuw(stappen = mapOf(vandaag to 9001L, vandaag.minusDays(1) to 10480L), gewicht = b.ruw.gewicht)
        // De knop wacht het kwartier niet af.
        k.nuOphalen(); klaarMet(k)
        assertEquals("""[{"log_date":"2026-12-22","stappen":9001}]""", verzoeken[1]["dagen"].toString())
        // Ook na het herstarten van de app geldt het kwartier, en blijft bekend wat er al verstuurd is.
        val later = GezondheidKoppeling(kern(), b) { nu }
        later.geopend(); klaarMet(later); assertTrue(later.aan); assertEquals(3, b.gelezen)
        nu += GezondheidKoppeling.PAUZE; later.geopend(); klaarMet(later); assertEquals(4, b.gelezen); assertEquals(2, verzoeken.size)
    }

    @Test fun `lukt het versturen niet, dan staat er waarom en gaat het de volgende keer opnieuw mee`() = runBlocking {
        nep.bij("/api/v2/log/gezondheid") { json("""{"ok":false,"error":{"code":"WRITE_UNCONFIRMED","message":"De gegevens van je toestel zijn niet bewaard. Probeer opnieuw."}}""", 409) }
        val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        k.stemIn(); klaarMet(k)
        assertEquals("De gegevens van je toestel zijn niet bewaard. Probeer opnieuw.", k.fout); assertNull(k.laatst); assertTrue(k.aan)
        server(); k.nuOphalen(); klaarMet(k)
        assertNull(k.fout); assertEquals(2, verzoeken.single()["dagen"].lijst.size)
    }

    @Test fun `uitzetten stopt meteen, ook halverwege een lezing`() = runBlocking {
        server(); val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        b.wacht = CompletableDeferred()
        k.stemIn(); assertTrue(k.bezig); assertEquals(1, b.gelezen)
        k.zetUit(); b.wacht!!.complete(Unit); klaarMet(k)
        assertFalse(k.aan); assertFalse(k.bezig); assertEquals(0, verzoeken.size); assertTrue(k.cijfers.isEmpty())
        nu += GezondheidKoppeling.PAUZE; k.geopend(); k.kijk(); klaarMet(k); assertEquals(1, b.gelezen)
        // Er blijft niets over van de koppeling, ook geen instemming.
        assertTrue(geheugen.alles.keys.none { it.startsWith("gezondheid-") })
    }

    @Test fun `uitloggen en een andere klant op hetzelfde toestel, dan staat alles op uit`() = runBlocking {
        server(); nep.bij("/db/auth/v1/logout") { json("{}") }
        val b = bron(); val eerste = kern(); val k = GezondheidKoppeling(eerste, b) { nu }
        k.stemIn(); klaarMet(k); assertTrue(k.aan)
        // Zonder uitloggen (de aanmelding verviel) en een ander account: zijn eigen keuze telt.
        val ander = GezondheidKoppeling(kern("u2"), b) { nu + GezondheidKoppeling.PAUZE }
        ander.geopend(); ander.kijk(); klaarMet(ander); assertFalse(ander.aan); assertNull(ander.laatst)
        k.stop(); eerste.sessie.meldAf()
        nu += GezondheidKoppeling.PAUZE; k.geopend(); klaarMet(k); assertFalse(k.aan)
        val opnieuw = GezondheidKoppeling(kern(), b) { nu }
        opnieuw.geopend(); klaarMet(opnieuw); assertFalse(opnieuw.aan); assertEquals(1, b.gelezen); assertTrue(geheugen.alles.keys.none { it.startsWith("gezondheid-") })
    }

    @Test fun `twee keer geweigerd, en daarna zelf aangezet in Health Connect`() = runBlocking {
        server(); val b = bron().apply { mag = emptySet() }; val k = GezondheidKoppeling(kern(), b) { nu }
        assertTrue(k.stemIn()); k.naVraag(); assertFalse(k.aan); assertEquals(1, k.geweigerd)
        assertTrue(k.stemIn()); k.naVraag(); assertFalse(k.aan); assertEquals(2, k.geweigerd)
        // Hij zet het aan in Health Connect en komt terug: hij zei al ja, dus het gaat aan.
        b.mag = setOf(GezondheidSoort.STAPPEN)
        k.kijk(); klaarMet(k)
        assertTrue(k.aan); assertEquals(0, k.geweigerd); assertEquals(setOf(GezondheidSoort.STAPPEN), k.mag)
        assertEquals("""[{"log_date":"2026-12-21","stappen":10480},{"log_date":"2026-12-22","stappen":8123}]""", verzoeken.single()["dagen"].toString())
    }

    @Test fun `ging de app intussen dicht, dan telt zijn ja nog`() = runBlocking {
        server(); val b = bron().apply { mag = emptySet() }; val k = GezondheidKoppeling(kern(), b) { nu }
        repeat(2) { k.stemIn(); k.naVraag() }; assertEquals(2, k.geweigerd)
        // Hij zette het aan in Health Connect, maar Android sloot de app intussen. Bij het openen gebeurt er nog niets, op het scherm wel.
        b.mag = setOf(GezondheidSoort.STAPPEN); val terug = GezondheidKoppeling(kern(), b) { nu }
        terug.geopend(); klaarMet(terug); assertFalse(terug.aan); assertEquals(0, b.gelezen)
        terug.kijk(); klaarMet(terug); assertTrue(terug.aan); assertEquals(0, terug.geweigerd); assertEquals(1, b.gelezen)
        // Ging de app dicht achter het venster van Android, dan komt het antwoord bij de nieuwe app aan.
        terug.zetUit(); b.mag = emptySet(); assertTrue(terug.stemIn()); b.mag = alles
        val derde = GezondheidKoppeling(kern(), b) { nu }; derde.naVraag(); klaarMet(derde); assertTrue(derde.aan)
        // Een ja op een oudere tekst telt niet meer.
        derde.zetUit(); geheugen.schrijf("gezondheid-akkoord-u1", """{"op":"2026-01-01T08:00:00Z","tekst":"2026-01-01"}""")
        val oud = GezondheidKoppeling(kern(), b) { nu }; oud.kijk(); klaarMet(oud); assertFalse(oud.aan)
    }

    @Test fun `wat de klant in Health Connect weer uitzet, leest de app niet meer`() = runBlocking {
        server(); val b = bron(); val k = GezondheidKoppeling(kern(), b) { nu }
        k.stemIn(); klaarMet(k)
        b.mag = emptySet(); nu += GezondheidKoppeling.PAUZE; k.geopend(); klaarMet(k)
        assertEquals(1, b.gelezen); assertTrue(k.mag!!.isEmpty()); assertTrue(k.aan)
    }

    @Test fun `terug op het scherm kijkt de app opnieuw als er nog niets was of als de klant iets anders toeliet`() = runBlocking {
        server(); val b = NepBron(setOf(GezondheidSoort.STAPPEN)).apply { toelaten = setOf(GezondheidSoort.STAPPEN) }; val k = GezondheidKoppeling(kern(), b) { nu }
        assertTrue(k.stemIn()); k.naVraag(); klaarMet(k); assertEquals(1, b.gelezen); assertTrue(k.cijfers.isEmpty())
        // Intussen zette hij in zijn andere app het delen aan.
        b.ruw = bron().ruw; k.kijk(); klaarMet(k); assertEquals(2, b.gelezen); assertEquals(setOf(GezondheidSoort.STAPPEN), k.cijfers.keys)
        k.kijk(); klaarMet(k); assertEquals(2, b.gelezen)
        b.mag = setOf(GezondheidSoort.STAPPEN, GezondheidSoort.GEWICHT); k.kijk(); klaarMet(k); assertEquals(3, b.gelezen)
        assertEquals("""[{"log_date":"2026-12-22","gewicht":81.3}]""", verzoeken.last()["dagen"].toString())
    }

    @Test fun `ontbreekt Health Connect, dan gaat het niet aan`() = runBlocking {
        val b = bron().apply { staat = BronStand.ONTBREEKT }; val k = GezondheidKoppeling(kern(), b) { nu }
        k.kijk(); assertEquals(BronStand.ONTBREEKT, k.stand)
        assertFalse(k.stemIn()); assertFalse(k.aan); assertEquals(0, b.gelezen)
    }

    @Test fun `een maand gaat in een verzoek, nooit meer dan de server aanneemt`() = runBlocking {
        server(); val b = NepBron(alles, GezondheidRuw(stappen = (0L..60L).associate { vandaag.minusDays(it) to 5000 + it })); val k = GezondheidKoppeling(kern(), b) { nu }
        k.stemIn(); klaarMet(k)
        assertEquals(listOf(31), verzoeken.map { it["dagen"].lijst.size })
    }
}
