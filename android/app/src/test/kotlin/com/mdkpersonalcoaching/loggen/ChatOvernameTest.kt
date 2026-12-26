package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Een schermafbeelding van een andere app overnemen in de chat (deel van nr. 31, en D1: nooit zelf 0 kg invullen). */
class ChatOvernameTest : SchermProef() {
    private val dagen = CopyOnWriteArrayList<JsonElement>()
    private val gisteren = Datum.plus(vandaag, -1)
    private val logs = mutableMapOf<String, String>()

    private fun begin(vararg acties: String) {
        val kern = kern()
        for (t in listOf("nutrition_logs", "workout_logs", "body_metrics", "daily_logs")) tabel(t) { r -> if ("log_date=eq." in r.target) logs[t] ?: "[]" else "[]" }
        tabel("consents"); tabel("custom_exercises")
        val berichten = """[{"role":"user","content":"Foto","foto":{"soort":"scherm","beschrijving":"Schermafbeelding van een app."}},{"role":"assistant","content":"Ik heb je gegevens klaargezet. Kijk ze na.","acties":[${acties.joinToString(",")}]}]"""
        tabel("mdktje_gesprekken") { r -> if ("id=eq." in r.target) """[{"id":"g1","titel":"Schermafbeelding","berichten":$berichten}]""" else """[{"id":"g1","titel":"Schermafbeelding","updated_at":"2026-12-22T10:00:00Z"}]""" }
        api("vraag/status") { """{"ok":true,"data":{"beschikbaar":true,"toestemming":true,"foto":true,"rest":9}}""" }
        api("log/dagboek") { dagen += it!!; """{"ok":true,"data":{"id":3}}""" }
        nep.bij("/data/exercises.json") { Nep.json("""{"exercises":[{"id":"ex_005","name_nl":"Opdrukken","name_en":"Push-up"}]}""") }
        toon(kern); tikNaam("Jouw MDK’tje", deel = true); tik("Gesprekken"); tik("Schermafbeelding", deel = true); wacht("Ik heb je gegevens klaargezet")
    }
    private fun kaart(deel: String, rest: String, datum: String = gisteren) = """{"soort":"overname","deel":"$deel","app":"TestApp","datum":"$datum","stand":"open",$rest}"""
    private val eten = """"datumTekst":"Gisteren","items":[{"naam":"Havermout","hoeveelheid":"60 g","gram":60,"maaltijd":"ontbijt","kcal":222,"eiwit":8,"geschat":["eiwit"]},{"naam":"Banaan","maaltijd":"ontbijt","kcal":105},{"naam":"Soep","kcal":180}],"overig":["water: 1,5 l"],"onleesbaar":"De onderste regel.""""
    private fun lees(e: JsonElement) = e["data"] as JsonObject

    @Test fun `voeding - per maaltijd één rij, de klant kiest de maaltijd die ontbreekt en haalt weg wat niet klopt`() {
        begin(kaart("voeding", eten)); wacht("Voeding uit je schermafbeelding (TestApp)"); wacht("Op het scherm: Gisteren"); wacht("Ontbijt: 222 kcal, 8 g eiwit"); wacht("Geschat: eiwit"); beeld("o1-voeding")
        tik("Bewaren"); wacht("Kies eerst bij welke maaltijd dit hoort."); assertTrue(geschreven("nutrition_logs save").isEmpty())
        doe(hasText("Lunch") and hasClickAction()).performScrollTo().performClick(); tikNaam("Haal Banaan weg"); wachtWeg("Banaan"); tik("Bewaren"); wacht("Bewaard bij ${Opmaak.dagLang(gisteren)}."); beeld("o2-voeding-bewaard")
        val rijen = geschreven("nutrition_logs save"); assertEquals(listOf("ontbijt", "lunch"), rijen.map { lees(it)["maaltijd"].tekst }); assertEquals(listOf("Havermout", "Soep"), rijen.map { lees(it)["name"].tekst })
        assertEquals("elke maaltijd heeft haar eigen code", 2, rijen.map { it["request_id"].tekst }.toSet().size); assertTrue(rijen.all { it["log_date"].tekst == gisteren })
        tik("Bekijk je dag"); wacht("Voeding")
    }

