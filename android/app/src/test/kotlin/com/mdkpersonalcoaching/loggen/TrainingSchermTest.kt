package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Insets
import android.view.WindowInsets
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isNotEnabled
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.unit.toSize
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.File
import java.time.LocalDate
import kotlinx.serialization.json.JsonElement
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/**
 * Het tabblad Training van versie 1.1 (regels D1 tot D8), met het schema uit de schetsen. De oefenlijst en de video's
 * zijn de echte uit `data/`; MDK_DATA wijst naar een andere map `data` (daar staan ook de beeldjes).
 */
class TrainingSchermTest : SchermProef() {
    private val data = File(System.getenv("MDK_DATA") ?: "../../data")
    private fun dag(terug: Long) = "${LocalDate.parse(vandaag).minusDays(terug)}"

    private fun oefening(id: String, naam: String, reps: String, kg: Double?, meer: String = "", sets: Int = 3) =
        """{"exercise_id":"$id","exercise_name":"$naam","sets":$sets,"reps_target":"$reps","weight_target_kg":$kg,"rest_seconds":120$meer}"""
    private fun training(id: String, naam: String, focus: String, minuten: Int, vararg oefeningen: String) =
        """{"workout_id":"$id","workout_name":"$naam","workout_focus":"$focus","duration_min":$minuten,"exercises":[${oefeningen.joinToString(",")}]}"""
    private fun programma(id: String, naam: String, vararg trainingen: String) = """{"id":7,"data":{"program_id":"$id","program_name":"$naam","status":"actief","workouts":[${trainingen.joinToString(",")}]}}"""

