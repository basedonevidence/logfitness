// Een foto doorsturen naar Jouw MDK'tje (werklijst van 22/12/2026, nr. 31): kiezen in de fotokiezer van Android of nemen
// met de camera van het toestel, rechtzetten, verkleinen en klaarzetten bij de vraag.
//   - De fotokiezer geeft de app enkel de foto die de klant aantikt; daar is geen toestemming voor nodig.
//   - De camera-app van het toestel neemt de foto. Staat het camerarecht in het manifest (de streepjescodelezer van
//     Voeding vraagt het), dan wil Android dat de klant het eerst geeft, ook voor die andere app. Zonder dat recht in
//     het manifest hoeft er niets gevraagd te worden.
//   - De foto staat enkel in het geheugen zolang de chat open is. In het bewaarde gesprek staat later alleen wat de
//     server erop zag, zoals op de iPhone en web.
package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** De foto die klaarstaat om te versturen: `jpeg` gaat mee, `beeld` is de kleine versie voor op het scherm. */
class ChatBijlage(val jpeg: ByteArray, val beeld: ImageBitmap) {
    val dataUrl get() = ChatBeeld.BEGIN + Base64.encodeToString(jpeg, Base64.NO_WRAP)
}

object ChatBeeld {
    const val BEGIN = "data:image/jpeg;base64,"
    /** Zoveel tekens aanvaardt de server hoogstens voor een foto. */
    const val MAX_TEKENS = 1_400_000
    private const val OP_SCHERM = 800

    /** Leest een foto en maakt ze klaar. Niet op de hoofdthread: een grote foto duurt even. */
    fun maak(open: () -> InputStream?): ChatBijlage {
        val foto = lees(open) ?: throw AppFout(t("Deze foto kan niet gelezen worden. Kies een andere foto."))
        var jpeg = jpeg(foto, 80)
        // Blijft de foto te groot voor één verzoek, dan nog een maat kleiner.
        if (tekens(jpeg) > MAX_TEKENS) jpeg = jpeg(kleiner(foto, 1000), 70)
        if (tekens(jpeg) > MAX_TEKENS) throw AppFout(t("Deze foto is te groot. Kies een andere foto."))
        return ChatBijlage(jpeg, kleiner(foto, OP_SCHERM).asImageBitmap())
    }

    private fun tekens(jpeg: ByteArray) = BEGIN.length + (jpeg.size + 2) / 3 * 4
    private fun jpeg(beeld: Bitmap, kwaliteit: Int) = ByteArrayOutputStream().also { beeld.compress(Bitmap.CompressFormat.JPEG, kwaliteit, it) }.toByteArray()

    /** De foto rechtop, hoogstens `zijde` aan de langste kant. Leeg als het geen leesbare foto is. */
    private fun lees(open: () -> InputStream?, zijde: Int = 1600): Bitmap? = try {
        val maat = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open()?.use { BitmapFactory.decodeStream(it, null, maat) }
        val lang = max(maat.outWidth, maat.outHeight)
        if (lang <= 0) null else {
            // Al bij het lezen kleiner: een foto van 50 megapixel hoeft nooit volledig in het geheugen.
            val stap = generateSequence(1) { it * 2 }.first { lang / (it * 2) < zijde }
            val stand = runCatching { open()?.use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) } }.getOrNull()
            open()?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = stap }) }?.let { teken(it, stand ?: ExifInterface.ORIENTATION_NORMAL, zijde) }
        }
    } catch (_: Exception) { null } catch (_: OutOfMemoryError) { null }

    private fun kleiner(beeld: Bitmap, zijde: Int) = if (max(beeld.width, beeld.height) <= zijde) beeld else teken(beeld, ExifInterface.ORIENTATION_NORMAL, zijde)

    /** Draaien zoals de camera het vroeg, verkleinen, en op wit: een schermafbeelding kan doorzichtige stukken hebben. */
    private fun teken(bron: Bitmap, stand: Int, zijde: Int): Bitmap {
        val vorm = Matrix().apply {
            when (stand) {
                ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(270f)
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(270f); postScale(-1f, 1f) }
            }
        }
        val vak = RectF(0f, 0f, bron.width.toFloat(), bron.height.toFloat()).also(vorm::mapRect)
        val factor = min(1f, zijde / max(vak.width(), vak.height()))
        vorm.postTranslate(-vak.left, -vak.top); vorm.postScale(factor, factor)
        val uit = Bitmap.createBitmap((vak.width() * factor).roundToInt().coerceAtLeast(1), (vak.height() * factor).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        Canvas(uit).apply { drawColor(android.graphics.Color.WHITE); drawBitmap(bron, vorm, Paint(Paint.FILTER_BITMAP_FLAG)) }
        return uit
    }
}

/** De twee wegen naar een foto. `camera` is leeg op een toestel zonder camera: dan blijft enkel de fotokiezer over. */
class ChatFotoWegen(val bibliotheek: () -> Unit, val camera: (() -> Unit)?)

/** `gekozen` krijgt hoe de foto te openen is, en wat er daarna opgeruimd mag worden. */
@Composable
fun chatFotoWegen(gekozen: (open: () -> InputStream?, klaar: () -> Unit) -> Unit, fout: (String) -> Unit): ChatFotoWegen {
    val context = LocalContext.current
    /** Waar de camera schrijft. Bewaard, want Android mag de app intussen stoppen. */
    var pad by rememberSaveable { mutableStateOf<String?>(null) }
    val kiezer = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) gekozen({ context.contentResolver.openInputStream(uri) }) { } }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { gelukt ->
        val bestand = pad?.let(::File); pad = null
        if (bestand != null) { if (gelukt || bestand.length() > 0) gekozen({ bestand.inputStream() }) { bestand.delete() } else bestand.delete() }
    }
    fun neem() {
        val bestand = File(deelMap(context).apply { mkdirs() }, "foto-${UUID.randomUUID()}.jpg")
        pad = bestand.path
        try { camera.launch(adres(context, bestand)) } catch (_: ActivityNotFoundException) { pad = null; fout(t("De camera opent niet. Kies een foto uit je bibliotheek.")) }
    }
    val recht = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ja ->
        if (ja) neem() else fout(t("De app mag je camera niet gebruiken. Zet dat aan bij de instellingen van je toestel, of kies een foto uit je bibliotheek."))
    }
    return ChatFotoWegen(
        { kiezer.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) null else ({ if (moetVragen(context)) recht.launch(Manifest.permission.CAMERA) else neem() }),
    )
}

private fun adres(context: Context, bestand: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.delen", bestand)

/** Staat het camerarecht in het manifest en gaf de klant het nog niet, dan moet het eerst gevraagd worden. */
private fun moetVragen(context: Context): Boolean {
    val gevraagd = runCatching { context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions }.getOrNull().orEmpty()
    return Manifest.permission.CAMERA in gevraagd && context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
}
