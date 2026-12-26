// Een blad dat van onderen over de app schuift, zoals het onderste venster van de web-app. De bladen staan in de
// schil (BladenPlek), boven het menu; het laatst geopende ligt bovenaan. De terugknop en een veeg naar rechts sluiten eerst
// het blad (TerugVegen.kt); heeft het blad stappen, dan gaan ze eerst die stappen terug.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.launch

private class OpenBlad(val teken: @Composable () -> Unit)
private val LocalBladen = compositionLocalOf<SnapshotStateList<OpenBlad>> { error("Een blad hoort binnen BladenPlek") }

@Composable
fun BladenPlek(inhoud: @Composable () -> Unit) {
    val bladen = remember { mutableStateListOf<OpenBlad>() }
    // Wat onder een blad ligt, bestaat even niet voor een schermlezer, en de terugknop is er niet voor.
    @Composable fun laag(bedekt: Boolean, teken: @Composable () -> Unit) =
        Box(if (bedekt) Modifier.fillMaxSize().clearAndSetSemantics { } else Modifier.fillMaxSize()) { CompositionLocalProvider(LocalBedekt provides bedekt, content = teken) }
    CompositionLocalProvider(LocalBladen provides bladen) {
        Box(Modifier.fillMaxSize()) {
            laag(bladen.isNotEmpty(), inhoud)
            bladen.forEachIndexed { i, blad -> key(blad) { laag(i != bladen.lastIndex, blad.teken) } }
        }
    }
}

/** `laag`: het blad is maar zo hoog als zijn inhoud (een korte vraag). Anders vult het het scherm. `glijdt`: zie Veeg. */
@Composable
fun Blad(sluit: () -> Unit, naam: String, laag: Boolean = false, glijdt: Boolean = true, inhoud: @Composable () -> Unit) {
    val bladen = LocalBladen.current
    val nu = rememberUpdatedState(inhoud)
    val dicht = rememberUpdatedState(sluit); val schuift = rememberUpdatedState(glijdt)
    // Een pagina die tijdens een veeg onder een andere ligt, opent haar blad nog niet.
    val onder = LocalOnder.current
    DisposableEffect(onder) {
        if (onder) return@DisposableEffect onDispose { }
        val blad = OpenBlad {
            val veeg = rememberVeeg(Unit, kan = true, glijdt = schuift.value) { dicht.value() }
            SysteemTerug(veeg, !LocalBedekt.current)
            val omhoog = remember { Animatable(1f) }
            val sleep = remember { Animatable(0f) }
            val scope = rememberCoroutineScope()
            val ver = with(LocalDensity.current) { 90.dp.toPx() }
            LaunchedEffect(Unit) { omhoog.animateTo(0f, tween(220)) }
            Box(Modifier.fillMaxSize().vegen(veeg)) {
                Box(Modifier.fillMaxSize().graphicsLayer { alpha = (1 - omhoog.value) * (1 - veeg.deel) }.background(Color.Black.copy(alpha = 0.6f)).pointerInput(Unit) { detectTapGestures { dicht.value() } })
                Box(Modifier.fillMaxSize().statusBarsPadding().padding(top = 10.dp), Alignment.BottomCenter) {
                    Column(
                        (if (laag) Modifier.fillMaxWidth() else Modifier.fillMaxSize()).graphicsLayer { translationY = omhoog.value * size.height + sleep.value }.boven(veeg)
                            .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)).background(VoedingKleur.blad).pointerInput(Unit) { detectTapGestures { } }
                            .semantics { paneTitle = naam }.navigationBarsPadding().imePadding(),
                    ) {
                        // Het streepje bovenaan: naar beneden trekken sluit het blad, zoals een tik ernaast.
                        Box(
                            Modifier.fillMaxWidth().height(22.dp).draggable(
                                rememberDraggableState { d -> scope.launch { sleep.snapTo((sleep.value + d).coerceAtLeast(0f)) } }, Orientation.Vertical,
                                // Blijft het blad open (er klopt iets niet in wat je typte), dan veert het terug.
                                onDragStopped = { vaart -> if (sleep.value > ver || vaart > ver * 12) dicht.value(); sleep.animateTo(0f) },
                            ),
                            Alignment.Center,
                        ) { Box(Modifier.size(40.dp, 4.dp).clip(CircleShape).background(Color(0xFF555555))) }
                        nu.value()
                    }
                }
            }
        }
        bladen += blad
        onDispose { bladen -= blad }
    }
}

