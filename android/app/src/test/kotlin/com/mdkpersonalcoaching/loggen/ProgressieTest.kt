package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** Progressie: het hoofdscherm, de pagina's erachter en wat enkel een Kompas-lid ziet. Alle gegevens zijn verzonnen. */
class ProgressieTest : ProgressieProef() {
    // Het hoofdscherm

    @Test fun `het hoofdscherm zegt in een zin hoe het gaat, met vier kaarten`() {
        start(); naarProgressie(); wacht("Je back squat ging in drie maanden van 75 naar 87,5 kg."); listOf("81,3 kg", "Gaat vooruit", "3 per week", "142 g eiwit", "Jouw doelen", "Mijn dagboek-data").forEach(::wacht); beeld("60-progressie")
        // Eén bericht volstaat voor dit scherm: de rest wordt pas daarna gehaald.
        assertTrue(nep.vragen.any { it.target.startsWith("/api/v2/log/progressie?") && "vandaag=$vandaag" in it.target && "taal=nl" in it.target })
        tik("Van je coach", true); wacht("Let onderaan de beweging op je knieën."); wacht("Jouw volgende stap"); wacht("Drie trainingen deze week."); wacht("Goed begin."); beeld("61-coach"); terug("Progressie"); wacht("Gaat vooruit")
    }

    @Test @Config(qualifiers = "w320dp-h640dp-320dpi") fun `op 320 dp past elke kaart`() {
        start(); naarProgressie(); wacht("142 g eiwit"); beeld("60-progressie-smal"); doe(hasText("Mijn dagboek-data")).performScrollTo(); beeld("60-progressie-smal-onder")
        tik("Gaat vooruit"); wacht("Alle 6 oefeningen"); beeld("64-kracht-smal"); tik("Vorige trainingen"); doe(hasText("Full Body A") and hasText("Vandaag", substring = true) and hasClickAction()).performClick(); wacht("Herhalingen"); beeld("67-training-smal")
    }

