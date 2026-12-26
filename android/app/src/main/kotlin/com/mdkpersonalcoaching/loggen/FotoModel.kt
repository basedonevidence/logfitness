// Een maaltijd loggen met een foto (22/12/2026, nr. 31), zoals FotoModel.swift en assets/features/client/photo-flow.js: de
// foto gaat naar de eigen opslag (reserveren, uploaden, laten nakijken), AI herkent wat erop staat, de klant kijkt de porties
// na, en de maaltijd komt in zijn dag met de foto eraan gekoppeld. Elke stap kan opnieuw zonder dat er iets dubbel komt: het
// concept en de foto blijven op het toestel tot de maaltijd bevestigd is. Uitloggen wist ze allebei.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** Een foto van het toestel lezen en verkleinen. */
object FotoBestand {
    /** De langste kant van wat er weggaat, in punten. */
    const val GROOTSTE = 2000
    const val HOOGSTENS = 10 * 1024 * 1024

    /** De foto, rechtop gezet en hoogstens zo groot. Niet te lezen: niets. */
    fun lees(context: Context, uri: Uri, grootste: Int): Bitmap? = try {
        if (Build.VERSION.SDK_INT >= 28) nieuw(context, uri, grootste) else oud(context, uri, grootste)
    } catch (_: Exception) { null } catch (_: OutOfMemoryError) { null }

    /** De decoder van Android 9 en later zet de foto zelf rechtop. */
    @RequiresApi(28)
    internal fun nieuw(context: Context, uri: Uri, grootste: Int): Bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val f = grootste.toFloat() / maxOf(info.size.width, info.size.height)
        if (f < 1) d.setTargetSize(maxOf(1, (info.size.width * f).roundToInt()), maxOf(1, (info.size.height * f).roundToInt()))
    }

    internal fun oud(context: Context, uri: Uri, grootste: Int): Bitmap? {
        val maat = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, maat) }
        val lang = maxOf(maat.outWidth, maat.outHeight).takeIf { it > 0 } ?: return null
        var stap = 1; while (lang / (stap * 2) >= grootste) stap *= 2
        val ruw = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = stap }) } ?: return null
        val stand = context.contentResolver.openInputStream(uri)?.use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
        val f = minOf(1f, grootste.toFloat() / maxOf(ruw.width, ruw.height))
        return Bitmap.createBitmap(ruw, 0, 0, ruw.width, ruw.height, draai(stand).apply { postScale(f, f) }, true)
    }

    /** Hoe het toestel vastgehouden werd, als draaiing (en spiegeling) van het beeld. */
    fun draai(stand: Int?) = Matrix().apply {
        when (stand) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(270f); postScale(-1f, 1f) }
            ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(270f)
        }
    }

    /** Een JPEG op een witte achtergrond. Opnieuw getekend, dus zonder plaats of andere gegevens van de camera. */
    fun jpeg(bron: Bitmap): ByteArray {
        val wit = Bitmap.createBitmap(bron.width, bron.height, Bitmap.Config.ARGB_8888)
        Canvas(wit).apply { drawColor(Color.WHITE); drawBitmap(bron, 0f, 0f, null) }
        return ByteArrayOutputStream().also { wit.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
    }

    /** Voor op het scherm: kleiner in het geheugen dan wat er weggaat. */
    fun voorScherm(data: ByteArray): Bitmap? = try {
        val maat = BitmapFactory.Options().apply { inJustDecodeBounds = true }.also { BitmapFactory.decodeByteArray(data, 0, data.size, it) }
        var stap = 1; while (maxOf(maat.outWidth, maat.outHeight) / (stap * 2) >= 1000) stap *= 2
        BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = stap })
    } catch (_: OutOfMemoryError) { null }
}

/**
 * `bewaard`: de maaltijd staat in de dag (jjjj-mm-dd). `klaar` is onwaar als ze nog op verbinding wacht; `nog` zegt of de klant
 * nog naar zijn foto kijkt.
 */
