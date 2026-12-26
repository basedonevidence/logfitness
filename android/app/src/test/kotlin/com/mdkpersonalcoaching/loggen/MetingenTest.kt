package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** De regels van een meting. Zelfde verwachtingen als tests/metingen-model.test.mjs van de web-app. */
class MetingenRegelsTest {
    private val v = "2026-12-22"
    private fun met(bestaand: String?, vararg getypt: Pair<String, String>) = MetingRegels.met(bestaand?.let(::leesJson), mapOf(*getypt), v)
    private fun rij(uit: MetingRegels.Uit) = (uit as MetingRegels.Uit.Rij).data
    private fun fouten(uit: MetingRegels.Uit) = (uit as MetingRegels.Uit.Fout).velden
    private fun veld(sleutel: String) = MetingRegels.velden.first { it.sleutel == sleutel }

    @Test fun `alles mag leeg blijven, ook je gewicht, maar niet alles tegelijk`() {
        assertEquals(leesJson("""{"waist_cm":88,"type":"tanita","datum":"$v"}"""), rij(met(null, "waist_cm" to "88")))
        assertEquals(81.3, rij(met(null, "weight" to "81.3"))["weight"].getal!!, 0.0); assertEquals(81.3, rij(met(null, "weight" to " 81,3 "))["weight"].getal!!, 0.0)
        assertEquals(MetingRegels.Uit.Leeg, met(null)); assertEquals(MetingRegels.Uit.Leeg, met(null, "weight" to "")); assertEquals(MetingRegels.Uit.Leeg, met("""{"weight":80,"type":"tanita"}""", "weight" to " "))
    }

    @Test fun `enkel wat je aanraakte verandert, en wat de app niet kent blijft staan`() {
        val data = rij(met("""{"tanitaGewicht":"82","gewicht":81.9,"tanitaVet":"18,2","segmenten":[1],"skinfolds":{"buik":12}}""", "weight" to "81,3"))
        assertEquals(81.3, data["weight"].getal!!, 0.0); assertFalse("tanitaGewicht" in data); assertFalse("gewicht" in data)
        assertEquals("18,2", data["tanitaVet"].tekst); assertEquals(1, data["segmenten"].lijst.size); assertEquals(12.0, data["skinfolds"]["buik"].getal!!, 0.0)
        val leeg = rij(met("""{"weight":81,"tanitaVet":"18,2"}""", "fat_pct" to "")); assertNull(MetingRegels.waarde(leeg, veld("fat_pct"))); assertEquals(81.0, leeg["weight"].getal!!, 0.0)
    }

    @Test fun `de grenzen zijn die van de server, en de fout zegt wat je moet typen`() {
        assertEquals(mapOf("weight" to "Typ je gewicht in kg, bijvoorbeeld 81,3."), fouten(met(null, "weight" to "8")))
        assertEquals(setOf("waist_cm", "fat_pct"), fouten(met("""{"weight":80}""", "waist_cm" to "300", "fat_pct" to "veel", "bmr" to "1750")).keys)
        for ((sleutel, laag, hoog) in listOf(Triple("weight", "20", "400"), Triple("waist_cm", "30", "250"), Triple("visceral", "0", "60"), Triple("bone_mass", "0,5", "10"))) { rij(met(null, sleutel to laag)); rij(met(null, sleutel to hoog)) }
        assertTrue(met(null, "weight" to "19,9") is MetingRegels.Uit.Fout); assertTrue(met(null, "weight" to "400,1") is MetingRegels.Uit.Fout)
    }

    @Test fun `een waarde zoals je ze typt en zoals ze er staat`() {
        assertEquals(listOf("81,3", "1750", "81,33", ""), listOf(81.3, 1750.0, 81.333333, null).map(MetingRegels::inVak))
        assertEquals(listOf("81,3 kg", "88 cm", "18,5 %", "6", "1.750 kcal", "35 jaar"), listOf("weight" to 81.3, "waist_cm" to 88.0, "fat_pct" to 18.5, "visceral" to 6.0, "bmr" to 1750.0, "metabolic_age" to 35.0).map { (s, n) -> MetingRegels.toon(n, veld(s)) })
        assertEquals("Vet 18,5 %, spiermassa 38,2 kg, vet rond je organen 6", MetingRegels.zin(leesJson("""{"fat_pct":18.5,"tanitaSpier":"38,2","visceral":6,"weight":81}"""))); assertEquals("", MetingRegels.zin(leesJson("""{"weight":81}""")))
    }

