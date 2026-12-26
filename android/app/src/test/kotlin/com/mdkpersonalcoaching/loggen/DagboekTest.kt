package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.remember
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import com.github.takahirom.roborazzi.captureRoboImage
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** De regels van de kaart. Zelfde verwachtingen als tests/dagboek-kaart-model.test.mjs van de web-app. */
class DagboekRegelsTest {
    private val v = "2026-12-22"
    private fun kaart(dag: Map<String, String> = emptyMap(), vragen: List<Gesteld> = emptyList(), toestel: Set<String> = emptySet(), bron: String? = null, vorig: Weging? = null, geslacht: String? = null, training: Boolean = false) =
        DagKaart(v, v, dag, toestel, bron, vorigGewicht = vorig, trainingGelogd = training, vragen = vragen, geslacht = geslacht)
    private fun veld(id: String) = DagVragen.van(id)!!.velden[0]
    private fun rij(id: String, k: DagKaart, verborgen: Boolean = false) = k.rij(DagVragen.van(id)!!, verborgen)
    private fun goed(uit: DagInvoer) = (uit as DagInvoer.Goed).waarde
    private fun fout(uit: DagInvoer) = (uit as DagInvoer.Fout).tekst

    @Test fun `vijf standen in het veld energie, en een cijfer van vroeger wordt naar boven afgerond`() {
        assertEquals(listOf("Uitgeput" to 2, "Moe" to 4, "Gaat wel" to 6, "Goed" to 8, "Topfit" to 10), Gevoel.STANDEN.map { it.naam to it.waarde })
        assertEquals(listOf("Uitgeput", "Uitgeput", "Moe", "Moe", "Gaat wel", "Gaat wel", "Goed", "Goed", "Topfit", "Topfit"), (1..10).map { Gevoel.van("$it")!!.naam })
        assertEquals("Goed", Gevoel.van("7,5")!!.naam); assertEquals("Uitgeput", Gevoel.van("0")!!.naam)
        listOf("", null, "goed").forEach { assertNull(Gevoel.van(it)) }
    }

    @Test fun `getallen lezen, een heel getal mag een punt tussen de duizendtallen hebben`() {
        assertEquals(listOf(81.3, 81.3, 76.5, 0.0), listOf("81,3", "81.3", " 76,5 ", "0").map(DagInvoer::getal))
        listOf("", "veel", "8,5,1", "1.234,5", null).forEach { assertNull(DagInvoer.getal(it)) }
        assertEquals(listOf(8500.0, 8500.0, 8500.0, 8500.0, 12345.0, 0.0), listOf("8500", "8.500", "8 500", "8,500", "12.345", "0").map(DagInvoer::heel))
        listOf("8,5", "85.00.0", "veel", "").forEach { assertNull(DagInvoer.heel(it)) }
    }

    @Test fun `een slaapduur lezen, en vrije tekst van vroeger laten staan`() {
        listOf("7u10" to 430, "7 uur 10" to 430, "7u" to 420, "7u00" to 420, "7u05" to 425, "7,5" to 450, "7.5u" to 450, "7h10" to 430, "7 10" to 430, "8" to 480, "24u" to 1440).forEach { (tekst, min) -> assertEquals(tekst, min, DagInvoer.slaap(tekst)) }
        listOf("7u, 23u-06u", "450", "123", "7u75", "25u", "24u10", "slecht", "", null).forEach { assertNull("$it", DagInvoer.slaap(it)) }
        assertEquals("7u10", DagInvoer.slaapTekst(430))
        assertEquals(listOf("7 u 10", "7 u 05", "7 u", "7u, 23u-06u"), listOf("7u10", "7u05", "7u00", "7u, 23u-06u").map(DagTekst::slaap))
    }

    @Test fun `de ids, de velden en de vaste antwoorden zijn die van het contract`() {
        assertEquals(listOf("stemming", "stress", "inslapen", "doorslapen", "wakker", "slaapScore", "water", "honger", "spierherstel", "stoelgang", "morningWood", "cyclus", "rhr", "hrv", "training"), DagVragen.EXTRA.map { it.id })
        assertEquals(listOf("toiletFreq", "bristol"), DagVragen.van("stoelgang")!!.velden.map { it.veld }); assertEquals(listOf("training", "trainingDetails"), DagVragen.van("training")!!.velden.map { it.veld })
        assertEquals(listOf("slaap", "stappen", "gewicht"), DagVragen.VAST.map { it.id }); assertEquals("notities", DagVragen.COACH.id)
        assertEquals(listOf("Ja, krachttraining", "Ja, cardio", "Ja, andere sport", "Nee, rustdag", "Nee, geen tijd of energie"), veld("training").keuzes)
        assertEquals(listOf("Type 1 - harde keuteltjes", "Type 2 - knobbelige worst", "Type 3 - worst met barsten", "Type 4 - gladde slang (ideaal)", "Type 5 - zachte stukjes", "Type 6 - pluizig", "Type 7 - waterig"), DagVragen.van("stoelgang")!!.velden[1].keuzes)
        (DagVragen.VAST + DagVragen.EXTRA).flatMap { it.velden }.filter { it.soort == VeldSoort.GETAL || it.soort == VeldSoort.GEHEEL }.forEach {
            assertEquals(Getal.kaal(it.min), goed(DagInvoer.van(it, Getal.kaal(it.min)))); assertEquals(Getal.kaal(it.max), goed(DagInvoer.van(it, Getal.kaal(it.max))))
            assertTrue(it.fout, Regex("Typ .*bijvoorbeeld .*\\.").matches(fout(DagInvoer.van(it, Getal.kaal(it.max + 1)))))
        }
    }