class FotoModel(private val kern: Kern, private val scope: CoroutineScope, private val bewaard: suspend (dag: String, klaar: Boolean, nog: Boolean) -> Unit) {
    enum class Bezig { LEZEN, UPLOADEN, HERKENNEN, OPSLAAN, VERWIJDEREN }

    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val sleutel = "fotoconcept-$wie"
    private val bestand = File(File(kern.kopie.map, veilig(wie)), "maaltijdfoto.jpg")
    val mag = VoedingMagAI(kern)

    var open by mutableStateOf(false); private set
    var bezig by mutableStateOf<Bezig?>(null); private set
    var fout by mutableStateOf<String?>(null); private set
    /** `fout` zegt dan dat de maaltijd op het toestel staat en later vertrekt: geen fout dus. */
    var wachtOpNet by mutableStateOf(false); private set
    var voorbeeld by mutableStateOf<Bitmap?>(null); private set
    /** De klant zei nog geen ja op AI: de foto blijft op het toestel tot hij kiest. */
    var vraagAi by mutableStateOf(false); private set
    var bevestigWeg by mutableStateOf(false)
    /** Er staat een foto klaar die nog niet bij een maaltijd hoort: "Foto (1)". */
    var heeftFoto by mutableStateOf(false); private set
    var nakijk by mutableStateOf<VoedingNakijk?>(null); private set
    var maaltijd by mutableStateOf(Maaltijd.nu()); private set
    var datum by mutableStateOf(Opmaak.vandaag()); private set

    private var aanvraag = UUID.randomUUID().toString()
    private var aiAanvraag: String? = null
    private var foto by mutableStateOf<String?>(null)
    private var pad: String? = null
    /** De maaltijd zoals ze bewaard wordt, zodra de klant op "Toevoegen aan dag" tikte. */
    private var rij by mutableStateOf<JsonObject?>(null)
    private var rijId by mutableStateOf<JsonElement?>(null)

    init { lees() }

    // --- het concept op het toestel

    private fun schrijf() {
        if (!heeftFoto) { kern.geheugen.wis(sleutel); return }
        kern.geheugen.schrijf(sleutel, buildJsonObject {
            put("versie", 1); put("datum", datum); put("maaltijd", maaltijd.sleutel); put("aanvraag", aanvraag); put("ai", aiAanvraag); put("foto", foto); put("pad", pad)
            rij?.let { put("rij", it) }; rijId?.let { put("id", it) }
            nakijk?.let { n -> putJsonObject("lijst") {
                put("naam", n.naam); put("note", n.note); put("zekerheid", n.zekerheid); put("onthoud", n.onthoud)
                putJsonArray("producten") { n.producten.forEach { p -> addJsonObject { put("item", p.item); p.basis?.let { put("basis", it) } } } }
            } }
        }.toString())
    }

    /** Wat er van een vorige keer staat. Onleesbaar: weg ermee, dan kiest de klant zijn foto gewoon opnieuw. */
    private fun lees() {
        val j = kern.geheugen.lees(sleutel)?.let(::leesJson) ?: return
        val code = j["aanvraag"].tekst
        if (j["versie"].getal != 1.0 || code == null || j["foto"].tekst == null && !bestand.exists()) { kern.geheugen.wis(sleutel); return }
        aanvraag = code; aiAanvraag = j["ai"].tekst; foto = j["foto"].tekst; pad = j["pad"].tekst; rij = j["rij"] as? JsonObject; rijId = j["id"]
        datum = j["datum"].tekst ?: datum; maaltijd = Maaltijd.van(j["maaltijd"].tekst); heeftFoto = true
        (j["lijst"] as? JsonObject)?.let { l ->
            val producten = l["producten"].lijst.mapNotNull { p -> (p["item"] as? JsonObject)?.let { NakijkProduct(it, p["basis"] as? JsonObject) } }
            if (producten.isNotEmpty()) nakijk = lijst(l["naam"].tekst.orEmpty(), producten, l["note"].tekst.orEmpty(), l["zekerheid"].tekst ?: "medium", l["onthoud"].waar != false)
        }
    }

