package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.provider.MediaStore
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.core.content.FileProvider
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowActivity

/** Een foto doorsturen naar het MDK'tje, en een foto van je eten tot in je dag (deel van nr. 31). */
class ChatFotoTest : SchermProef() {
    private val vragen = CopyOnWriteArrayList<JsonElement>()
    /** Elke stap van de foto bij de server, op volgorde: "reserve", "opslag", "complete", "meal", "attach", "delete". */
    private val stappen = CopyOnWriteArrayList<String>()
    private var mag = true
    private var weigert = false

    /** Android onthoudt in welke map de camera mag schrijven; hier krijgt elke test een nieuwe map, dus dat geheugen moet eerst leeg. */
    @Before fun verseMap() = (FileProvider::class.java.getDeclaredField("sCache").apply { isAccessible = true }.get(null) as MutableMap<*, *>).clear()

    private val toestemming get() = """[{"id":"1","created_at":"2026-12-20T09:00:00Z","data":{"type":"ai-toestemming","ai_maaltijd":"${if (mag) "ja" else "nee"}","ai_vraag":"ja","versie":"2026-11-26-anthropic"}}]"""
    private val herkend = """{"soort":"voeding","beschrijving":"Een bord met kip, rijst en broccoli."}"""
    private val antwoord = """{"ok":true,"data":{"antwoord":"Dat ziet er goed uit. Kijk de porties na.","rest":7,"foto":$herkend,"acties":[{"soort":"voeding","tekst":"","foto":true,"maaltijd":"lunch","stand":"open"}]}}"""

    private fun begin(camera: Boolean = false, chat: String = """{"ok":true,"data":{"antwoord":"Een mooie foto.","rest":7,"foto":{"soort":"anders","beschrijving":"Een tafel."}}}""") {
        val kern = kern()
        if (camera) shadowOf(regel.activity.packageManager).setSystemFeature(PackageManager.FEATURE_CAMERA_ANY, true)
        tabel("mdktje_gesprekken"); tabel("consents") { toestemming }; tabel("nutrition_logs")
        api("log/opening") { """{"ok":true,"data":{"openingen":[{"soort":"later","tekst":"Waarmee kan ik helpen, Sam?"}]}}""" }
        api("vraag/status") { """{"ok":true,"data":{"beschikbaar":true,"toestemming":true,"foto":true,"rest":8}}""" }
        nep.bij("/api/v2/vraag/chat") { r -> vragen += leesJson(r.body!!.utf8())!!; if (weigert) json("""{"ok":false,"error":{"code":"VRAAG_FOTO_UIT","message":"Foto’s staan uit."}}""", 403) else json(chat) }
        // De foto van je eten: plaats reserveren, versturen, nakijken, herkennen, koppelen.
        api("media/reserve") { stappen += "reserve"; """{"ok":true,"data":{"id":"m1","owner_id":"u1","path":"u1/2026/m1.jpg","state":"reserved"}}""" }
        nep.bij("/db/storage/v1/object/nutrition-photos/u1/2026/m1.jpg") { r -> stappen += "opslag ${r.headers["Content-Type"]} ${r.body!!.size > 1000}"; json("{}") }
        api("media/complete") { stappen += "complete"; """{"ok":true,"data":{"state":"ready"}}""" }
        api("media/attach") { stappen += "attach ${it["nutrition_log_id"].id}"; """{"ok":true,"data":{}}""" }
        api("media/delete") { stappen += "delete ${it["asset_id"].tekst}"; """{"ok":true,"data":{}}""" }
        api("ai/meal") { stappen += "meal"; """{"ok":true,"data":{"name":"Kip met rijst","confidence":"high","items":[{"name":"Kipfilet","grams":150,"kcal":248,"eiwit":46.5,"vet":5.4,"kh":0,"vezels":0},{"name":"Gekookte rijst","grams":200,"kcal":260,"eiwit":5.4,"vet":0.6,"kh":56,"vezels":0.8}]}}""" }
        toon(kern); tikNaam("Jouw MDK’tje", deel = true); wacht("Waarmee kan ik helpen, Sam?")
    }

