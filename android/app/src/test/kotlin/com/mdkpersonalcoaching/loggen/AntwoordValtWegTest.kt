package com.mdkpersonalcoaching.loggen

import androidx.lifecycle.viewModelScope
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/**
 * De app zegt enkel "bewaard" als het logboek of de wachtrij heeft wat er op het toestel staat (28/12/2026), ook als het antwoord op een
 * bijwerking wegvalt. Dezelfde regel als op web (tests/trainingspagina.test.mjs) en iPhone, met het echte model van de training, de echte
 * wachtrij en een nagebootste server.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AntwoordValtWegTest {
    private val nep = Nep(); private val geheugen = GeheugenInGeheugen(); private val map = testMap(); private val dag = "2026-12-28"
    private lateinit var kern: Kern
    private fun maak(): Kern {
        val http = Http(nep.basis())
        return Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
    }

    // --- het logboek van de server: een aanvraag-id telt één keer, een rij met een id wordt overschreven (log-handler.mjs)

    private val rijen = mutableListOf<JsonObject>()
    /** Wat de server met de volgende keren bewaren doet, op volgorde; daarna weer gewoon. */
    private val gedrag = ConcurrentLinkedQueue<String>()
    /** Valt een antwoord weg, dan stuurt OkHttp hetzelfde verzoek soms stil nog eens. Ook dat antwoord valt dan weg. */
    @Volatile private var kwijt = ""
    @Volatile private var dicht = false
    /** "houd" en "traag": verwerkt, maar het antwoord blijft hangen tot `valt`; daarna valt het weg, of komt het toch. Met `historieHoudt` hangt ook de historie, zoals ze op dat moment was. */
    private val hangt = Semaphore(0); private val valt = Semaphore(0)
    @Volatile private var historieHoudt = false; private val historieHangt = Semaphore(0); private val historieKomt = Semaphore(0)

    private fun weg() = MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
    private fun verwerk(rij: JsonObject) = synchronized(rijen) {
        val i = rijen.indexOfFirst { if (rij["id"] != null) it["id"].id == rij["id"].id else it["request_id"] == rij["request_id"] }
        when {
            i < 0 -> JsonObject(rij + ("id" to JsonPrimitive(41 + rijen.size))).also { rijen += it }
            rij["id"] == null -> rijen[i]
            else -> JsonObject(rijen[i] + ("data" to rij["data"]!!)).also { rijen[i] = it }
        }
    }
    /** Iemand past de training intussen op een andere plaats aan. */
    private fun elders(kg: String) { verwerk(JsonObject(rijen[0] + ("data" to leesJson(rijen[0]["data"].toString().replace("\"weight_kg\":80", "\"weight_kg\":$kg"))!!))) }
    private fun Semaphore.komt() = assertTrue("dit verzoek kwam er niet", tryAcquire(10, TimeUnit.SECONDS))

    @Before fun begin() {
        Dispatchers.setMain(Dispatchers.Unconfined); kern = maak()
        nep.bij("/db/rest/v1/") { json("[]") }
        nep.bij("/data/exercises.json") { json("""{"exercises":[{"id":"ex_025","name_nl":"Back Squat"},{"id":"ex_016","name_nl":"Lat Pulldown"}]}""") }
        nep.bij("/data/oefening-extra.json") { json("{}") }
        nep.bij("/db/rest/v1/workout_logs") {
            val nu = synchronized(rijen) { rijen.asReversed().joinToString(",", "[", "]") }
            if (historieHoudt) { historieHoudt = false; historieHangt.release(); historieKomt.tryAcquire(10, TimeUnit.SECONDS) }
            if (dicht) weg() else json(nu)
        }
        nep.bij("/api/v2/log/save") { vraag ->
            val tekst = vraag.body!!.utf8(); val rij = leesJson(tekst)["row"] as JsonObject
            when (val doe = if (dicht) "dicht" else if (tekst == kwijt) "weg" else gedrag.poll() ?: "gewoon") {
                "dicht" -> weg()
                "400" -> json("""{"ok":false,"error":{"code":"VALIDATION","message":"Controleer de ingevulde waarden."}}""", 400)
                else -> {
                    val bewaard = verwerk(rij)
                    if (doe == "houd" || doe == "traag") { hangt.release(); valt.tryAcquire(10, TimeUnit.SECONDS) }
                    when (doe) { "gewoon", "traag" -> json("""{"ok":true,"data":$bewaard}"""); "502" -> json("<h1>Bad gateway</h1>", 502); else -> { kwijt = tekst; weg() } }
                }
            }
        }
        runBlocking { kern.sessie.start(); kern.kopie.bewaar("u1", "programmas", leesJson("""[{"data":{"program_id":"p1","status":"actief","workouts":[$schema]}}]""")!!) }
    }
    @After fun klaar() {
        valt.release(); historieKomt.release() // viel de test, dan hangt er misschien nog iets
        // Een model dat nog leest, loopt anders door terwijl de hoofddraad van deze test al weg is.
        runBlocking { modellen.forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } }
        nep.close(); Dispatchers.resetMain()
    }

    // --- de klant

    private val schema = """{"workout_id":"w1","workout_name":"Upper A","exercises":[{"exercise_id":"ex_025","exercise_name":"Back Squat","sets":2},{"exercise_id":"ex_016","exercise_name":"Lat Pulldown","sets":1}]}"""
    private fun tot(wat: String, klopt: () -> Boolean) = runBlocking { withTimeoutOrNull(10_000) { while (!klopt()) delay(2) } ?: fail("dit gebeurde niet: $wat") }
    private val modellen = mutableListOf<TrainingModel>()
    private fun open() = TrainingModel(kern, Workout("p1", leesJson(schema)), dag).also { m -> modellen += m; tot("de training is geladen") { m.geladen } }
    /** De app gaat dicht en opnieuw open: enkel wat op het toestel staat, is er nog. */
    private fun opnieuw(): TrainingModel { kern = maak(); runBlocking { kern.sessie.start(); kern.wachtrij.koppel() }; return open() }
    /** Zoals een vorige versie van de app de training achterliet: die hield niet bij wat er vertrok. */
    private fun vorigeVersie() = geheugen.alles.keys.single { it.startsWith("wo-") }.let { geheugen.schrijf(it, JsonObject((leesJson(geheugen.lees(it)!!) as JsonObject) - "opgeslagen").toString()) }
    /** De drie sets van de training, met het gewicht van de eerste zoals gevraagd. */
    private fun vul(m: TrainingModel, kg: String) {
        Thread.sleep(3) // wat na het vertrek wijzigt, heeft een later tijdstip
        m.zetSet(m.slots[0], 0, SetInvoer("8", kg)); m.zetSet(m.slots[0], 1, SetInvoer("8", "80")); m.zetSet(m.slots[1], 0, SetInvoer("10", "50"))
    }
    private fun bewaar(m: TrainingModel) { kwijt = ""; m.afronden(); tot("er is een antwoord") { !m.bezig } }
    private fun verstuur() { kwijt = ""; runBlocking { kern.wachtrij.verstuur() } }
    /** Wat de knoppen onderaan de training zeggen (`Knoppen` in TrainingScherm.kt). */
    private fun pagina(m: TrainingModel) = if (!m.bewaard) "Training afronden" else if (m.heeftWijzigingen) "Wijzigingen bewaren" else "bewaard"
    private val wachtTekst = Wachtrij.wachtTekst("workout_logs")
    /** De tekst erboven. */
    private fun tekst(m: TrainingModel) = m.melding ?: if (m.wacht(kern.wachtrij.items.value)) wachtTekst else if (pagina(m) == "bewaard") "Deze training is bewaard." else null
    private fun tegel(uren: Int = 0) = runBlocking { OpenTraining.zoek(kern, System.currentTimeMillis() + uren * 3600_000L) }?.regel ?: "niets bezig"
    /** Het gewicht van de eerste set in het logboek. */
    private fun logboek() = synchronized(rijen) { rijen.lastOrNull() }["data"]["sets"].lijst.firstOrNull()["weight_kg"].id

    /** Een vers toestel en een leeg logboek. */
    private fun leeg() { rijen.clear(); geheugen.alles.keys.removeAll { it.startsWith("wo-") } }
    private fun afgerond(): TrainingModel { val m = open(); vul(m, "80"); bewaar(m); assertEquals("80" to "bewaard", logboek() to pagina(m)); return m }
    /** De klant bewaart nog eens, met verbinding: dan klopt alles, en er kwam geen tweede training bij. */
    private fun nogEens(m: TrainingModel, kg: String) { bewaar(m); assertEquals(listOf(kg, "bewaard", "niets bezig", 1), listOf(logboek(), pagina(m), tegel(), rijen.size)) }

    @Test fun `valt het antwoord op een bijwerking weg, dan is er altijd nog iets te bewaren`() {
        for (doe in listOf("weg", "502")) {
            leeg(); val m = afgerond(); vul(m, "85"); gedrag += doe; bewaar(m)
            assertNotNull(m.fout); assertEquals("85" to "Wijzigingen bewaren", logboek() to pagina(m))
            vul(m, "80"); assertEquals("teruggezet zoals het was, na $doe", "Wijzigingen bewaren", pagina(m)); nogEens(m, "80")
        }
        // Gewijzigd en teruggezet zonder te bewaren, dat blijft gewoon bewaard.
        val m = open(); vul(m, "85"); assertEquals("Wijzigingen bewaren", pagina(m)); vul(m, "80"); assertEquals("bewaard", pagina(m))
    }

    @Test fun `na een weggevallen antwoord is er ook na het opnieuw openen van de app nog iets te bewaren, met en zonder verbinding`() {
        for (zonder in listOf(false, true)) {
            leeg(); val m = afgerond(); vul(m, "85"); gedrag += "weg"; bewaar(m)
            dicht = zonder; val later = opnieuw(); vul(later, "80"); assertEquals("Wijzigingen bewaren", pagina(later)); dicht = false; nogEens(later, "80")
        }
    }

    @Test fun `stopt de app terwijl de bijwerking onderweg is, dan weet het toestel niet of ze aankwam`() {
        val m = afgerond(); vul(m, "85"); gedrag += "houd"; m.afronden(); hangt.komt()
        val later = opnieuw(); assertEquals("85" to "Bezig, 3 van 3 sets", logboek() to tegel()); vul(later, "80"); assertEquals("Wijzigingen bewaren", pagina(later))
        valt.release(); tot("de eerste is klaar") { !m.bezig }
    }

    @Test fun `het beginscherm toont een onzekere training als bezig, tot 24 uur na de laatste wijziging`() {
        val m = afgerond(); vul(m, "85"); assertEquals("een gewone wijziging", "niets bezig", tegel()); gedrag += "weg"; bewaar(m)
        assertEquals(listOf("Bezig, 3 van 3 sets", "Bezig, 3 van 3 sets", "niets bezig"), listOf(tegel(), tegel(23), tegel(25))); nogEens(m, "85")
    }

    @Test fun `een training die eerst zonder verbinding afgerond was, blijft na een weggevallen antwoord ook onzeker`() {
        dicht = true; val m = open(); vul(m, "80"); bewaar(m); assertEquals("bewaard" to "niets bezig", pagina(m) to tegel())
        dicht = false; verstuur(); tot("de training is herkend") { m.afgerond }; assertEquals("80" to "bewaard", logboek() to pagina(m))
        vul(m, "85"); gedrag += "weg"; bewaar(m); assertEquals("Bezig, 3 van 3 sets", tegel()); vul(m, "80"); assertEquals("Wijzigingen bewaren", pagina(m)); nogEens(m, "80")
    }

    @Test fun `wat de klant wijzigt terwijl de eerste keer blijft hangen, is nog niet bewaard`() {
        for ((doe, tekst) in listOf("houd" to null, "traag" to "Training opgeslagen: 3 sets.")) {
            leeg(); val m = open(); vul(m, "80"); gedrag += doe; m.afronden(); hangt.komt(); vul(m, "90"); valt.release(); tot("er is een antwoord") { !m.bezig }
            // Het blad na de training leidt naar het beginscherm. Het komt pas als ook die wijziging bewaard is, en maar één keer.
            assertEquals(listOf("80", "Wijzigingen bewaren", tekst, null), listOf(logboek(), pagina(m), tekst(m), m.klaar))
            if (doe == "houd") assertEquals("80" to "Bezig, 3 van 3 sets", kern.wachtrij.items.value.single().rij["data"]["sets"].lijst[0]["weight_kg"].id to tegel())
            nogEens(m, "90"); assertNotNull(m.klaar); m.klaar = null; vul(m, "85"); nogEens(m, "85"); assertNull(m.klaar)
        }
    }

    @Test fun `bewaart de klant de rest pas nadat de app opnieuw openging, dan komt het blad na de training nog, en maar een keer`() {
        val m = open(); vul(m, "80"); gedrag += "traag"; m.afronden(); hangt.komt(); vul(m, "90"); valt.release(); tot("er is een antwoord") { !m.bezig }
        val later = opnieuw(); nogEens(later, "90"); assertNotNull(later.klaar); later.klaar = null; vul(later, "85"); nogEens(later, "85"); assertNull(later.klaar)
    }

    @Test fun `terwijl er bewaard wordt, zegt de app niet dat er geen verbinding is`() {
        val m = open(); vul(m, "80"); gedrag += "traag"; m.afronden(); hangt.komt(); assertEquals(true to null, m.bezig to tekst(m))
        valt.release(); tot("er is een antwoord") { !m.bezig }; assertEquals("Training opgeslagen: 3 sets.", tekst(m))
    }

    @Test fun `wie op het beginscherm staat terwijl er bewaard wordt, ziet daar meteen of dat gelukt is`() {
        // Het beginscherm leest opnieuw als er iets bij de server staat (Schil.kt).
        val gezien = mutableListOf<String>(); val kijk = CoroutineScope(Dispatchers.Unconfined).launch { kern.wachtrij.verstuurd.collect { if ("workout_logs" in it) gezien += tegel() } }
        val m = afgerond(); assertEquals(listOf("niets bezig"), gezien)
        vul(m, "85"); gedrag += listOf("traag", "weg"); m.afronden(); hangt.komt(); assertEquals("Bezig, 3 van 3 sets", tegel()); valt.release(); tot("er is een antwoord") { !m.bezig }
        assertEquals(listOf("niets bezig", "niets bezig"), gezien); vul(m, "90"); bewaar(m); assertNotNull(m.fout); assertEquals("zonder antwoord leest het niets", 2, gezien.size); kijk.cancel()
    }

    @Test fun `wijzigt de klant iets terwijl zijn training op verbinding wacht, dan zegt de app niet dat dat vanzelf meegaat`() {
        dicht = true; val m = open(); vul(m, "80"); bewaar(m); assertEquals(wachtTekst, tekst(m))
        vul(m, "85"); assertEquals("Wijzigingen bewaren" to null, pagina(m) to tekst(m)); bewaar(m); assertEquals("bewaard" to wachtTekst, pagina(m) to tekst(m))
    }

    @Test fun `stopte de app voor er een antwoord was, dan zegt ze van een latere wijziging niet dat die vanzelf meegaat`() {
        val m = open(); vul(m, "80"); gedrag += "houd"; m.afronden(); hangt.komt(); dicht = true; val later = opnieuw(); assertEquals(wachtTekst, tekst(later))
        vul(later, "85"); assertEquals("Training afronden" to null, pagina(later) to tekst(later)); valt.release(); tot("de eerste is klaar") { !m.bezig }
    }

    @Test fun `na een storing bij de eerste keer bewaart de wachtrij de laatste versie`() {
        // De server had de eerste versie al, en de wachtrij weet daar niets van. Wijzigde de klant niets, dan blijft staan wat intussen
        // elders aangepast werd.
        for ((nu, straks) in listOf("85" to "85", "80" to "70")) {
            leeg(); val m = open(); vul(m, "80"); gedrag += "502"; bewaar(m); assertEquals("80" to "Training afronden", logboek() to pagina(m))
            vul(m, nu); dicht = true; bewaar(m); assertEquals("bewaard", pagina(m)); m.nieuweSessie(); dicht = false
            if (nu == "80") elders("70")
            verstuur(); assertEquals(straks to 1, logboek() to rijen.size)
        }
    }

    @Test fun `na een storing en een weigering bewaart de wachtrij de laatste versie`() {
        val m = open(); vul(m, "80"); gedrag += "502"; bewaar(m); vul(m, "85"); gedrag += "400"; bewaar(m); gedrag += "weg"; bewaar(m)
        assertEquals("80" to "bewaard", logboek() to pagina(m)); verstuur(); assertEquals("85" to 1, logboek() to rijen.size)
        tot("de training is herkend") { m.afgerond }; assertEquals("bewaard" to "niets bezig", pagina(m) to tegel())
    }

    @Test fun `lukt de eerste keer bewaren twee keer niet, dan blijft het beginscherm de training tonen`() {
        val m = open(); vul(m, "80"); gedrag += "502"; bewaar(m); vul(m, "85"); gedrag += listOf("gewoon", "400"); bewaar(m)
        assertEquals(listOf("80", "Training afronden", "Bezig, 3 van 3 sets"), listOf(logboek(), pagina(m), tegel())); nogEens(m, "85")
    }

    @Test fun `de historie van voor de bijwerking zegt niet dat alles bewaard is`() {
        // De wachtrij verstuurde ze, en de pagina leest de historie terwijl de klant al bijwerkt.
        dicht = true; val m = open(); vul(m, "80"); bewaar(m); dicht = false; historieHoudt = true; verstuur(); historieHangt.komt()
        vul(m, "85"); gedrag += "houd"; m.afronden(); hangt.komt(); historieKomt.release(); tot("de training is herkend") { m.afgerond }
        valt.release(); tot("er is een antwoord") { !m.bezig }; vul(m, "80"); assertEquals("85" to "Wijzigingen bewaren", logboek() to pagina(m)); nogEens(m, "80")
    }

    @Test fun `wacht er nog een oudere versie, dan is een nieuwere zonder antwoord niet bewaard`() {
        // De server heeft de eerste, de tweede wacht, en van de derde weet de wachtrij het nummer al: die kan ze er niet meer bij zetten.
        val m = open(); vul(m, "80"); gedrag += "weg"; bewaar(m); vul(m, "85"); gedrag += listOf("gewoon", "weg"); bewaar(m); vul(m, "90"); gedrag += "weg"; bewaar(m); assertEquals("90", logboek())
        // De historie van dit moment heeft de derde. Daarna pas gaat de tweede eroverheen.
        kern.ververs.tryEmit(Unit); tot("de training is herkend") { m.afgerond }; verstuur()
        assertEquals(listOf("85", "Wijzigingen bewaren", "Bezig, 3 van 3 sets"), listOf(logboek(), pagina(m), tegel())); nogEens(m, "90")
    }

    @Test fun `wacht er nog een oudere versie van voor de update van de app, dan is een nieuwere zonder antwoord niet bewaard`() {
        val m = open(); vul(m, "80"); gedrag += "weg"; bewaar(m); vul(m, "85"); dicht = true; bewaar(m)
        vorigeVersie(); val later = opnieuw(); dicht = false; vul(later, "90"); gedrag += listOf("gewoon", "502"); bewaar(later); assertEquals("90", logboek())
        kern.ververs.tryEmit(Unit); tot("de training is herkend") { later.afgerond }; verstuur(); assertEquals("85" to "Wijzigingen bewaren", logboek() to pagina(later)); nogEens(later, "90")
    }

    @Test fun `zonder verbinding afgerond met de vorige versie van de app, dan is ze na de update gewoon bewaard`() {
        dicht = true; val m = open(); vul(m, "80"); bewaar(m); vorigeVersie(); val later = opnieuw(); assertEquals("bewaard" to "niets bezig", pagina(later) to tegel())
        dicht = false; verstuur(); tot("de training is herkend") { later.afgerond }; assertEquals(listOf("80", "bewaard", "niets bezig"), listOf(logboek(), pagina(later), tegel()))
    }

    @Test fun `kwam de eerste keer aan terwijl de app stopte, dan is ze bewaard`() {
        val m = open(); vul(m, "80"); gedrag += "houd"; m.afronden(); hangt.komt()
        val later = opnieuw(); assertEquals("bewaard" to "niets bezig", pagina(later) to tegel()); valt.release(); tot("de eerste is klaar") { !m.bezig }
    }

    @Test fun `gaat het scherm dicht terwijl er bewaard wordt, dan blijft staan wat de klant daarna invult`() {
        // Op een ouder toestel sluit de terugknop het scherm, en de app loopt door. Het antwoord komt pas als er al een nieuw scherm openstaat.
        for (doe in listOf("traag", "houd")) {
            leeg(); val m = open(); vul(m, "80"); gedrag += doe; m.afronden(); hangt.komt(); m.viewModelScope.cancel()
            val later = open(); vul(later, "90"); valt.release(); tot("het antwoord is er") { !m.bezig }
            val nog = open(); assertEquals("na $doe", "90", nog.sets(nog.slots[0])[0].kg); assertTrue(pagina(nog) != "bewaard"); nogEens(nog, "90")
        }
    }

    @Test fun `bewaart de klant op het nieuwe scherm en valt het antwoord weg, dan is niet geweten wat er staat`() {
        for (meteen in listOf(false, true)) { // na het antwoord aan het vorige scherm, of terwijl dat nog moet komen
            leeg(); val m = afgerond(); vul(m, "85"); gedrag += listOf("traag", "weg"); m.afronden(); hangt.komt(); vul(m, "90"); m.viewModelScope.cancel()
            val later = open(); if (meteen) later.afronden(); valt.release(); tot("het antwoord is er") { !m.bezig && !later.bezig }; if (!meteen) bewaar(later)
            val nog = open(); vul(nog, "85"); assertEquals("90" to "Wijzigingen bewaren", logboek() to pagina(nog)); nogEens(nog, "85")
        }
    }

    @Test fun `veranderde er niets meer na een dicht scherm, dan weet het toestel bij het volgende openen dat alles bewaard is`() {
        val m = afgerond(); vul(m, "85"); gedrag += "traag"; m.afronden(); hangt.komt(); m.viewModelScope.cancel(); valt.release(); tot("het antwoord is er") { !m.bezig }
        dicht = true; assertEquals(listOf("85", "bewaard", "niets bezig"), listOf(logboek(), pagina(open()), tegel()))
    }
}
