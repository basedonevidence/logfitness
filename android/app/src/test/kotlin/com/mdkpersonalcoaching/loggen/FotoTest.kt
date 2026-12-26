package com.mdkpersonalcoaching.loggen

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import android.provider.MediaStore
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Een foto van je eten (nr. 31): rechtzetten en verkleinen, de vraag om AI, en elke stap tot ze bij de maaltijd staat. */
class FotoTest : VoedingProef() {
    private val app get() = RuntimeEnvironment.getApplication()
    /** Wat de fotodiensten vroegen, in volgorde. */
    private val stappen = CopyOnWriteArrayList<Pair<String, JsonElement?>>()
    private val opgestuurd = CopyOnWriteArrayList<ByteArray>()
    private fun acties() = stappen.map { it.first }
    private fun laatste(actie: String) = stappen.last { it.first == actie }.second
    private val conceptFoto get() = File(File(map, "kopie/u1"), "maaltijdfoto.jpg")

    private val herkend = """{"name":"Pasta met tomatensaus","confidence":"medium","note":"De olie is een gok.","items":[
        {"name":"Spaghetti, gekookt","grams":250,"kcal":395,"eiwit":14.5,"vet":2.3,"kh":77,"vezels":4.5},{"name":"Tomatensaus","grams":120,"kcal":84,"eiwit":1.9,"vet":4.1,"kh":9,"vezels":2.2}]}"""

    private fun diensten() {
        fun stap(naam: String, data: String) = dienst("media/$naam") { stappen += naam to it; data }
        stap("reserve", """{"id":"foto-1","path":"u1/foto-1.jpg","owner_id":"u1","state":"reserved"}"""); stap("complete", """{"state":"ready"}"""); stap("attach", """{"state":"attached"}"""); stap("delete", """{"state":"deleted"}""")
        dienst("media/delete-meal") { b -> stappen += "delete-meal" to b; rijen.removeIf { it["id"].id == b["nutrition_log_id"].id }; """{"state":"deleted"}""" }
        stap("preview", """{"url":"${nep.basis()}beeld/foto-1.jpg?tijdelijk=1"}""")
        adres("/db/storage/v1/object/nutrition-photos/") { r -> stappen += "opslag ${r.target.substringAfterLast("nutrition-photos/")}" to null; opgestuurd += r.body!!.toByteArray(); Nep.json("{}") }
        dienst("ai/meal") { stappen += "ai" to it; herkend }
        nep.bij("/beeld/") { MockResponse.Builder().code(200).body(Buffer().write(jpeg(plaat(800, 600)))).build() }
    }

    // --- een foto met een kleur in elke hoek