    @Test fun `alle metingen, met je gewicht uit het Dagboek ertussen`() {
        val dagen = MetingRegels.perDag(leesJson("""[{"log_date":"2026-12-20","data":{"weight":81}},{"log_date":"2026-12-10","data":{"waist_cm":90}},{"log_date":"2026-12-05","data":{"skinfolds":{}}}]""").lijst, emptyList())
        val dagboek = leesJson("""[{"log_date":"2026-12-20","data":{"gewicht":"80.2"}},{"log_date":"2026-12-15","data":{"gewicht":"81,5"}},{"log_date":"2026-12-01","data":{"gewicht":82}},{"log_date":"2026-11-30","data":{"energie":"8"}}]""").lijst
        val lijst = MetingRegels.lijst(dagen, dagboek, v)
        assertEquals(listOf("2026-12-20", "2026-12-15", "2026-12-10", "2026-12-01"), lijst.map { it.datum }); assertEquals(listOf(81.0, 81.5, null, 82.0), lijst.map { it.kg })
        assertEquals(listOf("0,5 kg minder dan de vorige keer", "0,5 kg minder dan de vorige keer", "", ""), lijst.map { MetingRegels.verschilZin(it.verschil) })
        assertEquals(listOf(false, true, false, true), lijst.map { it.uitDagboek }); assertEquals("Taille 90 cm", lijst[2].rest)
        assertEquals("Gelijk aan de vorige keer", MetingRegels.verschilZin(0.0)); assertEquals("1,2 kg meer dan de vorige keer", MetingRegels.verschilZin(1.2))
        assertEquals("2026-12-20", MetingRegels.vorige(dagen, MetingRegels.gewicht, v)!!.datum); assertNull(MetingRegels.vorige(dagen, MetingRegels.gewicht, "2026-12-20"))
    }

    @Test fun `wat je typte blijft staan, tot er later iets bewaard is`() {
        val nieuw = MetingRegels.concept(mapOf("weight" to "80", "fat_pct" to ""), 1_766_400_000_000)
        assertEquals(mapOf("weight" to "80", "fat_pct" to ""), MetingRegels.leesConcept(nieuw, null)); assertEquals(2, MetingRegels.leesConcept(nieuw, "2025-12-22T10:00:00.12+00:00").size)
        assertTrue(MetingRegels.leesConcept(nieuw, "2026-01-01T00:00:00+00:00").isEmpty())
        // De vorm van versie 1.0: enkel de vakken, en een leeg vak zei niets.
        assertEquals(mapOf("weight" to "79"), MetingRegels.leesConcept(leesJson("""{"weight":"79","fat_pct":"","iets":"1"}"""), null)); assertTrue(MetingRegels.leesConcept(leesJson("""{"weight":"79"}"""), "2026-01-01T00:00:00Z").isEmpty())
        assertTrue(MetingRegels.leesConcept(null, null).isEmpty())
    }
}

class MetingenTest : SchermProef() {
    private fun dag(n: Int) = Datum.plus(vandaag, -n.toLong())
    /** De metingen op de server: een dag en zijn gegevens. */
    private val op = CopyOnWriteArrayList<Pair<String, String>>()
    private val dagboek = CopyOnWriteArrayList<Pair<String, String>>()
    private var vorig = "null"
    private fun lijst(rijen: List<Pair<String, String>>) = rijen.sortedByDescending { it.first }.mapIndexed { i, (d, data) -> """{"id":$i,"log_date":"$d","updated_at":"2026-01-01T09:00:00Z","data":$data}""" }.joinToString(",", "[", "]")

