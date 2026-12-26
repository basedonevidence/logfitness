// Een deelkaart naar Instagram, TikTok, je foto's of iets anders brengen (gevraagd door Max op 23/12/2026). Instagram en
// TikTok staan er enkel als ze op het toestel staan; ze krijgen de kaart rechtstreeks, zonder sleutel van hun kant. Bewaren
// zet ze in Foto's. Vanaf Android 10 mag dat zonder toestemming; op een ouder toestel kiest de klant zelf waar ze komt.
package com.mdkpersonalcoaching.loggen

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** `pakketten`: hoe de app op een toestel heet; bij TikTok hangt dat van het land af. Ze staan ook in het manifest, anders ziet Android ze niet. */
enum class DeelApp(val naam: String, private val pakketten: List<String>) {
    INSTAGRAM("Instagram", listOf("com.instagram.android")), TIKTOK("TikTok", listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill"));

    /** De vraag om een afbeelding aan te nemen; null als de app niet op dit toestel staat. */
    fun vraag(context: Context): Intent? = pakketten.map { Intent(Intent.ACTION_SEND).setType("image/*").setPackage(it) }.firstOrNull { it.resolveActivity(context.packageManager) != null }
}

/** Waar de kaarten even staan om te delen. Uitloggen wist de map. */
fun deelMap(context: Context) = File(context.cacheDir, "delen")

private fun Bitmap.schrijf(naar: java.io.OutputStream) = naar.use { if (!compress(Bitmap.CompressFormat.PNG, 100, it)) throw IOException("geen afbeelding") }

/** Zet de kaart klaar voor een andere app, die ze enkel mag lezen. */
private suspend fun klaarzetten(context: Context, naam: String, beeld: Bitmap): Uri = withContext(Dispatchers.IO) {
    val bestand = File(deelMap(context).apply { mkdirs() }, naam)
    beeld.schrijf(bestand.outputStream())
    FileProvider.getUriForFile(context, "${context.packageName}.delen", bestand)
}
private fun Intent.met(kaart: Uri) = Intent(this).putExtra(Intent.EXTRA_STREAM, kaart).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri(null, kaart) }

/** In Foto's, in de map MDK. De foto verschijnt er pas als ze volledig is. */
@RequiresApi(Build.VERSION_CODES.Q)
private suspend fun inFotos(context: Context, naam: String, beeld: Bitmap) = withContext(Dispatchers.IO) {
    val fotos = context.contentResolver
    val plek = fotos.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, naam); put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/MDK"); put(MediaStore.Images.Media.IS_PENDING, 1)
    }) ?: throw IOException("geen plaats")
    try {
        beeld.schrijf(fotos.openOutputStream(plek) ?: throw IOException("geen plaats"))
        fotos.update(plek, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
    } catch (fout: Exception) { fotos.delete(plek, null, null); throw fout }
}

private const val BEWAREN = "bewaren"; private const val MEER = "meer"

/** De ronde knoppen onder een kaart. `beeld` is er pas als de kaart getekend is; tot dan doen ze niets. */
@Composable
fun DeelWegen(kaart: DeelKaart, beeld: Bitmap?, vandaag: String) {
    val context = LocalContext.current; val scope = rememberCoroutineScope(); val naam = "mdk-${kaart.soort.bestand}-$vandaag.png"
    val apps = remember { DeelApp.entries.mapNotNull { app -> app.vraag(context)?.let { app to it } } }
    var bezig by remember { mutableStateOf<String?>(null) }; var fout by remember(kaart.soort) { mutableStateOf("") }
    /** Wat al in je foto's staat: twee keer tikken geeft geen twee foto's. */
    val bewaard = remember { mutableStateListOf<DeelSoort>() }
    val nietBewaard = t("De kaart kon niet bewaard worden. Probeer het opnieuw.")

    /** Doet het werk van één knop; lukt het niet, dan staat er waarom. */
    fun doe(knop: String, anders: suspend () -> String = { nietBewaard }, werk: suspend () -> Unit) {
        if (bezig != null) return
        bezig = knop; fout = ""
        scope.launch {
            try { werk() } catch (weg: CancellationException) { throw weg } catch (_: Exception) { fout = try { anders() } catch (weg: CancellationException) { throw weg } catch (_: Exception) { nietBewaard } } finally { bezig = null }
        }
    }
    suspend fun meer(b: Bitmap) = context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("image/png").met(klaarzetten(context, naam, b)), kaart.hardop))
    @RequiresApi(Build.VERSION_CODES.Q)
    suspend fun bewaar(b: Bitmap) { if (kaart.soort !in bewaard) { inFotos(context, naam, b); bewaard += kaart.soort } }
    val nu by rememberUpdatedState(beeld)
    val zelfKiezen = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png")) { plek ->
        val b = nu
        if (plek != null && b != null) doe(BEWAREN) {
            withContext(Dispatchers.IO) {
                val opslag = context.contentResolver
                // Lukt het schrijven niet, dan blijft er geen leeg bestand achter.
                try { b.schrijf(opslag.openOutputStream(plek) ?: throw IOException("geen plaats")) } catch (f: Exception) { runCatching { DocumentsContract.deleteDocument(opslag, plek) }; throw f }
            }
            bewaard += kaart.soort
        }
    }

    Column {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(4.dp)) {
            val aan = beeld != null && bezig == null
            apps.forEach { (app, vraag) ->
                RondeKnop(app.naam, aan, bezig == app.name, { merk(app) }) {
                    beeld?.let { b ->
                        // Gaat de app niet open, dan is je kaart niet weg: ze staat in je foto's, of je kiest zelf een andere app.
                        doe(app.name, { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) { bewaar(b); t("{app} ging niet open. Je kaart staat in je foto’s.", "app" to app.naam) } else { meer(b); "" } }) { context.startActivity(vraag.met(klaarzetten(context, naam, b))) }
                    }
                }
            }
            val klaar = kaart.soort in bewaard
            RondeKnop(if (klaar) t("Bewaard") else t("Bewaren"), aan, bezig == BEWAREN, { if (klaar) vink() else omlaag() }, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                beeld?.let { b -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) doe(BEWAREN) { bewaar(b) } else if (!klaar) try { zelfKiezen.launch(naam) } catch (_: ActivityNotFoundException) { fout = nietBewaard } }
            }
            RondeKnop(t("Meer"), aan, bezig == MEER, { deelTeken(Kleur.tekst) }) { beeld?.let { b -> doe(MEER) { meer(b) } } }
        }
        VlakFout(fout)
    }
}