    private fun lijst(naam: String, producten: List<NakijkProduct>, note: String, zekerheid: String, onthoud: Boolean = true) = VoedingNakijk(naam, producten, note, zekerheid, onthoud) { schrijf() }

    /** Alles weg: de foto hoort nu bij een maaltijd, of de klant wou ze niet. */
    private fun leeg() {
        heeftFoto = false; schrijf(); bestand.delete()
        aanvraag = UUID.randomUUID().toString(); aiAanvraag = null; foto = null; pad = null; rij = null; rijId = null; nakijk = null; voorbeeld = null; fout = null; wachtOpNet = false; vraagAi = false; bevestigWeg = false
    }

    // --- wat het scherm toont

    val nakijken get() = nakijk != null && bezig == null && rij == null
    val magFotoActies get() = bezig == null && rij == null
    val titel get() = when {
        vraagAi -> t("Je maaltijdfoto")
        bezig == Bezig.UPLOADEN -> t("Uploaden…"); bezig == Bezig.HERKENNEN -> t("Herkennen…"); bezig == Bezig.OPSLAAN -> t("Opslaan…"); bezig == Bezig.VERWIJDEREN -> t("Verwijderen…")
        rijId != null -> t("Foto koppelen")
        rij != null -> t("Opslag bevestigen")
        nakijk != null -> t("Bevestig porties")
        else -> if (fout != null) t("Foto verwerken") else t("Even geduld")
    }
    val onder get() = when { nakijken -> VoedingNakijkRegels.herkendTekst(nakijk!!.producten.size); bezig == Bezig.UPLOADEN -> t("Stap 1 / 3"); bezig == Bezig.HERKENNEN -> t("Stap 2 / 3"); else -> null }
    val bezigTekst get() = when (bezig) {
        Bezig.UPLOADEN -> t("Je foto wordt geüpload…"); Bezig.HERKENNEN -> t("Je foto wordt herkend…"); Bezig.OPSLAAN -> t("Je foto wordt opgeslagen…"); Bezig.VERWIJDEREN -> t("Je foto wordt verwijderd…"); else -> t("Je foto wordt klaargemaakt…")
    }
    fun kiesMaaltijd(m: Maaltijd) { maaltijd = m; schrijf() }

    // --- de stroom

    /** De dag en de maaltijd waarvoor de klant nu een foto kiest: dan staat de vraag er waar ze vandaan komt. */
    var kiezen by mutableStateOf<Pair<String, Maaltijd>?>(null)
    fun kiesAndere() { kiezen = datum to maaltijd }

    /** Een tik op "Foto". Een foto die nog klaarstaat gaat verder; anders kiest de klant er eerst een. */
    fun tik(dag: String, m: Maaltijd) {
        if (bezig != null) { open = true; return }
        if (!heeftFoto) { kiezen = dag to m; return }
        open = true; fout = null
        scope.launch { laadVoorbeeld(); if (nakijk == null && rij == null) verwerk() }
    }
    /** Tijdens de vraag om AI is sluiten hetzelfde als "Niet nu". */
    fun sluit() { if (vraagAi) nietNu() else { open = false; bevestigWeg = false } }

