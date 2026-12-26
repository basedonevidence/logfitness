package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

/** De voedingspagina en het blad om eten toe te voegen (nrs. 2, 10 en 25), tegenover een nagebootste server. */
class VoedingSchermTest : VoedingProef() {
    // --- de dag

    @Test fun `de dag past op één scherm, met wat er nog bij mag en wat er op je bord lag`() {
        toonVoeding(voeding()); ring("Kcal: 851 van 2.300 gegeten, 1.449 over"); wacht("Havermout, magere kwark, banaan"); wacht("Volkoren brood, kipfilet gerookt")
        bekijk("30-voeding"); assertTrue(staat(vast("Gegeten 851 van 2.300"))); assertTrue(staatNaam("Koolhydraten: 119,8 gram van 240 gram"))
        // Alles op één scherm: ook de laatste maaltijd staat er zonder schuiven.
        assertTrue(regel.onNode(naam("Toevoegen aan snacks")).fetchSemanticsNode().boundsInRoot.height / regel.density.density > 43f)
        // Een tik op de maaltijd toont de producten, met de maat die je kent.
        tik("Ontbijt", deel = true); wacht("1 stuk, 105 kcal"); assertTrue(staat("60 g, 222 kcal")); bekijk("30b-maaltijd-open")
        tikNaam("Vorige dag"); wacht("Gisteren"); wacht("399 kcal"); assertTrue(staat("Witte rijst, kipfilet")); assertTrue(staat("Naar vandaag")); bekijk("30c-gisteren")
        tik("Naar vandaag"); wacht(vast("Gegeten 851 van 2.300")); tikNaam("Volgende dag"); wacht("Morgen"); ring("Kcal: 0 van 2.300 gegeten, 2.300 over")
        // Verder dan morgen plannen kan niet.
        assertTrue(regel.onNode(naam("Volgende dag")).fetchSemanticsNode().config.contains(androidx.compose.ui.semantics.SemanticsProperties.Disabled))
    }

    @Test fun `boven het doel kleurt de ring roze, en eiwit, koolhydraten en vet ook, maar vezels niet`() {
        toonVoeding(voeding { zet(1, vandaag, "diner", eten("Feestmaal", 900, 2741, 180, 88, 268, 41)) })
        ring("Kcal: 2.741 van 2.300 gegeten, 441 te veel"); wacht("kcal te veel"); assertTrue(staat("Doel 2.300")); assertTrue(staat("Gegeten 2.741")); bekijk("30d-boven-doel")
        val s = VoedingReken.stand(Macro(2741.0, 180.0, 88.0, 268.0, 41.0), VoedingDoelen(2300.0, 165.0, 240.0, 72.0, 30.0))
        assertEquals(listOf("over", "over", "over", "over", "groen"), listOf(s.kcal.toon, s.eiwit.toon, s.kh.toon, s.vet.toon, s.vezels.toon))
    }

    @Test fun `zonder doelen van de coach, en een dag die niet laadt toont geen nullen`() {
        doelen = "{}"; toonVoeding(voeding()); wacht("Nog geen voedingsdoelen van je coach"); ring("Kcal: 851 gegeten, geen doel ingesteld"); bekijk("30e-zonder-doelen")
        dagStuk = true; tikNaam("Vorige dag"); wacht("Dag laden mislukt. Controleer je verbinding en probeer opnieuw."); bekijk("30f-dag-mislukt")
        // Geen nullen, en ook niet "Nog niets": dat weten we niet. Toevoegen kan wel.
        assertFalse(staat("0 kcal")); assertFalse(staat("Nog niets")); assertFalse(staat("kcal gegeten")); assertTrue(staatNaam("Toevoegen aan ontbijt", false))
        dagStuk = false; tik("Opnieuw proberen"); wacht("Witte rijst, kipfilet")
    }