    private fun start(verborgen: Boolean = false): Kern {
        val kern = kern()
        tabel("body_metrics") { lijst(op) }; tabel("daily_logs") { lijst(dagboek) }
        nep.bij("/api/v2/log/dagboek-kaart") { json("""{"ok":true,"data":{"datum":"$vandaag","vandaag":"$vandaag","dag":{},"vorig_gewicht":$vorig}}""") }
        nep.bij("/api/v2/log/save") { r ->
            val b = leesJson(r.body!!.utf8()); val rij = b["row"] as JsonObject; bewaard += "${b["table"].tekst} save" to rij
            op.removeAll { it.first == rij["log_date"].tekst }; op += rij["log_date"].tekst!! to rij["data"].toString()
            json("""{"ok":true,"data":{"id":12,"log_date":${rij["log_date"]},"updated_at":"2026-01-01T09:00:00Z","data":${rij["data"]}}}""")
        }
        nep.bij("/db/auth/v1/user") { json("""{"id":"u1","user_metadata":{"gewicht_verborgen":$verborgen}}""") }
        // De kortste weg naar een meting: het hoofdscherm van Progressie van wie net begint.
        api("log/progressie") { """{"ok":true,"data":{"vandaag":"$vandaag","nieuw":true,"coach":null,"zin":null,"kaarten":{},"gewicht_verborgen":$verborgen}}""" }
        return toon(kern)
    }
    private fun naarMeting() { tik("Progressie"); tik("Of vul je gewicht in"); wacht("Wat zegt de weegschaal?") }
    /** Het blad ligt over de pagina, en die heeft ook een knop Bewaren: de laatste is die van het blad. */
    private fun bewaarBlad() { regel.waitForIdle(); val knoppen = regel.onAllNodes(hasText("Bewaren") and hasClickAction()); knoppen[knoppen.fetchSemanticsNodes().lastIndex].performClick() }
    private fun laatste(): JsonElement? = geschreven("body_metrics save").last()["data"]
    private fun selectie(naam: String) = veld(naam).fetchSemanticsNode().config.getOrNull(SemanticsProperties.TextSelectionRange)

    @Test fun `eerst enkel je gewicht, met wat het de vorige keer was`() {
        op += dag(7) to """{"weight":81.6}"""; dagboek += dag(3) to """{"gewicht":"81.4"}"""; vorig = """{"datum":"${dag(3)}","kg":81.4}"""
        start(); naarMeting(); wacht("Vorige keer, ${Datum.inZin(dag(3))}: 81,4 kg"); wacht("Vetpercentage, spiermassa, water"); wacht("Meten zonder weegschaal"); beeld("50-meting-leeg")
        tik("Bewaren"); wacht("Typ je gewicht in kg, bijvoorbeeld 81,3."); beeld("51-meting-fout"); assertTrue(bewaard.isEmpty())
        veld("Gewicht, kg").performTextReplacement("81,3"); wachtWeg("Typ je gewicht in kg"); veld("Gewicht, kg").performImeAction(); wacht("Bewaard."); beeld("52-meting")
        assertEquals(leesJson("""{"weight":81.3,"type":"tanita","datum":"$vandaag"}"""), laatste())
        // Nog eens op Bewaren tikken verandert niets.
        tik("Bewaren"); wacht("Bewaard."); assertEquals(1, bewaard.size)
        // Wie in het vak tikt, typt erover.
        veld("Gewicht, kg").performClick(); tot("alles geselecteerd") { selectie("Gewicht, kg")?.length == 4 }
    }

    @Test fun `de rest van de weegschaal en je taille op een blad, en je gewicht mag leeg blijven`() {
        op += dag(9) to """{"waist_cm":89.5}"""
        start(); naarMeting(); tik("Taille"); wacht("Vorige keer, ${Datum.inZin(dag(9))}: 89,5 cm"); beeld("53-taille")
        veld("Taille, cm").performTextReplacement("8"); bewaarBlad(); wacht("Typ je taille in cm, bijvoorbeeld 88."); beeld("54-taille-fout")
        veld("Taille, cm").performTextReplacement("88"); bewaarBlad(); wacht("88 cm"); assertEquals(leesJson("""{"waist_cm":88,"type":"tanita","datum":"$vandaag"}"""), laatste())
        tik("Meer van je weegschaal", true); beeld("55-weegschaal"); veld("Vetpercentage, %").performTextReplacement("18,5"); veld("Spiermassa, kg").performTextReplacement("38,2")
        // Sluiten zonder te bewaren: de rij zegt het, en wat je typte staat er nog.
        regel.runOnUiThread { regel.activity.onBackPressedDispatcher.onBackPressed() }; wacht("Nog niet bewaard"); beeld("56-nog-niet-bewaard"); assertEquals(1, bewaard.size)
        tik("Meer van je weegschaal", true); bewaarBlad(); wacht("Vet 18,5 %, spiermassa 38,2 kg"); beeld("57-meting-vol")
        assertEquals(leesJson("""{"waist_cm":88,"type":"tanita","datum":"$vandaag","fat_pct":18.5,"muscle":38.2}"""), laatste())
    }