    @Test fun `op de kaart staat niet wat niet geldt, en geen training als er al een gelogd is`() {
        val vragen = listOf(Gesteld("training", "eigen"), Gesteld("cyclus", "eigen"), Gesteld("stress", "coach"), Gesteld("morningWood", "eigen"), Gesteld("onbekend", "eigen"))
        assertEquals(listOf("stress", "morningWood", "training"), kaart(vragen = vragen, geslacht = "man").extra.map { it.id })
        assertEquals(listOf("stress", "cyclus", "training"), kaart(vragen = vragen, geslacht = "vrouw").extra.map { it.id })
        assertEquals(listOf("stress", "morningWood", "cyclus", "training"), kaart(vragen = vragen).extra.map { it.id })
        assertEquals(listOf("stress", "morningWood"), kaart(vragen = vragen, geslacht = "man", training = true).extra.map { it.id })
        assertEquals(listOf("Hoofd", "Slaap", "Lichaam", "Hartslag", "Training"), DagVragen.perGroep("man").map { it.first })
        assertEquals(listOf("Water", "Honger", "Spierherstel", "Stoelgang", "Cyclus"), DagVragen.perGroep("vrouw")[2].second.map { it.naam })
    }

    @Test fun `aan en uit tikken bewaart de volledige lijst, en raakt nooit aan wat de coach vraagt`() {
        val vragen = listOf(Gesteld("stress", "coach"), Gesteld("water", "gebruik"))
        assertEquals(listOf("stemming", "water"), DagVragen.wissel(null, vragen, "stemming")); assertEquals(emptyList<String>(), DagVragen.wissel(null, vragen, "water"))
        assertEquals(listOf("stemming"), DagVragen.wissel(listOf("stemming", "water"), vragen, "water"))
        // Een vraag van een nieuwere versie van de app gaat niet verloren door hier iets aan te tikken.
        assertEquals(listOf("stemming", "water", "later-iets"), DagVragen.wissel(listOf("water", "later-iets"), vragen, "stemming"))
        assertEquals(listOf(Gesteld("stress", "coach"), Gesteld("water", "eigen")), DagVragen.naKeuze(listOf("water", "stress"), vragen))
        assertEquals(listOf(Gesteld("stress", "coach")), DagVragen.naKeuze(emptyList(), vragen))
    }

    @Test fun `een rij toont het antwoord rechts, en klein eronder waar het vandaan komt of wie het vraagt`() {
        val k = kaart(mapOf("slaap" to "7u10", "stappen" to "4210", "rhr" to "52", "hrv" to "48.4"), listOf(Gesteld("stress", "coach"), Gesteld("honger", "coach")), setOf("slaap", "stappen"), "apple-gezondheid", Weging("2026-12-15", 81.6))
        fun met(vararg extra: Pair<String, String>) = k.copy(dag = k.dag + extra)
        assertEquals(KaartRij("slaap", "Slaap", "Uit Apple Gezondheid", false, "7 u 10", ""), rij("slaap", k)); assertEquals("4.210", rij("stappen", k).waarde)
        assertEquals("Uit Health Connect", rij("slaap", k.copy(bron = "health-connect")).onder)
        assertEquals(KaartRij("gewicht", "Gewicht", "Vorige keer 81,6 kg", false, "", "Vul in"), rij("gewicht", k))
        assertEquals("wie zijn gewicht verbergt, ziet het hier ook niet", "", rij("gewicht", k, true).onder)
        assertEquals("81,3 kg", rij("gewicht", met("gewicht" to "81.3")).waarde); assertEquals("", rij("gewicht", met("gewicht" to "81.3")).onder)
        assertEquals("Gevraagd door je coach", rij("stress", k).onder); assertEquals("7 op 10", rij("stress", met("stress" to "7")).waarde)
        assertEquals("Hartslag in rust", rij("rhr", k).naam); assertEquals("52 per minuut", rij("rhr", k).waarde); assertEquals("48,4 ms", rij("hrv", k).waarde)
        assertEquals("2 keer, type 4", rij("stoelgang", met("toiletFreq" to "2", "bristol" to "Type 4 - gladde slang (ideaal)")).waarde); assertEquals("1 keer", rij("stoelgang", met("toiletFreq" to "1")).waarde)
        assertEquals("Type 4", rij("stoelgang", met("bristol" to "Type 4 - gladde slang (ideaal)")).waarde)
        assertEquals(listOf("Schrijf", "Vul in", "Gevraagd door je coach"), listOf(rij("notities", k).vulIn, rij("honger", k).vulIn, rij("honger", k).onder))
        assertEquals(KaartRij("notities", "Iets voor je coach", "Slecht geslapen.", true, "", ""), rij("notities", met("notities" to " Slecht geslapen. ")))
        val cardio = rij("training", met("training" to "Ja, cardio", "trainingDetails" to "5 km gelopen")); assertEquals("Ja, cardio" to "5 km gelopen", cardio.waarde to cardio.onder)
        assertEquals("de uitleg hoort bij een Ja", "", rij("training", met("training" to "Nee, rustdag", "trainingDetails" to "5 km gelopen")).onder)
        assertEquals("veel", rij("stress", met("stress" to "veel")).waarde); assertEquals("rond de 80 kg", rij("gewicht", met("gewicht" to "rond de 80")).waarde)
        assertEquals("Type 4: gladde slang (ideaal)", DagTekst.keuze("Type 4 - gladde slang (ideaal)"))
    }