/**
 * Een blad waarin de klant iets invult dat pas met een knop bewaard wordt. Staat er iets in wat nog niet bewaard is
 * (`gewijzigd`), dan vraagt het eerst of hij wil stoppen: bij een veeg, de terugknop, naar beneden trekken, een tik ernaast
 * en het kruisje. Terwijl het bewaart (`bezig`), werkt enkel het kruisje, en dan zonder vraag: het bewaren loopt door.
 * `inhoud` krijgt wat het kruisje doet.
 */
@Composable
fun InvulBlad(sluit: () -> Unit, naam: String, gewijzigd: Boolean, bezig: Boolean, laag: Boolean = false, inhoud: @Composable (kruis: () -> Unit) -> Unit) {
    var stoppen by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val kruis = { if (gewijzigd && !bezig) { focus.clearFocus(); stoppen = true } else sluit() }
    Blad({ if (!bezig) kruis() }, naam, laag, glijdt = !gewijzigd && !bezig) { inhoud(kruis) }
    if (stoppen) VraagBlad({ stoppen = false }, t("Stoppen zonder te bewaren?")) {
        Tekst(t("Wat je hier invulde, gaat verloren."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
        GeleKnop(t("Verder invullen")) { stoppen = false }
        Knop(t("Niet bewaren"), rood = true, tik = sluit)
    }
}

/** Staat dit blad er nog? Wat het in het model startte, loopt door als de klant het intussen sluit. */
@Composable
fun rememberNogOpen(): () -> Boolean {
    val open = remember { AtomicBoolean(true) }
    DisposableEffect(open) { onDispose { open.set(false) } }
    return open::get
}

/** De gewone opbouw: een kop met een kruisje en een inhoud die scrolt, met eventueel iets vast onderaan. */
@Composable
fun BladInhoud(sluit: () -> Unit, titel: String, label: String? = null, vast: (@Composable () -> Unit)? = null, inhoud: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxSize()) {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 24.dp)) {
        BladKop(sluit, titel, label)
        inhoud()
    }
    if (vast != null) Box(Modifier.padding(20.dp, 12.dp)) { vast() }
}

/** Een korte vraag onderaan het scherm: een blad zo hoog als zijn inhoud. Een tik ernaast, het streepje en de terugknop sluiten het. */
@Composable
fun VraagBlad(sluit: () -> Unit, titel: String, inhoud: @Composable ColumnScope.() -> Unit) = Blad(sluit, titel, laag = true) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, bottom = 20.dp), Arrangement.spacedBy(12.dp)) {
        Tekst(titel, 20.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 26.sp)
        inhoud()
    }
}

@Composable
fun BladKop(sluit: () -> Unit, titel: String, label: String? = null) = Column {
    Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Tekst(label.orEmpty(), 14.sp, Modifier.weight(1f), Kleur.dim, FontWeight.SemiBold, regel = 19.sp)
        Box(Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = sluit).semantics { contentDescription = t("Sluiten") }, Alignment.Center) { Kruis(Kleur.dim, 15.dp.value) }
    }
    Tekst(titel, 38.sp, Modifier.semantics { heading() }, familie = Letter.kop, regel = 40.sp, regels = 3)
}

@Composable
fun Kruis(kleur: Color, maat: Float) = Canvas(Modifier.size(maat.dp)) {
    drawLine(kleur, Offset.Zero, Offset(size.width, size.height), 2.dp.toPx(), StrokeCap.Round)
    drawLine(kleur, Offset(size.width, 0f), Offset(0f, size.height), 2.dp.toPx(), StrokeCap.Round)
}

@Composable
fun Ruimte(hoog: Int = 0, breed: Int = 0) = Spacer(Modifier.height(hoog.dp).width(breed.dp))

// --- de knoppen en regels die elk scherm gebruikt (schetsen van 22/12/2026, zelfde maten als Bouwstenen.swift)
// Schrijf de tekst gewoon ("Bewaren"), niet in hoofdletters. De hoogte is een minimum: bij grote letters groeit de knop mee.