    @Test fun `staat het er al, dan vraagt de kaart het eerst`() {
        logs["nutrition_logs"] = """[{"id":"1","data":{"items":[{"name":"banaan","kcal":105}]}}]"""
        begin(kaart("voeding", """"items":[{"naam":"Banaan","maaltijd":"snack","kcal":105}]""")); tik("Bewaren"); wacht("Dit staat al bij je voeding van"); beeld("o3-staat-al"); assertTrue(geschreven("nutrition_logs save").isEmpty())
        tik("Toch bewaren"); wacht("Bewaard bij"); assertEquals(1, geschreven("nutrition_logs save").size)
    }

    @Test fun `gezondheidsgegevens - enkel de gelezen velden gaan naar het dagboek, na een waarschuwing`() {
        logs["daily_logs"] = """[{"id":"1","log_date":"$gisteren","data":{"gewicht":"80,5","notities":"Goed geslapen"}}]"""
        begin(kaart("dag", """"waarden":{"gewicht":81.3,"slaap":450,"stappen":8532}""")); wacht("7u30"); beeld("o4-dag")
        veld("Stappen").performTextReplacement("9000"); tik("Bewaren"); wacht("Voor die dag staat er al iets anders: Gewicht 80,5 kg."); assertTrue(dagen.isEmpty()); beeld("o5-dag-anders")
        tik("Toch bewaren"); wacht("Bewaard bij"); val b = dagen.single(); assertEquals(gisteren, b["log_date"].tekst)
        assertEquals(mapOf("gewicht" to "81.3", "slaap" to "7u30", "stappen" to "9000"), (b["velden"] as JsonObject).mapValues { it.value.tekst })
    }

    @Test fun `een cijfer buiten de grenzen telt niet`() {
        begin(kaart("dag", """"waarden":{"gewicht":81.3}""")); veld("Gewicht (kg)").performTextReplacement("8"); tik("Bewaren"); wacht("Bewaard bij"); assertEquals("81.3", dagen.single()["velden"]["gewicht"].tekst)
    }

    @Test fun `een meting - wat er al stond blijft staan`() {
        logs["body_metrics"] = """[{"id":"4","log_date":"$gisteren","data":{"type":"tanita","waist_cm":84,"weight":81.3}}]"""
        begin(kaart("meting", """"waarden":{"weight":81.3,"fat_pct":21.4}""")); tik("Bewaren"); wacht("Bewaard bij"); val d = lees(geschreven("body_metrics save").single())
        assertEquals(listOf(84.0, 81.3, 21.4), listOf("waist_cm", "weight", "fat_pct").map { d[it].getal }); assertEquals("tanita", d["type"].tekst)
    }

    private val training = """"naam":"Bovenlichaam","duur":42,"oefeningen":[{"naam":"push up","sets":[{"reps":15,"kg":null},{"reps":12,"kg":null}]},{"naam":"Bankdrukken aan het toestel","sets":[{"reps":8,"kg":60},{"reps":8,"kg":null}]}]"""

    @Test fun `een training zonder gewicht op het scherm - de kaart vraagt het, en vult nooit zelf 0 in`() {
        begin(kaart("training", training)); wacht("Bovenlichaam, 42 min"); wacht("Hoeveel kg?"); wacht("Er stond geen gewicht op het scherm."); beeld("o6-training")
        veld("Kg voor push up, leeg laten mag").performTextReplacement("0"); wacht("15 × 0 kg, 12 × 0 kg"); tik("Bewaren"); wacht("Bewaard bij")
        val sets = lees(geschreven("workout_logs save").single())["sets"].lijst
        assertEquals("ingevuld is 0, leeg blijft leeg", listOf(0.0, 0.0, 60.0, null), sets.map { it["weight_kg"].getal }); assertEquals(JsonNull, (sets[3] as JsonObject)["weight_kg"])
        assertEquals("enkel een exacte naam krijgt een id", listOf("ex_005", "ex_005", "", ""), sets.map { it["exercise_id"].tekst }); assertEquals("Opdrukken", sets[0]["exercise_name"].tekst); assertEquals("Bankdrukken aan het toestel", sets[2]["exercise_name"].tekst)
    }