    private fun plaat(breed: Int, hoog: Int): Bitmap = Bitmap.createBitmap(breed, hoog, Bitmap.Config.ARGB_8888).also { b ->
        val c = Canvas(b); c.drawColor(Color.rgb(120, 90, 60)); val x = breed / 3f; val y = hoog / 3f
        fun vak(l: Float, t: Float, kleur: Int) = c.drawRect(l, t, l + x, t + y, Paint().apply { color = kleur })
        vak(0f, 0f, Color.RED); vak(breed - x, 0f, Color.GREEN); vak(0f, hoog - y, Color.BLUE); vak(breed - x, hoog - y, Color.YELLOW)
    }
    private fun jpeg(b: Bitmap) = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 92, it) }.toByteArray()
    /** Zoals een camera ze bewaart: het beeld ligt gedraaid, en "Orientation" zegt hoe. */
    private fun metStand(jpeg: ByteArray, stand: Int): ByteArray {
        val exif = "Exif".toByteArray() + byteArrayOf(0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, stand.toByte(), 0, 0, 0, 0, 0, 0); val lengte = exif.size + 2
        return jpeg.copyOfRange(0, 2) + byteArrayOf(0xFF.toByte(), 0xE1.toByte(), (lengte shr 8).toByte(), lengte.toByte()) + exif + jpeg.copyOfRange(2, jpeg.size)
    }
    private fun bestand(data: ByteArray) = File.createTempFile("foto", ".jpg", map).apply { writeBytes(data) }
    private fun hoeken(b: Bitmap): List<String> {
        fun kleur(x: Int, y: Int) = b.getPixel(x, y).let { p -> val (r, g, bl) = listOf(Color.red(p), Color.green(p), Color.blue(p)).map { it > 140 }; when { r && g -> "geel"; r -> "rood"; g -> "groen"; bl -> "blauw"; else -> "niets" } }
        val x = b.width / 8; val y = b.height / 8; return listOf(kleur(x, y), kleur(b.width - 1 - x, y), kleur(x, b.height - 1 - y), kleur(b.width - 1 - x, b.height - 1 - y))
    }

    @Test fun `hoe het toestel ook gehouden werd, de foto staat rechtop en is hoogstens 2000 punten`() {
        // Links boven, rechts boven, links onder, rechts onder: wat het oog ziet bij elke stand die een camera kan schrijven.
        val zo = mapOf(1 to "rood groen blauw geel", 2 to "groen rood geel blauw", 3 to "geel blauw groen rood", 4 to "blauw geel rood groen", 5 to "rood blauw groen geel", 6 to "blauw rood geel groen", 7 to "geel groen blauw rood", 8 to "groen geel rood blauw")
        val bron = jpeg(plaat(2400, 1600))
        for ((stand, verwacht) in zo) {
            val uri = Uri.fromFile(bestand(metStand(bron, stand)))
            for ((weg, b) in listOf("nieuw" to FotoBestand.nieuw(app, uri, 2000), "oud" to FotoBestand.oud(app, uri, 2000)!!)) {
                assertEquals("$weg, stand $stand", verwacht, hoeken(b).joinToString(" ")); assertEquals("$weg, stand $stand", if (stand < 5) "2000x1333" else "1333x2000", "${b.width}x${b.height}")
            }
        }
        // Een kleine foto wordt niet groter, en wat geen foto is, geeft niets.
        FotoBestand.lees(app, Uri.fromFile(bestand(jpeg(plaat(600, 400)))), 2000)!!.let { assertEquals(600 to 400, it.width to it.height) }; assertNull(FotoBestand.lees(app, Uri.fromFile(bestand("geen foto".toByteArray())), 2000)); shadowOf(app.contentResolver).registerInputStream(Uri.parse("content://leeg/1"), ByteArrayInputStream(ByteArray(0))); assertNull(FotoBestand.lees(app, Uri.parse("content://leeg/1"), 2000))
        // Doorzichtig wordt wit, niet zwart.
        BitmapFactory.decodeByteArray(FotoBestand.jpeg(Bitmap.createBitmap(20, 20, Bitmap.Config.ARGB_8888)), 0, FotoBestand.jpeg(Bitmap.createBitmap(20, 20, Bitmap.Config.ARGB_8888)).size).let { assertTrue(Color.red(it.getPixel(9, 9)) > 250) }
    }

    // --- de stroom

    private fun start(ja: Boolean = true, maaltijd: String = "lunch"): Kern { val k = voeding(); diensten(); if (ja) magAI(); toonVoeding(k); plus(maaltijd); tik("Foto"); return k }
    /** Android vraagt een foto uit de bibliotheek; de klant kiest deze. */
    private fun kies(data: ByteArray = metStand(jpeg(plaat(3000, 2250)), 6)) {
        lateinit var vraag: Intent; tot("de bibliotheek") { shadowOf(regel.activity).nextStartedActivityForResult?.let { vraag = it.intent; true } ?: false }
        shadowOf(regel.activity).receiveResult(vraag, Activity.RESULT_OK, Intent().setData(Uri.fromFile(bestand(data))))
    }

    @Test fun `zonder ja blijft de foto op het toestel, en Niet nu bewaart niets`() {
        val k = start(ja = false); kies(); wacht(vraagt("Mag AI je foto bekijken?")); tot("het voorbeeld") { staatNaam("Je maaltijdfoto") }; bekijk("v50-foto-vraag"); if (Toestemming.korteVraag) tik("Lees meer"); wacht("Claude van Anthropic")
        assertTrue(stappen.isEmpty()); tik("Niet nu"); wachtWeg("Mag AI"); assertTrue(stappen.isEmpty()); assertTrue(geschreven("consents POST").isEmpty()); assertNull(k.geheugen.lees("fotoconcept-u1")); assertFalse(conceptFoto.exists())
        // Je staat weer bij de vier keuzes. De volgende keer vraagt de app het opnieuw; met een ja vertrekt de foto meteen.
        wacht("Beschrijf het"); tik("Foto"); kies(); wacht(vraagt("Mag AI je foto bekijken?")); tik("Aanzetten"); wacht("Bevestig porties"); assertEquals(Toestemming.VOLLEDIG, geschreven("consents POST").single()["data"]["venster_tekst"].tekst); assertEquals(1, opgestuurd.size)
    }

    @Test fun `van foto tot maaltijd, met de porties nagekeken`() {
        start(); kies(); wacht("Bevestig porties"); assertEquals(listOf("reserve", "opslag u1/foto-1.jpg", "complete", "ai"), acties())
        val r = laatste("reserve"); assertEquals("image/jpeg", r["content_type"].tekst); assertEquals(opgestuurd[0].size.toDouble(), r["byte_size"].getal!!, 0.0); assertEquals(r["request_id"], laatste("complete")["request_id"])
        assertEquals(setOf("request_id", "asset_id", "consent"), (laatste("ai") as JsonObject).keys); assertEquals("foto-1", laatste("ai")["asset_id"].tekst)
        // Rechtop, kleiner, en zonder de gegevens die de camera erin schreef.
        BitmapFactory.decodeByteArray(opgestuurd[0], 0, opgestuurd[0].size).let { assertEquals(1500 to 2000, it.width to it.height); assertEquals("blauw rood geel groen", hoeken(it).joinToString(" ")) }; assertFalse(String(opgestuurd[0], Charsets.ISO_8859_1).contains("Exif"))
        wacht("2 producten herkend"); wacht("Geschatte waarden. Controleer de porties. De olie is een gok."); bekijk("v51-bevestig-porties")

        veld("Gram Spaghetti, gekookt").let { it.performTextReplacement("2"); it.performTextInput("0"); it.performTextInput("0") }; wacht("316 kcal"); tik("Diner"); bekijk("v51b-aangepast"); tik("Toevoegen aan dag"); wacht("Maaltijd en foto zijn opgeslagen.")
        val rij = gelogd.single(); val d = rij["data"]; assertEquals(listOf("foto-1", "u1/foto-1.jpg", "diner", "Pasta met tomatensaus"), listOf("asset_id", "photoPath", "maaltijd", "name").map { d[it].tekst }); assertEquals(true, d["remember"].waar)
        d["items"].lijst[0].let { assertEquals(listOf(200.0, 316.0, 11.6, 1.8), listOf("grams", "kcal", "eiwit", "vet").map { v -> it[v].getal }); assertEquals("openai", it["source"].tekst); assertEquals(true, it["edited"].waar) }
        assertEquals("foto-1", laatste("attach")["asset_id"].tekst); assertEquals(rijen.last()["id"].id, laatste("attach")["nutrition_log_id"].id); assertFalse(conceptFoto.exists())
        // In de dag: de foto hangt eraan.
        ring("Kcal: 1.251 van 2.300 gegeten"); tik("Diner", deel = true); tik("Foto bekijken"); tot("de foto") { staatNaam("Je maaltijdfoto") && "preview" in acties() }; wachtWeg("Foto laden"); bekijk("v52-foto-bekijken")
    }

    @Test fun `elke stap kan opnieuw, en niets komt er dubbel in`() {
        val k = start(); zonder = true; kies(); wacht("De fotoactie is niet bevestigd. Controleer je verbinding en probeer opnieuw."); bekijk("v53-foto-geen-verbinding"); assertTrue(conceptFoto.exists())
        // Het blad kan dicht: de foto staat klaar.
        tikNaam("Sluiten"); wachtWeg("De fotoactie"); zonder = false; plus("lunch"); wacht("Foto (1)"); bekijk("v53b-foto-klaar"); weigert("ai/meal", "AI_BUSY", "Het is even druk. Probeer het zo opnieuw.", 503); tik("Foto (1)"); wacht("Het is even druk."); assertEquals(listOf("reserve", "opslag u1/foto-1.jpg", "complete"), acties())
        dienst("ai/meal") { stappen += "ai" to it; herkend }; tik("Opnieuw proberen"); wacht("Bevestig porties"); assertEquals(1, opgestuurd.size)
        // Bewaren mislukt: de tweede poging is dezelfde maaltijd.
        weigerNa = rijen.size; tik("Toevoegen aan dag"); wacht("Opslaan nog niet volledig bevestigd: Even wachten. Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd."); bekijk("v53c-opslag-bevestigen"); weigerNa = null
        weigert("media/attach", "RATE_LIMITED", "Even wachten.", 429); tik("Opnieuw proberen"); wacht("Foto koppelen"); assertEquals(4, rijen.size); dienst("media/attach") { stappen += "attach" to it; """{"state":"attached"}""" }; tik("Opnieuw proberen"); wacht("Maaltijd en foto zijn opgeslagen."); assertEquals(4, rijen.size); assertNull(k.geheugen.lees("fotoconcept-u1"))
    }

    @Test fun `zonder verbinding wacht de maaltijd op het toestel, en de foto volgt vanzelf`() {
        val k = start(); kies(); wacht("Bevestig porties"); zonder = true; tik("Toevoegen aan dag"); wacht("Geen verbinding. Dit staat op dit toestel"); bekijk("v54-foto-wacht"); tikNaam("Sluiten"); ring("Kcal: 1.330 van 2.300 gegeten"); assertFalse("attach" in acties())
        zonder = false; runBlocking { k.wachtrij.verstuur() }; tot("de foto hangt eraan") { "attach" in acties() }; assertEquals(4, rijen.size); assertEquals(rijen.last()["id"].id, laatste("attach")["nutrition_log_id"].id); tot("klaar") { !conceptFoto.exists() }
    }

    @Test fun `wat nog wachtte weghalen laat de foto klaarstaan`() {
        val k = start(maaltijd = "snacks"); kies(); wacht("Bevestig porties"); zonder = true; tik("Toevoegen aan dag"); wacht("Geen verbinding. Dit staat op dit toestel"); tikNaam("Sluiten"); tik("Snacks", deel = true); wacht("Wacht op verbinding")
        // De maaltijd heeft twee producten: elk apart weg.
        tikNaam("Verwijder Spaghetti", deel = true); wacht("Spaghetti, gekookt verwijderd"); tot("eentje over") { k.wachtrij.items.value.single().rij["data"]["items"].lijst.size == 1 }
        plus("snacks"); assertTrue(staat("Foto (1)"))
    }

    @Test fun `een foto die klaarstond gaat verder na een herstart, met de porties die je al aanpaste`() {
        val k = start(); kies(); wacht("Bevestig porties"); veld("Gram Spaghetti, gekookt").performTextReplacement("1"); tik("Diner"); regel.waitForIdle()
        val nieuw = FotoModel(k, MainScope()) { _, _, _ -> }; assertTrue(nieuw.heeftFoto); assertTrue(nieuw.nakijken); assertEquals(Maaltijd.van("diner"), nieuw.maaltijd)
        // Ook nu vertrekt een ander gewicht van de waarden van voor het typen.
        val lijst = nieuw.nakijk!!; lijst.zet(lijst.producten[0].id, "grams", 250.0); assertEquals(listOf(395.0, 14.5, 2.3), listOf("kcal", "eiwit", "vet").map { lijst.producten[0].item[it].getal })
    }

    @Test fun `de foto weggooien vraagt het eerst`() {
        start(); kies(); wacht("Bevestig porties"); tik("Foto verwijderen"); wacht("Alleen deze foto en de herkende porties gaan weg."); bekijk("v54b-foto-weg"); tik("Behouden"); wachtWeg("Ja, foto verwijderen"); tik("Foto verwijderen"); tik("Ja, foto verwijderen"); tot("de foto is weg") { !conceptFoto.exists() }; wachtWeg("Foto verwijderen")
        assertEquals("foto-1", laatste("delete")["asset_id"].tekst); wacht("Beschrijf het"); assertFalse(staat("Foto (1)")); assertTrue(gelogd.isEmpty())
    }

    @Test fun `een maaltijd met foto verwijderen vraagt het eerst, en neemt de foto mee`() {
        val k = voeding { zet(1, vandaag, "lunch", brood, extra = ""","asset_id":"foto-9","photoPath":"u1/foto-9.jpg"""") }; diensten(); toonVoeding(k); tik("Lunch", deel = true); tikNaam("Verwijder Volkoren brood en foto"); wacht("Maaltijd en foto verwijderen?"); bekijk("v54c-maaltijd-en-foto-weg")
        assertEquals(1, rijen.size); tik("Maaltijd en foto verwijderen"); wacht("Maaltijd en foto verwijderd."); assertTrue(rijen.isEmpty()); laatste("delete-meal").let { assertEquals("foto-9", it["asset_id"].tekst); assertEquals("1", it["nutrition_log_id"].id) }
    }

    // --- de camera

    @Test fun `met een camera kiest de klant, en de foto van de camera gaat daarna van het toestel`() {
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true); start(); wacht("Foto toevoegen"); bekijk("v50b-foto-toevoegen"); tik("Foto nemen")
        antwoordCamera(false); wacht("De app mag de camera niet gebruiken."); bekijk("v50c-camera-geweigerd")
        tik("Foto nemen"); antwoordCamera(true); lateinit var vraag: Intent
        tot("de camera") { generateSequence { shadowOf(regel.activity).nextStartedActivityForResult }.firstOrNull { it.intent.action == MediaStore.ACTION_IMAGE_CAPTURE }?.let { vraag = it.intent; true } ?: false }
        val tijdelijk = File(deelMap(app), "maaltijdfoto.jpg"); tijdelijk.writeBytes(metStand(jpeg(plaat(1600, 1200)), 6)); shadowOf(regel.activity).receiveResult(vraag, Activity.RESULT_OK, null); wacht("Bevestig porties"); assertFalse(tijdelijk.exists())
        BitmapFactory.decodeByteArray(opgestuurd[0], 0, opgestuurd[0].size).let { assertEquals(1200 to 1600, it.width to it.height) }
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `op een smal toestel met grote letters`() { start(ja = false); kies(); wacht(vraagt("Mag AI je foto bekijken?")); bekijk("v50d-foto-vraag-smal"); tik("Aanzetten"); wacht("Bevestig porties"); bekijk("v51c-porties-smal") }
}