/** De hoofdknop: geel, vet. Hoogstens één per scherm. `naam`: wat een schermlezer zegt als de tekst op zich niet volstaat. */
@Composable
fun GeleKnop(tekst: String, aan: Boolean = true, naam: String? = null, tik: () -> Unit) = Box(
    Modifier.fillMaxWidth().alpha(if (aan) 1f else 0.5f).clip(KNOP).background(Kleur.accent).clickable(aan, role = Role.Button, onClick = tik)
        .then(if (naam == null) Modifier else Modifier.semantics { contentDescription = naam }).heightIn(min = 56.dp).padding(14.dp, 8.dp),
    Alignment.Center,
) { Tekst(tekst, 18.sp, kleur = Kleur.opGeel, gewicht = FontWeight.Bold, midden = true, regel = 23.sp) }

/** De gewone knop naast of onder de hoofdknop: doorzichtig met een dunne rand. `rood` voor iets wat je niet terugdraait. */
@Composable
fun Knop(tekst: String, aan: Boolean = true, rood: Boolean = false, tik: () -> Unit) = Box(
    Modifier.fillMaxWidth().alpha(if (aan) 1f else 0.5f).clip(KNOP).border(1.dp, if (rood) Kleur.fout.copy(alpha = 0.55f) else Color(0xFF4A4A4A), KNOP)
        .clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 56.dp).padding(14.dp, 8.dp),
    Alignment.Center,
) { Tekst(tekst, 18.sp, kleur = if (rood) Kleur.fout else Color(0xFFECECEC), gewicht = FontWeight.SemiBold, midden = true, regel = 23.sp) }

/** Een stille keuze: enkel tekst in het midden, wel een hele vinger hoog. */
@Composable
fun StilleKnop(tekst: String, aan: Boolean = true, tik: () -> Unit) = Box(
    Modifier.fillMaxWidth().alpha(if (aan) 1f else 0.5f).clip(KNOP).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(14.dp, 8.dp),
    Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = Kleur.stil, gewicht = FontWeight.Medium, midden = true, regel = 21.sp) }

/** Een gele tekstlink onder een blok, links uitgelijnd. */
@Composable
fun PaginaLink(tekst: String, aan: Boolean = true, tik: () -> Unit) = Box(
    Modifier.alpha(if (aan) 1f else 0.5f).clip(RoundedCornerShape(8.dp)).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp), Alignment.CenterStart,
) { Tekst(tekst, 16.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 21.sp) }

/** De weg terug bovenaan een pagina: "‹ Meer". */
@Composable
fun TerugKnop(naar: String, tik: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(end = 12.dp).semantics(mergeDescendants = true) { contentDescription = t("Terug naar {naar}", "naar" to naar) },
    Arrangement.spacedBy(9.dp), Alignment.CenterVertically,
) {
    Canvas(Modifier.size(8.dp, 14.dp)) {
        val d = 1.8.dp.toPx(); val r = d / 2
        drawLine(Kleur.stil, Offset(size.width - r, r), Offset(r, size.height / 2), d, StrokeCap.Round); drawLine(Kleur.stil, Offset(r, size.height / 2), Offset(size.width - r, size.height - r), d, StrokeCap.Round)
    }
    Tekst(naar, 16.sp, Modifier.clearAndSetSemantics { }, Kleur.stil, regel = 21.sp)
}

/** Wat er misging, zoals een schermlezer het ook hoort. Leeg: er staat niets. */
@Composable
fun FoutRegel(tekst: String?, modifier: Modifier = Modifier) {
    if (!tekst.isNullOrEmpty()) Tekst(tekst, 15.sp, modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite; contentDescription = t("Fout: {tekst}", "tekst" to tekst) }, Kleur.fout, regel = 21.sp)
}

/** Iets laden is mislukt: wat er scheelt, en meteen een knop om het opnieuw te proberen (nr. 5). */
@Composable
fun PaginaFout(tekst: String, bezig: Boolean = false, opnieuw: () -> Unit) = Column(Modifier.fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(14.dp)) {
    Tekst(tekst, 16.sp, Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite; contentDescription = t("Fout: {tekst}", "tekst" to tekst) }, regel = 23.sp)
    Knop(if (bezig) t("Bezig…") else t("Opnieuw proberen"), !bezig, tik = opnieuw)
}

private val KNOP = RoundedCornerShape(14.dp)