    @Test @Config(fontScale = 1.3f) fun `met grote letters`() { start(); naarProgressie(); wacht("142 g eiwit"); beeld("60-progressie-groot"); tik("81,3 kg"); wacht("Meting toevoegen"); beeld("62-gewicht-groot") }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met heel grote letters blijft alles leesbaar`() {
        start(); naarProgressie(); wacht("142 g eiwit"); beeld("60-progressie-heel-groot"); tik("Gaat vooruit"); wacht("Alle 6 oefeningen"); beeld("64-kracht-heel-groot")
        tik("Vorige trainingen"); doe(hasText("Full Body A") and hasText("Vandaag", substring = true) and hasClickAction()).performClick(); wacht(samen("7 herhalingen, 87,5 kg")); beeld("67-training-heel-groot")
    }

    @Test fun `een nieuwe klant ziet wat er komt, met een knop`() {
        lid = false; start(leeg = true); naarProgressie(); wacht("Hier zie je straks hoe je vooruitgaat"); wacht("Naar je training"); beeld("75-nieuw")
        listOf("Jouw doelen", "Mijn dagboek-data", "Gaat vooruit", "Van begin tot nu", "Spieren", "Delen").forEach { assertFalse(it, staat(it)) }; assertFalse(staat(hasContentDescription("Delen")))
        tik("Of vul je gewicht in"); wacht("Wat zegt de weegschaal?"); terug("Progressie"); wacht("Hier zie je straks")
    }

    @Test fun `zonder Kompas staan er geen datablokken, en de doelen van je coach wel`() {
        lid = false; start(); naarOnder(); wacht("142 g eiwit"); wacht("Jouw doelen"); assertFalse(staat("Mijn dagboek-data"))
        kaart("Voeding", "142 g eiwit"); wacht("Calorieën per dag, week per week"); assertFalse(staat("Mijn voeding-data")); terug("Progressie")
        tik("Jouw doelen"); wacht("Je coach stelt je doelen in."); wacht("nog niets gelogd"); assertFalse(staat("Pas je doelen aan"))
    }

    @Test fun `zonder verbinding staat de laatste stand er nog, op elke pagina`() {
        val kern = start(); naarProgressie(); wacht("142 g eiwit"); tot("alles gelezen") { nep.vragen.any { it.target.startsWith("/db/rest/v1/nutrition_logs") } }; regel.waitForIdle()
        listOf("/api/v2/log/progressie", "/api/v2/log/progressie-gewicht", "/api/v2/log/progressie-kracht", "/db/rest/v1/workout_logs", "/db/rest/v1/daily_logs", "/db/rest/v1/body_metrics", "/db/rest/v1/targets", "/db/rest/v1/nutrition_logs").forEach(::weg)
        kern.ververs.tryEmit(Unit); wacht("Je ziet de stand van vandaag om"); wacht("81,3 kg")
        tik("81,3 kg"); wacht("1,6 kg minder in 90 dagen"); wacht("Je ziet de stand van vandaag om"); terug("Progressie"); tik("Gaat vooruit"); wacht("Back Squat (barbell)")
    }

    @Test fun `lukt het laden niet, dan staat er wat je kunt doen`() {
        start(); api("log/progressie", 503) { """{"ok":false,"error":{"message":"De server is even niet bereikbaar. Probeer het zo opnieuw."}}""" }
        naarProgressie(); wacht("De server is even niet bereikbaar."); beeld("76-fout"); api("log/progressie") { ok(kaarten()) }; tik("Opnieuw proberen"); wacht("142 g eiwit")
    }

    // Gewicht

    @Test @Config(qualifiers = LANG) fun `gewicht met zijn lijn, vier periodes, en je vet, spieren en taille`() {
        start(); naarProgressie(); tik("81,3 kg"); wacht("1,6 kg minder in 90 dagen"); wacht("De gele lijn is je gemiddelde van zeven dagen."); wacht("20,2 %"); wacht("1,2 minder, doel 18"); wacht("gelijk gebleven"); wacht("84 cm"); wacht("2,5 minder"); beeld("62-gewicht")
        assertTrue(staat(hasContentDescription("Gewicht van ", substring = true)))
        tik("30 dagen"); wacht("in 30 dagen"); tik("1 jaar"); wacht("sinds "); beeld("62-gewicht-jaar"); doe(hasText("1 jaar")).assertIsSelected()
        // Alles wat hij ooit mat, met de dag waarop zijn lijn begint. Tik op de lijn, en je leest je gemiddelde van die dag.
        tik("All time"); wacht("kg minder sinds ${ProgressieDetail.kort(dag(200))}")
        tikGrafiek("Gewicht van ", 0.01f); wachtVakje("Gewicht van ", "85,2 kg, ${ProgressieDetail.kort(dag(200))}"); beeld("62-gewicht-all-time"); tik("1 jaar")
        tik("Alle 41 metingen"); wacht("85,2 kg"); terug("Gewicht"); wacht("Meting toevoegen"); doe(hasText("1 jaar")).assertIsSelected()
        tik("Meting toevoegen"); wacht("Wat zegt de weegschaal?"); terug("Gewicht"); wacht("Kaart verbergen")
    }

    @Test fun `de kaart Gewicht verbergen en terugzetten`() {
        start(); naarOnder(); tik("81,3 kg"); tik("Kaart verbergen"); wacht("Kaart Gewicht terugzetten"); wachtWeg("81,3 kg"); beeld("63-verborgen")
        tot("bij het account") { geschreven("user PUT").size == 1 }; assertEquals(leesJson("""{"gewicht_verborgen":true}"""), geschreven("user PUT")[0]["data"])
        // Zonder de kaart kan je nog altijd iets invullen, bijvoorbeeld je taille.
        assertFalse(staat("Vul je gewicht in")); tik("Metingen"); wacht("Wat zegt de weegschaal?"); terug("Progressie"); tik("Kaart Gewicht terugzetten"); wacht("81,3 kg"); tot("weer bij het account") { !verborgen }
    }

    @Test fun `een antwoord dat al onderweg was, haalt de teruggezette kaart Gewicht niet opnieuw weg`() {
        val kern = server(); val eerst = CountDownLatch(1); val daarna = CountDownLatch(1); val gevraagd = AtomicInteger()
        // De eerste keer dat de server weet dat de kaart weg moet, en de keer erna, komt zijn antwoord traag.
        api("log/progressie") { val nu = ok(kaarten()); if (verborgen || gevraagd.get() > 0) (if (gevraagd.getAndIncrement() == 0) eerst else daarna).await(20, TimeUnit.SECONDS); nu }
        toon(kern); naarOnder(); tik("81,3 kg"); tik("Kaart verbergen"); wacht("Kaart Gewicht terugzetten"); wachtWeg("81,3 kg"); tot("het oude antwoord is onderweg") { gevraagd.get() == 1 }
        tik("Kaart Gewicht terugzetten"); wacht("81,3 kg"); tot("bij het account") { !verborgen }
        eerst.countDown(); tot("het nieuwe antwoord is onderweg") { gevraagd.get() == 2 }; assertTrue(staat("81,3 kg")); assertFalse(staat("Kaart Gewicht terugzetten"))
        daarna.countDown(); repeat(10) { Thread.sleep(30); regel.waitForIdle(); assertTrue(staat("81,3 kg")) }
    }

    // Kracht

    @Test @Config(qualifiers = LANG) fun `kracht met alle oefeningen, een oefening en de records`() {
        start(); naarProgressie(); tik("Gaat vooruit"); wacht("Welke spieren je traint"); wacht("Blijft gelijk"); wacht("Iets minder"); beeld("64-kracht")
        tik("Alle 6 oefeningen"); wacht("Andere oefeningen"); wacht("Face Pull"); beeld("64-oefeningen")
        tik("Back Squat (barbell)", true); wacht("Je zwaarste set, elke keer."); wacht("Geschat maximum"); wacht("Ooit"); beeld("65-oefening"); dicht(); terug("Kracht")
        tik("Records"); wacht("Je vorige record was"); beeld("65-records"); tik("Je vorige record was 85 kg.", true); wacht("Zwaarste set"); dicht()
    }

    @Test fun `welke spieren je traint, op het lichaam van je keuze`() {
        start(); naarProgressie(); tik("Gaat vooruit"); tik("Welke spieren je traint"); wacht("Quadriceps"); beeld("66-spieren")
        tik("30 dagen"); tik("Quadriceps"); wacht("in 30 dagen"); wacht("Back Squat"); beeld("66-spier"); dicht()
        tik("Vrouw"); tot("bewaard") { geheugen.alles["lichaam"] == "vrouw" && "lichaam-wacht" !in geheugen.alles }; assertEquals(leesJson("""{"lichaam":"vrouw"}"""), geschreven("user PUT").last()["data"]); beeld("66-spieren-vrouw")
    }

    @Test fun `je vorige trainingen, elk met haar sets`() {
        start(); naarProgressie(); tik("Gaat vooruit"); tik("Vorige trainingen"); wacht("Vandaag, 5 sets, "); beeld("67-trainingen")
        doe(hasText("Full Body A") and hasText("Vandaag", substring = true) and hasClickAction()).performClick(); wacht("In plaats van Push-up"); wacht("Knieën goed naar buiten"); wacht("Hoe zwaar"); beeld("67-training")
        assertTrue(staat(hasContentDescription("Set 1, 7 herhalingen, 87,5 kg, Hoe zwaar: 8"))); terug("Vorige trainingen")
        doe(hasText("Full Body B") and hasText(ProgressieDetail.dag(dag(trainingsdagen[1])), substring = true) and hasClickAction()).performClick(); wacht("12,5 min, 2,4 km"); beeld("67-training-cardio")
    }

    @Test fun `terug van een training sta je weer waar je stond in de lijst`() {
        start(); naarProgressie(); tik("Gaat vooruit"); tik("Vorige trainingen"); wacht("Full Body A")
        val ver = hasText(ProgressieDetail.dag(dag(trainingsdagen[24])), substring = true) and hasClickAction()
        doe(ver).assertIsNotDisplayed(); doe(ver).performScrollTo().performClick(); wacht("Herhalingen"); terug("Vorige trainingen"); doe(ver).assertIsDisplayed()
        // Wie dieper gaat, begint bovenaan.
        terug("Kracht"); tik("Vorige trainingen"); wacht("Full Body A"); doe(ver).assertIsNotDisplayed()
    }

    // Training en Voeding, met de datablokken van een Kompas-lid

    @Test @Config(qualifiers = LANG) fun `training per week, met de data van een Kompas-lid`() {
        start(); naarProgressie(); kaart("Training", "3 per week"); wacht("het meest was"); wacht("${trainingsdagen.count { dag(it).take(4) == vandaag.take(4) }} van 150"); wacht("Mijn training-data"); beeld("68-training")
        // Geen groot cijfer en geen legende: de afspraak is de stippellijn, en een schermlezer hoort ze in de zin van de grafiek.
        listOf("zoals afgesproken", "afspraak: 3 per week", "laatste keer").forEach { assertFalse(it, staat(it)) }; assertTrue(staat(hasContentDescription("afspraak: 3 per week", substring = true)))
        doe(hasContentDescription("Kies een training")).performScrollTo().performClick(); tik("Full Body B"); tot("gekozen") { staat(hasStateDescription("Full Body B")) }
        doe(hasContentDescription("Kies een oefening")).performScrollTo().performClick(); wacht("Roeien"); beeld("68-kies-oefening"); tik("Deadlift (Barbell)"); tik("Totaal volume"); tot("het volume van die oefening") { staat(hasContentDescription("Totaal volume van Deadlift (Barbell)", substring = true)) }; wacht("laatste keer"); beeld("68-training-keuze")
        tik("Jouw MDK’tje"); tot("de chat") { !staat("Mijn training-data") }
    }

    @Test @Config(qualifiers = LANG) fun `voeding met je doelen, en per dag wat een Kompas-lid at`() {
        start(); naarProgressie(); kaart("Voeding", "142 g eiwit"); wacht("Calorieën per dag, week per week"); wacht("doel 2.300"); wacht("onderhoud 2.500 kcal"); wacht("Koolhydraten"); wacht("Je macro’s"); wacht("Mijn voeding-data"); wacht("Per maaltijd"); wacht("Havermout, 60 g"); beeld("69-voeding")
        // Bovenaan enkel de titel en de keuzes. Het doel is de stippellijn; enkel het onderhoud heeft een regel uitleg.
        listOf("doel 2.300 kcal", "boven je doel").forEach { assertFalse(it, staat(it)) }; assertTrue(staat(hasContentDescription("doel 2.300 kcal", substring = true)))
        tik("30 dagen"); tot("dertig staven") { staat(hasContentDescription("Calorieën per dag, gemiddeld", substring = true)) }; beeld("69-voeding-30")
        doe(hasContentDescription("Kies een dag")).performScrollTo().performClick(); tik(ProgressieDetail.dag(dag(2))); tot("die dag") { staat(hasStateDescription(ProgressieDetail.dag(dag(2)))) }
    }

    @Test fun `je dagboek per dag`() {
        start(); naarOnder(); tik("Mijn dagboek-data"); wacht("7 u 10"); wacht("Gaat wel"); wacht("4 op 10"); wacht("9.120"); wacht("Goed geslapen."); beeld("72-dagboek"); terug("Progressie"); wacht("142 g eiwit")
    }

    // Jouw doelen

    @Test fun `een Kompas-lid past zijn doelen aan, en de rest van de rij blijft staan`() {
        start(); naarOnder(); tik("Jouw doelen"); wacht("doel 78,2 kg, nog 3,1 kg"); wacht("nog niets gelogd"); beeld("70-doelen"); tik("Pas je doelen aan"); wacht("Laat een veld leeg"); beeld("71-doelen-aanpassen")
        veld("Doelgewicht (kg)").performScrollTo().performTextReplacement("5"); tik("Doelen bewaren"); wacht("Kies een getal tussen 20 en 400."); beeld("71-doelen-fout"); assertTrue(geschreven("targets POST").isEmpty())
        veld("Doelgewicht (kg)").performScrollTo().performTextReplacement("77.5"); veld("Onderhoud (kcal per dag)").performScrollTo().performTextReplacement(""); tik("Doelen bewaren"); tot("bewaard") { geschreven("targets POST").size == 1 }
        val rij = geschreven("targets POST")[0]; val d = rij["data"] as JsonObject
        assertEquals(77.5, d["doel_gewicht_kg"].getal!!, 0.0); assertEquals(JsonNull, d.getValue("onderhoud_kcal")); assertEquals(2300.0, d["target_kcal"].getal!!, 0.0); assertEquals(3.0, d["adherence"]["workouts_per_week"].getal!!, 0.0)
        assertFalse("authored_by" in d); assertFalse("doel_spiermassa_kg" in d); assertEquals(vandaag, rij["valid_from"].tekst); wachtWeg("Laat een veld leeg")
    }

    @Test fun `de doelen worden nagekeken zoals op de server`() {
        val leeg = DoelenRegels.controleer(emptyMap()); assertTrue(leeg.values.all { it == null }); assertEquals(8, leeg.size)
        assertEquals("doel_oefening", assertThrows(DoelenRegels.Fout::class.java) { DoelenRegels.controleer(mapOf("doel_oefening_kg" to "100")) }.veld)
        assertEquals("target_stappen", assertThrows(DoelenRegels.Fout::class.java) { DoelenRegels.controleer(mapOf("target_stappen" to "8000,5")) }.veld)
        assertEquals(null, DoelenRegels.controleer(mapOf("doel_oefening" to "Squat"))["doel_oefening"])
    }

    // Delen

    @Test fun `delen kan met drie kaarten`() {
        start(); naarProgressie(); wacht("142 g eiwit"); tikNaam("Delen")
        listOf("Mijn maand" to "Mijn maand", "Records" to "Nieuwe records", "Spieren" to "Mijn spieren").forEachIndexed { i, (keuze, titel) -> tik(keuze); tot(titel) { staat(hasContentDescription("$titel, ", substring = true)) }; beeld("74-delen-$i") }
    }

    @Test fun `wie nog niet trainde, leest hoe je een kaart krijgt`() {
        start(); tabel("workout_logs") { "[]" }; naarProgressie(); wacht("142 g eiwit"); tikNaam("Delen"); wacht("Train een keer, dan kan je hier een kaart delen met je maand in cijfers."); beeld("74-delen-leeg")
    }
}