    @Test fun `zonder dag op het scherm kiest de klant ze, en Niet nu bewaart niets`() {
        begin(kaart("dag", """"waarden":{"stappen":8532}""", datum = "")); wacht("Er staat geen dag op het scherm. Kies de dag."); tik("Bewaren"); wacht("Kies eerst de dag waar deze gegevens bij horen."); beeld("o7-zonder-dag")
        tikNaam("Dag van deze gegevens", deel = true); doe(hasContentDescription(Datum.voluit(vandaag, vandaag)) and hasClickAction()).performClick(); wachtWeg("Er staat geen dag op het scherm."); tik("Niet nu"); wacht("Niet bewaard."); assertTrue(dagen.isEmpty())
    }

    @Test @Config(qualifiers = SMAL) fun `op een smal toestel`() { begin(kaart("voeding", eten)); wacht("Voeding uit je"); beeld("o8-smal") }
    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met grote letters`() {
        begin(kaart("training", training)); wacht("Training uit je"); beeld("o9-groot"); doe(hasText("Bewaren") and hasClickAction()).performScrollTo(); beeld("o9-groot-onder")
    }
}

/** Dezelfde verzonnen voorstellen door de regels van de web-app (android/vergelijking/overname.mjs) en die van de app. */
class ChatOvernameVergelijking {
    private val bron = leesJson(javaClass.getResource("/overname.json")!!.readText())
    private val oefeningen = bron["oefenlijst"].lijst.mapNotNull(Oefening::lees)

    @Test fun `geldig, de rijen, wat er al staat en wat er zou wijzigen`() = bron["uit"].lijst.forEachIndexed { i, u ->
        val a = u["a"] as JsonObject; val deel = a["deel"].tekst; val bestaand = u["bestaand"] as? JsonObject
        assertEquals("geldig $i", u["geldig"].waar, ChatOvername.geldig(a)); if (u["geldig"].waar != true) return@forEachIndexed
        val fout = u["rijen"].tekst
        if (deel == "dag") {
            // Android stuurt enkel de velden (POST dagboek); op web zit dezelfde inhoud in de hele rij.
            if (fout == null) { val web = u["rijen"].lijst.single()["rij"]["data"] as JsonObject; assertTrue("dag $i", ChatOvername.dagVelden(a).all { (veld, n) -> web[veld] == n } && ChatOvername.dagVelden(a).size == (a["waarden"] as JsonObject).size) }
        } else {
            val app = try { ChatOvername.rijen(a, "u1", bestaand, oefeningen).map { (tabel, rij) -> tabel to vingerafdruk(rij) } } catch (f: AppFout) { "fout ${f.tekst}" }
            assertEquals("rijen $i", fout ?: u["rijen"].lijst.map { it["tabel"].tekst!! to vingerafdruk(it["rij"]!!) }, app)
        }
        if (deel == "voeding" || deel == "training") assertEquals("staat al $i", u["al"].lijst.map { it.tekst }, ChatOvername.staatAl(a, u["data"].lijst))
        else assertEquals("anders $i", u["anders"].lijst.map { it["sleutel"].tekst }, ChatOvername.velden(deel).filter { v -> ChatOvername.overschrijft(JsonObject(a + ("waarden" to JsonObject((a["waarden"] as JsonObject).filterKeys { it == v.sleutel }))), bestaand).isNotEmpty() }.map { it.sleutel })
    }
    @Test fun `hoe de sets er staan`() {
        val o = leesJson("""{"naam":"Squat","sets":[{"reps":10,"kg":60},{"reps":1,"kg":null},{"reps":8,"kg":82.5}]}""") as JsonObject
        assertEquals("10 × 60 kg, 1 herhaling, 8 × 82,5 kg", ChatOvername.setsTekst(o)); assertEquals(listOf(1), ChatOvername.zonderKg(o)); val met = ChatOvername.metKg(o, 40.0)
        assertEquals("10 × 60 kg, 1 × 40 kg, 8 × 82,5 kg", ChatOvername.setsTekst(met)); assertEquals("de klant kan het nog wijzigen of leegmaken", listOf(1), ChatOvername.zonderKg(met)); assertFalse(ChatOvername.setsTekst(ChatOvername.metKg(met, null)).contains("40"))
    }
}