    /** Een gekozen of genomen foto. `tijdelijk`: het bestand dat de camera schreef; dat gaat daarna weg. */
    fun kies(context: Context, uri: Uri, dag: String, m: Maaltijd, tijdelijk: File? = null) {
        if (bezig != null) return
        open = true; fout = null; bevestigWeg = false
        if (rij != null) { fout = t("Bevestig eerst de opslag van je vorige maaltijd."); tijdelijk?.delete(); return }
        bezig = Bezig.LEZEN
        scope.launch {
            try {
                val data = withContext(Dispatchers.IO) { FotoBestand.lees(context, uri, FotoBestand.GROOTSTE)?.let(FotoBestand::jpeg) }
                if (data == null || data.isEmpty() || data.size > FotoBestand.HOOGSTENS) throw AppFout(t("Deze foto kan niet gebruikt worden. Kies een andere foto."))
                // De vorige, nog niet bevestigde foto gaat pas weg nu er een nieuwe is.
                foto?.let { media("delete", "asset_id" to js(it)) }
                leeg()
                withContext(Dispatchers.IO) { bestand.schrijfGoed(data); voorbeeld = FotoBestand.voorScherm(data) }
                datum = dag; maaltijd = m; heeftFoto = true; schrijf(); bezig = null
                verwerk()
            } catch (f: AppFout) { bezig = null; fout = f.tekst } finally { tijdelijk?.delete() }
        }
    }

    fun opnieuw() { if (rij != null) bewaar() else scope.launch { verwerk() } }

    private suspend fun verwerk() {
        if (bezig != null || !heeftFoto) return
        bezig = if (foto == null) Bezig.UPLOADEN else Bezig.HERKENNEN; fout = null
        try {
            // Zonder ja wordt de foto niet geüpload en niet verstuurd: eerst de vraag.
            if (try { !mag.lees() } catch (f: AppFout) { throw AppFout(f.alleenMetInternet(), f.status, f.code) }) { vraagAi = true; return }
            if (foto == null) {
                val data = withContext(Dispatchers.IO) { runCatching { bestand.readBytes() }.getOrNull() } ?: throw AppFout(t("Kies eerst een foto."))
                val (id, plaats) = stuurOp(data)
                foto = id; pad = plaats; schrijf()
            }
            bezig = Bezig.HERKENNEN
            val code = aiAanvraag ?: UUID.randomUUID().toString().also { aiAanvraag = it; schrijf() }
            val uit = herken(code)
            val items = uit["items"].lijst.filterIsInstance<JsonObject>()
            // Eén waarde die niet klopt: liever opnieuw dan een half voorstel.
            if (items.isEmpty() || items.any { i -> i["name"].tekst.isNullOrBlank() || (listOf("grams") + VoedingBasis.VELDEN).any { i[it].getal == null } }) throw AppFout(t("De AI gaf geen bruikbaar voorstel. Probeer opnieuw."), 422)
            nakijk = lijst(uit["name"].tekst?.trim()?.ifEmpty { null } ?: items[0]["name"].tekst.orEmpty(), items.map { NakijkProduct(it) }, uit["note"].tekst.orEmpty(), uit["confidence"].tekst ?: "medium")
        } catch (f: AppFout) {
            if (f.code == "AI_RESTART" || f.status != null && f.status != 409) aiAanvraag = null
            fout = f.tekst
        } finally { bezig = null; schrijf() }
    }

    /** "Aanzetten": de keuze is bewaard, de foto gaat verder. */
    fun jaGezegd() { vraagAi = false; scope.launch { verwerk() } }
    /** "Niet nu": over de keuze wordt niets bewaard. Een foto die nog nergens staat, verdwijnt met het blad. */
    fun nietNu() { vraagAi = false; open = false; if (foto == null) leeg() }

