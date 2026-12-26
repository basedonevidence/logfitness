package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Schema bouwen (Kompas): de lijst, de vragen, de bouwer en het voorstel van de AI. Alles tegen een nagebootste server. */
class KompasTest : SchermProef() {
    private val data = File(System.getenv("MDK_DATA") ?: "../../data")
    private val beeldje by lazy {
        val b = Bitmap.createBitmap(160, 160, Bitmap.Config.ARGB_8888).apply { eraseColor(0xFFE8E8E8.toInt()) }
        map.resolve("beeldje.jpg").apply { outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 90, it) }; assertEquals(160, BitmapFactory.decodeFile(path).width) }
    }
    private val programmas = CopyOnWriteArrayList<String>()
    /** Heeft deze klant Kompas? Elke vraag van de app neemt het volgende antwoord; het laatste blijft gelden. */
    private var lid = mutableListOf(true)

    private fun oefening(id: String, naam: String, reps: String, kg: String, meer: String = "") = """{"exercise_id":"$id","exercise_name":"$naam","spiergroep":"benen","equipment":"barbell","sets":3,"reps_target":"$reps","weight_target_kg":$kg,"notes":"","rest_seconds":120,"rpe_target":null$meer}"""
    private fun rij(id: String, naam: String, status: String = "actief", bron: String = "kompas", workouts: String = trainingen, meer: String = "") =
        """{"id":7,"created_at":"2026-12-20T09:00:00Z","data":{"program_id":"$id","program_name":"$naam","description":"","status":"$status","source":"$bron"$meer,"workouts":[$workouts]}}"""
    private val trainingen = """{"workout_id":"w1","workout_name":"Full Body A","workout_focus":"Squat en drukken","duration_min":60,"rpe_range":"7–9","day":"maandag","exercises":[
        ${oefening("ex_025", "Back Squat", "6–8", "85", ""","tempo":"3-1-1"""")},${oefening("ex_001", "Bench Press (Barbell)", "6–8", "62.5")},${oefening("ex_019", "Seated Cable Row", "10–12", "null")}]},
        {"workout_id":"w2","workout_name":"Full Body B","workout_focus":"","duration_min":null,"rpe_range":"","exercises":[${oefening("ex_021", "Romanian Deadlift", "8", "80")}]}"""
    private val intake = ""","intake":{"goal":"kracht","experience":"gemiddeld","days_per_week":2,"equipment":["gym"],"limitations":"","notes":""}"""

    private fun klaar(): Kern {
        val k = kern(); val anders = beeldje
        nep.bij("/data/") { r ->
            val pad = r.url.encodedPath.removePrefix("/data/"); val b = data.resolve(pad).takeIf { it.isFile } ?: anders.takeIf { pad.startsWith("oefening-beeld/") }
            if (b != null) MockResponse.Builder().body(Buffer().write(b.readBytes())).build() else json("{}", 404)
        }
        nep.bij("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":${if (lid.size > 1) lid.removeAt(0) else lid[0]}}""") }
        tabel("programs") { r ->
            // De lichte vraag van Training leest enkel drie velden, los in de rij (zoals de databank).
            if ("source%3Adata" in r.target || "source:data" in r.target) programmas.map { leesJson(it)!!["data"] }.joinToString(",", "[", "]") { """{"program_id":${it["program_id"]},"source":${it["source"]},"status":${it["status"]}}""" }
            else programmas.joinToString(",", "[", "]")
        }
        tabel("consents")
        return k
    }

    private fun zin(tekst: String) = SemanticsMatcher("zin '$tekst'") { n -> (n.config.getOrNull(SemanticsProperties.Text).orEmpty() + listOfNotNull(n.config.getOrNull(SemanticsProperties.EditableText))).any { it.text.replace('\u00A0', ' ').contains(tekst, true) } }
    private fun ziet(tekst: String) = staat(zin(tekst))
    private fun zie(tekst: String) = tot(tekst) { ziet(tekst) }
    private fun naarTraining() = doe(hasText("Training") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)).performClick()
    private fun open() { naarTraining(); tik("Schema bouwen", deel = true); zie("Mijn schema’s") }
    private fun vul(naam: String, tekst: String) = veld(naam).let { runCatching { it.performScrollTo() }; it.performTextReplacement(tekst) }
    private fun knop(tekst: String) = hasText(tekst) and hasClickAction()
    private fun beeldjes(k: Kern, vararg ids: String) = tot("beeldjes") { ids.all { k.oefenlijst.beeldNu(it) != null } }
    /** Een oefening uit de bibliotheek; haar blad gaat dan open. */
    private fun kies(zoek: String, naam: String) { vul("Zoek een oefening", zoek); doe(SemanticsMatcher("rij van $naam") { n -> n.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty().any { it.startsWith("$naam toevoegen") } } and hasClickAction()).performClick(); tot("blad van $naam") { staat(hasContentDescription("Sets")) } }
    private val bewaarde get() = geschreven("programs POST")
    private fun JsonElement?.oefeningen(w: Int = 0) = this["data"]["workouts"].lijst[w]["exercises"].lijst

    // --- de ingang

    @Test fun `op Training staat de bouwer enkel voor wie Kompas heeft`() {
        programmas += rij("c", "Van de coach", bron = "coach"); lid = mutableListOf(false); val k = klaar(); toon(k); naarTraining(); zie("Je volgende training"); zie("Alle programma’s"); assertFalse(ziet("Schema bouwen") || ziet("Mijn training-data"))
        // De coach zet Kompas aan, en er ligt nog een concept.
        lid = mutableListOf(true); programmas += rij("a", "Winter", "concept"); k.ververs.tryEmit(Unit); tik("Vandaag"); naarTraining(); zie("Schema bouwen"); zie("Je hebt een schema in concept."); beeld("k01-ingang")
        // De cijfers over je trainingen openen bovenop Training, en terug brengt je hier weer (Max, 23/12/2026).
        tik("Mijn training-data"); tot("bovenop Training") { staat(hasContentDescription("Terug naar Training")) }; assertTrue(staat(hasText("Training") and isSelected(), false)); beeld("k01b-cijfers"); tikNaam("Terug naar Training"); zie("Je hebt een schema in concept.")
    }

    @Test fun `zonder programma krijgt een klant met Kompas de knop om er een te bouwen`() {
        toon(klaar()); naarTraining(); zie("Je hebt nog geen schema."); assertFalse(ziet("Je coach zet je programma hier klaar.")); beeld("k02-nog-niets")
        tik("Schema bouwen"); zie("Nog geen eigen schema. Begin met je dagen en je materiaal."); beeld("k03-lege-lijst"); tikNaam("Terug naar Training"); zie("Je hebt nog geen schema.")
    }

    @Test fun `staat Kompas intussen uit, dan zegt de pagina wie het kan aanzetten`() {
        lid = mutableListOf(true, false); toon(klaar()); naarTraining(); tik("Schema bouwen"); zie("Kompas is nog niet actief voor jouw account."); beeld("k04-poort"); tik("Naar je trainingen"); zie("Je coach zet je programma hier klaar.")
    }

    @Test fun `laadt de lijst niet, dan kan je het opnieuw proberen`() {
        val k = klaar(); toon(k); naarTraining(); zie("Schema bouwen"); nep.bij("/db/rest/v1/programs") { json("{}", 500) }; tik("Schema bouwen"); zie("Je schema’s laden niet. Controleer je verbinding en probeer opnieuw."); beeld("k05-laadt-niet")
        programmas += rij("a", "Winter"); tabel("programs") { programmas.joinToString(",", "[", "]") }; tik("Opnieuw proberen"); zie("Winter")
    }

    // --- de lijst

    @Test fun `de lijst toont je schema's, en offline halen maakt een nieuwe versie`() {
        programmas += rij("a", "Kracht in de winter", meer = "$intake,\"proposal\":\"ai\",\"request_id\":\"oud\""); programmas += rij("b", "Zomer", "pauze"); programmas += rij("a", "Een oude versie"); programmas += rij("c", "Van de coach", bron = "coach"); programmas += rij("d", "Nog niet af", "concept")
        toon(klaar()); open(); zie("3 schema’s"); zie("2 trainingen, 4 oefeningen, Sterker worden"); beeld("k06-lijst")
        assertFalse(ziet("Een oude versie")); assertFalse(ziet("Van de coach")); assertTrue(ziet("Gepauzeerd")); assertFalse("een concept kan je nog niet doen", staat(hasContentDescription("Nog niet af uitvoeren")))
        tikNaam("Kracht in de winter offline halen"); zie("Schema offline gehaald. Activeren kan altijd weer."); val nieuw = bewaarde.single(); assertEquals("u1", nieuw["user_id"].tekst); assertEquals("pauze", nieuw["data"]["status"].tekst)
        assertNull(nieuw["data"]["proposal"]); assertNotEquals("oud", nieuw["data"]["request_id"].tekst); assertEquals("al de rest gaat letterlijk mee", leesJson(programmas[0])["data"]["workouts"], nieuw["data"]["workouts"])
        tikNaam("Kracht in de winter activeren"); zie("Schema is weer actief."); assertEquals("actief", bewaarde[1]["data"]["status"].tekst)
        tikNaam("Kracht in de winter uitvoeren"); zie("Je volgende training"); assertTrue(ziet("Kracht in de winter"))
    }

    // --- zelf bouwen

    @Test fun `zelf een schema bouwen, van de vragen tot bewaard`() {
        val k = klaar(); toon(k); open(); tik("Nieuw schema maken"); zie("Trainingsdagen per week"); assertTrue(staat(hasContentDescription("Trainingsdagen per week: 3") and isSelected())); beeld("k10-vragen")
        tik("Zelf bouwen"); zie("Kies je ervaring."); tik("Gemiddeld (1 tot 3 jaar)"); tik("Zelf bouwen"); zie("Kies minstens één soort materiaal."); tik("Volledige gym"); tikNaam("Trainingsdagen per week: 2")
        tik("Beperkingen of klachten (optioneel)"); vul("Beperkingen of klachten (optioneel)", "Gevoelige onderrug"); beeld("k11-vragen-ingevuld")
        tik("Zelf bouwen"); zie("Nog niet bewaard"); assertTrue(ziet("Dag 1") && ziet("Dag 2") && ziet("Nog geen oefeningen")); assertFalse(ziet("Dag 3")); beeld("k12-nieuw-schema")
        // Bewaren brengt je naar wat er nog ontbreekt: eerst de naam, dan een oefening.
        tik("Bewaren"); zie("Typ een naam voor dit schema."); assertTrue(staat(hasContentDescription("Naam") and isFocused())); beeld("k13-naam-ontbreekt"); vul("Naam", "Kracht in de winter"); tik("Klaar"); tot("dicht") { !staat(hasContentDescription("Naam")) }
        tik("Bewaren"); zie("Voeg een oefening toe aan “Dag 1”."); assertTrue(ziet("Nog geen oefeningen in deze training.")); beeld("k14-training-leeg")
        tik("+ Oefening toevoegen"); zie("oefeningen"); beeld("k15-bibliotheek"); kies("back squat", "Back Squat"); beeld("k16-oefening")
        vul("Sets", "4"); vul("Herhalingen", "6 tot 8"); vul("Kg", "82,5"); vul("Hoe zwaar", "8"); vul("Notitie", "Rustig zakken."); tik("Klaar"); zie("4 sets van 6 tot 8, 82,5 kg")
        tik("+ Oefening toevoegen"); kies("leg press", "Leg Press"); tik("Klaar"); zie("3 sets van 8 tot 12"); beeldjes(k, "ex_025", "ex_028"); beeld("k17-training")
        tikNaam("Terug naar Kracht in de winter"); zie("2 oefeningen"); assertTrue(ziet("Nog geen oefeningen")); tik("Dag 2", deel = true); tik("Training verwijderen"); zie("Dag 2 verwijderd"); beeld("k18-verwijderd")
        tik("Bewaren"); zie("Je schema is bewaard."); beeld("k19-bewaard"); assertNull("het klad is weg", geheugen.lees("kompas-klad-u1"))
        val rij = bewaarde.single(); val p = rij["data"]; assertEquals("Kracht in de winter", p["program_name"].tekst); assertEquals("actief", p["status"].tekst); assertEquals("kompas", p["source"].tekst); assertTrue(p["request_id"].tekst!!.length == 36)
        assertEquals("""{"goal":"","experience":"gemiddeld","days_per_week":2,"equipment":["gym"],"limitations":"Gevoelige onderrug","notes":""}""", p["intake"].toString())
        val x = rij.oefeningen(); assertEquals(listOf("ex_025", "ex_028"), x.map { it["exercise_id"].tekst }); assertEquals("4 6–8 82.5 8 Rustig zakken.", listOf("sets", "reps_target", "weight_target_kg", "rpe_target", "notes").joinToString(" ") { x[0][it].id ?: "" })
        assertTrue("rusttijd staat nergens in beeld", bewaarde.all { "rest_seconds" in it.toString() })
    }

    @Test fun `een bestaand schema wijzigen laat al de rest letterlijk staan`() {
        programmas += rij("a", "Kracht in de winter", meer = intake); val k = klaar(); toon(k); open(); tikNaam("Kracht in de winter bewerken"); zie("Alles is bewaard"); assertFalse("er is niets om te bewaren", staat(knop("Bewaren") and isEnabled())); assertTrue(ziet("Squat en drukken, 3 oefeningen")); beeld("k20-schema")
        tik("Full Body A", deel = true); zie("3 sets van 6 tot 8, 85 kg"); assertTrue(ziet("Squat en drukken, ongeveer 60 minuten")); assertFalse(ziet("rust")); beeldjes(k, "ex_025", "ex_001", "ex_019"); beeld("k21-training")
        tik("Back Squat", deel = true); tot("kg") { staat(hasContentDescription("Kg")) }; assertFalse("een gekende oefening heeft geen naamvak", staat(hasContentDescription("Naam"))); beeld("k22-oefening")
        vul("Kg", "zwaar"); tik("Klaar"); zie("Typ het gewicht in kg, bijvoorbeeld 62,5."); beeld("k23-fout-kg"); vul("Kg", "87,5"); tot("fout weg") { !ziet("Typ het gewicht") }; tik("Klaar"); zie("3 sets van 6 tot 8, 87,5 kg"); assertTrue(ziet("Nog niet bewaard"))
        tik("Bewaren"); zie("Je schema is bewaard."); val oud = leesJson(programmas[0])["data"] as JsonObject; val nieuw = bewaarde.single()["data"] as JsonObject
        assertEquals(oud["workouts"].toString().replaceFirst("\"weight_target_kg\":85", "\"weight_target_kg\":87.5"), nieuw["workouts"].toString()); assertEquals(oud - "workouts", nieuw - "workouts" - "request_id")
    }

    @Test fun `van plaats wisselen, verwijderen en terugzetten`() {
        programmas += rij("a", "Winter"); val k = klaar(); toon(k); open(); tikNaam("Winter bewerken"); tik("Full Body A", deel = true); zie("Seated Cable Row"); beeldjes(k, "ex_025", "ex_001", "ex_019")
        tik("Volgorde"); assertFalse(ziet("+ Oefening toevoegen")); tikNaam("Back Squat omlaag"); tikNaam("Back Squat omlaag"); beeld("k30-volgorde"); assertFalse(staat(hasContentDescription("Back Squat omlaag") and isEnabled())); tik("Klaar")
        tik("Bench Press (Barbell)", deel = true); tot("blad") { staat(hasContentDescription("Kg")) }; tik("Verwijderen"); zie("Bench Press (Barbell) verwijderd"); tot("rij weg") { !staat(hasText("Bench Press (Barbell)") and hasClickAction(), false) }; beeld("k31-verwijderd")
        // Terugzetten kan ook nog nadat er iets anders gewijzigd is.
        tik("Seated Cable Row", deel = true); vul("Sets", "5"); tik("Klaar"); tik("Zet terug"); zie("Bench Press (Barbell)"); tik("Bewaren"); zie("Je schema is bewaard.")
        assertEquals(listOf("ex_001", "ex_019", "ex_025"), bewaarde.single().oefeningen().map { it["exercise_id"].tekst }); assertEquals("5", bewaarde.single().oefeningen()[1]["sets"].id)
    }

    @Test fun `een andere oefening houdt de sets, de kg en de rusttijd`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken"); tik("Full Body A", deel = true); tik("Back Squat", deel = true); tot("blad") { staat(hasContentDescription("Kg")) }; tik("Wissel oefening"); zie("oefeningen"); kies("front squat", "Front Squat"); tik("Klaar")
        zie("Front Squat"); tik("Bewaren"); zie("Je schema is bewaard."); val x = bewaarde.single().oefeningen()[0]; assertEquals("Front Squat", x["exercise_name"].tekst); assertEquals("85 120 3-1-1", listOf("weight_target_kg", "rest_seconds", "tempo").joinToString(" ") { x[it].id ?: "" })
    }

    // --- weggaan en terugkomen

    @Test fun `weggaan met iets dat nog niet bewaard is, vraagt het eerst`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken"); tik("Naam wijzigen"); tot("naam") { staat(hasContentDescription("Naam")) }; vul("Naam", "Lente"); tik("Klaar"); zie("Nog niet bewaard"); tikNaam("Terug naar Mijn schema’s"); zie("Stoppen zonder te bewaren?"); beeld("k40-weggaan")
        tik("Verder bouwen"); zie("Nog niet bewaard"); tikNaam("Terug naar Mijn schema’s"); tik("Niet bewaren"); zie("1 schema"); assertTrue(ziet("Winter")); assertFalse(ziet("Lente")); assertNull(geheugen.lees("kompas-klad-u1")); assertTrue(bewaarde.isEmpty())
    }

    // Terug met een veeg of met de knop van het toestel (Max, 23/12/2026).
    private val wegen = listOf("een veeg" to { veeg(y = 0.4f) }, "de knop van het toestel" to { systeemTerug() })

    @Test fun `terug gaat stap per stap, en zonder wijziging komt er geen vraag`() {
        programmas += rij("a", "Winter"); toon(klaar()); val zoek = hasContentDescription("Zoek een oefening"); val kg = hasContentDescription("Kg")
        for ((hoe, terug) in wegen) {
            open(); tikNaam("Winter bewerken"); zie("Alles is bewaard"); tik("Full Body A", deel = true); tik("Back Squat", deel = true); tot("blad") { staat(kg) }; tik("Wissel oefening"); tot("de bibliotheek") { staat(zoek) }
            terug(); tot("het blad van de oefening na $hoe") { !staat(zoek) && staat(kg) }; terug(); tot("de training na $hoe") { !staat(kg) && ziet("+ Oefening toevoegen") }
            terug(); tot("het schema na $hoe") { staat(hasContentDescription("Terug naar Mijn schema’s"), false) }; terug(); zie("1 schema"); terug(); zie("Je volgende training"); assertFalse(ziet("Mijn schema’s"))
            // De vragen voor een nieuw schema zijn ook een stap.
            tik("Schema bouwen", deel = true); tik("Nieuw schema maken"); zie("Trainingsdagen per week"); terug(); zie("1 schema"); terug(); zie("Je volgende training")
        }
    }

    @Test fun `met een wijziging komt eerst de vraag, en een veeg op de vraag is verder bouwen`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken"); fun naam(tekst: String) { tik("Naam wijzigen"); tot("naam") { staat(hasContentDescription("Naam")) }; vul("Naam", tekst); tik("Klaar"); tot("dicht") { !staat(hasContentDescription("Naam")) } }
        naam("Lente")
        for ((hoe, terug) in wegen) { terug(); zie("Stoppen zonder te bewaren?"); assertTrue("het schema staat er nog", ziet("Nog niet bewaard")); terug(); tot("verder bouwen na $hoe") { !ziet("Stoppen zonder te bewaren?") }; assertTrue(ziet("Lente") && ziet("Nog niet bewaard")) }
        // Weer zoals het was: dan valt er niets te vragen.
        naam("Winter"); zie("Alles is bewaard"); veeg(y = 0.4f); zie("1 schema"); assertFalse(ziet("Stoppen zonder te bewaren?")); assertNull(geheugen.lees("kompas-klad-u1"))
    }

    @Test fun `na het kiezen uit de bibliotheek springt het blad niet naar het veld waar je laatst typte`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken"); tik("Full Body A", deel = true); tik("Back Squat", deel = true); vul("Kg", "90"); assertTrue(staat(hasContentDescription("Kg") and isFocused()))
        tik("Wissel oefening"); zie("oefeningen"); kies("front squat", "Front Squat"); regel.waitForIdle(); assertFalse("geen veld heeft het toetsenbord", staat(hasSetTextAction() and isFocused())); assertTrue(staat(hasContentDescription("Kg") and hasText("90")))
    }

    @Test fun `wie even weggaat, vindt zijn schema terug zoals het was`() {
        programmas += rij("a", "Winter"); val k = KompasConcept.open(leesJson(programmas[0])["data"])
        geheugen.schrijf("kompas-klad-u1", JsonObject(mapOf("concept" to k.met(k.trainingen[1].sleutel) { it.copy(data = it.data.met("workout_name" to js("Benen"))) }.alsKlad(), "nieuw" to leesJson("false")!!, "aanvraag" to js("vast-nummer"))).toString())
        toon(klaar()); naarTraining(); zie("Je schema is nog niet bewaard."); tik("Schema bouwen", deel = true); zie("Nog niet bewaard"); assertTrue(ziet("Benen")); tik("Bewaren"); zie("Je schema is bewaard.")
        assertEquals("vast-nummer", bewaarde.single()["data"]["request_id"].tekst); assertEquals("wat niet gewijzigd is, blijft letterlijk", leesJson(programmas[0]).oefeningen(1), bewaarde.single().oefeningen(1))
    }

    // --- bewaren lukt niet

    @Test fun `lukt bewaren niet, dan zegt de balk waarom en blijft alles staan`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken"); tik("Naam wijzigen"); tot("naam") { staat(hasContentDescription("Naam")) }; vul("Naam", "Lente"); tik("Klaar")
        fun antwoord(status: Int, body: String) = nep.bij("/db/rest/v1/programs") { r -> if (r.method == "GET") json("[]") else { bewaard += "programs POST" to leesJson(r.body!!.utf8())!!; json(body, status) } }
        antwoord(403, """{"code":"42501","message":"KOMPAS_REQUIRED"}"""); tik("Bewaren"); zie("Kompas is nog niet actief voor jouw account. Vraag je coach om Kompas in te schakelen."); beeld("k50-bewaren-mislukt")
        antwoord(500, "{}"); tik("Bewaren"); zie("Bewaren lukt nu niet. Probeer opnieuw."); weg("/db/rest/v1/programs"); tik("Bewaren"); zie("Geen verbinding"); assertTrue(ziet("Lente"))
        assertEquals("zonder wijziging blijft het nummer", 1, bewaarde.map { it["data"]["request_id"].tekst }.toSet().size)
        // Kwam de vorige poging toch aan, dan is het schema bewaard: hetzelfde nummer maakt nooit een tweede.
        nep.bij("/db/rest/v1/programs") { r -> if (r.method == "GET") json("""[{"id":9}]""") else { bewaard += "programs POST" to leesJson(r.body!!.utf8())!!; json("""{"code":"23505","message":"duplicate key value violates unique constraint"}""", 409) } }
        tik("Bewaren"); zie("Je schema is bewaard."); assertEquals("elke poging draagt hetzelfde nummer", 1, bewaarde.map { it["data"]["request_id"].tekst }.toSet().size)
    }

    @Test fun `wijzig je nog iets na een poging die niet lukte, dan gaat die wijziging mee`() {
        programmas += rij("a", "Winter"); toon(klaar()); open(); tikNaam("Winter bewerken")
        fun naam(tekst: String) { tik("Naam wijzigen"); tot("naam") { staat(hasContentDescription("Naam")) }; vul("Naam", tekst); tik("Klaar") }
        // De server houdt elk nummer één keer bij. De eerste poging komt aan, maar het antwoord raakt niet terug.
        val nummers = CopyOnWriteArrayList<String>(); var kwijt = true
        nep.bij("/db/rest/v1/programs") { r ->
            if (r.method == "GET") return@bij json(if ("request_id" in r.target) """[{"id":9}]""" else programmas.joinToString(",", "[", "]"))
            val rij = leesJson(r.body!!.utf8())!!; val nummer = rij["data"]["request_id"].tekst!!
            val nieuw = nummer !in nummers; if (nieuw) { nummers += nummer; bewaard += "programs POST" to rij }
            if (kwijt) MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            else if (nieuw) json("""[{"id":9}]""", 201) else json("""{"code":"23505","message":"duplicate key value violates unique constraint"}""", 409)
        }
        naam("Lente"); tik("Bewaren"); zie("Geen verbinding"); kwijt = false; naam("Zomer"); tik("Bewaren"); zie("Je schema is bewaard.")
        assertEquals(listOf("Lente", "Zomer"), bewaarde.map { it["data"]["program_name"].tekst })
    }

    // --- het voorstel

    private val voorstel = """{"program_id":"ai1","program_name":"Drie dagen kracht","description":"","status":"concept","workouts":[{"workout_id":"x1","workout_name":"Dag 1","workout_focus":"Benen en rug","duration_min":55,"rpe_range":"7–9","exercises":[${oefening("ex_025", "Back Squat", "6–8", "null")}]}]}"""
    private fun vragenIngevuld() { open(); tik("Nieuw schema maken"); tik("Beginner (minder dan 1 jaar)"); tik("Dumbbells"); tik("Barbell en rek") }

    @Test fun `er gaat niets naar de AI zonder ja, en daarna staat het voorstel klaar`() {
        val vragen = CopyOnWriteArrayList<JsonElement>(); var aan = false
        val k = klaar(); nep.bij("/api/v2/ai/kompas-program") { r -> vragen += leesJson(r.body!!.utf8())!!; if (aan) json("""{"ok":true,"data":$voorstel}""") else json("""{"ok":false,"error":{"code":"KOMPAS_AI_TOESTEMMING","message":"Zet de AI eerst aan."}}""", 403) }
        nep.bij("/db/rest/v1/consents") { r -> bewaard += "consents ${r.method}" to (r.body?.utf8()?.let(::leesJson) ?: js("")); aan = true; json("""[{"id":"1"}]""", 201) }
        toon(k); vragenIngevuld(); assertTrue(vragen.isEmpty()); tik("Laat Kompas een voorstel maken"); zie("AI aanzetten"); assertEquals(1, vragen.size); assertTrue(geschreven("consents POST").isEmpty()); beeld("k60-ai-aanzetten")
        tik("AI aanzetten"); zie("Je voorstel is klaar. Kijk het na en bewaar het."); assertTrue(ziet("Voorstel van Kompas") && ziet("Drie dagen kracht") && ziet("Nog niet bewaard")); beeld("k61-voorstel")
        val ja = geschreven("consents POST").single().toString(); for (bewijs in listOf("ai-toestemming", "2026-11-26-anthropic", "\"${Toestemming.VRAAG}\":\"ja\"")) assertTrue(bewijs, bewijs in ja)
        assertEquals("""{"goal":"","experience":"beginner","days_per_week":3,"equipment":["dumbbells","barbell"],"limitations":"","notes":""}""", vragen[1]["intake"].toString())
        tik("Bewaren"); zie("Je schema is bewaard."); val p = bewaarde.single()["data"]; assertEquals("actief", p["status"].tekst); assertEquals("kompas", p["source"].tekst); assertNull(p["proposal"]); assertEquals("beginner", p["intake"]["experience"].tekst); assertNotEquals(vragen[1]["request_id"].tekst, p["request_id"].tekst)
    }

    @Test fun `komt er geen antwoord, dan vraagt een nieuwe poging hetzelfde voorstel`() {
        val vragen = CopyOnWriteArrayList<JsonElement>(); var uit = 0; val k = klaar()
        nep.bij("/api/v2/ai/kompas-program") { r -> vragen += leesJson(r.body!!.utf8())!!; when (uit) {
            0 -> MockResponse.Builder().onResponseStart(mockwebserver3.SocketEffect.CloseSocket()).build(); 1 -> json("""{"ok":false,"error":{"message":"Kompas is nog bezig."}}""", 409)
            2 -> json("<html>502</html>", 502); else -> json("""{"ok":true,"data":{"program_id":"ai1","program_name":"Kapot","workouts":[]}}""") } }
        toon(k); vragenIngevuld(); tik("Laat Kompas een voorstel maken"); zie("Er kwam geen antwoord. Controleer je verbinding en probeer opnieuw."); beeld("k62-geen-antwoord")
        uit = 1; tik("Laat Kompas een voorstel maken"); zie("Kompas is nog bezig."); uit = 2; tik("Laat Kompas een voorstel maken"); zie("Er kwam geen voorstel. Probeer opnieuw of bouw je schema zelf.")
        assertEquals("zelfde vraag, zelfde nummer", 1, vragen.map { it["request_id"].tekst }.toSet().size); uit = 3; val voor = vragen.size; tik("Laat Kompas een voorstel maken"); tot("nog een vraag") { vragen.size > voor }; zie("Er kwam geen voorstel."); assertEquals(2, vragen.map { it["request_id"].tekst }.toSet().size); assertTrue(ziet("Ervaring"))
    }

    // --- een smal toestel met grote letters

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `past ook op een smal toestel met grote letters`() {
        programmas += rij("a", "Kracht in de winter", meer = intake); val k = klaar(); toon(k); open(); beeld("k70-smal-lijst"); tik("Nieuw schema maken"); zie("Trainingsdagen per week"); beeld("k71-smal-vragen"); doe(hasText("Laat Kompas een voorstel maken")).performScrollTo(); beeld("k71b-smal-vragen-onder"); tikNaam("Terug naar Mijn schema’s")
        tikNaam("Kracht in de winter bewerken"); zie("Alles is bewaard"); beeld("k72-smal-schema"); tik("Full Body A", deel = true); zie("Back Squat"); beeldjes(k, "ex_025"); beeld("k73-smal-training")
        tik("Back Squat", deel = true); tot("blad") { staat(hasContentDescription("Kg")) }; beeld("k74-smal-oefening"); tik("Klaar"); tot("dicht") { !staat(hasContentDescription("Kg")) }; tik("Volgorde"); beeld("k75-smal-volgorde"); tik("Klaar"); tik("+ Oefening toevoegen"); tot("zoek") { staat(hasContentDescription("Zoek een oefening")) }; beeld("k76-smal-bibliotheek")
    }
}