    @Test fun `een andere dag aanpassen vanuit de lijst`() {
        op += dag(0) to """{"weight":81.3}"""; op += dag(7) to """{"tanitaGewicht":"81,6","fat_pct":18.9,"segmenten":[1]}"""; op += dag(20) to """{"weight":82.4,"waist_cm":90}"""; dagboek += dag(3) to """{"gewicht":"81.4"}"""
        start(); naarMeting(); wacht("Bewaard."); tik("Alle metingen"); wacht("Uit je dagboek"); wacht("0,2 kg minder dan de vorige keer"); wacht("Taille 90 cm"); beeld("58-alle-metingen")
        tik(Datum.voluit(dag(7)), true); wacht("Wat zegt de weegschaal?"); tot("de waarde van die dag") { staat(hasText("81,6")) }
        veld("Gewicht, kg").performTextReplacement("81.9"); tik("Bewaren"); wacht("Bewaard.")
        assertEquals(leesJson("""{"fat_pct":18.9,"segmenten":[1],"weight":81.9,"type":"tanita","datum":"${dag(7)}"}"""), laatste())
        tikNaam("Terug naar Alle metingen"); wacht("81,9 kg"); tikNaam("Terug naar", true); wacht("Progressie")
    }

    @Test fun `zonder verbinding blijft je meting op het toestel, en ze vertrekt later`() {
        val kern = start(); naarMeting(); veld("Gewicht, kg"); val bewaar = nep.antwoorden.getValue("/api/v2/log/save"); weg("/api/v2/log/save"); weg("/db/rest/v1/body_metrics")
        veld("Gewicht, kg").performTextReplacement("81,3"); tik("Bewaren"); wacht("Bewaard op je toestel."); beeld("59-meting-wacht"); assertEquals(1, kern.wachtrij.items.value.size)
        nep.bij("/api/v2/log/save", bewaar); tabel("body_metrics") { lijst(op) }; kern.verstuur(); tot("verstuurd") { kern.wachtrij.items.value.isEmpty() }; wacht("Bewaard."); wachtWeg("op je toestel")
        assertEquals(JsonPrimitive(81.3), laatste()["weight"])
    }

    @Test fun `weigert de server je meting, dan staat er waarom en blijft staan wat je typte`() {
        start(); naarMeting(); nep.bij("/api/v2/log/save") { json("""{"ok":false,"error":{"code":"VALIDATION","message":"Kies een datum die niet in de toekomst ligt."}}""", 400) }
        veld("Gewicht, kg").performTextReplacement("81,3"); tik("Bewaren"); wacht("Kies een datum die niet in de toekomst ligt."); tot("wat je typte") { staat(hasText("81,3")) }
        assertTrue(geheugen.alles.keys.any { it == "meting-u1-$vandaag" })
    }

    @Test fun `wie zijn gewicht liever niet ziet, krijgt geen vorige keer`() {
        op += dag(0) to """{"weight":80.9}"""; op += dag(7) to """{"weight":81.6}"""; op += dag(8) to """{"weight":82}"""; vorig = """{"datum":"${dag(7)}","kg":81.6}"""
        start(verborgen = true); naarMeting(); wacht("Bewaard."); wachtWeg("Vorige keer"); wachtWeg("Alle metingen")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `op een smal toestel met grote letters past alles`() {
        op += dag(0) to """{"weight":81.3,"fat_pct":18.5,"muscle":38.2,"waist_cm":88}"""; op += dag(7) to """{"weight":81.6}"""; vorig = """{"datum":"${dag(7)}","kg":81.6}"""
        start(); naarMeting(); wacht("Bewaard."); beeld("50-meting-smal"); tik("Meer van je weegschaal", true); veld("Botmassa, kg"); beeld("55-weegschaal-smal")
    }
}
