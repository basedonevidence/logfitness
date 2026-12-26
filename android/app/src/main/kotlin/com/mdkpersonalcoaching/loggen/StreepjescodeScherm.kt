// Een streepjescode scannen, van een foto lezen of overtypen (22/12/2026, nr. 31). Gevonden: meteen het portieblad van dat
// product. De camera gaat pas aan na een tik, en dan pas vraagt Android om toegang. Weigert de klant, heeft het toestel geen
// camera of doet ze het niet, dan kan een foto of de cijfers onder de streepjes altijd nog. Zie VoedingCamera.swift.
package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.fastRoundToInt
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.concurrent.Executors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Wat er op het blad staat. `gevonden`: het product, om er een portie van te kiezen. */
class StreepjescodeStand(private val model: VoedingModel, private val gevonden: (Voedingsmiddel) -> Unit) {
    var cijfers by mutableStateOf(""); private set
    /** "Streepjescode lezen…" of "Product opzoeken…". */
    var bezig by mutableStateOf<String?>(null); private set
    var fout by mutableStateOf<String?>(null)
    /** Het product staat er niet: dan kan de klant het etiket zelf invullen. */
    var zelf by mutableStateOf(false); private set
    /** Telt op bij een nieuw begin: een antwoord op een eerdere vraag telt dan niet meer. */
    private var beurt = 0

    fun begin() { beurt++; cijfers = ""; bezig = null; fout = null; zelf = false }
    fun typ(nieuw: String) { cijfers = nieuw.take(20); fout = null; zelf = false }

    fun zoek(getypt: String = cijfers) {
        if (bezig != null) return
        fout = null; zelf = false
        val code = Streepjescode.code(getypt) ?: run { fout = t("Deze streepjescode klopt niet. Kijk de cijfers na."); return }
        cijfers = Streepjescode.schoon(getypt); bezig = t("Product opzoeken…"); val deze = ++beurt
        model.taak {
            try {
                val (product, status) = model.zoekCode(code)
                if (deze != beurt) return@taak
                bezig = null
                if (product != null) { gevonden(product); return@taak }
                zelf = true
                fout = when (status) {
                    "not_found" -> t("Dit product staat niet in Open Food Facts. Vul het etiket zelf in.")
                    "incomplete" -> t("Dit product staat in Open Food Facts zonder bruikbare voedingswaarden. Vul het etiket zelf in.")
                    else -> MERK_NIET
                }
            } catch (f: AppFout) { if (deze == beurt) { bezig = null; fout = f.alleenMetInternet() } }
        }
    }

    /** Een foto van de streepjes: lezen op het toestel, er gaat geen beeld weg. */
    fun leesFoto(context: Context, uri: Uri) {
        if (bezig != null) return
        fout = null; zelf = false; bezig = t("Streepjescode lezen…"); val deze = ++beurt
        model.taak {
            val beeld = withContext(Dispatchers.IO) { FotoBestand.lees(context, uri, 1600) }
            val code = beeld?.let { withContext(Dispatchers.Default) { Streepjescode.lees(it) } }
            if (deze != beurt) return@taak
            bezig = null
            when {
                beeld == null -> fout = t("De foto kon niet gelezen worden. Typ de cijfers onder de streepjes over.")
                code == null -> fout = t("Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over.")
                else -> zoek(code)
            }
        }
    }

    companion object { val MERK_NIET get() = t("Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.") }
}

/** Het camerabeeld: `gevonden` met de cijfers, `mislukt` als de camera niet start. Een test zet er iets stils voor in de plaats. */
val LocalCamerabeeld = staticCompositionLocalOf<@Composable (Modifier, (String) -> Unit, () -> Unit) -> Unit> { { modifier, gevonden, mislukt -> Camerabeeld(modifier, gevonden, mislukt) } }

/** Heeft dit toestel een camera? */
fun heeftCamera(context: Context) = context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
fun magCamera(context: Context) = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
fun openInstellingen(context: Context) { runCatching { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))) } }