    @Test fun `zonder verbinding op een dag die nog niet op het toestel staat, kan toevoegen wel`() {
        val k = toonVoeding(voeding()); wacht("Banaan"); zonder = true; tikNaam("Vorige dag"); wacht("Geen verbinding, en deze dag staat nog niet op dit toestel."); assertFalse(staat("0 kcal"))
        plus("snacks"); zoekveld().performTextInput("banaan"); wacht("1 stuk, 105 kcal"); tikNaam("Banaan toevoegen", deel = true); wacht("Toegevoegd"); tikNaam("Sluiten")
        tik("Snacks", deel = true); wacht("Wacht op verbinding"); bekijk("30k-dag-onbekend"); assertEquals(gisteren, k.wachtrij.items.value.single().dag)
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `de dag op een smal toestel met grote letters`() { toonVoeding(voeding()); wacht("Havermout, magere kwark, banaan"); bekijk("30g-smal"); tik("Lunch", deel = true); wacht("4 sneetjes, 280 kcal"); bekijk("30h-smal-open") }
    @Test @Config(qualifiers = SMAL) fun `de dag op een smal toestel`() { toonVoeding(voeding()); wacht("Havermout, magere kwark, banaan"); bekijk("30i-smal-gewoon") }
    @Test @Config(fontScale = 2f) fun `de dag met de grootste letters`() { toonVoeding(voeding()); wacht("Havermout, magere kwark, banaan"); bekijk("30j-grootste-letters") }

    // --- toevoegen met één tik

    private fun vaakLunch() {
        vaak = """{"gisteren":{"datum":"$gisteren","titel":"Volkoren brood, kipfilet gerookt","kcal":368,"rijen":[{"datum":"$gisteren","maaltijd":"lunch","photoUrl":null,"items":[$brood,$kip]}]},"vaak":[
            {"naam":"Volkoren brood","onder":"4 sneetjes, 280 kcal","kcal":280,"data":{"maaltijd":"lunch","items":[$brood]}},{"naam":"Kipfilet gerookt","onder":"4 plakjes, 88 kcal","kcal":88,"data":{"maaltijd":"lunch","items":[$kip]}},
            {"naam":"Skyr natuur","onder":"200 g, 120 kcal","kcal":120,"data":{"maaltijd":"lunch","items":[${eten("Skyr natuur", 200, 120, 21, 0.4, 8)}]}},{"naam":"Banaan","onder":"1 stuk, 105 kcal","kcal":105,"data":{"maaltijd":"lunch","items":[$banaan]}},
            {"naam":"Tomaat","onder":"1 stuk, 18 kcal","kcal":18,"data":{"maaltijd":"lunch","items":[${eten("Tomaat", 100, 18, 0.9, 0.2, 3.9, 1.2)}]}}]}"""
    }

    @Test fun `een plusje zet het meteen bij je lunch, en Zet terug haalt precies dat weer weg`() {
        vaakLunch(); toonVoeding(voeding { zet(1, vandaag, "ontbijt", havermout, kwark, banaan) }); plus("lunch"); wacht("Vaak bij je lunch"); wacht("Zelfde als gisteren"); bekijk("31-eten")
        tikNaam("Banaan toevoegen, 1 stuk, 105 kcal"); wacht("Toegevoegd"); tot("bewaard") { gelogd.size == 1 }; bekijk("31b-toegevoegd")
        val rij = gelogd[0]; assertEquals("lunch", rij["data"]["maaltijd"].tekst); assertEquals(vandaag, rij["log_date"].tekst); assertEquals(listOf("Banaan"), namen(rij)); assertEquals(false, rij["data"]["remember"].waar)
        assertEquals(36, rij["request_id"].tekst!!.length)
        // Het blad blijft open: nog iets bijzetten kan meteen.
        tikNaam("Volkoren brood, kipfilet gerookt toevoegen, 368 kcal"); tot("gisteren bewaard") { gelogd.size == 2 }; assertEquals(2, gelogd[1]["data"]["items"].lijst.size); tot("de dag") { rijen.size == 3 }
        tik("Zet terug"); wacht("Teruggezet"); tot("weg") { rijen.size == 2 }; assertEquals(listOf("Banaan"), namen(rijen.last())); assertEquals(1, verwijderd.size)
        tikNaam("Sluiten"); ring("Kcal: 588 van 2.300 gegeten")
    }

    @Test fun `zonder verbinding wacht het op het toestel, en Zet terug haalt het ook daar weg`() {
        val k = toonVoeding(voeding()); plus("diner"); wacht("Vaak gegeten"); zoekveld().performTextInput("banaan"); wacht("1 stuk, 105 kcal")
        zonder = true
        tikNaam("Banaan toevoegen", deel = true); wacht("Toegevoegd"); tot("in de wachtrij") { k.wachtrij.items.value.size == 1 }
        tik("Zet terug"); tot("uit de wachtrij") { k.wachtrij.items.value.isEmpty() }; wacht("Teruggezet")
        zonder = false; tikNaam("Sluiten"); regel.waitForIdle(); assertTrue(gelogd.isEmpty()); assertTrue(verwijderd.isEmpty()); assertEquals(3, rijen.size)
    }

    @Test fun `de dag telt mee wat nog wacht, en het beginscherm toont hetzelfde getal`() {
        nep.bij("/api/v2/log/doelen") { Nep.json("""{"ok":true,"data":{"doelen":[],"beginscherm":{"hoofddoel":null,"klein":[{"soort":"voeding","huidig":851,"doel":2300}]}}}""") }
        val k = toonVoeding(voeding()); plus("diner"); zoekveld().performTextInput("kipfilet"); wacht("150 g, 165 kcal"); tikRij("Kipfilet"); wacht("Toevoegen aan dag")
        zonder = true; tik("Toevoegen aan dag"); wacht("Toegevoegd"); ring("Kcal: 1.016 van 2.300 gegeten, 1.284 over"); tik("Diner", deel = true); wacht("Wacht op verbinding"); bekijk("34-wacht")
        assertEquals(1, k.wachtrij.items.value.size)
        zonder = false; tik("Opnieuw versturen"); tot("verstuurd") { k.wachtrij.items.value.isEmpty() }; assertEquals(1, gelogd.size); ring("Kcal: 1.016 van 2.300 gegeten"); wachtWeg("Wacht op verbinding")
    }

    @Test fun `zonder internet komt gisteren en vaak uit de dagen op het toestel`() {
        toonVoeding(voeding()); tikNaam("Vorige dag"); wacht("Witte rijst, kipfilet"); tikNaam("Volgende dag"); wacht("Havermout, magere kwark, banaan")
        zonder = true; plus("diner"); wacht("Zelfde als gisteren"); wacht("Vaak bij je diner"); bekijk("31c-van-het-toestel"); assertTrue(staatNaam("Kipfilet toevoegen, 150 g, 165 kcal"))
    }

    @Test fun `wie nog niets logde, leest wat er later komt`() {
        toonVoeding(voeding { }); plus("lunch"); wacht("Wat je vaak eet, staat hier"); bekijk("31d-nog-leeg"); assertFalse(staat("Zelfde als gisteren")); assertFalse(staat("Vaak bij je lunch"))
    }

    @Test fun `mislukt gisteren halfweg, dan zet een tweede tik niets dubbel`() {
        vaak = """{"gisteren":{"datum":"$gisteren","titel":"Volkoren brood, banaan","kcal":385,"rijen":[{"datum":"$gisteren","maaltijd":"lunch","photoUrl":null,"items":[$brood]},{"datum":"$gisteren","maaltijd":"lunch","photoUrl":null,"items":[$banaan]}]},"vaak":[]}"""
        toonVoeding(voeding { }); plus("lunch"); wacht("Zelfde als gisteren"); weigerNa = 1; tikNaam("Volkoren brood, banaan toevoegen, 385 kcal"); wacht("Niet alles is toegevoegd. Probeer het opnieuw."); assertEquals(1, rijen.size)
        weigerNa = null; tikNaam("Volkoren brood, banaan toevoegen, 385 kcal"); wacht("Toegevoegd"); tot("allebei") { rijen.size == 2 }; assertEquals(listOf("Volkoren brood (sneetje)", "Banaan"), rijen.flatMap { namen(it) })
        // Zet terug haalt ze allebei weg.
        tik("Zet terug"); tot("weer leeg") { rijen.isEmpty() }
    }

    @Test fun `een Kompas-lid heeft één rij naar zijn cijfers, een ander niet`() {
        val k = voeding(); adres("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":true}""") }
        toonVoeding(k); wacht("Mijn voeding-data"); bekijk("30l-kompas"); tik("Mijn voeding-data"); tot("bovenop Voeding") { staatNaam("Terug naar Voeding") }; assertTrue(staat(hasText("Voeding") and isSelected(), false)); beeld("30m-mijn-voeding-data")
        // Terug op Voeding staat de dag er gewoon weer.
        tikNaam("Terug naar Voeding"); ring("Kcal: 851 van 2.300 gegeten"); adres("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":false}""") }; menu("Vandaag"); menu("Voeding"); wachtWeg("Mijn voeding-data")
    }

    @Test fun `een Kompas-lid past zijn voedingsdoelen aan, en wat van de coach is blijft staan`() {
        val k = voeding(); adres("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":true}""") }
        tabel("targets") { """[{"id":4,"valid_from":"2026-11-01","data":{"target_kcal":2300,"target_eiwit":165,"target_kh_g":230,"target_vet_g":75.5,"doel_gewicht_kg":78.2,"adherence":{"workouts_per_week":3},"authored_by":"coach"}}]""" }
        toonVoeding(k); tik("Doelen aanpassen"); wacht("Laat een veld leeg als je daar geen doel voor hebt."); bekijk("30n-voedingsdoelen")
        veld("Energie (kcal per dag)").assert(hasText("2300")); veld("Eiwit (g per dag)").assert(hasText("165")); veld("Vet (g per dag)").performScrollTo().assert(hasText("75,5"))
        // Een getal dat niet kan, staat bij het veld zelf; er is dan niets verstuurd.
        veld("Vezels (g per dag)").performScrollTo().performTextReplacement("301"); tik("Doelen bewaren"); wacht("Vezels (g per dag): typ een getal van 0 tot 300."); beeld("30o-voedingsdoelen-fout"); assertTrue(geschreven("targets POST").isEmpty())
        veld("Vezels (g per dag)").performScrollTo().performTextReplacement("30"); veld("Energie (kcal per dag)").performScrollTo().performTextReplacement("2100"); veld("Vet (g per dag)").performScrollTo().performTextReplacement("")
        tik("Doelen bewaren"); tot("bewaard") { geschreven("targets POST").size == 1 }; wacht("Je doelen staan erin. Je coach ziet ze ook."); wachtWeg("Laat een veld leeg")
        val rij = geschreven("targets POST")[0]; val d = rij["data"] as JsonObject; assertEquals(vandaag, rij["valid_from"].tekst)
        assertEquals(listOf(2100.0, 165.0, 165.0, 230.0, 30.0, 78.2, 3.0), listOf(d["target_kcal"], d["target_eiwit_g"], d["target_eiwit"], d["target_kh_g"], d["target_vezels_g"], d["doel_gewicht_kg"], d["adherence"]["workouts_per_week"]).map { it.getal })
        assertEquals(kotlinx.serialization.json.JsonNull, d.getValue("target_vet_g")); assertFalse("authored_by" in d)
    }

    @Test fun `wie geen Kompas heeft, past zijn voedingsdoelen niet zelf aan`() { toonVoeding(voeding()); ring("Kcal: 851 van 2.300 gegeten"); assertFalse(staat("Doelen aanpassen")) }

    // --- zoeken en de hoeveelheid

    @Test fun `zoeken toont de portie van de vorige keer, en een tik op de naam opent het portieblad`() {
        vaakLunch(); toonVoeding(voeding()); plus("lunch"); zoekveld().performTextInput("kip"); wacht("Kip curry van de coach"); bekijk("32-zoeken")
        // Een heel woord vooraan wint, zoals op web. Het recept uit het kookboek staat ertussen, zonder gewicht.
        val rij = regel.onAllNodes(hasContentDescription("toevoegen, ", substring = true)).fetchSemanticsNodes().map { it.config[androidx.compose.ui.semantics.SemanticsProperties.ContentDescription].first() }
        assertTrue(rij.toString(), rij.containsAll(listOf("Kip wrap toevoegen, Recept, 520 kcal", "Kipfilet toevoegen, 150 g, 165 kcal", "Kippenbouillon toevoegen, 250 ml, 15 kcal", "Kipfilet gerookt toevoegen, 4 plakjes, 88 kcal")))
        tikRij("Kipfilet gerookt"); wacht("Toevoegen aan dag"); wacht("Bij je lunch, 88 kcal"); assertTrue(staat("4 plakjes")); assertTrue(staat("80 g")); bekijk("33-portie")
        tikNaam("Minder"); wacht("3½ plakje"); wacht("Bij je lunch, 77 kcal"); tikNaam("Meer"); tikNaam("Meer"); wacht("4½ plakje"); assertTrue(staat("90 g"))
        // Liever in gram: de keuze blijft, en 90 g blijft 90 g.
        tik("Liever in gram"); val veld = doe(hasContentDescription("Gewicht in gram", substring = true)); wacht("Liever in plakjes"); bekijk("33b-portie-gram"); getekend("33b-portie-gram", hasContentDescription("Gewicht in gram"))
        // Cijfer per cijfer getypt vertrekt het gewicht altijd van de waarden van het product.
        veld.performTextReplacement("1"); veld.performTextInput("0"); veld.performTextInput("0"); wacht("Bij je lunch, 110 kcal"); tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }
        gelogd[0]["data"]["items"].lijst.single().let { i -> assertEquals(100.0, i["grams"].getal!!, 0.0); assertEquals(2.0, i["vet"].getal!!, 0.0); assertEquals(22.5, i["eiwit"].getal!!, 0.0); assertEquals("mdk", i["source"].tekst) }
        ring("Kcal: 961 van 2.300 gegeten"); wacht("Zet terug"); bekijk("33c-terug-op-de-dag")
        tot("keuze bewaard") { nep.vragen.any { it.method == "PUT" && it.target.startsWith("/db/auth/v1/user") } }
    }

    @Test fun `een recept kiest de klant per portie, en kan in Mijn maaltijden`() {
        toonVoeding(voeding()); plus("lunch"); zoekveld().performTextInput("kip wrap"); wacht("Recept, 520 kcal"); tikRij("Kip wrap"); wacht("Medium"); bekijk("33d-recept")
        tik("Large"); wacht("Bij je lunch, 640 kcal"); tik("Bewaar in Mijn maaltijden"); wacht("Bewaard in Mijn maaltijden"); assertEquals("Kip wrap (Large)", geschreven("personal_meals save").single()["name"].tekst)
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; val i = gelogd[0]["data"]["items"].lijst.single(); assertEquals("kip-wrap:large", i["sourceId"].tekst); assertEquals("kookboek", i["source"].tekst); assertTrue(i["grams"] == null || i["grams"] is JsonNull)
    }

    @Test fun `merkproducten zoekt de app pas na een tik, en zegt wat er misging`() {
        val vragen = java.util.concurrent.atomic.AtomicInteger(); toonVoeding(voeding()); plus("snacks"); zoekveld().performTextInput("prote"); wacht("Zoek “prote” bij merkproducten"); wacht("Niets gevonden."); assertEquals(0, vragen.get()); bekijk("32b-niets-gevonden")
        dienst("food/search") { vragen.incrementAndGet(); """{"status":"down","items":[]}""" }; tik("Zoek “prote” bij merkproducten"); wacht("Merkproducten zoeken lukt nu niet."); bekijk("32c-merk-storing")
        dienst("food/search") { """{"status":"ok","items":[{"id":"off_5410","code":"5410","name":"Proteïnereep","brand":"Testmerk","source":"off","portie":{"grams":55,"unit":"g","display":"55 g"},"per100":{"kcal":380,"eiwit":30,"vet":12,"kh":35,"vezels":5},"macros":{"kcal":209,"eiwit":16.5,"vet":6.6,"kh":19.3,"vezels":2.8},"aliases":[]}]}""" }
        tik("Opnieuw proberen"); wacht("Proteïnereep"); bekijk("32d-merk"); tik("Proteïnereep", deel = true); wacht("Uit Open Food Facts. Kijk de waarden na op het etiket."); bekijk("33e-merk-portie"); tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }
        val i = gelogd[0]["data"]["items"].lijst.single(); assertEquals(listOf("off", "medium", "5410"), listOf("source", "confidence", "sourceId").map { i[it].tekst }); assertEquals("snack", gelogd[0]["data"]["maaltijd"].tekst)
        // Zonder internet: gewoon zeggen dat het niet kan, het zoeken in de eigen lijst blijft werken.
        plus("snacks"); zonder = true; zoekveld().performTextInput("tomaat"); wacht("1 stuk, 18 kcal"); tik("Zoek “tomaat” bij merkproducten"); wacht("Dit kan alleen met internet.")
    }

    @Test fun `het etiket overtypen, bewaren en er een portie van loggen`() {
        toonVoeding(voeding()); plus("diner"); zoekveld().performTextInput("lasagne"); tik("Zelf een maaltijd invoeren"); wacht("Eigen maaltijd"); bekijk("35-eigen")
        tik("Bewaren en loggen"); wacht("Geef je maaltijd een naam."); veld("Naam").performTextInput("Lasagne van thuis"); tik("Bewaren en loggen"); wacht("Vul portie, kcal, eiwit, koolhydraten en vet in"); bekijk("35b-eigen-fout")
        for ((n, w) in listOf("Portie (g)" to "350", "Kcal" to "520", "Eiwit (g)" to "32,5", "Koolhydraten (g)" to "45", "Vet (g)" to "18")) veld(n).performTextInput(w)
        tik("Bewaren en loggen"); wacht("Bij je diner, 520 kcal"); geschreven("personal_meals save").single().let { assertEquals("Lasagne van thuis", it["name"].tekst); assertEquals(32.5, it["items"].lijst[0]["eiwit"].getal!!, 0.0) }
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; assertEquals(520.0, gelogd[0]["data"]["items"].lijst[0]["kcal"].getal!!, 0.0)
    }

    @Test fun `een maaltijd in opbouw komt als één registratie in de dag, en in Mijn maaltijden`() {
        toonVoeding(voeding()); plus("diner"); zoekveld().performTextInput("rijst"); wacht("Witte rijst"); tikRij("Witte rijst, gekookt"); wacht("Maak een maaltijd"); tik("Maak een maaltijd"); wacht("Maaltijd in opbouw: 1 product"); bekijk("36-opbouw")
        zoekveld().performTextInput("kipfilet"); tikNaam("Kipfilet toevoegen, 150 g", deel = true); wacht("Toegevoegd"); tikNaam("Kipfilet toevoegen, 150 g", deel = true); tot("twee keer kip") { staat("3 producten") }
        // Zet terug haalt enkel het laatste product weer uit de maaltijd.
        tik("Zet terug"); wacht("2 producten"); assertTrue(gelogd.isEmpty()); veld("Naam van je maaltijd").performTextInput("Rijst met kip"); bekijk("36b-opbouw-vol")
        tik("Maaltijd toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; val d = gelogd[0]["data"]; assertEquals("Rijst met kip", d["name"].tekst); assertEquals(true, d["remember"].waar); assertEquals(2, d["items"].lijst.size); assertEquals("diner", d["maaltijd"].tekst)
    }

    // --- terwijl iets bewaart, en wat er blijft staan als de klant weggaat (Max, 23/12/2026)

    private fun geenStap(naar: String, nog: String) { for ((hoe, terug) in wegenTerug(naar)) { terug(); assertTrue(hoe, staat(nog)); assertFalse(hoe, staat("Zoek een product")) } }
    private fun portie(product: String, wat: String) { plus("lunch"); zoekveld().performTextInput(product); tikRij(wat); wacht("Toevoegen aan dag") }

    @Test fun `terwijl een portie bewaart ga je geen stap terug, en na het kruisje sluit een ander blad niet vanzelf`() {
        toonVoeding(voeding()); portie("tomaat", "Tomaat"); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); geenStap("Lunch", "Bezig…"); verder(); wachtWeg("Bezig…"); tot("bewaard") { rijen.size == 4 }; assertFalse(staat("Zoek een product"))
        portie("banaan", "Banaan"); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); wachtWeg("Bezig…"); plus("diner"); tik("Mijn maaltijden"); wacht("Ontbijtbowl"); verder(); tot("bewaard") { rijen.size == 5 }; wacht("Toegevoegd"); assertTrue(staat("Ontbijtbowl")); tikNaam("Sluiten")
        // Mislukt het met het blad al dicht, dan staat dat in de balk op de pagina.
        portie("tomaat", "Tomaat"); weigerNa = rijen.size; wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); tikNaam("Sluiten"); wachtWeg("Bezig…"); verder(); wacht("Opslaan mislukt: Even wachten."); bekijk("39c-mislukt-in-de-balk"); assertEquals(5, rijen.size)
    }

    @Test fun `terwijl een recept bewaart ga je geen stap terug`() {
        toonVoeding(voeding()); portie("kip wrap", "Kip wrap"); wachtMetBewaren(); tik("Bewaar in Mijn maaltijden"); wacht("Bezig…"); geenStap("Lunch", "Bezig…"); verder(); wacht("Bewaard in Mijn maaltijden"); veeg(); wacht("Recept, 520 kcal")
        tikRij("Kip wrap"); wachtMetBewaren(); tik("Toevoegen aan dag"); wacht("Bezig…"); geenStap("Lunch", "Bezig…"); verder(); tot("bewaard") { rijen.size == 4 }; tot("dicht") { !staat("Bezig…") && !staat("Zoek een product") }
    }

    private fun etiket(vararg velden: Pair<String, String>) = velden.forEach { (n, w) -> veld(n).performTextReplacement(w) }

    @Test fun `Eigen maaltijd blijft staan tot ze bewaard is, en terug van de portie maakt geen tweede kopie`() {
        toonVoeding(voeding()); plus("diner"); zoekveld().performTextInput("lasagne"); tik("Zelf een maaltijd invoeren"); etiket("Naam" to "Lasagne van thuis", "Kcal" to "520"); systeemTerug(); wacht("Niets gevonden."); tik("Zelf een maaltijd invoeren"); veld("Kcal").assert(hasText("520"))
        tikNaam("Sluiten"); plus("lunch"); tik("Mijn maaltijden"); tik("Zelf een maaltijd invoeren"); veld("Naam").assert(hasText("Lasagne van thuis")); etiket("Portie (g)" to "350", "Eiwit (g)" to "32,5", "Koolhydraten (g)" to "45", "Vet (g)" to "18")
        wachtMetBewaren(); tik("Bewaren en loggen"); wacht("Bewaren…"); for ((hoe, terug) in wegenTerug("Mijn maaltijden", 0.95f)) { terug(); assertTrue(hoe, staat("Bewaren…")) }; verder(); wacht("Bij je lunch, 520 kcal")
        // Terug staat er weer gewoon "Bewaren en loggen". Wijzigde er niets, dan komt er geen tweede in Mijn maaltijden.
        for ((hoe, terug) in wegenTerug("Eigen maaltijd")) { terug(); wacht("Bewaren en loggen"); assertFalse(hoe, staat("Bewaren…")); tik("Bewaren en loggen"); wacht("Bij je lunch, 520 kcal") }; assertEquals(1, geschreven("personal_meals save").size)
        tikNaam("Terug naar Eigen maaltijd"); etiket("Kcal" to "600"); tik("Bewaren en loggen"); wacht("Bij je lunch, 600 kcal"); assertEquals(2, geschreven("personal_meals save").size)
        // Bewaard is klaar: de volgende keer begint ze leeg.
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; plus("lunch"); tik("Mijn maaltijden"); tik("Zelf een maaltijd invoeren"); wacht("Bv. mama's lasagne")
    }

    @Test fun `sluit je Eigen maaltijd terwijl ze bewaart, dan hoor je of het lukte en is er niets kwijt`() {
        toonVoeding(voeding()); plus("lunch"); tik("Mijn maaltijden"); tik("Zelf een maaltijd invoeren"); etiket("Naam" to "Soep", "Portie (g)" to "300", "Kcal" to "120", "Eiwit (g)" to "4", "Koolhydraten (g)" to "15", "Vet (g)" to "3")
        zonder = true; wachtMetBewaren(); tik("Alleen bewaren in Mijn maaltijden"); tikNaam("Sluiten"); wachtWeg("Portie (g)"); verder(); wacht("Dit kan alleen met internet."); zonder = false
        plus("lunch"); tik("Mijn maaltijden"); tik("Zelf een maaltijd invoeren"); veld("Naam").assert(hasText("Soep")); wachtMetBewaren(); tik("Alleen bewaren in Mijn maaltijden"); wacht("Bewaren…"); tikNaam("Sluiten"); plus("diner"); verder(); wacht("Soep staat nu in Mijn maaltijden."); assertTrue(staat("Zoek een product")); assertTrue(gelogd.isEmpty())
    }

    @Test fun `terwijl een wijziging bewaart werkt enkel het kruisje, en een storing staat daarna in de balk`() {
        toonVoeding(voeding()); tik("Ontbijt", deel = true); tik("Banaan"); wacht("Bij je ontbijt, 105 kcal"); veeg(y = 0.75f); wachtWeg("Bij je ontbijt")
        tik("Banaan"); wacht("Bij je ontbijt, 105 kcal"); tikNaam("Meer"); wacht("1½ stuk"); wachtMetBewaren(); tik("Bewaren"); wacht("Bezig…"); veeg(y = 0.75f); systeemTerug(); assertTrue(staat("Bezig…"))
        weigerNa = 0; tikNaam("Sluiten"); wachtWeg("Bij je ontbijt"); verder(); wacht("Even wachten."); ring("Kcal: 851 van 2.300 gegeten")
    }

    // --- wijzigen en verwijderen

    @Test fun `een tik op wat er al staat wijzigt de hoeveelheid, en de rest blijft staan`() {
        toonVoeding(voeding()); tik("Ontbijt", deel = true); tik("Banaan"); wacht("Bij je ontbijt, 105 kcal"); wacht("Verwijderen"); bekijk("37-wijzigen"); tikNaam("Meer"); wacht("1½ stuk"); assertTrue(staat("180 g")); tik("Bewaren")
        tot("bewaard") { gelogd.size == 1 }; val r = gelogd[0]; assertEquals("1", r["id"].id); assertEquals(listOf("Havermout", "Magere kwark", "Banaan"), namen(r)); r["data"]["items"].lijst[2].let { assertEquals(180.0, it["grams"].getal!!, 0.0); assertEquals(158.0, it["kcal"].getal!!, 0.0); assertEquals(true, it["edited"].waar) }
        ring("Kcal: 904 van 2.300 gegeten"); wachtWeg("Bij je ontbijt")
        // Zonder verbinding zegt het blad dat, en er verdwijnt niets.
        tik("Banaan"); wacht("Bij je ontbijt, 158 kcal"); tik("Liever in gram"); wacht("Liever in stuks"); bekijk("37c-wijzigen-gram"); getekend("37c-wijzigen-gram", hasContentDescription("Gewicht in gram")); tik("Liever in stuks"); wacht("1½ stuk"); zonder = true; tikNaam("Meer"); tik("Bewaren"); wacht("Geen verbinding. Wijzigen kan zodra je weer verbinding hebt."); bekijk("37b-wijzigen-fout")
    }

    @Test fun `verwijderen gaat meteen, en Zet terug brengt het op zijn oude plaats terug`() {
        toonVoeding(voeding()); tik("Ontbijt", deel = true); tikNaam("Verwijder Magere kwark"); wacht("Magere kwark verwijderd"); ring("Kcal: 695 van 2.300 gegeten"); tot("bewaard") { gelogd.size == 1 }; assertEquals(listOf("Havermout", "Banaan"), namen(rijen.first { it["id"].id == "1" })); bekijk("38-verwijderd")
        tik("Zet terug"); tot("terug") { gelogd.size == 2 }; assertEquals(listOf("Havermout", "Magere kwark", "Banaan"), namen(rijen.first { it["id"].id == "1" })); ring("Kcal: 851 van 2.300 gegeten")
        // Was het het laatste product van de registratie, dan komt het als een nieuwe terug.
        tikNaam("Verwijder Havermout"); tot("weg") { gelogd.size == 3 }; tikNaam("Verwijder Magere kwark"); tot("weg") { gelogd.size == 4 }; tikNaam("Verwijder Banaan"); wacht("Banaan verwijderd"); tot("rij weg") { rijen.none { it["id"].id == "1" } }; assertEquals("1", verwijderd.last())
        tik("Zet terug"); tot("nieuwe rij") { rijen.any { it["data"]["maaltijd"].tekst == "ontbijt" } }; assertEquals(listOf("Banaan"), namen(rijen.last())); assertNull(gelogd.last()["id"]); wacht("Teruggezet")
    }
}