    /** Een bord, getekend: groot genoeg om verkleind te worden. */
    private fun bord(breed: Int = 2400, hoog: Int = 1800) = Bitmap.createBitmap(breed, hoog, Bitmap.Config.ARGB_8888).also { b ->
        Canvas(b).apply {
            val p = Paint(Paint.ANTI_ALIAS_FLAG); drawColor(Color.rgb(110, 78, 52)); val r = minOf(breed, hoog) / 2f
            p.color = Color.WHITE; drawCircle(breed / 2f, hoog / 2f, r * 0.85f, p); p.color = Color.rgb(222, 160, 90); drawCircle(breed * 0.42f, hoog * 0.45f, r * 0.33f, p)
            p.color = Color.rgb(245, 240, 220); drawCircle(breed * 0.58f, hoog * 0.55f, r * 0.3f, p); p.color = Color.rgb(70, 140, 60); drawCircle(breed * 0.47f, hoog * 0.7f, r * 0.2f, p)
        }
    }
    private fun jpeg(b: Bitmap) = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()

    /** De fotokiezer van Android geeft deze foto terug. */
    private fun kies(foto: ByteArray = jpeg(bord())) {
        val uri = Uri.parse("content://fotos/1"); shadowOf(regel.activity.contentResolver).registerInputStreamSupplier(uri) { ByteArrayInputStream(foto) }
        var gestart: ShadowActivity.IntentForResult? = null
        tot("de fotokiezer opent") { gestart = gestart ?: shadowOf(regel.activity).nextStartedActivityForResult; gestart != null }
        assertEquals("enkel foto's, zonder toestemming voor de hele bibliotheek", MediaStore.ACTION_PICK_IMAGES, gestart!!.intent.action)
        regel.runOnUiThread { shadowOf(regel.activity).receiveResult(gestart!!.intent, Activity.RESULT_OK, Intent().setData(uri)) }
    }
    private fun geenKiezer() { regel.waitForIdle(); assertEquals(null, shadowOf(regel.activity).nextStartedActivityForResult) }

    @Test fun `een foto uit de bibliotheek gaat mee, verkleind, en de beschrijving blijft bij de vraag`() {
        begin(); tikNaam("Foto meesturen"); kies(); wacht("Foto klaar. Typ er een vraag bij of verstuur."); beeld("f1-foto-klaar"); assertTrue(vragen.isEmpty())
        veld("Jouw vraag").performTextInput("Wat is dit?"); tikNaam("Verstuur"); wacht("Een mooie foto."); beeld("f2-foto-verstuurd")
        val foto = vragen.single()["foto"].tekst!!; assertTrue(foto.startsWith(ChatBeeld.BEGIN)); val b = foto.removePrefix(ChatBeeld.BEGIN).let { android.util.Base64.decode(it, 0) }.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        assertEquals(1600 to 1200, b.width to b.height); assertEquals("Wat is dit?", vragen.single()["messages"].lijst.single()["content"].tekst)
        tot("bewaard met wat de server zag") { geschreven("mdktje_gesprekken POST").isNotEmpty() }; val rij = geschreven("mdktje_gesprekken POST").single()
        assertEquals("Een tafel.", rij["berichten"].lijst.first { it["role"].tekst == "user" }["foto"]["beschrijving"].tekst); assertFalse("het beeld zelf wordt niet bewaard", ChatBeeld.BEGIN in rij.toString())
    }

    @Test fun `zonder ja gaat er niets weg - eerst de vraag, Niet nu gaat verder zonder foto`() {
        mag = false; begin(); tikNaam("Foto meesturen"); wacht(vraagt("Mag ik je foto’s bekijken?")); beeld("f3-foto-vraag"); geenKiezer()
        tik("Niet nu"); wachtWeg(vraagt("Mag ik je foto’s bekijken?")); assertTrue(geschreven("consents POST").isEmpty())
        tikNaam("Foto meesturen"); mag = true; tik("Foto’s aanzetten"); kies(); wacht("Foto klaar.")
        val rij = geschreven("consents POST").single()["data"]; assertEquals("ja", rij["ai_maaltijd"].tekst); assertEquals("het bewijs blijft de volledige uitleg", Toestemming.VOLLEDIG, rij["venster_tekst"].tekst)
    }

    @Test fun `houdt de server de foto tegen, dan komt de vraag en blijft alles klaarstaan`() {
        begin(); weigert = true; tikNaam("Foto meesturen"); kies(); wacht("Foto klaar."); veld("Jouw vraag").performTextInput("Wat eet ik hier?"); tikNaam("Verstuur"); wacht(vraagt("Mag ik je foto’s bekijken?")); assertFalse(staat("Foto’s staan uit."))
        weigert = false; tik("Foto’s aanzetten"); wacht("Foto klaar."); wacht("Wat eet ik hier?"); geenKiezer(); tikNaam("Verstuur"); wacht("Een mooie foto."); assertEquals(2, vragen.size)
    }