/** `scan`: naar het camerabeeld. `zelfInvullen`: het etiket overtypen, enkel als dat hier kan. */
@Composable
fun StreepjescodeInhoud(stand: StreepjescodeStand, kruis: () -> Unit, scan: () -> Unit, zelfInvullen: (() -> Unit)?) {
    val context = LocalContext.current; val met = remember { heeftCamera(context) }
    var geweigerd by rememberSaveable { mutableStateOf(false) }
    val vraag = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { mag -> geweigerd = !mag; if (mag) scan() }
    val kies = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> uri?.let { stand.leesFoto(context.applicationContext, it) } }
    fun kiesFoto() = kies.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    val vrij = stand.bezig == null
    VoedingVenster(kruis, t("Streepjescode")) {
        VoedingUitleg(if (met) t("Richt de camera op de streepjes, of typ de cijfers eronder over.") else t("Neem een scherpe foto van de streepjes, of typ de cijfers eronder over."), Modifier.padding(top = 12.dp, bottom = 16.dp))
        if (met) {
            GeleKnop(t("Streepjescode scannen"), vrij) { stand.fout = null; if (magCamera(context)) scan() else vraag.launch(Manifest.permission.CAMERA) }
            Ruimte(8)
            VoedingKnop(t("Foto van de streepjescode kiezen"), Modifier.fillMaxWidth(), vrij, tik = ::kiesFoto)
        } else GeleKnop(t("Foto van de streepjescode"), vrij, tik = ::kiesFoto)
        if (geweigerd) {
            VoedingUitleg(t("De app mag de camera niet gebruiken. Geef toegang in Instellingen, of typ de cijfers onder de streepjes over."), Modifier.padding(top = 14.dp))
            PaginaLink(t("Open Instellingen")) { openInstellingen(context) }
        }
        VoedingLabel(t("Cijfers onder de streepjes"), Modifier.padding(top = 20.dp, bottom = 6.dp))
        VoedingVeld(stand.cijfers, t("Cijfers onder de streepjes"), hint = t("Bv. {voorbeeld}", "voorbeeld" to "5410000000000"), soort = KeyboardType.Number, zoek = { stand.zoek() }, wijzig = stand::typ)
        Ruimte(10)
        VoedingKnop(t("Product zoeken"), Modifier.fillMaxWidth(), vrij) { stand.zoek() }
        stand.bezig?.let { Row(Modifier.padding(top = 14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { VoedingDraaier(); VoedingUitleg(it) } }
        MeldingRegel(stand.fout, Modifier.padding(top = 14.dp))
        if (stand.zelf && zelfInvullen != null) { Ruimte(10); VoedingKnop(t("Etiket zelf invullen"), Modifier.fillMaxWidth(), tik = zelfInvullen) }
    }
}

/** Het camerabeeld, een stap boven Streepjescode. Een code, of een camera die niet start, brengt de klant daar terug. */
@Composable
fun StreepjescodeScanner(stand: StreepjescodeStand, terug: () -> Unit) =
    CameraVenster(terug, { code -> terug(); stand.zoek(code) }, { terug(); stand.fout = t("De camera start niet. Kies een foto van de streepjescode, of typ de cijfers over.") })

/** Het beeld met het gele kader, en het kruisje erop. */
@Composable
private fun CameraVenster(sluit: () -> Unit, gevonden: (String) -> Unit, mislukt: () -> Unit) = Box(Modifier.fillMaxSize().background(Color.Black)) {
    val beeld = LocalCamerabeeld.current; val scherm = LocalView.current
    beeld(Modifier.fillMaxSize(), { code -> scherm.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); gevonden(code) }, mislukt)
    Column(Modifier.align(Alignment.Center).padding(horizontal = 36.dp).fillMaxWidth(), Arrangement.spacedBy(18.dp), Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(150.dp).border(2.dp, Kleur.accent, RoundedCornerShape(14.dp)))
        Tekst(t("Hou de streepjescode in het kader."), 17.sp, Modifier.clip(RoundedCornerShape(10.dp)).background(Color.Black.copy(alpha = 0.55f)).padding(12.dp, 8.dp), Color.White, FontWeight.Medium, midden = true, regel = 23.sp)
    }
    Box(
        Modifier.align(Alignment.TopEnd).padding(14.dp).size(44.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f)).clickable(role = Role.Button, onClick = sluit).semantics { contentDescription = t("Camera sluiten") },
        Alignment.Center,
    ) { Kruis(Color.White, 14f) }
}

@Composable
private fun Camerabeeld(modifier: Modifier, gevonden: (String) -> Unit, mislukt: () -> Unit) {
    val context = LocalContext.current; val eigenaar = LocalLifecycleOwner.current
    val nu by rememberUpdatedState(gevonden); val weg by rememberUpdatedState(mislukt)
    val zicht = remember { PreviewView(context).apply { implementationMode = PreviewView.ImplementationMode.COMPATIBLE; scaleType = PreviewView.ScaleType.FILL_CENTER } }
    DisposableEffect(eigenaar) {
        val werker = Executors.newSingleThreadExecutor(); val hoofd = ContextCompat.getMainExecutor(context)
        var klaar = false; var beheer: ProcessCameraProvider? = null; var beurt = 0
        fun stop() { klaar = true; hoofd.execute { weg() } }
        val vraag = ProcessCameraProvider.getInstance(context)
        vraag.addListener({
            if (klaar) return@addListener
            try {
                val p = vraag.get().also { beheer = it }
                val welke = if (p.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
                val beeld = Preview.Builder().build().also { it.surfaceProvider = zicht.surfaceProvider }
                // Scherp genoeg voor dunne streepjes op armlengte, en klein genoeg om vlot te lezen.
                val maat = ResolutionSelector.Builder().setResolutionStrategy(ResolutionStrategy(android.util.Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build()
                val kijk = ImageAnalysis.Builder().setResolutionSelector(maat).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                kijk.setAnalyzer(werker) { frame ->
                    // Om de beurt recht en een kwart gedraaid: zo telt het ook als de streepjes rechtop staan.
                    val code = frame.use { if (klaar) null else runCatching { streepjes(it, if (beurt++ % 2 == 0) 0 else 90) }.getOrNull() }
                    if (code != null) hoofd.execute { if (!klaar) { klaar = true; nu(code) } }
                }
                p.unbindAll(); p.bindToLifecycle(eigenaar, welke, beeld, kijk)
            } catch (_: Exception) { stop() }
        }, hoofd)
        onDispose { klaar = true; runCatching { beheer?.unbindAll() }; werker.shutdown() }
    }
    AndroidView({ zicht }, modifier)
}

/** De code in dit beeld, als er een in het midden staat. */
private fun streepjes(frame: ImageProxy, extra: Int): String? {
    val y = frame.planes[0]; val buffer = y.buffer.apply { rewind() }; val vlak = ByteArray(buffer.remaining()).also { buffer.get(it) }
    // De laatste lijn kan korter zijn dan een volle rij.
    val hoog = minOf(frame.height, (vlak.size - frame.width) / y.rowStride + 1)
    val (licht, b, h) = Streepjescode.recht(vlak, frame.width, hoog, y.rowStride, frame.imageInfo.rotationDegrees + extra)
    // Enkel de band rond het kader: sneller, en een andere streepjescode in beeld telt niet mee.
    val deel = (h * 0.5f).fastRoundToInt(); val van = (h - deel) / 2
    return Streepjescode.lees(licht.copyOfRange(van * b, (van + deel) * b), b, deel)
}