    fun bewaar() {
        val n = nakijk
        if (bezig != null || !heeftFoto || rij == null && n == null) return
        // Eerst helemaal opbouwen, dan pas vastleggen: klopt een product niet, dan blijft de lijst open.
        if (rij == null) try { rij = bouw(n!!) } catch (f: AppFout) { n!!.fout = f.tekst; return }
        bezig = Bezig.OPSLAAN; fout = null; wachtOpNet = false; schrijf()
        scope.launch {
            try {
                val data = rij!!; val id = foto!!; val dag = data["datum"].tekst.orEmpty()
                if (rijId == null) {
                    // Kwam de maaltijd al aan (het antwoord ging verloren), dan is dat de rij.
                    val bestaand = try { Rest(kern.sessie).lees("nutrition_logs", mapOf("user_id" to "eq.$wie", "log_date" to "eq.$dag", "select" to "id,data")).firstOrNull { it["data"]["asset_id"].tekst == id } }
                        catch (f: AppFout) { if (Wachtrij.geenVerbinding(f)) null else throw f }
                    // Wacht ze nog op het toestel, dan telt wat daar staat: de klant kan er intussen iets aan gewijzigd hebben.
                    val nieuw = kern.wachtrij.items.value.firstOrNull { it.requestId == aanvraag }?.rij ?: buildJsonObject { put("user_id", wie); put("log_date", dag); put("request_id", aanvraag); put("data", data) }
                    rijId = bestaand?.get("id") ?: when (val uit = kern.wachtrij.bewaar("nutrition_logs", nieuw)) {
                        is Uitkomst.Bewaard -> uit.rij["id"]
                        // Geen verbinding: de maaltijd wacht op het toestel. De foto koppelen kan pas als de server ze heeft.
                        is Uitkomst.Wacht -> { fout = Wachtrij.wachtTekst("nutrition_logs"); wachtOpNet = true; bewaard(dag, false, open); return@launch }
                    } ?: throw AppFout(t("Opslaan werd niet bevestigd. Probeer opnieuw."))
                    schrijf()
                }
                media("attach", "asset_id" to js(id), "nutrition_log_id" to rijId!!)
                val nog = open
                leeg(); open = false; bewaard(dag, true, nog)
            } catch (f: AppFout) {
                fout = t("Opslaan nog niet volledig bevestigd: {fout}. Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", "fout" to f.tekst.trimEnd('.'))
            } finally { bezig = null }
        }
    }

    /** De wachtrij verstuurde een maaltijd die op verbinding wachtte: nu kan de foto eraan. */
    fun naVersturen() { if (rij != null && bezig == null && !open) bewaar() }
    /** De klant haalde de maaltijd weg terwijl ze nog wachtte: de lijst is weer gewoon een voorstel. Geeft terug of dat zo was. */
    fun losVan(asset: String?): Boolean {
        if (asset == null || asset != foto || rijId != null || rij == null) return false
        rij = null; fout = null; aanvraag = UUID.randomUUID().toString(); schrijf(); return true
    }

    /** Alleen een foto die nog niet bij een maaltijd hoort, kan hier weg. */
    fun gooiWeg() {
        if (!magFotoActies) return
        bezig = Bezig.VERWIJDEREN; fout = null
        scope.launch {
            try { foto?.let { media("delete", "asset_id" to js(it)) }; leeg(); open = false }
            catch (f: AppFout) { bevestigWeg = false; fout = t("Foto verwijderen mislukt: {fout}. Je foto is nog niet weg; probeer opnieuw.", "fout" to f.tekst.trimEnd('.')) }
            finally { bezig = null }
        }
    }

    // --- de maaltijd zoals ze bewaard wordt (mealPhotoPayload)

    private fun bouw(n: VoedingNakijk): JsonObject {
        val id = foto; val plaats = pad
        if (id == null || plaats == null) throw AppFout(t("Upload en controleer eerst je foto."))
        val naam = n.naam.trim().ifEmpty { throw AppFout(t("Geef je maaltijd een naam.")) }
        // De klant keek elke portie na voor hij ze bewaarde.
        val items = n.items().map { JsonObject(it + ("edited" to JsonPrimitive(true))) }
        return buildJsonObject {
            put("asset_id", id); put("photoPath", plaats); putJsonArray("items") { items.forEach(::add) }
            put("maaltijd", maaltijd.sleutel); put("datum", datum); put("name", naam.take(200)); put("remember", n.onthoud)
        }
    }

    // --- de server

    private suspend fun media(actie: String, vararg velden: Pair<String, JsonElement>): JsonElement =
        try { Api(kern.sessie).post("media/$actie", JsonObject(mapOf(*velden)), 45) }
        catch (f: AppFout) {
            throw if (f.status == null) AppFout(t("De fotoactie is niet bevestigd. Controleer je verbinding en probeer opnieuw."))
            else if (f.code == null && f.status != 401) AppFout(t("De fotoactie kon niet worden voltooid. Probeer opnieuw."), f.status) else f
        }

