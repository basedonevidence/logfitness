// De maaltijdfoto op het scherm (22/12/2026, nr. 31), zoals FotoScherm.swift: waar de foto vandaan komt, het blad met wat
// AI herkende, en de foto bij een maaltijd die al in de dag staat. De regels staan in FotoModel.kt.
package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import java.io.File

/** Het bestand waarin de camera-app haar foto schrijft. Ze gaat weg zodra ze verkleind is, en bij het uitloggen. */
private fun cameraBestand(context: Context) = File(deelMap(context).apply { mkdirs() }, "maaltijdfoto.jpg")
private fun cameraAdres(context: Context): Uri = FileProvider.getUriForFile(context, "${context.packageName}.delen", cameraBestand(context))

/**
 * Hoort bij de pagina, niet bij het blad: zo komt een foto goed terecht als Android de app even weglegde voor de camera.
 * `inBlad`: het blad van de maaltijd staat open, en toont de foto dan zelf als een stap (VoedingZoekBlad.kt).
 */
@Composable
fun FotoPlek(foto: FotoModel, inBlad: Boolean) {
    val context = LocalContext.current; val app = context.applicationContext
    // De dag en de maaltijd gaan mee over een herstart van het scherm: "2026-12-22|lunch".
    var voor by rememberSaveable { mutableStateOf("") }
    var geweigerd by rememberSaveable { mutableStateOf(false) }
    var fout by rememberSaveable { mutableStateOf<String?>(null) }
    fun kies(uri: Uri, tijdelijk: File? = null) { val delen = voor.split('|'); foto.kies(app, uri, delen[0].ifEmpty { Opmaak.vandaag() }, Maaltijd.van(delen.getOrNull(1)), tijdelijk) }
    val neem = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { gelukt -> if (gelukt) kies(cameraAdres(app), cameraBestand(app)) else cameraBestand(app).delete() }
    val blader = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> uri?.let { kies(it) } }
    fun startCamera() { try { neem.launch(cameraAdres(context)); foto.kiezen = null } catch (_: Exception) { fout = t("De camera start niet. Kies een foto uit je bibliotheek.") } }
    val vraag = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { mag -> geweigerd = !mag; if (mag) startCamera() }
    fun startBibliotheek() { blader.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)); foto.kiezen = null }

    if (foto.open && !inBlad) Blad(foto::sluit, t("Je maaltijdfoto")) { FotoBlad(foto) }
    val kiezen = foto.kiezen ?: return
    val camera = remember { heeftCamera(context) }
    LaunchedEffect(kiezen) { voor = "${kiezen.first}|${kiezen.second.sleutel}"; geweigerd = false; fout = null; if (!camera) startBibliotheek() }
    // Zonder camera gaat de bibliotheek meteen open.
    if (camera) VraagBlad({ foto.kiezen = null }, t("Foto toevoegen")) {
        MeldingRegel(fout)
        if (geweigerd) {
            VoedingUitleg(t("De app mag de camera niet gebruiken. Geef toegang in Instellingen, of kies een foto uit je bibliotheek."))
            PaginaLink(t("Open Instellingen")) { openInstellingen(context) }
        }
        GeleKnop(t("Foto nemen")) { fout = null; if (magCamera(context)) startCamera() else vraag.launch(Manifest.permission.CAMERA) }
        Knop(t("Kies uit je bibliotheek"), tik = ::startBibliotheek)
        StilleKnop(t("Annuleren")) { foto.kiezen = null }
    }
}

/** Het beeld, helemaal zichtbaar op een donker vlak. */
@Composable
private fun Beeld(b: Bitmap, modifier: Modifier) = Image(remember(b) { b.asImageBitmap() }, t("Je maaltijdfoto"), modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0xFF111111)), contentScale = ContentScale.Fit)

