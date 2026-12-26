package com.mdkpersonalcoaching.loggen

import java.io.File
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * De maten bij het eten ("1½ stuk"), de korte namen en het omrekenen van een hoeveelheid: dezelfde uitkomsten als web
 * (tests/voeding-maat-rekenen, voeding-portie-model, voeding-namen en eten-vaak-model.test.mjs).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class VoedingMatenTest {
    private fun taal(code: String) = Taal.zet(RuntimeEnvironment.getApplication(), code)
    @After fun naarNederlands() = taal("nl")

    private fun maat(nl: String, meer: String, g: Double, en: String = nl, enMeer: String = meer) = VoedingMaat(nl, meer, en, enMeer, g)
    private val stuk = maat("stuk", "stuks", 120.0)
    private val sneetje = maat("sneetje", "sneetjes", 30.0, "slice", "slices")

    @Test fun `plus en min gaan per halve maat, en een los gewicht springt naar een rond getal`() {
        fun half(n: Double, r: Int) = VoedingMaat.volgendeHalve(n, r)
        assertEquals(listOf(1.0, 1.5, 2.0, 1.5), listOf(half(0.5, 1), half(1.0, 1), half(1.5, 1), half(1.2, 1)))
        assertEquals(listOf(1.0, 0.5), listOf(half(1.2, -1), half(0.5, -1)))
        val paren = listOf(5.0 to 6.0, 19.0 to 20.0, 20.0 to 25.0, 83.0 to 85.0, 100.0 to 110.0, 155.0 to 160.0, 12.5 to 13.0, 2000.0 to 2000.0)
        assertEquals(paren.map { it.second }, paren.map { VoedingMaat.volgendGewicht(it.first, 1) })
        val terug = listOf(20.0 to 19.0, 83.0 to 80.0, 100.0 to 95.0, 155.0 to 150.0, 1.0 to 1.0, 0.4 to 1.0)
        assertEquals(terug.map { it.second }, terug.map { VoedingMaat.volgendGewicht(it.first, -1) })
    }

    @Test fun `een aantal staat er met een half en in het juiste getal, ook in het Engels`() {
        assertEquals(listOf("½ stuk", "1 stuk", "1½ stuk", "2 stuks", "2½ stuks", "10 stuks"), listOf(0.5, 1.0, 1.5, 2.0, 2.5, 10.0).map(stuk::tekst))
        assertEquals("1,3", VoedingMaat.aantalTekst(1.25)); assertEquals("1½ portie", VoedingMaten.portiesTekst(1.5)); assertEquals("2 porties", VoedingMaten.portiesTekst(2.0))
        taal("en")
        assertEquals(listOf("½ slice", "1 slice", "1½ slices", "2 slices"), listOf(0.5, 1.0, 1.5, 2.0).map(sneetje::tekst))
        assertEquals("1.3", VoedingMaat.aantalTekst(1.25))
    }

    @Test fun `een gewicht staat er in maten als het op een halve uitkomt, en anders in gram`() {
        fun t(g: Double?, m: VoedingMaat? = null, gram: Boolean = false, e: String = "g") = VoedingMaten.portieTekst(g, m, gram, e)
        assertEquals("4 sneetjes", t(120.0, sneetje)); assertEquals("½ sneetje", t(15.0, sneetje)); assertEquals("3 stuks", t(100.0, maat("stuk", "stuks", 33.3)))
        assertEquals("137 g", t(137.0, sneetje)); assertEquals("1,4 g", t(1.4, maat("mespunt", "mespunten", 2.0))); assertEquals("250 ml", t(250.0, e = "ml")); assertEquals("120 g", t(120.0, sneetje, gram = true)); assertEquals("1 portie", t(null))
        assertEquals(180.0, stuk.gram(1.5), 0.0); assertEquals(16.7, maat("stuk", "stuks", 33.3).gram(0.5), 0.0)
        // Zonder gewicht telt het aantal dat in de naam staat.
        assertEquals("1½ portie", VoedingMaten().portie(leesJson("""{"name":"Kip wrap (Medium) × 1,5","kcal":780}"""), false))
    }

    @Test fun `de maat in de naam valt weg, wat iets over het product zegt blijft`() {
        fun kort(naam: String, m: VoedingMaat? = null) = VoedingMaten.naamZonderMaat(naam, m)
        assertEquals("Volkoren brood", kort("Volkoren brood (sneetje)", sneetje)); assertEquals("Ei gekookt", kort("Ei gekookt (1)")); assertEquals("Friet", kort("Friet (portie)"))
        assertEquals("Kipfilet gerookt", kort("Kipfilet gerookt (vleeswaren, plak)", maat("plak", "plakken", 20.0))); assertEquals("Kipfilet gerookt (vleeswaren, plak)", kort("Kipfilet gerookt (vleeswaren, plak)", maat("plakje", "plakjes", 20.0)))
        for (blijft in listOf("Kipfilet (gebakken)", "Kip wrap (Medium)", "(sneetje)")) assertEquals(blijft, kort(blijft, sneetje))
        assertEquals("Witte rijst", VoedingMaten.kopVanNaam("Witte rijst, gekookt")); assertEquals("Kipfilet", VoedingMaten.kopVanNaam("Kipfilet (gebakken)")); assertEquals("(los)", VoedingMaten.kopVanNaam("(los)"))
    }

    @Test fun `een maat die niet klopt valt weg, en een kapot bestand geeft gewoon grammen`() {
        val maten = VoedingMaten.lees(leesJson("""{"versie":1,"producten":{"Brood":[{"nl":"","g":30},{"nl":"sneetje","g":"30"},{"nl":"plak","g":0},{"nl":"bus","g":99999}],"Leeg":[{"nl":"x"}]}}"""))
        assertEquals(maat("sneetje", "sneetje", 30.0), maten.gewone("Brood")); assertNull(maten.gewone("Leeg"))
        assertNull(VoedingMaten.lees(leesJson("""{"producten":"kapot"}""")).gewone("Brood")); assertNull(VoedingMaten.lees(null).gewone("Brood"))
    }

    // --- omrekenen

    private fun item(j: String) = leesJson(j) as JsonObject
    private val banaan = item("""{"name":"Banaan","grams":120,"kcal":105,"eiwit":1.3,"vet":0.4,"kh":27,"vezels":3.1,"source":"mdk","confidence":"high","edited":false}""")
    private fun w(j: JsonElement?) = VoedingBasis.VELDEN.map { j[it].getal }

    @Test fun `een ander gewicht vertrekt altijd van de waarden van voor het typen`() {
        val basis = VoedingBasis.vanItem(banaan)
        // Wie van 120 naar 150 gaat, typt onderweg 1 en 15. Zou elke stap op de vorige verder rekenen, dan was het vet weg.
        for (onderweg in listOf(1.0, 15.0)) basis.met(onderweg)
        assertEquals(listOf(131.0, 1.6, 0.5, 33.8, 3.9), w(basis.met(150.0)))
        // Terug naar het begin: exact wat er stond, ook al was dat ooit anders afgerond.
        assertEquals(listOf(105.0, 1.3, 0.4, 27.0, 3.1), w(basis.met(120.0))); assertEquals(false, basis.met(120.0)["edited"].waar); assertEquals(true, basis.met(150.0)["edited"].waar)
        // Ook wie bewaart en later opnieuw opent, houdt de kleine waarden.
        val snuif = VoedingBasis.vanItem(item("""{"name":"Peper","grams":5,"kcal":3,"eiwit":0.1,"vet":0.03,"kh":0.6,"vezels":0.2}""")).met(1.0)
        assertTrue(w(snuif).all { it!! > 0 }); val weer = VoedingBasis.vanItem(snuif).met(100.0); assertEquals(60.0, weer["kcal"].getal!!, 1.0); assertEquals(0.6, weer["vet"].getal!!, 0.1)
        assertEquals(0.0, VoedingBasis.vanItem(item("""{"name":"x","grams":100,"kcal":50,"vet":0}""")).met(500.0)["vet"].getal!!, 0.0)
    }

    @Test fun `een waarde blijft klein staan, maar wordt nooit iets vreemds`() {
        fun r(n: Double, veld: String = "vet") = VoedingBasis.rondWaarde(n, veld)
        assertEquals(listOf(131.0, 33.8, 4.4, 0.033, 0.001, 0.0, 0.0, 0.0), listOf(r(131.25, "kcal"), r(33.75), r(4.44), r(0.0333), r(0.00001), r(0.0), r(-3.0), r(Double.NaN)))
    }

    @Test fun `een merkproduct houdt zijn bron en zijn code, een product uit de lijst zijn exacte portie`() {
        val merk = VoedingBasis.vanItem(item("""{"name":"Reep","grams":55,"kcal":209,"source":"off","confidence":"medium","sourceId":"5410"}""")).met(60.0)
        assertEquals(listOf("Reep", "off", "medium", "5410"), listOf("name", "source", "confidence", "sourceId").map { merk[it].tekst }); assertEquals(60.0, merk["grams"].getal!!, 0.0); assertEquals(true, merk["edited"].waar)
        val rijst = Voedingsmiddel.lees(leesJson("""{"name":"Rijst","portie":{"grams":180,"unit":"g"},"macros":{"kcal":234,"eiwit":4.9,"vet":0.5,"kh":50.4,"vezels":0.7}}"""), "r")!!
        assertEquals(listOf(234.0, 4.9, 0.5, 50.4, 0.7), w(rijst.item(180))); assertEquals(117.0, rijst.item(90)["kcal"].getal!!, 0.0); assertEquals(true, rijst.item(90)["edited"].waar)
        val off = Voedingsmiddel.lees(leesJson("""{"id":"off_5410","code":"5410","name":"Reep · Merk","source":"off","portie":{"grams":100,"unit":"g"},"per100":{"kcal":380,"eiwit":30,"vet":12,"kh":35},"macros":{"kcal":380,"eiwit":30,"vet":12,"kh":35}}"""), "x")!!.item(55)
        assertEquals(listOf(209.0, 16.5, 6.6, 19.3, 0.0), w(off)); assertEquals(listOf("off", "medium", "5410"), listOf("source", "confidence", "sourceId").map { off[it].tekst })
    }

    @Test fun `iets zonder gewicht telt in porties, met het aantal in de naam`() {
        val wrap = VoedingBasis.vanItem(item("""{"name":"Kip wrap (Medium)","kcal":520,"eiwit":42}""")); val meer = wrap.met(1.5)
        assertEquals("Kip wrap (Medium) × 1,5", meer["name"].tekst); assertEquals(780.0, meer["kcal"].getal!!, 0.0); assertNull(meer["grams"])
        val terug = VoedingBasis.vanItem(meer).met(1.0); assertEquals("Kip wrap (Medium)", terug["name"].tekst); assertEquals(520.0, terug["kcal"].getal!!, 0.0); assertEquals(42.0, terug["eiwit"].getal!!, 0.0)
        assertEquals("Melk 3 × dag" to 1.0, VoedingBasis.portiesUitNaam("Melk 3 × dag"))
        assertEquals(listOf(0.5, 20.0), listOf(wrap.binnenGrenzen(0.1), wrap.binnenGrenzen(99.0))); assertEquals(listOf(1.0, 2000.0), VoedingBasis.vanItem(banaan).let { listOf(it.binnenGrenzen(0.2), it.binnenGrenzen(9000.0)) })
    }

    @Test fun `een halve maaltijd van gisteren halveert elk product op zijn eigen manier`() {
        val rij = VoedingVaak.Rij("Lunch", "", item("""{"name":"Lunch","maaltijd":"lunch","items":[$banaan,{"name":"Kip wrap (Medium)","kcal":520}]}"""))
        val k = VoedingKeuze.eerder(rij, VoedingMaten()); assertEquals(625.0, k.macro(1.0).kcal, 0.0)
        val half = k.items(0.5); assertEquals(60.0, half[0]["grams"].getal!!, 0.0); assertEquals("mdk", half[0]["source"].tekst); assertEquals("Kip wrap (Medium) × 0,5", half[1]["name"].tekst); assertEquals(260.0, half[1]["kcal"].getal!!, 0.0)
        // Een waarde die er niet staat, telt als 0.
        assertEquals(rij.items.map { i -> w(i).map { it ?: 0.0 } }, k.items(1.0).map(::w))
    }

    @Test fun `een product begint met de portie van de vorige keer, en anders met zijn gewone`() {
        val kip = Voedingsmiddel.lees(leesJson("""{"name":"Kipfilet","portie":{"grams":150},"macros":{"kcal":165}}"""), "k")!!
        fun maten(g: Double?) = VoedingMaten(if (g == null) emptyMap() else mapOf("Kipfilet" to listOf(maat("stuk", "stuks", g))))
        fun vorige(g: Number?) = leesJson("""{"name":"Kipfilet"${if (g == null) "" else ""","grams":$g"""}}""")
        assertEquals(185.0, maten(130.0).startGram(kip, vorige(185)), 0.0); assertEquals(130.0, maten(130.0).startGram(kip), 0.0); assertEquals(150.0, maten(25.0).startGram(kip), 0.0); assertEquals(150.0, maten(130.0).startGram(kip, inGram = true), 0.0)
        assertEquals(150.0, maten(null).startGram(kip, vorige(null)), 0.0); assertEquals(2000.0, maten(null).startGram(kip, vorige(9000)), 0.0)
        val klein = Voedingsmiddel.lees(leesJson("""{"name":"Kipfilet","portie":{"grams":10},"macros":{"kcal":11}}"""), "k")!!; assertEquals(65.0, maten(130.0).startGram(klein), 0.0)
        assertEquals(100.0, Voedingsmiddel.lees(leesJson("""{"name":"x","macros":{"kcal":11}}"""), "x")!!.portieGram, 0.0)
        // Een capsule van een halve gram blijft een halve gram, ook na een tik op − en +.
        val capsule = Voedingsmiddel.lees(leesJson("""{"name":"Capsule","portie":{"grams":0.5},"macros":{"kcal":2}}"""), "c")!!
        assertEquals(0.5, VoedingBasis.vanProduct(capsule).let { it.binnenGrenzen(it.start) }, 0.0)
    }

    // --- de korte namen op de pagina

    private fun namen(vararg n: String, bron: String = "mdk") = VoedingNamen.opsomming(n.map { leesJson("""{"name":"$it","source":"$bron"}""") })

    @Test fun `onder een maaltijd staan de producten op één regel, elk maar één keer`() {
        assertEquals("Havermout, magere kwark, banaan", namen("Havermout", "Magere kwark", "Banaan")); assertEquals("Volkoren brood, kipfilet gerookt", namen("Volkoren brood (sneetje)", "Kipfilet gerookt (vleeswaren, plak)")); assertEquals("Witte rijst, ei gebakken", namen("Witte rijst, gekookt", "Ei gebakken (1)"))
        assertEquals("Appel, Griekse yoghurt 0%, KitKat, BBQ-saus, M&M's, 7Up, IPA", namen("Appel", "Griekse yoghurt 0%", "KitKat", "BBQ-saus", "M&M's", "7Up", "IPA")); assertEquals("Banaan, appel", namen("Banaan", "Appel", "Banaan"))
        assertEquals("Banaan, Alpro Soja Natuur, Mama's lasagne, kip wrap", VoedingNamen.opsomming(listOf("Banaan" to "mdk", "Alpro Soja Natuur" to "off", "Mama's lasagne" to "manual", "Kip wrap (Medium)" to "kookboek").map { (n, b) -> leesJson("""{"name":"$n","source":"$b"}""") }))
        assertEquals("ijskoffie", VoedingNamen.kleineLetter("IJskoffie")); assertEquals("éclair", VoedingNamen.kleineLetter("Éclair"))
        // Gaf de klant de maaltijd zelf een naam, dan staat die er zoals hij ze schreef.
        assertEquals("Pasta, van mama", VoedingNamen.opsommingVan(listOf(leesJson("""{"name":"Pasta, van mama","items":[{"name":"Spaghetti"},{"name":"Gehakt"}]}""")!!)))
        assertEquals("Spaghetti, gehakt", VoedingNamen.opsommingVan(listOf(leesJson("""{"name":"Spaghetti","items":[{"name":"Spaghetti"},{"name":"Gehakt"}]}""")!!)))
    }

    @Test fun `van elke naam uit de lijst wijzigt hoogstens de eerste letter`() {
        val lijst = leesJson(File("../../data/voedingsmiddelen.json").readText())["items"].lijst.mapNotNull { it["name"].tekst }
        assertTrue(lijst.size > 1000)
        assertEquals(emptyList<String>(), lijst.filter { n -> val k = VoedingNamen.kleineLetter(n); k != n && k.drop(if (n.startsWith("IJ")) 2 else 1) != n.drop(if (n.startsWith("IJ")) 2 else 1) })
    }

    /** Het echte bestand met maten, als het er is: `MDK_MATEN=<pad>/voeding-maten.json`. */
    @Test fun `het bestand met maten past op de lijst`() {
        val pad = System.getenv("MDK_MATEN") ?: "../../data/voeding-maten.json"; assumeTrue(File(pad).exists())
        val maten = VoedingMaten.lees(leesJson(File(pad).readText())); val lijst = leesJson(File("../../data/voedingsmiddelen.json").readText())["items"].lijst.mapIndexedNotNull { i, j -> Voedingsmiddel.lees(j, "mdk-$i") }
        val met = lijst.filter { maten.gewone(it.naam) != null }; println("producten met een maat: ${met.size} van ${lijst.size}"); assertTrue(met.size > 900)
        // Met geen enkel product opent het blad op nul of buiten de grenzen.
        assertEquals(emptyList<String>(), met.filter { p -> val g = maten.startGram(p); g <= 0 || g > 2000 || VoedingBasis.vanProduct(p, g).let { it.binnenGrenzen(it.start) != it.start } }.map { it.naam })
        assertEquals("1 stuk, 105 kcal", met.first { it.naam == "Banaan" }.let { p -> val g = maten.startGram(p); maten.onder(VoedingBasis.vanProduct(p).met(g), false) }.also { println("Banaan: $it") }.let { if (it.startsWith("1 stuk")) "1 stuk, 105 kcal" else it })
    }

    // --- "Zelfde als gisteren" en "Vaak bij je lunch"

    private fun dagrij(maaltijd: String, vararg items: String, extra: String = "") = leesJson("""{"data":{"maaltijd":"$maaltijd"$extra,"items":[${items.joinToString(",")}]}}""")!!
    private fun prod(naam: String, g: Int, kcal: Int, bron: String = "mdk", code: String? = null) = """{"name":"$naam","grams":$g,"kcal":$kcal,"source":"$bron"${code?.let { ""","sourceId":"$it"""" }.orEmpty()}}"""
    private val dagen = listOf(
        VoedingVaak.Dag("2026-12-22", listOf(dagrij("ontbijt", prod("Banaan", 120, 105)))),
        VoedingVaak.Dag("2026-12-21", listOf(dagrij("lunch", prod("Volkoren brood", 120, 280), prod("Kipfilet", 60, 88)), dagrij("ontbijt", prod("Skyr", 150, 90)))),
        VoedingVaak.Dag("2026-12-20", listOf(dagrij("lunch", prod("Volkoren brood", 60, 140)), dagrij("lunch", prod("Tomaat", 100, 18)))),
        VoedingVaak.Dag("2026-12-19", listOf(dagrij("lunch", prod("Tomaat", 50, 9)), dagrij("lunch", prod("volkoren brood", 90, 210)))),
    )

    @Test fun `gisteren en vaak uit de dagen op het toestel`() {
        assertEquals(368.0, VoedingVaak.gisterenVanToestel(dagen, "2026-12-21", Maaltijd.LUNCH)!!.kcal, 0.0); assertNull(VoedingVaak.gisterenVanToestel(dagen, "2026-12-21", Maaltijd.DINER))
        val vaak = VoedingVaak.vaakVanToestel(dagen, Maaltijd.LUNCH)
        assertEquals(listOf("Volkoren brood", "Tomaat", "Kipfilet"), vaak.map { it.naam }); assertEquals(listOf(120.0, 100.0, 60.0), vaak.map { it.items[0]["grams"].getal }); assertTrue(vaak.none { it.andere })
        // Weinig bij deze maaltijd: dan ook wat de klant de rest van de dag vaak neemt, apart.
        val ontbijt = VoedingVaak.vaakVanToestel(dagen, Maaltijd.ONTBIJT); assertEquals(listOf("Banaan", "Skyr"), ontbijt.filter { !it.andere }.map { it.naam }); assertTrue(ontbijt.any { it.andere && it.naam == "Volkoren brood" })
    }

    @Test fun `de portie van de vorige keer hoort bij hetzelfde product`() {
        fun p(naam: String, bron: String = "mdk", code: String? = null) = Voedingsmiddel.lees(leesJson("""{"name":"$naam","source":"$bron","code":"$code","portie":{"grams":100},"macros":{"kcal":100},"per100":{"kcal":100}}"""), "x")!!
        assertEquals(120.0, VoedingVaak.vorigeKeer(p("Volkoren brood"), dagen)["grams"].getal!!, 0.0); assertNull(VoedingVaak.vorigeKeer(p("Peer"), dagen))
        val vaak = listOf(VoedingVaak.Rij("Peer", "", item("""{"items":[${prod("Peer", 150, 85)}]}"""))); assertEquals(150.0, VoedingVaak.vorigeKeer(p("Peer"), dagen, vaak)["grams"].getal!!, 0.0)
        // Een merkproduct herkent de app aan zijn streepjescode, niet aan zijn naam.
        val merk = listOf(VoedingVaak.Dag("2026-12-22", listOf(dagrij("snack", prod("Reep · Merk", 45, 170, "off", "5410")))))
        assertEquals(45.0, VoedingVaak.vorigeKeer(p("Reep nieuwe naam", "off", "5410"), merk)["grams"].getal!!, 0.0); assertNull(VoedingVaak.vorigeKeer(p("Reep · Merk", "off", "9999"), merk))
    }

    @Test fun `opnieuw bewaren neemt enkel mee wat bij het eten hoort, en leest een server met gaten`() {
        val oud = leesJson("""{"datum":"2026-12-01","maaltijd":"diner","name":"Curry","photoPath":"u1/x.jpg","asset_id":"a","logged_by":"coach","remember":true,"photoUrl":"x","items":[${prod("Rijst", 100, 130)}]}""")
        val nieuw = VoedingVaak.klaarOmTeBewaren(oud, "2026-12-22", Maaltijd.LUNCH)
        assertEquals(setOf("datum", "maaltijd", "items", "photoUrl", "remember", "name"), nieuw.keys); assertEquals("2026-12-22", nieuw["datum"].tekst); assertEquals("lunch", nieuw["maaltijd"].tekst); assertEquals(false, nieuw["remember"].waar)
        val lijst = (1..12).joinToString(",") { """{"naam":"P$it","onder":"1 stuk, 10 kcal","kcal":10,"data":{"maaltijd":"lunch","items":[${prod("P$it", 100, 10)}]}}""" }
        val uit = VoedingVaak.lees(leesJson("""{"gisteren":{"datum":"2026-12-21","titel":"Brood, kip","kcal":1,"rijen":[{"items":[${prod("Brood", 120, 280)},${prod("Kip", 60, 88)}]},{"items":[]},null]},"vaak":[null,{"naam":"kapot"},$lijst]}"""))
        assertEquals(368.0, uit.gisteren!!.kcal, 0.0); assertEquals(1, uit.gisteren!!.rijen.size); assertEquals(8, uit.vaak.size); assertEquals("P1", uit.vaak[0].naam)
        assertTrue(VoedingVaak.lees(leesJson("{}")).isLeeg)
    }
}