    private suspend fun herken(code: String): JsonElement =
        try { Api(kern.sessie).post("ai/meal", buildJsonObject { put("request_id", code); put("asset_id", foto); put("consent", true) }, 60) }
        catch (f: AppFout) {
            throw if (f.status == null) AppFout(t("De AI-aanvraag is niet bevestigd. Controleer je verbinding en probeer opnieuw."))
            else if (f.code == null && f.status != 401) AppFout(t("De AI kon geen voorstel maken. Probeer opnieuw."), f.status) else f
        }

    /** Reserveren, de foto naar de opslag sturen, en de server laten nakijken (zoals uploadMealPhoto). */
    private suspend fun stuurOp(data: ByteArray): Pair<String, String> {
        fun klaar(j: JsonElement?) = j["state"].tekst in setOf("ready", "attached")
        val plek = media("reserve", "request_id" to js(aanvraag), "content_type" to js("image/jpeg"), "byte_size" to JsonPrimitive(data.size))
        val id = plek["id"].tekst; val plaats = plek["path"].tekst
        if (id == null || plaats == null || plek["owner_id"].tekst != wie || !plaats.startsWith("$wie/") || ".." in plaats) throw AppFout(t("De uploadbestemming kon niet veilig bevestigd worden."))
        if (klaar(plek)) return id to plaats
        // Alleen toevoegen: na een verloren antwoord kan het bestand er al staan. De controle hieronder beslist.
        if (plek["state"].tekst == "reserved") try { stuurBytes(data, plaats) } catch (_: AppFout) { /* de controle beslist */ }
        if (!klaar(media("complete", "asset_id" to js(id), "request_id" to js(aanvraag)))) throw AppFout(t("Je foto wordt nog verwerkt. Probeer de status opnieuw."), 409)
        return id to plaats
    }

    private suspend fun stuurBytes(data: ByteArray, plaats: String) {
        val config = kern.sessie.http.config()
        kern.sessie.http.doe(
            Request.Builder().url("${config.supabaseUrl}/storage/v1/object/nutrition-photos".toHttpUrl().newBuilder().addPathSegments(plaats).build())
                .header("apikey", config.sleutel).header("Authorization", "Bearer ${kern.sessie.geldigToken()}").header("Cache-Control", "max-age=0").header("x-upsert", "false")
                .post(data.toRequestBody("image/jpeg".toMediaType())).build(), 60,
        )
    }

    /** De foto op het scherm: van het toestel, en anders van de server. Lukt het niet, dan gaat al de rest gewoon door. */
    private suspend fun laadVoorbeeld() {
        if (voorbeeld != null) return
        val hier = withContext(Dispatchers.IO) { runCatching { bestand.readBytes() }.getOrNull()?.let(FotoBestand::voorScherm) }
        voorbeeld = hier ?: foto?.let { try { haalBeeld(kern, it) } catch (_: AppFout) { null } }
    }

    companion object {
        /** De voorvertoning van een foto die al in de opslag staat, met een adres dat kort geldig is. */
        suspend fun haalBeeld(kern: Kern, asset: String): Bitmap? {
            val adres = Api(kern.sessie).post("media/preview", buildJsonObject { put("asset_id", asset) }, 45)["url"].tekst?.toHttpUrlOrNull() ?: throw AppFout(t("De fotovoorvertoning kon niet worden bevestigd."), 502)
            val data = kern.sessie.http.bytes(Request.Builder().url(adres).header("Cache-Control", "no-store").build())?.takeIf { it.isNotEmpty() && it.size <= FotoBestand.HOOGSTENS }
            return withContext(Dispatchers.Default) { data?.let(FotoBestand::voorScherm) }
        }
    }
}