    @Test fun `wat er getypt wordt, wordt bewaard zoals vroeger, en een fout zegt wat je moet typen`() {
        assertEquals("81.3", goed(DagInvoer.van(veld("gewicht"), "81,3"))); assertNull("een leeg vak wist het antwoord", goed(DagInvoer.van(veld("gewicht"), "")))
        listOf("19", "401", "abc", "81,3,1").forEach { assertEquals(it, "Typ je gewicht in kg, bijvoorbeeld 81,3.", fout(DagInvoer.van(veld("gewicht"), it))) }
        assertEquals(listOf("20", "400"), listOf("20", "400").map { goed(DagInvoer.van(veld("gewicht"), it)) })
        assertEquals("8500", goed(DagInvoer.van(veld("stappen"), "8.500"))); assertEquals("Typ je stappen als een getal, bijvoorbeeld 8.500.", fout(DagInvoer.van(veld("stappen"), "8,5")))
        fun slaap(uur: String, min: String) = DagInvoer.slaap(veld("slaap"), uur, min)
        assertEquals(listOf("7u10", "7u00", "7u30", "0u45", null), listOf(slaap("7", "10"), slaap("7", ""), slaap("7,5", ""), slaap("", "45"), slaap("", "")).map(::goed))
        listOf("25" to "", "7" to "75", "24" to "10", "0" to "0", "x" to "1").forEach { (u, m) -> assertEquals("$u $m", "Typ je slaap in uren en minuten, bijvoorbeeld 7 en 10.", fout(slaap(u, m))) }
        assertEquals("Slecht geslapen.", goed(DagInvoer.van(veld("notities"), "  Slecht geslapen.  "))); assertEquals(2000, goed(DagInvoer.van(veld("notities"), "a".repeat(3000)))!!.length)
    }

    @Test fun `wat nog op dit toestel wacht, ligt over de kaart van de server`() {
        val server = kaart(mapOf("type" to "daglog", "slaap" to "7u10", "stappen" to "4210", "notities" to "Oud"), toestel = setOf("slaap", "stappen"), bron = "apple-gezondheid")
        val wacht = mapOf(v to mapOf("energie" to "8", "slaap" to "6u30", "notities" to null), "2026-12-20" to mapOf("energie" to "4"), "2026-12-01" to mapOf("energie" to "2"))
        val na = server.metWacht { wacht[it].orEmpty() }
        assertEquals(mapOf("type" to "daglog", "slaap" to "6u30", "stappen" to "4210", "energie" to "8"), na.dag); assertEquals(setOf("stappen"), na.uitToestel)
        assertEquals(listOf("2026-12-20", v), na.week.filter { it.ingevuld }.map { it.datum }); assertEquals(server, server.metWacht { emptyMap() })
        // Wie zijn enige antwoord wist, heeft de dag niet meer ingevuld.
        assertFalse(kaart(mapOf("energie" to "8")).copy(week = listOf(WeekDag(v, true))).metVelden(mapOf("energie" to null)).week[0].ingevuld)
        // De kopie op het toestel geeft dezelfde kaart terug.
        val vol = server.copy(vragen = listOf(Gesteld("stress", "coach")), vorigGewicht = Weging("2026-12-15", 81.6), geslacht = "man", trainingGelogd = true)
        assertEquals(vol, DagKaart.lees(vol.alsJson()))
    }

    @Test fun `een dag die nog niet op het toestel staat, opent met dezelfde vragen en verder leeg`() {
        val k = kaart(mapOf("gewicht" to "81.3", "energie" to "8"), listOf(Gesteld("stress", "coach")), geslacht = "man").copy(week = DagKaart.zevenDagen(v).map { WeekDag(it, it == "2026-12-20") })
        val morgen = k.voorDag("2026-12-23", "2026-12-23")
        assertEquals(emptyMap<String, String>(), morgen.dag); assertEquals(k.vragen, morgen.vragen); assertEquals(Weging(v, 81.3), morgen.vorigGewicht)
        assertEquals(listOf("2026-12-17", "2026-12-23"), listOf(morgen.week.first().datum, morgen.week.last().datum)); assertEquals(listOf("2026-12-20"), morgen.week.filter { it.ingevuld }.map { it.datum })
        assertNull("een gewicht van later is niet het vorige", k.voorDag("2026-12-10", v).vorigGewicht)
    }

    @Test fun `datums voluit, met het jaar enkel als het een ander jaar is`() {
        assertEquals("Dinsdag 22 december", Datum.voluit(v, v)); assertEquals("Woensdag 31 december 2025", Datum.voluit("2025-12-31", v))
        assertEquals("15 december", Datum.inZin("2026-12-15", v)); assertEquals("15 december 2025", Datum.inZin("2025-12-15", v))
        assertEquals(listOf("wo", "do", "vr", "za", "zo", "ma", "di"), DagKaart.zevenDagen(v).map(Datum::weekdag))
        // Van wanneer een kopie op het toestel is, staat er ook voluit.
        fun op(dag: String, uur: String) = Opmaak.moment(java.time.LocalDateTime.parse("${dag}T$uur").atZone(java.time.ZoneId.of("Europe/Brussels")).toInstant().toEpochMilli())
        assertEquals("vandaag om 14:05", op(Opmaak.vandaag(), "14:05")); assertEquals("gisteren om 21:30", op(Datum.plus(Opmaak.vandaag(), -1), "21:30")); assertEquals("14 maart 2025 om 09:12", op("2025-03-14", "09:12"))
    }