    @Test fun `met een camera kiest de klant eerst, en een foto weghalen kan`() {
        begin(camera = true); tikNaam("Foto meesturen"); wacht("Foto nemen"); beeld("f4-keuze"); tik("Kies uit je bibliotheek"); kies(); wacht("Foto klaar."); tikNaam("Foto weghalen"); wachtWeg("Foto klaar.")
        // Het camerarecht staat in het manifest (de streepjescodelezer): dan vraagt Android het eerst. Bij nee staat er wat je kan doen.
        val vraag = neem(); assertEquals("android.content.pm.action.REQUEST_PERMISSIONS", vraag.intent.action); beantwoord(vraag, PackageManager.PERMISSION_DENIED); wacht("De app mag je camera niet gebruiken. Zet dat aan bij de instellingen van je toestel, of kies een foto uit je bibliotheek."); beeld("f4b-camera-nee")
        // Gaf de klant het recht al, dan opent de camera meteen.
        shadowOf(regel.activity.application).grantPermissions(Manifest.permission.CAMERA); assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, neem().intent.action)
    }

    @Test fun `na een ja op de camera opent ze meteen`() { begin(camera = true); val vraag = neem(); shadowOf(regel.activity.application).grantPermissions(Manifest.permission.CAMERA); beantwoord(vraag, PackageManager.PERMISSION_GRANTED); assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, volgende().intent.action) }

    /** Tikt op "Foto nemen" en geeft wat de app daarna aan Android vraagt: het recht, of de camera zelf. */
    private fun neem(): ShadowActivity.IntentForResult { tikNaam("Foto meesturen"); tik("Foto nemen"); return volgende() }
    private fun volgende(): ShadowActivity.IntentForResult { var uit: ShadowActivity.IntentForResult? = null; tot("Android iets gevraagd wordt") { uit = uit ?: shadowOf(regel.activity).nextStartedActivityForResult; uit != null }; return uit!! }
    private fun beantwoord(vraag: ShadowActivity.IntentForResult, uitslag: Int) = regel.runOnUiThread { regel.activity.onRequestPermissionsResult(vraag.requestCode, arrayOf(Manifest.permission.CAMERA), intArrayOf(uitslag)) }

    @Test fun `een onleesbare foto zegt wat je moet doen`() { begin(); tikNaam("Foto meesturen"); kies("geen foto".toByteArray()); wacht("Deze foto kan niet gelezen worden. Kies een andere foto."); assertFalse(staat("Foto klaar.")) }

    // Een foto van je eten

    private fun eten() { begin(chat = antwoord); tikNaam("Foto meesturen"); kies(); wacht("Foto klaar."); tikNaam("Verstuur") }

    @Test fun `een foto van je eten - nakijken, aanpassen en in je dag`() {
        eten(); wacht("Klopt dit?"); wacht("2 producten herkend"); beeld("f5-klopt-dit"); assertEquals(listOf("reserve", "opslag image/jpeg true", "complete", "meal"), stappen.toList()); assertTrue(geschreven("nutrition_logs save").isEmpty())
        veld("Gram Kipfilet").performTextReplacement("300"); wacht("496 kcal"); doe(hasText("Voedingswaarden aanpassen") and hasClickAction()).let { }; tikNaam("Haal Gekookte rijst weg"); wacht("1 product herkend"); beeld("f6-aangepast")
        tik("Toevoegen aan dag, 496 kcal"); wacht("Toegevoegd aan je dag"); wacht("Lunch: Kip met rijst, 496 kcal, 93 g eiwit"); beeld("f7-in-je-dag")
        val rij = geschreven("nutrition_logs save").single(); assertEquals(vandaag, rij["log_date"].tekst); assertNotNull(rij["request_id"].tekst); val d = rij["data"] as JsonObject
        assertEquals(setOf("asset_id", "photoPath", "items", "maaltijd", "datum", "name", "remember"), d.keys); assertEquals("m1", d["asset_id"].tekst); assertEquals("lunch", d["maaltijd"].tekst)
        assertEquals("openai", d["items"].lijst.single()["source"].tekst); assertEquals(true, d["items"].lijst.single()["edited"].waar); assertEquals("attach 12", stappen.last())
    }

    @Test fun `staat de herkenning uit, dan gaat de foto nergens heen`() {
        eten(); wacht("Klopt dit?"); stappen.clear(); tikNaam("Sluiten"); wachtWeg("Klopt dit?")
        // Intussen uitgezet bij Meer: een nieuwe foto wordt niet geüpload.
        mag = false; tikNaam("Foto meesturen"); kies(); wacht("Foto klaar."); tikNaam("Verstuur"); wacht("AI-herkenning staat uit."); beeld("f8-uit"); assertTrue("enkel de vorige foto wordt opgeruimd: $stappen", stappen.all { it == "delete m1" })
    }

    @Test fun `valt de verbinding weg bij het bewaren, dan komt de maaltijd er maar één keer in`() {
        eten(); wacht("Klopt dit?"); val save = nep.bij("/api/v2/log/save") { bewaard += "poging" to leesJson(it.body!!.utf8())!!["row"]!!; MockResponse.Builder().code(500).body("""{"ok":false,"error":{"message":"Opslaan lukt even niet."}}""").build() }
        tik("Toevoegen aan dag", deel = true); wacht("Nog niet opgeslagen: Opslaan lukt even niet."); beeld("f9-niet-bewaard"); assertFalse("de lijst ligt vast", staat("Toevoegen aan dag"))
        nep.bij("/api/v2/log/save") { r -> val b = leesJson(r.body!!.utf8())!!["row"]!!; bewaard += "poging" to b; json("""{"ok":true,"data":{"id":12,"data":${b["data"]}}}""") }
        tik("Opnieuw proberen"); wacht("Toegevoegd aan je dag"); val p = geschreven("poging"); assertEquals(2, p.size); assertEquals("dezelfde code", p[0]["request_id"], p[1]["request_id"]); assertEquals(vingerafdruk(p[0]), vingerafdruk(p[1]))
    }

    @Test fun `de foto weggooien vraagt een tweede tik en ruimt ze ook op bij de server`() {
        eten(); wacht("Klopt dit?"); tik("Foto weggooien"); assertFalse(stappen.any { it.startsWith("delete") }); tik("Ja, foto weggooien"); wacht("Niet toegevoegd."); assertEquals("delete m1", stappen.last()); assertTrue(geschreven("nutrition_logs save").isEmpty())
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.6f) fun `op een smal toestel met grote letters`() {
        mag = false; begin(chat = antwoord); tikNaam("Foto meesturen"); wacht(vraagt("Mag ik je foto’s bekijken?")); beeld("f10-groot-vraag"); mag = true; tik("Foto’s aanzetten"); kies(); wacht("Foto klaar."); beeld("f11-groot-klaar")
        tikNaam("Verstuur"); wacht("Klopt dit?"); beeld("f12-groot-nakijken"); doe(hasText("Toevoegen aan dag", substring = true) and hasClickAction()).performScrollTo(); beeld("f13-groot-onder")
    }

    // Het beeld zelf

    @Test fun `een foto die op haar kant ligt, staat recht, en een kleine blijft even groot`() {
        val f = File(map, "scheef.jpg").apply { writeBytes(jpeg(bord(1000, 500))) }; ExifInterface(f.path).apply { setAttribute(ExifInterface.TAG_ORIENTATION, "${ExifInterface.ORIENTATION_ROTATE_90}"); saveAttributes() }
        val b = ChatBeeld.maak { f.inputStream() }.jpeg.let { BitmapFactory.decodeByteArray(it, 0, it.size) }; assertEquals(500 to 1000, b.width to b.height)
        // Het groen stond onderaan: na een kwartslag staat het links.
        fun groen(x: Int, y: Int) = b.getPixel(x, y).let { Color.green(it) > Color.red(it) + 20 }
        assertTrue(groen((500 * 0.3).toInt(), (1000 * 0.47).toInt()))
    }
    @Test fun `een doorzichtige schermafbeelding komt op wit`() {
        val png = ByteArrayOutputStream().also { Bitmap.createBitmap(300, 600, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        val b = ChatBeeld.maak { ByteArrayInputStream(png) }; val beeld = BitmapFactory.decodeByteArray(b.jpeg, 0, b.jpeg.size); assertTrue(Color.red(beeld.getPixel(150, 300)) > 250); assertTrue(b.dataUrl.length < ChatBeeld.MAX_TEKENS)
    }
}