/** Van "Uploaden…" tot "Bevestig porties". */
@Composable
fun FotoBlad(foto: FotoModel, kruis: () -> Unit = foto::sluit) = VoedingVenster(kruis, foto.titel, foto.onder) {
    Ruimte(12)
    foto.voorbeeld?.let { Beeld(it, Modifier.height(200.dp)); Ruimte(14) }
    if (foto.vraagAi) { VoedingToestemmingVraag(foto.mag, true, foto::nietNu, foto::jaGezegd); return@VoedingVenster }
    if (foto.bezig != null) Row(Modifier.padding(vertical = 6.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { VoedingDraaier(); VoedingUitleg(foto.bezigTekst) }
    if (foto.magFotoActies) {
        if (foto.bevestigWeg) {
            Tekst(if (foto.nakijk != null) t("Foto verwijderen? Alleen deze foto en de herkende porties gaan weg. Er is nog geen maaltijd opgeslagen.") else t("Foto verwijderen? Alleen deze foto gaat weg. Er is nog geen maaltijd opgeslagen."), 16.sp, regel = 22.sp)
            Ruimte(10)
            Knop(t("Ja, foto verwijderen"), rood = true, tik = foto::gooiWeg)
            StilleKnop(t("Behouden")) { foto.bevestigWeg = false }
        } else VoedingRaster(Modifier.padding(bottom = 4.dp)) {
            VoedingKnop(if (foto.heeftFoto) t("Andere foto kiezen") else t("Foto kiezen"), tik = foto::kiesAndere)
            if (foto.heeftFoto) VoedingKnop(t("Foto verwijderen")) { foto.bevestigWeg = true }
        }
    }
    MeldingRegel(foto.fout, Modifier.padding(top = 10.dp), if (foto.wachtOpNet) Melding.Soort.INFO else Melding.Soort.FOUT)
    // Een foto van een andere dag die nog klaarstond: zeg waar ze terechtkomt.
    if (foto.heeftFoto && foto.datum != Opmaak.vandaag()) VoedingUitleg(t("Deze maaltijd komt op {dag}.", "dag" to VoedingTekst.dagInZin(foto.datum)), Modifier.padding(top = 10.dp))
    val lijst = foto.nakijk
    if (foto.nakijken && lijst != null) {
        Ruimte(12)
        VoedingNakijkLijst(
            lijst, t("Geschatte waarden. Controleer de porties.") + if (lijst.note.isEmpty()) "" else " ${lijst.note}", t("Houd minstens één ingrediënt over of neem de foto opnieuw."),
            foto.maaltijd, foto::kiesMaaltijd, foto.bezig != null, klaar = foto::bewaar,
        )
    } else if (foto.bezig == null && foto.heeftFoto && !foto.bevestigWeg) { Ruimte(14); GeleKnop(t("Opnieuw proberen"), tik = foto::opnieuw) }
}

/** De foto bij een maaltijd die al in de dag staat. */
@Composable
fun MaaltijdfotoBlad(kern: Kern, regel: VoedingRegel, naam: String, sluit: () -> Unit) = Blad(sluit, t("Je maaltijdfoto")) {
    var beurt by remember { mutableIntStateOf(0) }
    var beeld by remember { mutableStateOf<Bitmap?>(null) }
    var fout by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(beurt) {
        fout = null
        try { beeld = FotoModel.haalBeeld(kern, regel.foto.orEmpty()); if (beeld == null) fout = t("Deze maaltijdfoto is niet beschikbaar voor je account.") } catch (f: AppFout) { fout = f.alleenMetInternet() }
    }
    VoedingVenster(sluit, t("Je maaltijdfoto"), naam) {
        Ruimte(14)
        beeld?.let { Beeld(it, Modifier.heightIn(max = MAX_HOOG)) }
        fout?.let { MeldingRegel(it); Ruimte(12); VoedingKnop(t("Opnieuw proberen"), Modifier.fillMaxWidth()) { beurt++ } }
        if (beeld == null && fout == null) Row(Modifier.padding(vertical = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { VoedingDraaier(); VoedingUitleg(t("Foto laden…")) }
    }
}
private val MAX_HOOG: Dp = 460.dp