    @Test fun `van een concept van versie 1_0 gaat enkel mee wat op de server nog niet staat`() {
        val concept = leesJson("""{"type":"daglog","datum":"$v","energie":"7","gewicht":"81,3","ontbijt":"2 eieren","notities":"  ","stappen":"","helderheid":"6","onzin":"x","slaap":"7u"}""")
        assertEquals(mapOf("gewicht" to "81.3", "energie" to "7", "ontbijt" to "2 eieren", "helderheid" to "6"), DagVragen.uitConcept(concept, mapOf("slaap" to "6u30")))
        assertEquals(emptyMap<String, String>(), DagVragen.uitConcept(null, emptyMap()))
    }

    @Test fun `een eerdere dag toont wat ingevuld is in gewone woorden, en nooit het merkteken van een toestel`() {
        val dag = DagboekDag(leesJson("""{"log_date":"2026-12-15","data":{"type":"daglog","datum":"2026-12-15","gewicht":80.5,"energie":"7","helderheid":"5","hrv":"48","ontbijt":"2 eieren","stemming":"","cyclus":"NVT","stress":"3","notities":" Goed ","_gezondheid":{"gewicht":true},"koffieTassen":[1,2],"alcohol":false}}""")!!)
        assertEquals("80,5 kg", dag.waarde("gewicht")); assertEquals("Goed", dag.waarde("energie")); assertNull(dag.waarde("stemming"))
        assertEquals(listOf("Gevoel" to "Goed", "Gewicht" to "80,5 kg"), dag.kort); assertEquals("Goed", dag.notities)
        assertEquals(listOf("Hoofd", "Hartslag", "Eten", "Andere gegevens"), dag.meer.map { it.first })
        assertEquals(listOf("Stress" to "3 op 10", "Helder denken" to "5 op 10"), dag.meer[0].second); assertEquals(listOf("Hartslagvariatie" to "48 ms"), dag.meer[1].second)
        assertEquals(listOf("alcohol" to "Nee", "koffie Tassen" to "1; 2"), dag.meer.last().second)
    }

    @Test fun `het nummer van een adviesvraag is dat van de web-app`() {
        // Zelfde invoer als sectionRequestId in kompas-advice-model.js; per dag, per onderdeel en per taal één nummer.
        val a = Advies.nummer("u1", "dagboek", v)
        assertEquals(NUMMER, a); assertEquals(a, Advies.nummer("u1", "dagboek", v)); assertEquals(4, listOf(a, Advies.nummer("u1", "voeding", v), Advies.nummer("u1", "dagboek", "2026-12-23"), Advies.nummer("u1", "dagboek", v, "en")).toSet().size)
    }
    private companion object { const val NUMMER = "653e87b6-64d6-5b6e-898a-b9e151591ccd" }
}

/** De kaart zoals log/dagboek-kaart ze geeft, uit wat NepLog bewaarde. */
private class NepKaart(nep: Nep, val log: NepLog, private val v: String) {
    @Volatile var vragen = """[{"id":"stress","door":"coach"}]"""
    @Volatile var toestel = """["slaap","stappen"]"""
    @Volatile var geslacht = "man"
    @Volatile var vorig = """{"datum":"${Datum.plus(v, -7)}","kg":81.6}"""
    @Volatile var stuk = 0

    init {
        nep.bij("/api/v2/log/dagboek-kaart") { r ->
            if (log.weg) return@bij MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            if (stuk > 0) return@bij json("""{"ok":false,"error":{"code":"SERVICE_ERROR","message":"Je dagboek laden lukt even niet."}}""", stuk)
            val dag = r.url.queryParameter("datum")!!
            val week = DagKaart.zevenDagen(v).joinToString(",") { """{"datum":"$it","ingevuld":${data(it).keys.any { k -> k in setOf("energie", "gewicht", "notities") }}}""" }
            json("""{"ok":true,"data":{"datum":"$dag","vandaag":"$v","dag":${JsonObject(data(dag))},"uit_toestel":${if (dag == v) toestel else "[]"},"bron_toestel":"health-connect","week":[$week],"vorig_gewicht":$vorig,"training_gelogd":false,"vragen":$vragen,"geslacht":"$geslacht"}}""")
        }
    }

    fun data(dag: String): Map<String, JsonElement> = (log.rijen.firstOrNull { it["log_date"].tekst == dag }?.get("data") as? JsonObject).orEmpty()
    fun zet(dag: String, vararg velden: Pair<String, String>) { log.rijen += buildJsonObject { put("id", 100 + log.rijen.size); put("tabel", "daily_logs"); put("user_id", "u1"); put("log_date", dag); put("data", JsonObject(velden.associate { it.first to JsonPrimitive(it.second) })) } }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi", application = android.app.Application::class)
class DagboekSchermTest {
    @get:Rule val regel = createComposeRule()
    private val nep = Nep()
    @After fun klaar() = nep.close()
    private val map = testMap()
    private val geheugen = GeheugenInGeheugen()
    private val v = Opmaak.vandaag(); private val g = Datum.plus(v, -1)
    private val log = NepLog(nep)
    private val kaart = NepKaart(nep, log, v)
    private val account = CopyOnWriteArrayList<JsonElement>()
    private var eigen = "{}"
    init { nep.bij("/db/rest/v1/daily_logs") { json("[]") } }