/** Een ronde knop met haar naam eronder. */
@Composable
private fun RowScope.RondeKnop(naam: String, aan: Boolean, bezig: Boolean, teken: DrawScope.() -> Unit, modifier: Modifier = Modifier, tik: () -> Unit) = Column(
    modifier.weight(1f).clip(RoundedCornerShape(14.dp)).clickable(aan, role = Role.Button, onClick = tik).padding(vertical = 3.dp), Arrangement.spacedBy(7.dp), Alignment.CenterHorizontally,
) {
    Box(Modifier.size(60.dp).background(Color(0xFF262626), CircleShape).border(1.dp, Vlak.knopRand, CircleShape), Alignment.Center) { if (bezig) Draaier() else Canvas(Modifier.size(27.dp)) { scale(size.width / 24, size.height / 24, Offset.Zero) { teken() } } }
    NaamOnder(naam)
}

// De tekens, elk op een veld van 24 bij 24.

private fun DrawScope.streken(kleur: Color, dik: Float, lijnen: Path.() -> Unit) = drawPath(Path().apply(lijnen), kleur, style = Stroke(dik, cap = StrokeCap.Round, join = StrokeJoin.Round))
/** Een pijl die uit een bakje komt: het teken om iets te delen. */
fun DrawScope.deelTeken(kleur: Color) = streken(kleur, 1.8f) { moveTo(12f, 15f); lineTo(12f, 3.5f); moveTo(7.5f, 8f); lineTo(12f, 3.5f); lineTo(16.5f, 8f); moveTo(5f, 12.5f); lineTo(5f, 20f); lineTo(19f, 20f); lineTo(19f, 12.5f) }
/** Een pijl omlaag naar een streep: bewaren op je toestel. */
private fun DrawScope.omlaag() = streken(Kleur.tekst, 1.8f) { moveTo(12f, 4f); lineTo(12f, 15.5f); moveTo(7f, 10.5f); lineTo(12f, 15.5f); lineTo(17f, 10.5f); moveTo(5.5f, 20f); lineTo(18.5f, 20f) }
private fun DrawScope.vink() = streken(Kleur.accent, 2.2f) { moveTo(5f, 12.8f); lineTo(9.8f, 17.6f); lineTo(19f, 7f) }

private val tiktok by lazy {
    PathParser().parsePathString("M12.525 0.02c1.31-0.02 2.61-0.01 3.91-0.02 0.08 1.53 0.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79l0 4.03c-1.44-0.05-2.89-0.35-4.2-0.97-0.57-0.26-1.1-0.59-1.62-0.93-0.01 2.92 0.01 5.84-0.02 8.75-0.08 1.4-0.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43 0.08-2.86-0.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-0.02-0.5-0.03-1-0.01-1.49 0.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72 0.02 1.48-0.04 2.96-0.04 4.44-0.99-0.32-2.15-0.23-3.02 0.37-0.63 0.41-1.11 1.04-1.36 1.75-0.21 0.51-0.15 1.07-0.14 1.61 0.24 1.64 1.82 3.02 3.5 2.87 1.12-0.01 2.19-0.66 2.77-1.61 0.19-0.33 0.4-0.67 0.41-1.06 0.1-1.79 0.06-3.57 0.07-5.36 0.01-4.03-0.01-8.05 0.02-12.07z").toPath()
}
/** Het merkteken van Instagram of TikTok, in het wit. */
private fun DrawScope.merk(app: DeelApp) = when (app) {
    DeelApp.TIKTOK -> drawPath(tiktok, Kleur.tekst)
    DeelApp.INSTAGRAM -> {
        drawRoundRect(Kleur.tekst, Offset(2f, 2f), Size(20f, 20f), CornerRadius(6f), Stroke(2f))
        drawCircle(Kleur.tekst, 4.7f, Offset(12f, 12f), style = Stroke(2f)); drawCircle(Kleur.tekst, 1.3f, Offset(17.4f, 6.6f))
    }
}