    private val fullBodyA = training(
        "a", "Full Body A", "Squat en drukken", 60,
        oefening("ex_025", "Back Squat", "6-8", 85.0, ""","rpe_target":8,"notes":"Knieën volgen je tenen. Neem de tijd onderaan.""""), oefening("ex_001", "Bench Press (Barbell)", "6-8", 62.5), oefening("ex_019", "Seated Cable Row", "10-12", 50.0),
        oefening("ex_030", "Leg Curl", "10-12", 40.0), oefening("ex_008", "Lateral Raise (Dumbbell)", "12-15", 8.0), oefening("ex_011", "Triceps Pushdown", "10-15", 25.0),
    )
    private val fullBodyB = training("b", "Full Body B", "Heup en trekken", 60, oefening("ex_021", "Romanian Deadlift", "6-8", 80.0), oefening("ex_005", "Push-up", "15", null), sets(1))
    private val fullBodyC = training("c", "Full Body C", "Afwisseling", 55, oefening("ex_028", "Leg Press", "10-12", 140.0))
    private fun sets(n: Int) = oefening("ex_016", "Lat Pulldown", "10-12", 45.0, sets = n)
    private val kracht get() = programma("p", "Kracht 3x per week", fullBodyA, fullBodyB, fullBodyC)

    /** Rijen van workout_logs, nieuwste eerst. */
    private val logs = java.util.concurrent.CopyOnWriteArrayList<String>()
    private fun set(id: String, reps: Int, kg: Double, naam: String = "", rpe: Double? = null) = """{"exercise_id":"$id","exercise_name":"$naam","reps":$reps,"weight_kg":$kg,"rpe":$rpe}"""
    private fun log(id: Int, dag: String, workout: String, vararg sets: String) = """{"id":$id,"log_date":"$dag","data":{"program_id":"p","workout_id":"$workout","sets":[${sets.joinToString(",")}]}}"""
    /** Zoals de databank: vraagt de app enkel de ids, dan staan die los in de rij. */
    private fun leesLogs(doel: String) = "[" + logs.joinToString(",") { rij ->
        val j = leesJson(rij)!!
        if ("data-%3E%3E" in doel || "data->>" in doel) """{"id":${j["id"]},"log_date":${j["log_date"]},"program_id":${j["data"]["program_id"]},"workout_id":${j["data"]["workout_id"]}}""" else rij
    } + "]"

    /**
     * Een beeldje voor wie de echte niet heeft. Het wordt hier op de hoofddraad gemaakt en gelezen: Robolectric zet zijn
     * tekenlaag klaar bij het eerste gebruik, en dat loopt mis als meerdere draden dat tegelijk doen.
     */
    private val beeldje by lazy {
        val b = Bitmap.createBitmap(160, 160, Bitmap.Config.ARGB_8888).apply { eraseColor(0xFFE8E8E8.toInt()) }
        map.resolve("beeldje.jpg").apply { outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 90, it) }; assertEquals(160, BitmapFactory.decodeFile(path).width) }
    }

    private fun bestanden() {
        val anders = beeldje
        nep.bij("/data/") { r ->
            val pad = r.url.encodedPath.removePrefix("/data/"); val b = data.resolve(pad).takeIf { it.isFile } ?: anders.takeIf { pad.startsWith("oefening-beeld/") }
            if (b != null) MockResponse.Builder().body(Buffer().write(b.readBytes())).build() else json("{}", 404)
        }
        // Eigen regels, zodat de test niet verandert als de lijst groeit.
        nep.bij("/data/oefening-extra.json") { json("""{"versie":1,"namen":{"chestpress machine":"ex_110"},"lichaamsgewicht":["ex_005"],"gelijk":{"ex_025":["ex_119","ex_028","ex_123","ex_041","ex_026"]}}""") }
    }

    private fun klaar(vararg programmas: String): Kern {
        val k = kern(); bestanden()
        tabel("programs") { "[${programmas.joinToString(",")}]" }
        tabel("workout_logs") { r -> leesLogs(r.target) }
        return k
    }
    /** Full Body A is de volgende: B en C zijn later gedaan. "Vorige keer" met Back Squat was 5 dagen geleden. */
    private fun metLogs() {
        logs += log(23, dag(1), "c", set("ex_028", 10, 140.0)); logs += log(22, dag(3), "b", set("ex_021", 8, 80.0), set("ex_005", 14, 0.0))
        logs += log(21, dag(5), "a", set("ex_025", 7, 87.5, rpe = 8.0), set("ex_025", 7, 87.5, rpe = 8.0), set("ex_001", 8, 62.5), set("ex_001", 7, 62.5), set("ex_001", 7, 62.5))
        logs += log(20, dag(12), "a", set("ex_025", 6, 90.0, rpe = 9.0), set("ex_025", 8, 85.0, rpe = 8.0))
    }

    private fun naarTraining() = doe(hasText("Training") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)).performClick()
    private fun vul(naam: String, tekst: String) = veld(naam).let { runCatching { it.performScrollTo() }; it.performTextReplacement(tekst) }
    /** De knop van een programma, een training of een oefening in een lijst: haar naam begint ermee. */
    private fun rij(naam: String) = tikNaam(naam, deel = true)
    /** Een blokje is één knop: wat erop staat, is haar naam. */
    private fun blokje(naam: String) = tot("blokje $naam") { staat(hasContentDescription(naam, substring = true) and hasClickAction()) }
    private fun knop(tekst: String) = hasText(tekst) and hasClickAction()
    /** Een zin op het scherm. Een getal en zijn woord staan er met een vaste spatie aan elkaar (`samen`): dat telt als een gewone. */
    private fun zin(tekst: String) = SemanticsMatcher("zin '$tekst'") { n ->
        (n.config.getOrNull(SemanticsProperties.Text).orEmpty() + listOfNotNull(n.config.getOrNull(SemanticsProperties.EditableText))).any { it.text.replace('\u00A0', ' ').contains(tekst, true) }
    }
    private fun ziet(tekst: String) = staat(zin(tekst))
    private fun zie(tekst: String) = tot(tekst) { ziet(tekst) }
    /** Het vak met de gele rand waar de app om vraagt. */
    private fun mist(naam: String) = doe(hasContentDescription(naam) and hasStateDescription("vul in"))
    /** De beeldjes van deze oefeningen zijn geladen, voor er een beeld van het scherm gemaakt wordt. */
    private fun beeldjes(k: Kern, vararg ids: String) { tot("beeldjes") { ids.all { k.oefenlijst.beeldNu(it) != null } } }
    private fun JsonElement?.sets() = this["data"]["sets"].lijst.joinToString { listOf(it["exercise_name"].tekst, it["set_num"].id, it["reps"].id ?: it["duration_min"].id, it["weight_kg"].id ?: it["distance_km"].id).joinToString(" ") }

    // --- D5, de volgende training

    @Test fun `met een programma zie je meteen je volgende training`() {
        metLogs(); toon(klaar(kracht)); naarTraining(); zie("Je volgende training"); blokje("Full Body B, Heup en trekken, laatst op"); blokje("Full Body C, Afwisseling, laatst gisteren"); beeld("t01-training")
        listOf("Kracht 3x per week", "Full Body A", "Squat en drukken", "6 oefeningen, ongeveer 60 minuten", "Start", "Liever een andere?", "Alle programma’s").forEach { assertTrue(it, ziet(it)) }
        // Nog altijd te vinden: de lijst met programma's, en van daar terug.
        tik("Alle programma’s"); blokje("Kracht 3x per week, 3 trainingen"); beeld("t02-alle-programmas"); rij("Kracht 3x per week,"); zie("Je volgende training"); tikNaam("Terug naar Alle programma’s"); blokje("Kracht 3x per week, 3 trainingen"); tikNaam("Terug naar Training"); zie("Liever een andere?")
        // Een andere kiezen mag altijd.
        rij("Full Body B,"); zie("Begin met Romanian Deadlift"); assertTrue(ziet("Heup en trekken, ongeveer 60 minuten")); tikNaam("Terug naar Training"); zie("Je volgende training")
    }

    @Test fun `met meer programma's kies je er eerst een`() {
        metLogs(); toon(klaar(kracht, programma("q", "Thuis met een elastiek", training("t", "Thuis", "Alles", 30, oefening("ex_005", "Push-up", "15", null)))))
        naarTraining(); blokje("Thuis met een elastiek, 1 training"); assertFalse(ziet("Je volgende training")); beeld("t03-programmas")
        rij("Kracht 3x per week,"); zie("Je volgende training"); beeld("t04-programma"); tik("Start"); zie("Begin met Back Squat"); tikNaam("Terug naar Kracht 3x per week"); zie("Je volgende training"); tikNaam("Terug naar Training"); blokje("Thuis met een elastiek")
    }

    @Test fun `een programma dat niet laadt, zegt het en laat het opnieuw proberen`() {
        val k = klaar(); nep.bij("/db/rest/v1/programs") { json("{}", 500) }
        toon(k); naarTraining(); zie("Je programma laadt niet."); beeld("t05-laadt-niet")
        tabel("programs") { "[$kracht]" }; tik("Opnieuw proberen"); zie("Je volgende training"); assertFalse(ziet("laadt niet"))
    }

    @Test fun `zonder programma staat er een volgende stap`() {
        toon(klaar()); naarTraining(); zie("Je coach zet je programma hier klaar."); beeld("t06-geen-programma"); tik("Vul intussen je dagboek in"); tot("dagboek") { !ziet("Je coach zet je programma hier klaar.") }
    }

    @Test fun `een programma zonder trainingen`() { toon(klaar(programma("p", "Nieuw schema"))); naarTraining(); zie("Je coach zet je trainingen hier klaar.") }

    @Test fun `zonder verbinding toont Training de laatste stand`() {
        val k = klaar(); map.resolve("kopie/u1").mkdirs(); map.resolve("kopie/u1/programmas.json").writeText("[$kracht]")
        nep.bij("/db/rest/v1/programs") { json("{}", 503) }
        toon(k); naarTraining(); zie("Kracht 3x per week"); zie("Geen verbinding. Je ziet de stand van vandaag om")
    }

    // --- D3 en D4, de training en het oefenblad

    private fun openA() { naarTraining(); tik("Start"); zie("Begin met Back Squat") }

    @Test fun `een training van begin tot eind, met een record`() {
        metLogs(); val k = klaar(kracht); api("log/training") { """{"ok":true,"data":{"oefeningen":2,"volume":2460,"records":[{"sleutel":"ex_025","naam":"Back Squat","regels":[{"soort":"gewicht","kg":92.5,"reps":7,"waarde":92.5,"vorige":90}]}]}}""" }
        toon(k); openA(); beeldjes(k, "ex_025", "ex_001", "ex_019", "ex_030", "ex_008", "ex_011"); beeld("t10-overzicht")
        assertTrue(ziet("Squat en drukken, ongeveer 60 minuten")); doe(hasContentDescription("Back Squat, 3 sets van 6 tot 8, met 85 kg, 0 van 3 sets gedaan")); assertFalse("nog niets te bewaren", ziet("Training afronden"))
        tik("Begin met Back Squat"); zie("Vorige keer,"); zie("87,5 kg × 7"); doe(hasContentDescription("Uitleg bij Back Squat")); beeld("t11-oefenblad")
        listOf("Quadriceps, bil", "Tip van je coach: Knieën volgen je tenen. Neem de tijd onderaan.").forEach { assertTrue(it, ziet(it)) }
        // Het doel staat in de lijst van de training en niet meer op dit blad (Max, 23/12/2026). `los = false`: enkel het bovenste blad telt.
        assertFalse(staat(zin("sets van"), los = false) || staat(zin("van 10"), los = false))
        assertFalse("de rusttijd staat nergens", ziet("rusttijd") || ziet("120") || ziet("2:00"))
        doe(hasContentDescription("Set 1 gewicht in kilogram") and hasStateDescription("leeg, voorbeeld 87,5"))
        // Zelfde invullen: enkel wat leeg is, en "Hoe zwaar" niet.
        vul("Set 2 herhalingen", "8"); tik("Zelfde invullen"); tot("ingevuld") { staat(hasText("87,5") and hasContentDescription("Set 3 gewicht in kilogram")) }
        assertTrue(staat(hasText("8") and hasContentDescription("Set 2 herhalingen"))); assertTrue(staat(hasContentDescription("Set 1 hoe zwaar") and hasStateDescription("leeg"))); doe(knop("Zelfde invullen") and isNotEnabled())
        tikNaam("Set 1 hoe zwaar"); tik("8,5"); tot("8,5") { staat(hasContentDescription("Set 1 hoe zwaar") and hasStateDescription("8,5")) }; vul("Set 1 gewicht in kilogram", "92,5"); vul("Set 3 gewicht in kilogram", ""); mist("Set 3 gewicht in kilogram"); beeld("t12-ingevuld"); vul("Set 3 gewicht in kilogram", "87,5")
        // Meteen door naar de volgende, zonder langs de lijst.
        tik("Volgende: Bench Press (Barbell)"); zie("62,5 kg × 8, 7, 7"); tikNaam("Set 1: neem het voorbeeld over"); tot("voorbeeld overgenomen") { staat(hasText("62,5") and hasContentDescription("Set 1 gewicht in kilogram")) }; beeld("t13-volgende")
        tikNaam("Terug naar het overzicht"); zie("Verder met Bench Press (Barbell)"); beeld("t14-bezig")
        doe(hasContentDescription("Back Squat, 3 sets van 6 tot 8, met 85 kg, 3 van 3 sets gedaan")); doe(hasContentDescription("Bench Press (Barbell), 3 sets van 6 tot 8, met 62,5 kg, 1 van 3 sets gedaan"))
        tik("Training afronden"); zie("Nieuw record"); zie("Zwaarste set: 92,5 kg × 7. Je vorige record was 90 kg."); beeld("t15-klaar")
        listOf("Full Body A", "2 oefeningen gedaan", "2.460 kg").forEach { assertTrue(it, ziet(it)) }
        val rij = geschreven("workout_logs save").single(); assertEquals("Back Squat 1 7 92.5, Back Squat 2 8 87.5, Back Squat 3 7 87.5, Bench Press (Barbell) 1 8 62.5", rij.sets()); assertEquals(8.5, rij["data"]["sets"].lijst[0]["rpe"].getal!!, 0.0)
        assertFalse("de rusttijd hoort niet bij wat gelogd is", "rest" in rij.toString())
        tik("Klaar"); wachtWeg("Training afgerond")
    }

    @Test fun `alle vorige keren, en de uitleg`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); tikNaam("Alle vorige keren van Back Squat"); zie("Je zwaarste set,"); beeld("t16-vorige-keren")
        listOf("90 kg × 6", "87,5 kg × 7", "90 kg × 6 / 85 kg × 8", "Hoe zwaar: 9, 8").forEach { assertTrue(it, ziet(it)) }
        tikNaam("Sluiten"); tikNaam("Uitleg bij Back Squat"); zie("Zo doe je het"); beeld("t17-uitleg"); tikNaam("Sluiten"); zie("Zelfde invullen")
    }

    @Test fun `een set erbij en weer weg, en een notitie`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7")
        tikNaam("Een set erbij"); doe(hasContentDescription("Set 4 herhalingen")).performScrollTo(); assertFalse("wat in het schema staat, blijft", staat(hasContentDescription("Set 3 weghalen"))); beeld("t18-set-erbij"); assertTrue("het kruisje heeft een tikvlak van minstens 44", doe(hasContentDescription("Set 4 weghalen")).fetchSemanticsNode().touchBoundsInRoot.let { minOf(it.width, it.height) } >= 44 * regel.activity.resources.displayMetrics.density); tikNaam("Set 4 weghalen"); tot("weg") { !staat(hasContentDescription("Set 4 herhalingen")) }
        tik("Notitie"); vul("Notitie bij deze oefening", "Voelde licht"); vul("Set 1 herhalingen", "7"); vul("Set 1 gewicht in kilogram", "85"); beeld("t19-notitie")
        tikNaam("Terug naar het overzicht"); tik("Training afronden"); zie("1 oefening gedaan"); assertEquals("Voelde licht", geschreven("workout_logs save").single()["data"]["sets"].lijst[0]["notes"].tekst)
    }

    // --- de knoppen onderaan (wens van Max, 23/12/2026): zij blijven staan, de rest begint bovenaan en schuift erachter

    /** De plaats op het scherm, ook van wat er half of helemaal buiten beeld ligt. */
    private fun plek(wat: SemanticsMatcher) = doe(wat).fetchSemanticsNode().let { Rect(it.positionInRoot, it.size.toSize()) }
    private val volgende = hasText("Volgende: ", substring = true) and hasClickAction()
    private val erbij = hasContentDescription("Een set erbij") and hasClickAction()
    private fun vast() = !regel.onAllNodes(erbij and hasAnyAncestor(hasScrollAction())).fetchSemanticsNodes().any()
    /** Wat Android zegt als het toetsenbord open- of dichtgaat. */
    private fun toetsenbord(hoog: Int) {
        regel.runOnUiThread { regel.activity.window.decorView.dispatchApplyWindowInsets(WindowInsets.Builder().setInsets(WindowInsets.Type.ime(), Insets.of(0, 0, 0, hoog)).setVisible(WindowInsets.Type.ime(), hoog > 0).build()) }
        regel.waitForIdle()
    }

    @Test fun `de knoppen van een oefening blijven onderaan staan`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); regel.waitForIdle()
        val knop = plek(volgende); val rij = plek(erbij); val scherm = regel.onRoot().fetchSemanticsNode().size.height; val dp = regel.activity.resources.displayMetrics.density
        assertTrue("helemaal onderaan: ${rij.bottom} van $scherm", scherm - rij.bottom in 0f..12 * dp); assertTrue("de naam staat bovenaan", plek(hasContentDescription("Uitleg bij Back Squat")).top < 120 * dp)
        // Een set erbij komt er net boven, ook als er meer sets zijn dan er op het scherm passen.
        repeat(6) { tikNaam("Een set erbij") }; tot("set 9 boven de knop") { plek(hasContentDescription("Set 9 herhalingen")).bottom <= knop.top }
        assertEquals(knop, plek(volgende)); assertEquals(rij, plek(erbij)); assertTrue("de bovenste schuift weg", plek(hasContentDescription("Uitleg bij Back Squat")).top < 0); beeld("t19a-negen-sets")
        // Terug naar boven: de knoppen verroeren niet, de onderste set zit erachter.
        doe(hasContentDescription("Uitleg bij Back Squat")).performScrollTo(); assertEquals(knop, plek(volgende)); assertTrue(plek(hasContentDescription("Set 9 herhalingen")).bottom > knop.top); beeld("t19b-bovenaan")
        // Naar de volgende oefening: enkel de inhoud schuift, en die begint weer bovenaan.
        regel.mainClock.autoAdvance = false; regel.onNode(volgende).performClick(); regel.mainClock.advanceTimeBy(120); assertEquals("halverwege", knop, regel.onNode(volgende).fetchSemanticsNode().let { Rect(it.positionInRoot, it.size.toSize()) }); regel.mainClock.autoAdvance = true
        zie("62,5 kg × 8, 7, 7"); assertEquals(knop, plek(volgende)); assertTrue(plek(hasContentDescription("Uitleg bij Bench Press (Barbell)")).top < 120 * dp)
    }

    @Test fun `terwijl je typt staan de knoppen onder de sets`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); val knop = plek(volgende); assertTrue(vast())
        repeat(5) { tikNaam("Een set erbij") }; doe(hasContentDescription("Set 8 herhalingen")).performClick(); toetsenbord(900)
        val veld = plek(hasContentDescription("Set 8 herhalingen")); val scherm = regel.onRoot().fetchSemanticsNode().size.height
        assertFalse(vast()); assertTrue("onder de sets", plek(volgende).top >= veld.bottom); assertTrue("het vak waarin je typt, staat boven het toetsenbord: ${veld.bottom} van ${scherm - 900}", veld.bottom <= scherm - 900 && veld.top > 0); beeld("t19c-toetsenbord")
        toetsenbord(0); assertTrue(vast()); assertEquals(knop, plek(volgende)); assertTrue("de set waarin je typte, blijft in beeld", plek(hasContentDescription("Set 8 herhalingen")).bottom <= knop.top); beeld("t19d-toetsenbord-weg")
        // Met weinig sets staan ze vlak boven het toetsenbord, en springen ze niet als het dichtgaat.
        tik("Volgende: Bench Press (Barbell)"); zie("62,5 kg × 8, 7, 7"); toetsenbord(300); assertFalse(vast()); assertEquals("mee omhoog", knop.translate(0f, -300f), plek(volgende)); beeld("t19f-toetsenbord-weinig-sets"); toetsenbord(0); assertEquals(knop, plek(volgende))
        // Het blad met de andere oefeningen heeft een zoekveld: dat het toetsenbord dan opengaat, sluit het niet.
        tik("Wissel oefening"); val zoek = hasContentDescription("Zoek een oefening op naam, spier of materiaal"); doe(zoek); toetsenbord(900); assertTrue("het blad staat er nog", staat(zoek)); toetsenbord(0); tikNaam("Sluiten"); assertTrue(vast())
    }

    @Test @Config(qualifiers = "w412dp-h440dp-420dpi") fun `op een heel laag scherm staan de knoppen onder de sets`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); assertFalse(vast()); doe(erbij).performScrollTo(); beeld("t19e-laag"); tikNaam("Een set erbij"); doe(hasContentDescription("Set 4 herhalingen"))
    }

    @Test fun `op de laatste oefening rond je de training af`() {
        toon(klaar(programma("p", "Kort", training("a", "Kort", "Benen", 20, oefening("ex_028", "Leg Press", "10-12", 140.0, sets = 1))))); naarTraining(); tik("Start"); tik("Begin met Leg Press"); zie("Nog geen vorige keer."); doe(hasContentDescription("Set 1 gewicht in kilogram") and hasStateDescription("leeg, voorbeeld 140"))
        // Zonder iets in te vullen valt er niets af te ronden, en dat staat er.
        tik("Training afronden"); zie("Vul eerst minstens één set in."); beeld("t20-niets-ingevuld")
        val fout = plek(zin("Vul eerst minstens één set in.")); val knop = plek(hasText("Training afronden") and hasClickAction()); assertTrue("vlak boven de knop", fout.bottom <= knop.top && knop.top - fout.bottom < 20 * regel.activity.resources.displayMetrics.density)
        // Een doel als "10-12" overnemen vult 10 in.
        tikNaam("Set 1: neem het voorbeeld over"); tot("10") { staat(hasText("10") and hasContentDescription("Set 1 herhalingen")) }; assertFalse(ziet("Vul eerst minstens"))
        tik("Training afronden"); zie("Training afgerond"); assertEquals("Leg Press 1 10 140", geschreven("workout_logs save").single().sets())
    }

    @Test fun `cardio vraagt minuten en kilometers`() {
        logs += log(5, dag(2), "k", """{"exercise_id":"ex_c","exercise_name":"Lopen","duration_min":25,"distance_km":4.2,"rpe":null}""")
        val k = klaar(programma("p", "Lopen", training("k", "Duurloop", "Conditie", 30, oefening("ex_c", "Lopen", "20", null, sets = 1)))); tabel("custom_exercises") { """[{"id":1,"data":{"id":"ex_c","name_nl":"Lopen","spiergroep":"cardio","cardio":true}}]""" }
        toon(k); naarTraining(); tik("Start"); zie("Begin met Lopen"); doe(hasContentDescription("Lopen, 20 min, 0 van 1 sets gedaan")); tik("Begin met Lopen"); zie("25 min · 4,2 km"); tot("geen video, dus geen uitleg") { !staat(hasContentDescription("Uitleg bij Lopen")) }; beeld("t21-cardio")
        vul("Set 1 kilometers", "5"); mist("Set 1 minuten"); tik("Training afronden"); zie("Set 1 heeft nog geen minuten"); zie("Lopen, 5 km."); beeld("t22-vraag-minuten")
        doe(hasSetTextAction()).performTextInput("30"); tik("Bewaren en afronden"); zie("Training afgerond"); assertEquals("Lopen 1 30 5", geschreven("workout_logs save").single().sets())
    }

    // --- de rand en het voorbeeld. Een klant vergiste zich telkens (24/12/2026): vanaf het eerste cijfer in Herhalingen sprong
    // de gele rand naar Kg, en het voorbeeld leek al ingevuld.

    private fun randen(vararg vakken: String) = vakken.map(::geleRand)
    private fun getypt(vak: String) = assertEquals("$vak is wit", 1f, zachter(vak), 0.05f)
    private fun voorbeeld(vak: String) = zachter(vak).let { assertTrue("$vak is duidelijk zachter dan wat je typt: $it", it >= 4f) }

    @Test fun `de dikke gele rand staat enkel op het vak waar je in typt, en een voorbeeld lijkt niet ingevuld`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7")
        val reps = "Set 3 herhalingen"; val kg = "Set 3 gewicht in kilogram"
        assertEquals("nog niets aangeraakt", listOf(0, 0), randen(reps, kg)); voorbeeld(reps); voorbeeld(kg); voorbeeld("Set 3 hoe zwaar")
        vul(reps, "1"); beeld("t36-een-cijfer"); assertEquals("één cijfer in Herhalingen", listOf(2, 0, 0), randen(reps, kg, "Set 3 hoe zwaar")); getypt(reps); voorbeeld(kg)
        vul(kg, "9"); assertEquals("één cijfer in Kg", listOf(0, 2), randen(reps, kg)); getypt(kg)
        // Uit de set met een vak te weinig: wat ontbreekt, krijgt een dunne rand. De dikke is al mee naar de volgende set.
        vul(kg, ""); vul("Set 1 herhalingen", "5"); beeld("t37-uit-de-set"); assertEquals("wat ontbreekt", listOf(0, 1), randen(reps, kg)); voorbeeld(kg)
        assertEquals("waar je nu typt", listOf(2, 0), randen("Set 1 herhalingen", "Set 1 gewicht in kilogram"))
    }

    @Test fun `ook bij minuten en kilometers, en vul in wordt pas geel als je uit de set bent`() {
        logs += log(5, dag(2), "k", """{"exercise_id":"ex_c","exercise_name":"Lopen","duration_min":25,"distance_km":4.2,"rpe":null}""")
        val k = klaar(programma("p", "Lopen", training("k", "Duurloop", "Conditie", 30, oefening("ex_c", "Lopen", "20", null, sets = 2), oefening("ex_005", "Push-up", "15", null, sets = 2)))); tabel("custom_exercises") { """[{"id":1,"data":{"id":"ex_c","name_nl":"Lopen","spiergroep":"cardio","cardio":true}}]""" }
        toon(k); naarTraining(); tik("Start"); tik("Begin met Lopen"); zie("25 min · 4,2 km")
        vul("Set 1 kilometers", "5"); assertEquals(listOf(0, 2), randen("Set 1 minuten", "Set 1 kilometers")); getypt("Set 1 kilometers"); voorbeeld("Set 1 minuten")
        vul("Set 2 minuten", "3"); beeld("t38-cardio"); assertEquals(listOf(1, 0, 2, 0), randen("Set 1 minuten", "Set 1 kilometers", "Set 2 minuten", "Set 2 kilometers"))
        tik("Volgende: Push-up"); vul("Set 1 herhalingen", "9"); mist("Set 1 gewicht in kilogram"); assertEquals(listOf(2, 0), randen("Set 1 herhalingen", "Set 1 gewicht in kilogram")); voorbeeld("Set 1 gewicht in kilogram")
        vul("Set 2 herhalingen", "8"); assertEquals(listOf(0, 1), randen("Set 1 herhalingen", "Set 1 gewicht in kilogram")); zachter("Set 1 gewicht in kilogram").let { assertTrue("vul in is geel: $it", it < 2f) }
    }

    // --- D1, een set zonder gewicht

    private fun openB() { naarTraining(); rij("Full Body B,"); zie("Begin met Romanian Deadlift") }

    @Test fun `bij het afronden vraagt de app wat er ontbreekt, een set per keer`() {
        metLogs(); val k = toon(klaar(kracht)); openB()
        rij("Push-up,"); vul("Set 1 herhalingen", "15"); mist("Set 1 gewicht in kilogram"); vul("Set 2 gewicht in kilogram", "5"); vul("Set 3 herhalingen", "9"); mist("Set 2 herhalingen"); beeld("t30-vul-in"); tikNaam("Terug naar het overzicht")
        tik("Training afronden"); zie("Set 1 heeft nog geen gewicht"); zie("Push-up, 15 herhalingen. Enkel je eigen gewicht? Vul 0 in."); beeld("t31-vraag")
        // Leeg bewaren kan niet: de app vult nooit zelf 0 in en zegt wat ze nodig heeft.
        tik("Bewaren"); zie("Typ het gewicht in kg, bijvoorbeeld 42,5."); beeld("t32-vraag-fout"); assertEquals(emptyList<JsonElement>(), geschreven("workout_logs save"))
        doe(hasSetTextAction()).performTextInput("0"); tik("Bewaren"); zie("Set 2 heeft nog geen herhalingen"); zie("Push-up, 5 kg."); assertFalse("enkel bij het gewicht", ziet("Enkel je eigen gewicht"))
        doe(hasSetTextAction()).performTextInput("12"); tik("Bewaren"); zie("Set 3 heeft nog geen gewicht"); beeld("t33-vraag-laatste"); assertFalse(staat(knop("Bewaren"))); assertTrue(ziet("Bewaren en afronden"))
        tik("Set weglaten"); zie("Training afgerond"); assertEquals("Push-up 1 15 0, Push-up 2 12 5", geschreven("workout_logs save").single().sets()); assertTrue(k.wachtrij.items.value.isEmpty())
    }

    @Test fun `het blad wegtikken verliest niets, en de klant kan gewoon verder`() {
        metLogs(); toon(klaar(kracht)); openB(); rij("Push-up,"); vul("Set 1 herhalingen", "15"); vul("Set 2 herhalingen", "12"); tikNaam("Terug naar het overzicht"); tik("Training afronden"); zie("Set 1 heeft nog geen gewicht")
        doe(hasSetTextAction()).performTextInput("2,5"); regel.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }; wachtWeg("heeft nog geen gewicht"); assertEquals(emptyList<JsonElement>(), geschreven("workout_logs save"))
        // Wat hij al typte, staat er nog; de vraag gaat verder met wat nog ontbreekt.
        doe(hasContentDescription("Push-up, 3 sets van 15, 1 van 3 sets gedaan")); tik("Training afronden"); zie("Set 2 heeft nog geen gewicht"); doe(hasSetTextAction()).performTextInput("0"); doe(hasSetTextAction()).performImeAction(); zie("Training afgerond")
        assertEquals("Push-up 1 15 2.5, Push-up 2 12 0", geschreven("workout_logs save").single().sets())
    }

    // --- bewaren zonder verbinding, en daarna nog wijzigen

    @Test fun `zonder verbinding afronden, en de wachtrij verstuurt ze`() {
        metLogs(); val k = toon(klaar(kracht)); weg("/api/v2/log/save"); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); vul("Set 1 herhalingen", "5"); vul("Set 1 gewicht in kilogram", "100"); vul("Set 2 herhalingen", "5"); vul("Set 2 gewicht in kilogram", "100"); tikNaam("Terug naar het overzicht")
        // Geen fout: het blad na de training met wat de app zelf weet, en waar ze staat.
        tik("Training afronden"); zie("Training afgerond"); zie("1.000 kg"); assertTrue(ziet("1 oefening gedaan")); assertTrue(ziet(Wachtrij.wachtTekst("workout_logs"))); beeld("t40-zonder-verbinding"); assertTrue(geheugen.alles.values.any { "\"100\"" in it }); tik("Klaar"); wachtWeg("Training afgerond"); assertEquals(1, k.wachtrij.items.value.size)
        // De volgende training is intussen al Full Body B: wat wacht, telt mee.
        naarTraining(); zie("Heup en trekken"); tot("volgende is B") { ziet("Full Body B") && !staat(hasContentDescription("Full Body B,", substring = true)) }
        // De verbinding is terug: ze gaat één keer weg, met het aanvraag-id van de training.
        val rijen = java.util.concurrent.CopyOnWriteArrayList<JsonElement?>()
        nep.bij("/api/v2/log/save") { r ->
            val rij = leesJson(r.body!!.utf8())["row"]; rijen += rij
            val terug = """{"id":44,"log_date":"$vandaag","request_id":${rij["request_id"] ?: "null"},"data":${rij["data"]}}"""
            if (rij["request_id"] != null) logs.add(0, terug); json("""{"ok":true,"data":$terug}""")
        }
        k.verstuur(); tot("verstuurd") { k.wachtrij.items.value.isEmpty() }; assertEquals(36, rijen.single()["request_id"].tekst!!.length)
        // Terug naar de training: de app herkent ze, en dezelfde knop bewaart een extra set in dezelfde rij.
        rij("Full Body A,"); zie("Deze training is bewaard."); assertTrue(ziet("Nog een sessie registreren")); beeld("t41-bewaard")
        rij("Back Squat,"); zie("Volgende: Bench Press (Barbell)"); vul("Set 3 herhalingen", "4"); vul("Set 3 gewicht in kilogram", "105"); tikNaam("Terug naar het overzicht"); zie("Wijzigingen bewaren"); beeld("t42-wijziging"); tik("Wijzigingen bewaren"); zie("Training bijgewerkt: 3 sets.")
        assertEquals(44.0, rijen[1]["id"].getal!!, 0.0); assertNull(rijen[1]["request_id"]); assertEquals(2, rijen.size)
        // Nog iets anders dan voorheen: de melding klopt niet meer en is weg. Weer zoals het was: er is niets te bewaren.
        rij("Back Squat,"); tik("Wissel oefening"); tik("Hack Squat Machine"); zie("In plaats van Back Squat"); tikNaam("Terug naar het overzicht"); zie("Wijzigingen bewaren"); assertFalse(ziet("Training bijgewerkt"))
        rij("Hack Squat Machine,"); tik("Terugzetten"); wachtWeg("In plaats van Back Squat"); tikNaam("Terug naar het overzicht"); zie("Deze training is bewaard."); assertFalse(ziet("Wijzigingen bewaren"))
        tik("Nog een sessie registreren"); zie("Begin met Back Squat")
    }

    @Test fun `opslaan dat mislukt, zegt waarom en houdt alles bij`() {
        metLogs(); val k = klaar(kracht); toon(k); openA(); tik("Begin met Back Squat"); vul("Set 1 herhalingen", "5"); vul("Set 1 gewicht in kilogram", "100"); tikNaam("Terug naar het overzicht")
        nep.bij("/api/v2/log/save") { json("""{"ok":false,"error":{"code":"SERVER","message":"De server is even bezig."}}""", 409) }
        tik("Training afronden"); zie("Opslaan is niet gelukt. De server is even bezig."); beeld("t43-mislukt"); doe(hasContentDescription("Back Squat, 3 sets van 6 tot 8, met 85 kg, 1 van 3 sets gedaan"))
    }

    // --- D2 en D7, een oefening op naam en een andere oefening

    @Test fun `een getypte naam krijgt haar oefening, en een onbekende nooit de cijfers van een ander`() {
        logs += log(9, dag(2), "z", set("", 8, 100.0, "Bench Press Supine - Plateloaded")); logs += log(8, dag(6), "z", set("", 8, 60.0, "Chestpress machine"), set("", 10, 40.0, "Chest supported row"))
        val k = toon(klaar(programma("p", "Getypt", training("t", "Upper", "Duwen en trekken", 45, oefening("", "Chestpress machine", "8", 62.5), oefening("", "Chest supported row", "10", 40.0), oefening("", "Hip Thrust met band", "12", null)))))
        naarTraining(); tik("Start"); zie("Begin met Machine Chest Press"); beeldjes(k, "ex_110"); beeld("t50-op-naam"); tik("Begin met Machine Chest Press"); zie("60 kg × 8"); doe(hasContentDescription("Uitleg bij Machine Chest Press"))
        // Chest Supported Row staat wel in de lijst, maar heeft geen eigen video: een halter in plaats van een beeldje, en bij Uitleg een figuur.
        assertNull(k.oefenlijst.beeldNu("ex_169")); tik("Volgende: Chest Supported Row"); zie("40 kg × 10"); doe(hasContentDescription("Uitleg bij Chest Supported Row")); assertFalse(ziet("100 kg"))
        tik("Volgende: Hip Thrust met band"); zie("Nog geen vorige keer."); beeld("t51-onbekend"); assertFalse(staat(hasContentDescription("Uitleg bij", substring = true))); assertFalse(ziet("100 kg"))
    }

    @Test fun `een andere oefening voor vandaag, eerst wat erop lijkt`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); tik("Wissel oefening"); zie("Lijkt hierop"); zie("Hack Squat Machine"); beeld("t52-andere")
        assertTrue(ziet("In plaats van Back Squat, enkel vandaag.")); tik("Hack Squat Machine"); zie("In plaats van Back Squat, enkel vandaag. De tip hoort daarbij."); zie("Nog geen vorige keer."); beeld("t53-gewisseld")
        vul("Set 1 herhalingen", "8"); vul("Set 1 gewicht in kilogram", "100"); tikNaam("Terug naar het overzicht"); doe(hasContentDescription("Hack Squat Machine, 3 sets van 6 tot 8, In plaats van Back Squat, 1 van 3 sets gedaan")); beeld("t54-gewisseld-overzicht")
        tik("Training afronden"); zie("Training afgerond"); val s = geschreven("workout_logs save").single()["data"]["sets"].lijst.single(); assertEquals("[Gewisseld van: Back Squat]", s["notes"].tekst); assertEquals("ex_119", s["exercise_id"].tekst); assertEquals("ex_025", s["original_exercise_id"].tekst)
    }

    /** Wens Max 26/12/2026: hoog op een telefoon, breed op een groot scherm en in een laag venster. Een video zonder hoge versie blijft breed. */
    @Test fun `een telefoon krijgt de hoge uitlegvideo, een tablet de brede`() {
        fun pad(heeftHoog: Boolean, breedte: Int, hoogte: Int) = OefenVideo("mdk-a", heeftUitleg = true, heeftHoog = heeftHoog, eigen = true, tekst = null).let { it.uitlegPad(it.hoog(breedte, hoogte)) }
        assertEquals("data/exercise-video/uitleg-hoog/mdk-a.mp4", pad(true, 411, 891))
        listOf(pad(true, 800, 1280), pad(true, 411, 440), pad(false, 411, 891)).forEach { assertEquals("data/exercise-video/uitleg/mdk-a.mp4", it) }
    }

    @Test fun `de hoge uitlegvideo past helemaal in het blad, met de naam erboven`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); tikNaam("Uitleg bij Back Squat"); zie("Zo doe je het"); beeld("t62-uitleg-hoog")
        val film = regel.onNode(hasContentDescription("Uitlegvideo afspelen")).fetchSemanticsNode().boundsInRoot; val scherm = regel.onRoot().fetchSemanticsNode().size
        assertEquals("negen op zestien", 9f / 16, film.width / film.height, 0.01f); assertTrue("onder de naam", film.top > 0f); assertTrue("de bediening staat in beeld: ${film.bottom} van ${scherm.height}", film.bottom <= scherm.height)
        assertEquals("in het midden", scherm.width / 2f, film.center.x, 2f)
    }

    /** De noot zegt wat er anders is aan een geleende beweging. Bij een video van de oefening zelf klopt ze niet meer. */
    @Test fun `de noot staat bij een geleende video, niet bij een eigen`() {
        val noot = "Neem de stang breed vast."
        fun eigen(id: String, naam: String) = """{"id":"$id","data":{"id":"$id","name_nl":"$naam","image_note":"$noot"}}"""
        fun film(van: String, stap: String) = """{"van":"$van","tekst":{"naam":"Bench press","cues":["$stap"]}}"""
        val k = klaar(programma("p", "Kort", training("a", "Kort", "Borst", 20, oefening("eigen-1", "Brede bench press", "8", null), oefening("eigen-2", "Smalle bench press", "8", null))))
        tabel("custom_exercises") { "[${eigen("eigen-1", "Brede bench press")},${eigen("eigen-2", "Smalle bench press")}]" }
        nep.bij("/data/exercise-video/index.json") { json("""{"oefeningen":{"eigen-1":"mdk-a","eigen-2":"mdk-b"},"videos":{"mdk-a":${film("ex_001", "Duw de stang recht omhoog.")},"mdk-b":${film("eigen-2", "Hou je ellebogen dicht bij je.")}}}""") }
        toon(k); naarTraining(); tik("Start"); tik("Begin met Brede bench press"); tikNaam("Uitleg bij Brede bench press"); zie("Duw de stang recht omhoog."); assertTrue(ziet(noot)); tikNaam("Sluiten")
        tik("Volgende: Smalle bench press"); tikNaam("Uitleg bij Smalle bench press"); zie("Hou je ellebogen dicht bij je."); assertFalse(ziet(noot))
    }

    /** Nooit de film of de tekst van de vorige onder een nieuwe naam. Goblet Squat heeft geen eigen film: die doet een figuur voor. */
    @Test fun `na een wissel horen het vakje en de uitleg meteen bij de nieuwe oefening`() {
        metLogs(); val films = java.util.concurrent.CopyOnWriteArrayList<String>(); val k = klaar(kracht); nep.bij("/data/exercise-video/mdk-") { r -> films += r.url.encodedPath.substringAfterLast('/'); json("{}", 503) }
        toon(k); openA(); tik("Begin met Back Squat"); doe(hasContentDescription("Uitleg bij Back Squat")); tot("de film van Back Squat") { films.toList() == listOf("mdk-wg-squat.mp4") }
        tik("Wissel oefening"); zie("Lijkt hierop"); tik("Hack Squat Machine"); zie("In plaats van Back Squat"); doe(hasContentDescription("Uitleg bij Hack Squat Machine")); assertFalse(staat(hasContentDescription("Uitleg bij Back Squat"))); tot("de film van Hack Squat") { films.last() == "mdk-wg-hack-squat.mp4" }
        tikNaam("Uitleg bij Hack Squat Machine"); zie("Zo doe je het"); beeld("t61-uitleg-na-wissel"); tikNaam("Sluiten"); zie("Wissel oefening")
        tik("Wissel oefening"); vul("Zoek een oefening op naam, spier of materiaal", "goblet squat"); doe(knop("Goblet Squat")).performClick(); doe(hasContentDescription("Uitleg bij Goblet Squat")); regel.waitForIdle(); beeld("t61b-vakje-na-wissel")
        tik("Terugzetten"); wachtWeg("In plaats van Back Squat"); doe(hasContentDescription("Uitleg bij Back Squat")); assertFalse(staat(hasContentDescription("Uitleg bij Goblet Squat")))
    }

    @Test fun `terugzetten, en zoeken in de volledige lijst`() {
        metLogs(); val k = toon(klaar(kracht)); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); tik("Wissel oefening"); zie("Lijkt hierop")
        vul("Zoek een oefening op naam, spier of materiaal", "goblet"); wachtWeg("Lijkt hierop"); doe(knop("Goblet Squat")); beeld("t55-zoeken"); vul("Zoek een oefening op naam, spier of materiaal", "zzzz"); zie("Niets gevonden."); tikNaam("Zoekveld leegmaken")
        // Enkel wat een eigen video heeft, staat in de lijst (ex_119). Zelfde regel als teKiezen op web.
        val lijst = kotlinx.coroutines.runBlocking { k.oefenlijst.kiesbaar() }!!.map { it.id }; assertEquals(listOf(true, false), listOf("ex_119", "ex_585").map(lijst::contains))
        vul("Zoek een oefening op naam, spier of materiaal", "goblet squat"); doe(knop("Goblet Squat")).performClick(); zie("In plaats van Back Squat"); tik("Terugzetten"); wachtWeg("In plaats van Back Squat"); zie("87,5 kg × 7")
    }

    @Test fun `een oefening erbij, en weer weg`() {
        metLogs(); toon(klaar(kracht)); openA(); tik("+ Oefening toevoegen"); veld("Zoek een oefening op naam, spier of materiaal"); assertFalse(ziet("Lijkt hierop")); vul("Zoek een oefening op naam, spier of materiaal", "lat pulldown"); doe(knop("Lat Pulldown")).performClick()
        zie("Zelf toegevoegd"); beeld("t56-extra"); vul("Set 1 herhalingen", "12"); vul("Set 1 gewicht in kilogram", "45"); tikNaam("Deze oefening weghalen"); zie("Lat Pulldown weghalen? Je ingevulde sets gaan mee weg."); beeld("t57-weghalen"); tik("Laten staan"); wachtWeg("gaan mee weg")
        tikNaam("Deze oefening weghalen"); tik("Weghalen"); zie("Begin met Back Squat"); assertFalse(staat(hasContentDescription("Lat Pulldown", substring = true)))
    }

    @Test fun `de oefenlijst laadt niet`() {
        metLogs(); val k = klaar(kracht); nep.bij("/data/") { json("{}", 503) }; nep.bij("/data/oefening-extra.json") { json("{}", 503) }
        toon(k); openA(); tik("Begin met Back Squat"); zie("87,5 kg × 7"); tik("Wissel oefening"); zie("De oefeningen laden niet. Kijk je verbinding na en probeer opnieuw."); beeld("t58-lijst-laadt-niet"); bestanden(); tik("Opnieuw proberen")
        // Nu de lijst er is, kent de app de oefening weer: wat erop lijkt en de uitleg staan er ook.
        zie("Lijkt hierop"); zie("Hack Squat Machine"); tikNaam("Sluiten"); doe(hasContentDescription("Uitleg bij Back Squat"))
    }

    @Test fun `een video die niet laadt, zegt het en laat het opnieuw proberen`() {
        val k = klaar(programma("p", "Kort", training("a", "Kort", "Buik", 20, oefening("ex_352", "Ab Crunch Machine", "12", 20.0)))); var pogingen = 0; nep.bij("/data/exercise-video/mdk-ab-crunch-machine.mp4") { pogingen++; json("{}", 503) }
        nep.bij("/data/exercise-video/index.json") { json("""{"oefeningen":{"ex_352":"mdk-ab-crunch-machine"},"videos":{"mdk-ab-crunch-machine":{"uitleg":false,"tekst":{"naam":"Ab Crunch Machine","cues":["Krul je romp."]}}}}""") }; toon(k)
        naarTraining(); tik("Start"); tik("Begin met Ab Crunch Machine"); doe(hasContentDescription("Uitleg bij Ab Crunch Machine")); beeld("t45-vakje-zonder-film"); tot("het vakje probeerde het") { pogingen == 1 }
        tikNaam("Uitleg bij Ab Crunch Machine"); zie("De uitleg laadt niet. Kijk je verbinding na en probeer opnieuw."); assertTrue("de tekst staat er wel", ziet("Zo doe je het")); beeld("t59-uitleg-laadt-niet"); assertEquals(2, pogingen)
        tik("Opnieuw proberen"); tot("nog eens geprobeerd") { pogingen == 3 }; zie("De uitleg laadt niet.")
    }

    @Test fun `zonder eigen video doet een figuur de oefening voor`() {
        val echt = data.resolve("exercise-anim/decline-bench-press.json").takeIf { it.isFile }?.readText() ?: """{"vb":[0,0,100],"f":["M10 80l80 0 0 6 -80 0z","M10 50l80 0 0 6 -80 0z","M10 20l80 0 0 6 -80 0z"]}"""
        val k = klaar(programma("p", "Kort", training("a", "Kort", "Duwen", 20, oefening("eigen-1", "Schuin drukken", "8-10", 50.0)))); nep.bij("/data/exercise-anim/") { json("{}", 503) }
        eigenOefening(""""id":"eigen-1","name_nl":"Schuin drukken","art":"decline-bench-press","spieren":["borst"]"""); toon(k)
        naarTraining(); tik("Start"); tik("Begin met Schuin drukken"); doe(hasContentDescription("Uitleg bij Schuin drukken")); tot("enkel de knop") { vakje("Schuin drukken").let { it.height < it.width / 2 } }; tikNaam("Uitleg bij Schuin drukken"); zie("De uitleg laadt niet. Kijk je verbinding na en probeer opnieuw.")
        nep.bij("/data/exercise-anim/decline-bench-press.json") { json(echt) }; tik("Opnieuw proberen"); wachtWeg("De uitleg laadt niet."); tot("het figuur") { !staat(hasContentDescription("Bezig met laden")) }; assertTrue("de spieren staan eronder", ziet("Borst")); beeld("t44-figuur")
        // Het vakje op het blad kreeg het figuur eerst ook niet: nu wel.
        tikNaam("Sluiten"); tot("het venster onder de knop") { vakje("Schuin drukken").let { it.height > it.width } }; beeld("t46-vakje-figuur")
        // Heen en terug, met een korte rust op elk uiteinde.
        val figuur = OefenFiguur.lees(leesJson(echt))!!; val n = figuur.beelden.lastIndex; assertEquals(listOf(0, 0, 1), figuur.beurt.take(3)); assertEquals(listOf(n, n, n, n), figuur.beurt.filter { it == n }); assertEquals(figuur.beurt, figuur.beurt.reversed())
        assertNull(OefenFiguur.lees(leesJson("""{"vb":[0,0,100],"f":["M10 80l80 0z","geen pad"]}"""))); assertNull(OefenFiguur.pad("../programs")); assertEquals("data/exercise-anim/ab-wheel.json", OefenFiguur.pad("ab-wheel"))
    }

    private fun vakje(oefening: String) = regel.onNode(hasContentDescription("Uitleg bij $oefening") and hasClickAction()).fetchSemanticsNode().size
    /** Een oefening die niet in de vaste lijst staat: zo verandert de test niet als een oefening uit de lijst er een video bij krijgt. */
    private fun eigenOefening(velden: String) = tabel("custom_exercises") { """[{"id":"eigen-1","data":{$velden}}]""" }

    @Test fun `zonder beeld staat er enkel de knop, en zonder uitleg niets`() {
        val k = klaar(programma("p", "Kort", training("a", "Kort", "Rug", 20, oefening("eigen-1", "Touwklimmen", "3", null), oefening("ex_onbekend", "Iets van vroeger", "8", 20.0))))
        eigenOefening(""""id":"eigen-1","name_nl":"Touwklimmen","spieren":["lats"],"image_note":"Klim met je benen, niet enkel met je armen."""")
        toon(k); naarTraining(); tik("Start"); tik("Begin met Touwklimmen"); doe(hasContentDescription("Uitleg bij Touwklimmen"))
        tot("geen leeg venster onder de knop") { vakje("Touwklimmen").let { it.height < it.width / 2 } }; beeld("t47-enkel-knop")
        tikNaam("Uitleg bij Touwklimmen"); zie("Klim met je benen"); tikNaam("Sluiten")
        tik("Volgende: Iets van vroeger"); tot("geen vakje") { !staat(hasContentDescription("Uitleg bij", substring = true), los = false) }; beeld("t48-zonder-uitleg")
    }

    @Test fun `een lange tip staat er in het kort, met Meer en Minder`() {
        val tip = "Voeten op schouderbreedte. Zak rustig tot je heup onder je knie komt. Duw daarna door je hele voet omhoog en hou je borst open."
        toon(klaar(programma("p", "Kort", training("a", "Kort", "Benen", 20, oefening("ex_025", "Back Squat", "6-8", 85.0, ""","notes":"$tip"""", sets = 1))))); naarTraining(); tik("Start"); tik("Begin met Back Squat")
        zie("Zak rustig tot je heup onder je knie komt. "); assertFalse(ziet("Duw daarna")); beeld("t49-tip-kort")
        tik("Meer", deel = true); zie("Duw daarna door je hele voet omhoog"); beeld("t49-tip-heel"); tik("Minder", deel = true); tot("weer kort") { !ziet("Duw daarna") }
    }

    // --- een smal toestel met grote letters

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `alles past op een smal toestel met grote letters`() {
        metLogs(); val k = toon(klaar(kracht)); naarTraining(); zie("Je volgende training"); beeld("t60-smal-training"); tik("Start"); zie("Begin met Back Squat"); beeldjes(k, "ex_025", "ex_001"); beeld("t61-smal-overzicht")
        tik("Begin met Back Squat"); zie("87,5 kg × 7"); beeld("t62-smal-blad"); vul("Set 1 herhalingen", "107"); vul("Set 1 gewicht in kilogram", "107,5"); vul("Set 2 herhalingen", "8"); tikNaam("Set 1 hoe zwaar"); zie("Leeg laten"); beeld("t63-smal-zwaar"); tik("8,5"); tikNaam("Een set erbij"); doe(hasContentDescription("Set 4 herhalingen")); beeld("t64-smal-sets")
        tik("Wissel oefening"); zie("Lijkt hierop"); beeld("t65-smal-andere"); tikNaam("Sluiten"); tikNaam("Uitleg bij Back Squat"); zie("Zo doe je het"); beeld("t66-smal-uitleg"); tikNaam("Sluiten"); tikNaam("Terug naar het overzicht"); zie("Verder met"); beeld("t67-smal-bezig")
        tik("Training afronden"); zie("Set 2 heeft nog geen gewicht"); beeld("t68-smal-vraag"); doe(hasSetTextAction()).performTextInput("100"); tik("Bewaren en afronden"); zie("Totaal volume 12.303 kg"); beeld("t69-smal-klaar")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 2f) fun `ook met de grootste letters`() {
        metLogs(); toon(klaar(kracht)); naarTraining(); zie("Je volgende training"); beeld("t70-groot-training"); tik("Start"); zie("Begin met Back Squat"); beeld("t71-groot-overzicht"); tik("Begin met Back Squat"); zie("87,5 kg × 7"); beeld("t72-groot-blad")
        vul("Set 1 herhalingen", "8"); doe(hasContentDescription("Set 1 hoe zwaar")).performScrollTo(); beeld("t73-groot-sets"); doe(hasContentDescription("Een set erbij")).performScrollTo(); beeld("t74-groot-links"); tikNaam("Terug naar het overzicht"); tik("Training afronden"); zie("Set 1 heeft nog geen gewicht"); beeld("t75-groot-vraag")
    }

    @Test @Config(qualifiers = "w320dp-h640dp-320dpi") fun `een smal toestel met gewone letters`() {
        metLogs(); toon(klaar(kracht)); naarTraining(); zie("Je volgende training"); beeld("t80-320-training"); openA(); beeld("t81-320-overzicht"); tik("Begin met Back Squat"); zie("87,5 kg × 7"); tik("Zelfde invullen"); tikNaam("Set 1 hoe zwaar"); tik("8"); beeld("t82-320-blad"); doe(hasContentDescription("Set 3 herhalingen")).performScrollTo(); beeld("t83-320-onderaan")
    }

    /** Wat een klant half invulde, staat er nog als hij terugkomt: het blad en de app dicht verliezen niets. */
    @Test fun `terugkomen bij een begonnen training`() {
        metLogs(); val k = klaar(kracht); toon(k); openA(); tik("Begin met Back Squat"); vul("Set 1 herhalingen", "7"); tikNaam("Terug naar het overzicht"); tikNaam("Terug naar Training"); zie("Je volgende training"); tik("Start"); zie("Verder met Back Squat"); tik("Verder met Back Squat"); mist("Set 1 gewicht in kilogram")
        tot("open training") { kotlinx.coroutines.runBlocking { OpenTraining.zoek(k)?.regel } == "Bezig, 0 van 18 sets" }
    }

}
