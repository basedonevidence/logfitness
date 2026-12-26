package com.mdkpersonalcoaching.loggen

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.Assert.assertNull
import kotlinx.serialization.json.JsonPrimitive

/** Alleen met MDK_PROEF_EMAIL en MDK_PROEF_WACHTWOORD: tegen de server en de databank op deze Mac, met testgegevens. */
class EchteServerTest {
    private val email = System.getenv("MDK_PROEF_EMAIL").orEmpty()
    private val wachtwoord = System.getenv("MDK_PROEF_WACHTWOORD").orEmpty()

    @Test fun `aanmelden, vernieuwen en het beginscherm lezen`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val http = Http("http://127.0.0.1:4173")
        assertTrue(http.isLokaal)
        val s = Sessie(http, OpslagInGeheugen(), GeheugenInGeheugen())
        s.meldAan(email, wachtwoord)
        assertEquals("Sam", s.voornaam.value)
        s.vernieuw(s.tokens!!.access)
        val doelen = Doelen.lees(Api(s).get("log/doelen", mapOf("vandaag" to Opmaak.vandaag())))
        println("hoofddoel ${doelen.hoofddoel?.let { BeginTekst.wat(it) + " " + BeginTekst.teGaan(it) }}; klein ${doelen.klein.map { BeginTekst.label(it) + " " + BeginTekst.stand(it) + " " + BeginTekst.achter(it) }}")
        assertNotNull(doelen.hoofddoel); assertEquals(3, doelen.klein.size)
        val voeding = Api(s).get("log/voeding-dag", mapOf("datum" to Opmaak.vandaag()))
        assertTrue(voeding["stand"]["kcal"]["gegeten"].getal!! > 0); assertTrue(voeding["rijen"].lijst.isNotEmpty())
        val wie = "eq.${s.tokens!!.userId}"
        val logs = Rest(s).lees("workout_logs", mapOf("select" to "id,log_date,data", "user_id" to wie, "order" to "log_date.desc,id.desc", "limit" to "30"))
        val programmas = Rest(s).lees("programs", mapOf("select" to "id,data,created_at", "user_id" to wie, "order" to "created_at.desc,id.desc", "limit" to "200"))
        println("volgende ${volgendeWorkout(programmas, logs)}")
        assertNotNull(volgendeWorkout(programmas, logs))
        // Een training bewaren zoals het scherm het doet: twee keer versturen geeft één rij, en daarna een wijziging erin.
        val slots = TrainingRegels.slots(Programma.lijst(programmas)[0].workouts[0], Oefenboek(), Concept())
        val c = Concept(sets = mapOf("0" to listOf(SetInvoer("5", "107,5", "8,5"), SetInvoer("5", "107,5"))))
        fun rij(sets: List<JsonElement>, id: Long?) = buildJsonObject {
            put("user_id", s.tokens!!.userId); put("log_date", Opmaak.vandaag()); if (id == null) put("request_id", c.aanvraag) else put("id", id)
            putJsonObject("data") { put("datum", Opmaak.vandaag()); put("program_id", "schermen-kracht"); put("workout_id", "w-a"); put("workout_name", "Full Body A"); put("sets", JsonArray(sets)) }
        }
        val sets = TrainingRegels.bouw(slots, c)
        val een = Api(s).bewaar("workout_logs", rij(sets, null)); val twee = Api(s).bewaar("workout_logs", rij(sets, null))
        assertEquals(een["id"].id, twee["id"].id); assertEquals(TrainingRegels.vinger(sets), TrainingRegels.vinger(een["data"]["sets"].lijst))
        val meer = TrainingRegels.bouw(slots, c.copy(sets = mapOf("0" to c.sets["0"]!! + SetInvoer("3", "110"))))
        val drie = Api(s).bewaar("workout_logs", rij(meer, een["id"].id!!.toLong()))
        assertEquals(een["id"].id, drie["id"].id); assertEquals(3, drie["data"]["sets"].lijst.size)
        val cijfers = Api(s).get("log/training", mapOf("id" to een["id"].id!!))
        println("klaar volume ${cijfers["volume"].getal} oefeningen ${cijfers["oefeningen"]} records ${cijfers["records"].lijst.map { r -> r["naam"].tekst + " " + r["regels"].lijst.map(TrainingTekst::record) }}")
        assertEquals(1405.0, cijfers["volume"].getal!!, 0.0)
        s.meldAf(); assertEquals(Stand.UIT, s.stand.value)
    }

    /** Zonder verbinding bewaren, dan versturen; een verloren antwoord met een wijziging geeft geen tweede rij. */
    @Test fun `de wachtrij tegen de echte server`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val map = testMap("echt")
        val opslag = OpslagInGeheugen()
        val s = Sessie(Http("http://127.0.0.1:4173"), opslag, GeheugenInGeheugen())
        s.meldAan(email, wachtwoord)
        val wie = s.tokens!!.userId
        // Dezelfde aanmelding, maar een server die de verbinding verbreekt: zo ziet de app "geen verbinding".
        val dicht = Nep().apply { bij("/api") { mockwebserver3.MockResponse.Builder().onResponseStart(mockwebserver3.SocketEffect.CloseSocket()).build() } }
        val weg = Sessie(Http(dicht.basis()), OpslagInGeheugen(opslag.tekst), GeheugenInGeheugen()).also { it.start() }
        val aanvraag = java.util.UUID.randomUUID().toString()
        val dag = Opmaak.vandaag()
        val schema = Programma.lijst(Rest(s).lees("programs", mapOf("select" to "data", "user_id" to "eq.$wie", "limit" to "1")))[0].workouts[0]
        fun training(kg: Double, n: Int) = buildJsonObject {
            put("user_id", wie); put("log_date", dag); put("request_id", aanvraag)
            putJsonObject("data") { put("datum", dag); put("program_id", "schermen-kracht"); put("workout_id", "w-wachtrij"); put("workout_name", "Wachtrij-proef"); put("sets", JsonArray(TrainingRegels.bouw(TrainingRegels.slots(schema, Oefenboek(), Concept()), Concept(sets = mapOf("0" to List(n) { SetInvoer("5", Getal.veld(kg)) }))))) }
        }
        val offline = Wachtrij(weg, map)
        assertTrue(offline.bewaar("workout_logs", training(100.0, 1)) is Uitkomst.Wacht)
        val meting = buildJsonObject { put("user_id", wie); put("log_date", dag); putJsonObject("data") { put("weight", 79.4) } }
        assertTrue(offline.bewaar("body_metrics", meting) is Uitkomst.Wacht)
        // Met verbinding: de wachtrij van het toestel gaat mee, en daarna nog eens dezelfde training met een set meer.
        val w = Wachtrij(s, map)
        w.koppel(); assertEquals(2, w.items.value.size)
        assertEquals(2, w.verstuur().verstuurd)
        assertEquals(1, Rest(s).lees("workout_logs", mapOf("select" to "id", "user_id" to "eq.$wie", "request_id" to "eq.$aanvraag")).size)
        // Een toestel dat het antwoord nooit kreeg (geen bewijs) en intussen een set bijzette: dezelfde aanvraag geeft de
        // eerst bewaarde rij terug, en de wachtrij zet er meteen de nieuwe versie in.
        val zonderBewijs = Wachtrij(s, testMap("echt"))
        val uit = zonderBewijs.bewaar("workout_logs", training(102.5, 2)) as Uitkomst.Bewaard
        assertEquals(2, uit.rij["data"]["sets"].lijst.size)
        val rijen = Rest(s).lees("workout_logs", mapOf("select" to "id,data,request_id", "user_id" to "eq.$wie", "request_id" to "eq.$aanvraag"))
        assertEquals(1, rijen.size); assertEquals(2, rijen[0]["data"]["sets"].lijst.size); assertEquals(102.5, rijen[0]["data"]["sets"].lijst[1]["weight_kg"].getal!!, 0.0)
        val metingen = Rest(s).lees("body_metrics", mapOf("select" to "data", "user_id" to "eq.$wie", "log_date" to "eq.$dag"))
        assertEquals(79.4, metingen.single()["data"]["weight"].getal!!, 0.0)
        println("wachtrij: 1 rij voor ${aanvraag.take(8)}, ${rijen[0]["data"]["sets"].lijst.size} sets; meting ${metingen.single()["data"]["weight"]}")
        s.meldAf(); dicht.close()
    }

    /** Voeding: de lijst van de server, een item bewaren, aanpassen, verwijderen, en Mijn maaltijden. */
    @Test fun `voeding tegen de echte server`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val http = Http("http://127.0.0.1:4173")
        val s = Sessie(http, OpslagInGeheugen(), GeheugenInGeheugen())
        s.meldAan(email, wachtwoord)
        val wie = s.tokens!!.userId
        val map = testMap("voeding")
        val lijst = leesJson(Statisch(http, map.resolve("statisch")).haal("data/voedingsmiddelen.json")!!.readText())["items"].lijst.mapIndexedNotNull { i, j -> Voedingsmiddel.lees(j, "mdk-$i") }
        assertTrue(lijst.size > 1000)
        val kip = VoedingZoek.zoek(lijst, "kipfilet").first()
        val dag = Opmaak.vandaag()
        val voor = VoedingDag.lees(Api(s).get("log/voeding-dag", mapOf("datum" to dag)))!!
        val w = Wachtrij(s, map.resolve("wachtrij"))
        val aanvraag = java.util.UUID.randomUUID().toString()
        val rij = buildJsonObject { put("user_id", wie); put("log_date", dag); put("request_id", aanvraag); putJsonObject("data") { put("datum", dag); put("maaltijd", "lunch"); put("items", JsonArray(listOf(kip.item(150)))); put("photoUrl", kotlinx.serialization.json.JsonNull); put("remember", false) } }
        val bewaard = (w.bewaar("nutrition_logs", rij) as Uitkomst.Bewaard).rij
        val na = VoedingDag.lees(Api(s).get("log/voeding-dag", mapOf("datum" to dag)))!!
        val kcal = VoedingReken.portie(kip.per100, 150).kcal
        assertEquals(voor.stand.kcal.gegeten + kcal, na.stand.kcal.gegeten, 0.0)
        // Wat de app zelf rekent met een wachtende rij, is wat de server rekent na het versturen.
        val zelf = voor.met(wachtendeVoeding(listOf(WachtItem("nutrition_logs|$aanvraag", "nutrition_logs", rij, 0, "v")), dag, voor.rijen))
        assertEquals(na.stand, zelf.stand)
        // Een andere portie in dezelfde rij, dan weg.
        val anders = JsonObject((rij["data"] as JsonObject) + ("items" to JsonArray(listOf(kip.item(200)))))
        w.bewaar("nutrition_logs", buildJsonObject { put("id", bewaard["id"]!!); put("user_id", wie); put("log_date", dag); put("data", anders) })
        assertEquals(voor.stand.kcal.gegeten + VoedingReken.portie(kip.per100, 200).kcal, VoedingDag.lees(Api(s).get("log/voeding-dag", mapOf("datum" to dag)))!!.stand.kcal.gegeten, 0.0)
        Api(s).post("log/delete", buildJsonObject { put("table", "nutrition_logs"); put("id", bewaard["id"]!!); put("user_id", wie) })
        assertEquals(voor.stand.kcal.gegeten, VoedingDag.lees(Api(s).get("log/voeding-dag", mapOf("datum" to dag)))!!.stand.kcal.gegeten, 0.0)
        // Mijn maaltijden: bewaren via de rpc, lezen, verwijderen.
        val data = BewaardeMaaltijd.normaal("Proef Android", listOf(kip.item(150)))
        Rest(s).roep("save_personal_meal", buildJsonObject { put("p_data", data) })
        val m = Rest(s).lees("personal_meals", mapOf("select" to "id,data", "user_id" to "eq.$wie")).mapNotNull(BewaardeMaaltijd::lees).first { it.naam == "Proef Android" }
        assertEquals(kcal, m.totalen(1.0).kcal, 0.0)
        assertEquals(1, Rest(s).verwijder("personal_meals", mapOf("id" to "eq.${m.id}", "user_id" to "eq.$wie")))
        println("voeding: ${lijst.size} voedingsmiddelen, ${kip.naam} 150 g = $kcal kcal, dag ${voor.stand.kcal.gegeten} -> ${na.stand.kcal.gegeten}")
        s.meldAf()
    }

    /**
     * De kaart van het dagboek (sinds 1.1): enkel het veld dat je aanraakt gaat naar de server, de rest van de dag blijft staan.
     * De weekreflectie en het volledige formulier van 1.0 bestaan niet meer; een rij van 1.0 vertrekt nog via log/save.
     */
    @Test fun `het dagboek tegen de echte server`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val s = Sessie(Http("http://127.0.0.1:4173"), OpslagInGeheugen(), GeheugenInGeheugen())
        s.meldAan(email, wachtwoord)
        val wie = s.tokens!!.userId; val v = Opmaak.vandaag(); val dag = Datum.plus(v, -40)
        Api(s).bewaar("daily_logs", buildJsonObject { put("user_id", wie); put("log_date", dag); put("data", leesJson("""{"type":"daglog","datum":"$dag","gewicht":"80.4","ontbijt":"2 eieren","energie":"7"}""")!!) })
        suspend fun bewaar(vararg velden: Pair<String, String?>) = Api(s).post("log/dagboek", buildJsonObject { put("log_date", dag); put("velden", JsonObject(velden.associate { it.first to (it.second?.let(::JsonPrimitive) ?: kotlinx.serialization.json.JsonNull) })) })
        suspend fun kaart() = DagKaart.lees(Api(s).get("log/dagboek-kaart", mapOf("datum" to dag, "vandaag" to v)))!!
        // Elk veld van de kaart bestaat op de server, met de grenzen van de app.
        val alles = (DagVragen.VAST + DagVragen.EXTRA + DagVragen.COACH).flatMap { it.velden }.associate { it.veld to when (it.soort) { VeldSoort.SLAAP -> "7u10"; VeldSoort.SCHAAL -> "7"; VeldSoort.KEUZE -> it.keuzes.last(); VeldSoort.GETAL, VeldSoort.GEHEEL -> Getal.kaal(it.max); VeldSoort.TEKST -> "Proef" } } + ("energie" to "8")
        bewaar(*alles.toList().toTypedArray()); var k = kaart()
        assertEquals("", alles.filter { (veld, waarde) -> k.dag[veld] != waarde }.keys.joinToString()); assertEquals("2 eieren", k.dag["ontbijt"]); assertEquals("Goed", k.gevoel!!.naam)
        bewaar("gewicht" to "79.9", "notities" to null); k = kaart(); assertEquals("79.9", k.dag["gewicht"]); assertNull(k.dag["notities"]); assertEquals("8", k.dag["energie"])
        try { bewaar("gewicht" to "813"); throw AssertionError("813 kg mag niet") } catch (f: AppFout) { assertEquals(400, f.status); assertEquals("Typ je gewicht in kg, bijvoorbeeld 81,3.", f.tekst) }
        println("dagboek-kaart: vragen ${k.vragen.map { it.id }}, week ${k.week.count { it.ingevuld }} van 7, geslacht ${k.geslacht}")
        bewaar(*alles.keys.map { it to null }.toTypedArray())
        s.meldAf()
    }

    /** Elke vraag van Progressie bestaat echt: het model laadt zonder fout, en elk extra deel geeft iets terug. */
    @Test fun `Progressie tegen de echte server`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val http = Http("http://127.0.0.1:4173"); val geheugen = GeheugenInGeheugen(); val map = testMap("echt")
        val s = Sessie(http, OpslagInGeheugen(), geheugen); s.meldAan(email, wachtwoord)
        kotlinx.coroutines.Dispatchers.setMain(kotlinx.coroutines.Dispatchers.Unconfined)
        try {
            val model = ProgressieModel(Kern(s, geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie"))))
            // Elke bron van elke pagina, een na een: ze bestaat echt en geeft iets terug, van de server zelf.
            val bronnen = mapOf("kaarten" to model.overzicht, "gewicht" to model.gewicht, "kracht" to model.kracht, "trainingen" to model.trainingen, "maten" to model.maten, "voeding" to model.voeding, "doelrij" to model.doelRij, "doelen" to model.doelen, "coach" to model.coach, "oefenlijst" to model.catalogus)
            kotlinx.coroutines.withTimeout(60_000) { for ((naam, bron) in bronnen) { bron.wacht(); assertNull(naam, bron.fout); assertNotNull(naam, bron.waarde); assertNull(naam, bron.standVan) } }
            // De tekening van de spieren zelf heeft Android nodig (ProgressieTest tekent ze); hier enkel of de bestanden er staan.
            for (w in listOf("man", "vrouw")) assertTrue(w, Statisch(http, map.resolve("figuur")).haal("data/spierkaart/$w.json")!!.length() > 10_000)
            val kaarten = model.overzicht.waarde!!; println("progressie: nieuw ${kaarten.nieuw}, ${kaarten.zin}, " + listOf(kaarten.gewicht, kaarten.kracht, kaarten.training, kaarten.voeding).map { it?.let { k -> "${k.getal} (${k.zin}), ${k.punten.size} punten" } })
            println("gewicht ${model.gewicht.waarde!!.punten.size} punten, kracht ${model.kracht.waarde!!.alle.size} oefeningen, ${model.trainingen.waarde!!.rijen.size} trainingen, ${model.voeding.waarde!!.size} rijen voeding")
            assertTrue(model.trainingen.waarde!!.rijen.isNotEmpty())
            assertNotNull(Rest(s).gebruiker()["id"]); Rest(s).zetVoorkeur("lichaam", "vrouw"); assertEquals("vrouw", Rest(s).gebruiker()["user_metadata"]["lichaam"].tekst)
            Rest(s).lees("klant_kenmerken", mapOf("select" to "geslacht", "user_id" to "eq.${s.tokens!!.userId}", "limit" to "1")); Unit
        } finally { kotlinx.coroutines.Dispatchers.resetMain() }
    }

    /** Een gesprek, een toestemming en een meting zoals de schermen ze bewaren: elke vraag bestaat echt. */
    @Test fun `het MDK'tje en de metingen tegen de echte server`() = runBlocking {
        assumeTrue(email.endsWith("@mdk.example.test"))
        val s = Sessie(Http("http://127.0.0.1:4173"), OpslagInGeheugen(), GeheugenInGeheugen()); s.meldAan(email, wachtwoord)
        val wie = s.tokens!!.userId; val rest = Rest(s)
        println("status " + Api(s).get("vraag/status"))
        val voor = Toestemming.lees(s); Toestemming.bewaar(s, "mdktje_bewaren", voor["mdktje_bewaren"] != true)
        assertEquals(voor + ("mdktje_bewaren" to (voor["mdktje_bewaren"] != true)), Toestemming.lees(s))
        val bericht = Bericht("assistant", "Klaar", acties = ChatRegels.acties(JsonArray(listOf(leesJson("""{"soort":"training","stand":"kies"}""")!!))))
        fun rij(titel: String) = buildJsonObject { put("titel", titel); put("berichten", JsonArray(listOf(Bericht("user", "Test").alsJson(), bericht.alsJson()))) }
        val id = rest.voegToe("mdktje_gesprekken", rij("Test"))["id"].id!!
        rest.pasAan("mdktje_gesprekken", mapOf("id" to "eq.$id"), rij("Test 2"))
        val terug = rest.lees("mdktje_gesprekken", mapOf("select" to "id,titel,berichten,updated_at", "id" to "eq.$id", "limit" to "1")).single()
        assertEquals("Test 2", terug["titel"].tekst); assertEquals(1, terug["berichten"].lijst.mapNotNull(Bericht::lees)[1].acties.size); assertTrue(ChatRegels.datum(terug["updated_at"].tekst!!).startsWith("vandaag"))
        assertEquals(1, rest.verwijder("mdktje_gesprekken", mapOf("id" to "eq.$id")))
        val dag = Datum.plus(Opmaak.vandaag(), -60)
        val meting = Api(s).bewaar("body_metrics", buildJsonObject { put("user_id", wie); put("log_date", dag); put("data", (MetingRegels.met(null, mapOf("weight" to "80,4", "waist_cm" to "88", "fat_pct" to "18,2", "bmr" to "1800"), dag) as MetingRegels.Uit.Rij).data) })
        assertEquals(80.4, meting["data"]["weight"].getal!!, 0.0); assertEquals(88.0, meting["data"]["waist_cm"].getal!!, 0.0)
        s.meldAf()
    }
}