    private fun start(kompas: Boolean = false): Kern {
        val http = Http(nep.basis())
        val kern = Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
        nep.bij("/db/rest/v1/profiles") { json("""[{"voornaam":"Sam"}]""") }
        nep.bij("/db/rest/v1/workout_logs") { json("[]") }; nep.bij("/db/rest/v1/programs") { json("[]") }
        nep.bij("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":$kompas}""") }
        nep.bij("/db/auth/v1/user") { r -> if (r.method == "PUT") { account += leesJson(r.body!!.utf8())["data"]!!; json("{}") } else json("""{"user_metadata":$eigen}""") }
        regel.setContent { Wortel(remember { kern }) }
        return kern
    }

    private fun wachtTot(klaar: () -> Boolean) = regel.waitUntil(10_000) { regel.waitForIdle(); klaar() }
    private fun beeld(naam: String) { regel.waitForIdle(); regel.onRoot().captureRoboImage("build/schermen/$naam.png") }
    private fun staatEr(tekst: String) = regel.onAllNodes(hasText(tekst, substring = true), true).fetchSemanticsNodes().isNotEmpty()
    private fun wacht(tekst: String) = try { regel.waitUntil(10_000) { staatEr(tekst) } } catch (f: androidx.compose.ui.test.ComposeTimeoutException) { beeld("fout-dagboek"); throw AssertionError("Niet gevonden: $tekst", f) }
    private fun weg(tekst: String) = regel.waitUntil(10_000) { !staatEr(tekst) }
    /** Het element met deze kenmerken, zodra het er staat: op een drukke Mac is dat niet altijd meteen. */
    private fun zodra(wat: SemanticsMatcher): SemanticsNodeInteraction {
        try { regel.waitUntil(10_000) { regel.onAllNodes(wat).fetchSemanticsNodes().isNotEmpty() } } catch (f: androidx.compose.ui.test.ComposeTimeoutException) { beeld("fout-dagboek"); throw AssertionError("Niet gevonden: ${wat.description}", f) }
        return regel.onAllNodes(wat)[0]
    }
    /** Een knop, een rij of een antwoord met deze tekst of deze naam. */
    private fun tik(tekst: String) = zodra(hasClickAction() and (hasText(tekst) or hasContentDescription(tekst))).inBeeld().performClick()
    /** Een knop onderaan een blad staat vast: daar valt niets te schuiven. */
    private fun SemanticsNodeInteraction.inBeeld() = try { performScrollTo() } catch (_: AssertionError) { this }
    private fun veld(naam: String) = zodra(hasContentDescription(naam) and androidx.compose.ui.test.hasSetTextAction())
    private fun naarDagboek() { wacht("Welkom Sam"); zodra(hasContentDescription("Dagboek", substring = true) and hasClickAction()).inBeeld().performClick(); wacht("DAGBOEK"); wacht("Slaap"); gelezen() }
    /** Zolang de dag nog niet gelezen is, doet een tik op een rij niets. Dan staat er ook nog nergens "Vul in" of "Schrijf". */
    private fun gelezen() = wachtTot { staatEr("Vul in") || staatEr("Schrijf") }
    private fun laatste() = log.dagen.last()["velden"] as JsonObject

    @Test fun `één tik op hoe je je voelt en je bent klaar`() {
        kaart.zet(v, "slaap" to "7u10", "stappen" to "4210"); kaart.zet(Datum.plus(v, -3), "energie" to "6"); kaart.zet(Datum.plus(v, -2), "energie" to "8"); kaart.zet(Datum.plus(v, -5), "energie" to "8"); kaart.zet(Datum.plus(v, -4), "gewicht" to "81.4")
        start(); naarDagboek(); wacht("Uit Health Connect"); wacht("Eén tik en je bent klaar. De rest mag."); beeld("40-dagboek")
        tik("Goed"); zodra(hasText("Goed") and hasClickAction()).assertIsSelected(); wacht("Bewaard. De rest mag, maar moet niet."); wachtTot { log.dagen.size == 1 }; beeld("41-dagboek-gekozen")
        assertEquals(v, log.dagen[0]["log_date"].tekst); assertEquals(mapOf("energie" to JsonPrimitive("8")), log.dagen[0]["velden"] as Map<String, JsonElement>)
        assertTrue("de dag kleurt meteen", regel.onAllNodes(hasContentDescription("${Datum.voluit(v)}, ingevuld")).fetchSemanticsNodes().isNotEmpty())
        // Nog eens op hetzelfde tikken verandert niets.
        tik("Goed"); tik("Moe"); wachtTot { log.dagen.size == 2 }; assertEquals("4", laatste()["energie"].tekst)
        tik("Klaar"); wacht("Welkom Sam")
    }

    @Test fun `slaap, stappen en gewicht, elk op een eigen blad dat vanzelf bewaart`() {
        kaart.zet(v, "slaap" to "7u10")
        start(); naarDagboek(); wacht("7 u 10")
        tik("Slaap"); wacht("HOE LANG HEB JE GESLAPEN?"); beeld("42-blad-slaap")
        veld("Slaap, uur").performTextReplacement("6"); veld("Slaap, min").performTextReplacement("5"); tik("Klaar"); wachtTot { log.dagen.isNotEmpty() && laatste()["slaap"].tekst == "6u05" }; wacht("6 u 05"); weg("Uit Health Connect")
        tik("Stappen"); wacht("HOEVEEL STAPPEN ZETTE JE?"); veld("Stappen").performTextInput("8.500"); tik("Klaar"); wachtTot { "stappen" in laatste() }; assertEquals("8500", laatste()["stappen"].tekst); wacht("8.500")
        // Een cijfer dat niet kan: het blad blijft open en zegt wat je moet typen.
        tik("Gewicht"); wacht("Vorige keer, ${Datum.inZin(Datum.plus(v, -7))}: 81,6 kg"); veld("Gewicht, kg").performTextInput("813"); tik("Klaar"); wacht("Typ je gewicht in kg, bijvoorbeeld 81,3."); beeld("43-blad-gewicht-fout")
        veld("Gewicht, kg").performTextReplacement("81,3"); weg("Typ je gewicht in kg"); beeld("44-blad-gewicht"); tik("Klaar"); wacht("81,3 kg"); wachtTot { "gewicht" in laatste() }; assertEquals("81.3", laatste()["gewicht"].tekst)
        // Zonder iets te typen sluiten bewaart niets.
        val keer = log.dagen.size; tik("Gewicht"); wacht("Vorige keer"); tik("Klaar"); regel.waitForIdle(); assertEquals(keer, log.dagen.size)
    }

    @Test fun `iets voor je coach bewaart na een stilte, ook zonder op Klaar te tikken`() {
        start(); naarDagboek(); tik("Iets voor je coach"); wacht("IETS VOOR JE COACH"); veld("Iets voor je coach").performTextInput("Slecht geslapen, druk op het werk.")
        regel.mainClock.advanceTimeBy(1_000); wachtTot { log.dagen.isNotEmpty() }; assertEquals("Slecht geslapen, druk op het werk.", laatste()["notities"].tekst); beeld("45-blad-coach")
        tik("Klaar"); wacht("Slecht geslapen, druk op het werk.")
    }

    // Terug met een veeg (Max, 23/12/2026). De hele weg tot bij Vandaag, ook met de knop van het toestel: TerugTest.
    private fun veeg(y: Float = 0.9f) { regel.waitForIdle(); regel.onAllNodes(isRoot()).onFirst().performTouchInput { naarRechts(0.6f, y = y) }; regel.waitForIdle() }

    @Test fun `een blad wegvegen bewaart wat je typte, en zegt het eerst als iets niet kan`() {
        start(); naarDagboek(); tik("Iets voor je coach"); wacht("IETS VOOR JE COACH"); veld("Iets voor je coach").performTextInput("Druk op het werk."); veeg(0.15f); weg("IETS VOOR JE COACH")
        wacht("Druk op het werk."); wachtTot { log.dagen.isNotEmpty() }; assertEquals("Druk op het werk.", laatste()["notities"].tekst)
        // Een cijfer dat niet kan: het blad komt terug en zegt waarom. Wie dan nog eens veegt, wil weg.
        tik("Gewicht"); wacht("Vorige keer,"); veld("Gewicht, kg").performTextInput("813"); veeg(0.15f); wacht("Typ je gewicht in kg, bijvoorbeeld 81,3."); assertTrue("het blad staat er weer", staatEr("Vorige keer,")); veeg(0.15f); weg("Vorige keer,"); assertFalse(log.dagen.any { "gewicht" in (it["velden"] as JsonObject) })
    }

    @Test fun `van een dag uit de lijst veeg je terug naar de lijst, naar vandaag, en naar het vorige scherm`() {
        kaart.zet(g, "gewicht" to "80.9"); nep.bij("/db/rest/v1/daily_logs") { r -> if (r.target.contains("and=")) json("""[{"id":1,"log_date":"$g","data":{"gewicht":"80.9","notities":"Vroeg gaan slapen."}}]""") else json("[]") }
        start(); naarDagboek(); tik("Eerdere dagen"); wacht("Vroeg gaan slapen."); tik("${Datum.voluit(g)} aanpassen"); wacht("Hoe voelde je je die dag?")
        veeg(); wacht("Vroeg gaan slapen."); assertFalse(staatEr("Hoe voelde je je die dag?")); veeg(); wacht("Hoe voel je je vandaag?"); veeg(); wacht("Welkom Sam")
    }

    @Test fun `iets toevoegen, een schaal en vaste antwoorden`() {
        kaart.vragen = """[{"id":"stress","door":"coach"},{"id":"water","door":"gebruik"}]"""
        start(); naarDagboek(); wacht("Gevraagd door je coach"); wacht("Water")
        tik("+ Iets toevoegen"); wacht("WAT WIL JE BIJHOUDEN?"); beeld("46-toevoegen")
        zodra(hasText("Stress") and isToggleable()).performClick(); wacht("Je coach vraagt dit. Het blijft op je kaart staan."); assertEquals(0, account.size)
        zodra(hasText("Inslapen") and isToggleable()).performClick(); wachtTot { account.isNotEmpty() }; assertEquals("""["inslapen","water"]""", account.last()["dagboek_vragen"].toString())
        zodra(hasText("Water") and isToggleable()).performClick(); wachtTot { account.size == 2 }; assertEquals("""["inslapen"]""", account.last()["dagboek_vragen"].toString())
        assertFalse("een vraag voor vrouwen staat er niet bij", staatEr("Cyclus")); tik("Klaar"); weg("WAT WIL JE BIJHOUDEN?"); assertFalse(staatEr("Water"))
        tik("Stress"); wacht("10 = heel veel"); beeld("47-blad-schaal"); tik("Stress: 7 van 10"); wachtTot { log.dagen.isNotEmpty() }; assertEquals("7", laatste()["stress"].tekst); regel.mainClock.advanceTimeBy(600); weg("10 = heel veel"); wacht("7 op 10")
        // Nog eens op hetzelfde antwoord tikken wist het.
        tik("Stress"); wacht("10 = heel veel"); zodra(hasContentDescription("Stress: 7 van 10")).assertIsSelected(); tik("Stress: 7 van 10"); wachtTot { log.dagen.size == 2 }; assertEquals(JsonNull, laatste()["stress"])
        zodra(hasContentDescription("Stress: 7 van 10")).assertIsNotSelected(); tik("Klaar"); weg("10 = heel veel")
        tik("Inslapen"); wacht("HOE LANG DUURDE INSLAPEN?"); beeld("48-blad-keuze"); tik("Meer dan 30 minuten"); regel.mainClock.advanceTimeBy(600); weg("HOE LANG DUURDE INSLAPEN?"); wachtTot { log.dagen.size == 3 }; assertEquals("Meer dan 30 minuten", laatste()["inslapen"].tekst)
    }

    @Test fun `stoelgang heeft twee vragen, en een training pas een uitleg na een ja`() {
        kaart.vragen = """[{"id":"stoelgang","door":"eigen"},{"id":"training","door":"eigen"}]"""
        start(); naarDagboek(); tik("Stoelgang"); wacht("Type 3 en 4 zijn normaal."); veld("Hoe vaak ging je naar het toilet?, keer").performTextInput("2"); tik("Type 4: gladde slang (ideaal)"); beeld("49-blad-stoelgang"); tik("Klaar"); wacht("2 keer, type 4")
        wachtTot { kaart.data(v).keys.containsAll(listOf("toiletFreq", "bristol")) }; assertEquals("Type 4 - gladde slang (ideaal)", kaart.data(v)["bristol"].tekst)
        tik("Training"); wacht("HEB JE GETRAIND?"); assertFalse(staatEr("Wat heb je gedaan?")); tik("Ja, cardio"); wacht("Wat heb je gedaan?"); veld("Wat heb je gedaan?").performScrollTo().performTextInput("5 km gelopen"); tik("Klaar"); wacht("5 km gelopen"); wacht("Ja, cardio")
    }

    @Test fun `zonder verbinding werkt alles, en daarna vertrekt het in één verzoek`() {
        kaart.zet(v, "slaap" to "7u10"); val kern = start(); naarDagboek(); wacht("7 u 10")
        log.weg = true; kern.online.value = false
        tik("Topfit"); wacht("Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt."); tik("Gewicht"); veld("Gewicht, kg").performTextInput("80,9"); tik("Klaar"); wacht("80,9 kg"); wachtTot { kern.wachtrij.dagboekWacht(v).size == 2 }; beeld("50-dagboek-wacht")
        // Een andere dag opent ook, met dezelfde vragen; wat wacht, staat er nog als je terugkomt.
        tik("${Datum.voluit(g)}, nog niet ingevuld"); wacht("Hoe voelde je je die dag?"); wacht("Geen verbinding. Je kunt gewoon invullen"); tik("Goed"); beeld("51-dagboek-andere-dag"); tik("${Datum.voluit(v)}, ingevuld"); wacht("80,9 kg"); wacht("7 u 10")
        zodra(hasText("Topfit") and hasClickAction()).assertIsSelected()
        log.weg = false; kern.online.value = true; kern.verstuur(); wachtTot { log.dagen.size == 2 }; wacht("Bewaard. De rest mag, maar moet niet.")
        assertEquals(mapOf(v to setOf("energie", "gewicht"), g to setOf("energie")), log.dagen.associate { it["log_date"].tekst to (it["velden"] as JsonObject).keys.toSet() })
    }

    @Test fun `een storing bij het laden houdt je niet tegen, en een weigering zet terug wat er stond`() {
        kaart.stuk = 502; start(); naarDagboek(); wacht("Je dagboek laden lukt even niet. Wat je al invulde, zie je straks weer. Invullen kan wel."); beeld("52-dagboek-storing"); tik("Goed"); wachtTot { log.dagen.size == 1 }
        kaart.stuk = 0; tik("Opnieuw proberen"); weg("Wat je al invulde"); zodra(hasText("Goed") and hasClickAction()).assertIsSelected()
        log.weigerVeld = "energie"; tik("Moe"); wacht("Typ je gewicht in kg, bijvoorbeeld 81,3."); zodra(hasText("Goed") and hasClickAction()).assertIsSelected(); zodra(hasText("Moe") and hasClickAction()).assertIsNotSelected()
    }

    @Test fun `iets dat in versie 1_0 nooit verstuurd is, gaat enkel mee als je dat wil`() {
        kaart.zet(g, "slaap" to "6u30")
        geheugen.schrijf("daglog-u1-$g", """{"energie":"7","gewicht":"81,3","slaap":"7u","notities":""}"""); geheugen.schrijf("daglog-u1-${Datum.plus(v, -40)}", """{"energie":"3"}""")
        start(); naarDagboek(); wacht("Op ${Datum.voluit(g).lowercase()} vulde je iets in dat nooit verstuurd is. Wil je het bewaren?"); beeld("53-dagboek-concept"); assertEquals(0, log.dagen.size)
        tik("Bewaren"); wacht("Hoe voelde je je die dag?"); wachtTot { log.dagen.size == 1 }
        assertEquals(g, log.dagen[0]["log_date"].tekst); assertEquals("""{"energie":"7","gewicht":"81.3"}""", laatste().toString()); wachtTot { geheugen.alles.keys.none { it.startsWith("daglog-") } }
        zodra(hasText("Goed") and hasClickAction()).assertIsSelected()
        // De kaart volgt de dag: een tik op vandaag gaat gewoon terug.
        tik("${Datum.voluit(v)}, nog niet ingevuld"); wacht("Hoe voel je je vandaag?")
    }

    @Test fun `de eerdere dagen, een dag openen en terug`() {
        kaart.zet(g, "gewicht" to "80.9", "energie" to "4")
        nep.bij("/db/rest/v1/daily_logs") { r -> if (r.target.contains("and=")) json("""[{"id":2,"log_date":"$v","data":{"gewicht":"80.4","slaap":"7u10","stappen":"9200","energie":"7","training":"Ja, krachttraining","hrv":"48","ontbijt":"2 eieren","notities":"Goed geslapen."}},{"id":1,"log_date":"$g","data":{"type":"daglog","datum":"$g"}}]""") else json("[]") }
        start(); naarDagboek(); tik("Eerdere dagen"); wacht("Goed geslapen."); wacht("Hier vulde je niets in."); beeld("54-eerdere-dagen")
        tik("Meer van ${Datum.voluit(v)}"); wacht("Hartslagvariatie"); wacht("2 eieren"); beeld("55-eerdere-dagen-open"); assertFalse(staatEr("Weekreflectie"))
        tik("${Datum.voluit(g)} aanpassen"); wacht("Hoe voelde je je die dag?"); wacht("80,9 kg"); zodra(hasText("Moe") and hasClickAction()).assertIsSelected()
    }

    @Test fun `een andere dag kies je in de kalender, nooit een dag die nog moet komen`() {
        start(); naarDagboek(); tik("${Datum.voluit(v)}. Kies een andere dag"); wacht("KIES EEN ANDERE DAG"); beeld("56-kalender")
        assertEquals("morgen kan je niet kiezen", 0, regel.onAllNodes(hasContentDescription(Datum.voluit(Datum.plus(v, 1), v)) and androidx.compose.ui.test.isEnabled()).fetchSemanticsNodes().size)
        if (v.takeLast(2) != "01") { zodra(hasContentDescription(Datum.voluit(g)) and hasClickAction()).performClick(); wacht("Hoe voelde je je die dag?"); wachtTot { nep.vragen.any { it.target.contains("datum=$g") } } }
    }

    @Test fun `een Kompas-lid vraagt advies op zijn dagboek`() {
        var uit = true; val nummers = CopyOnWriteArrayList<String>()
        nep.bij("/api/v2/ai/kompas-section") { r -> nummers += leesJson(r.body!!.utf8())["request_id"].tekst!!; if (uit) json("""{"ok":false,"error":{"code":"KOMPAS_AI_TOESTEMMING","message":"Zet AI aan."}}""", 403) else json("""{"ok":true,"data":{"opvalt":["Je slaapt korter in het weekend."],"acties":["Ga zaterdag op je gewone uur slapen."],"aanmoediging":"Je hield je stappen goed vol."}}""") }
        val keuzes = CopyOnWriteArrayList<JsonElement>(); nep.bij("/db/rest/v1/consents") { r -> keuzes += leesJson(r.body!!.utf8())!!; uit = false; json("[{}]", 201) }
        start(kompas = true); naarDagboek(); tik("Advies op je dagboek"); wacht("Uitzetten kan altijd op de pagina Meer."); beeld("57-advies-ai-uit"); assertEquals(Advies.nummer("u1", "dagboek", v), nummers[0])
        tik("AI aanzetten"); wacht("Je slaapt korter in het weekend."); beeld("58-advies"); assertEquals("ja", keuzes[0]["data"]["ai_vraag"].tekst); assertEquals(Advies.UITLEG, keuzes[0]["data"]["venster_tekst"].tekst)
        assertFalse("vandaag geeft nog eens vragen hetzelfde", staatEr("Vraag nieuw advies"))
        tik("Advies op je dagboek"); weg("Je slaapt korter in het weekend."); assertEquals(2, nummers.size)
    }

    @Test @Config(qualifiers = "w320dp-h568dp-320dpi") fun `op een smal toestel past alles naast elkaar`() {
        kaart.zet(v, "slaap" to "7u10", "stappen" to "4210", "energie" to "8"); start(); naarDagboek(); wacht("Uit Health Connect"); beeld("59-dagboek-smal"); tik("Slaap"); wacht("HOE LANG HEB JE GESLAPEN?"); beeld("59b-dagboek-smal-slaap")
    }

    @Test @Config(qualifiers = "w320dp-h568dp-320dpi", fontScale = 1.3f) fun `smal toestel met grote letters`() {
        kaart.zet(v, "slaap" to "7u10", "stappen" to "4210"); start(); naarDagboek(); wacht("Uit Health Connect"); beeld("59c-dagboek-smal-groot"); tik("+ Iets toevoegen"); wacht("WAT WIL JE BIJHOUDEN?"); beeld("59d-toevoegen-smal-groot")
    }

    @Test @Config(fontScale = 2f) fun `gewoon toestel met de grootste letters`() {
        kaart.zet(v, "slaap" to "7u10", "stappen" to "4210", "energie" to "8"); start(); naarDagboek(); wacht("Uit Health Connect"); beeld("59e-dagboek-grootst")
    }
}
