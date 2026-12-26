// De kleine bouwstenen van Voeding die de rest van de app nog niet had, met de maten en kleuren van de schetsen van
// 22/12/2026 (en van VoedingStijl.swift): het venster met zijn titel en kruisje, de zoekregel, de rij met een plusje, de
// knop met een rand, de schuif voor een portie, een tekst- en een getalveld, de keuzepillen en de melding.
package com.mdkpersonalcoaching.loggen

import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object VoedingKleur {
    /** De achtergrond van een blad (Blad.kt). */
    val blad = Color(0xFF171717)
    /** De voorbeeldtekst in een leeg veld. */
    val dimmer = Color(0xFF9B9B9B)
    val groen = Color(0xFF94DBAA)
    val groenBalk = Color(0xFF7FC98F)
    val neutraal = Color(0xFF4A4A4A)
    /** Het lege stuk van een balk of van de ring. */
    val spoor = Color(0xFF2F2F2F)
    /** De lijn tussen twee rijen. */
    val rand = Color(0xFF2A2A2A)
    /** De rand van een ronde of een gewone knop. */
    val knopRand = Color(0xFF4D4D4D)
    /** Wacht op verbinding. */
    val oranje = Color(0xFFEAC27B)

    /** De kleur van een stand van de server: accent, over (boven het doel), groen (vezels gehaald) of neutraal. */
    fun toon(toon: String?) = when (toon) { "accent" -> Kleur.accent; "over" -> Kleur.fout; "groen" -> groenBalk; else -> neutraal }
}

private val rond12 = RoundedCornerShape(12.dp)

/** Een schuif van `min` tot `max` in stappen van `stap`. Geen Material: een spoor, een gele vulling en een bol. */
@Composable
fun Schuif(waarde: Double, min: Double, max: Double, stap: Double, label: String, modifier: Modifier = Modifier, zet: (Double) -> Unit) {
    val nu by rememberUpdatedState(zet)
    val deel = ((waarde.coerceIn(min, max) - min) / (max - min)).toFloat()
    fun naar(x: Float, breedte: Int) = nu((Math.round((min + (x / breedte).coerceIn(0f, 1f) * (max - min)) / stap) * stap).coerceIn(min, max))
    Canvas(
        modifier.height(44.dp).semantics {
            contentDescription = label
            progressBarRangeInfo = ProgressBarRangeInfo(waarde.coerceIn(min, max).toFloat(), min.toFloat()..max.toFloat(), ((max - min) / stap).toInt() - 1)
            setProgress { nu(Math.round(it / stap) * stap); true }
        }
            .eigenVeeg().pointerInput(min, max) { detectTapGestures { naar(it.x, size.width) } }
            .pointerInput(min, max) { detectHorizontalDragGestures { verandering, _ -> naar(verandering.position.x, size.width) } },
    ) {
        val r = 11.dp.toPx(); val dik = 4.dp.toPx(); val m = size.height / 2
        drawRoundRect(Color.White.copy(alpha = 0.15f), Offset(0f, m - dik / 2), Size(size.width, dik), CornerRadius(dik / 2))
        drawRoundRect(Kleur.accent, Offset(0f, m - dik / 2), Size(size.width * deel, dik), CornerRadius(dik / 2))
        drawCircle(Kleur.accent, r, Offset((size.width * deel).coerceIn(r, size.width - r), m))
    }
}

/**
 * Een invoerveld zoals in de web-app: donker vlak met een dunne rand. Een getalveld (`soort`) toont wat je typt zolang
 * je erin staat; van buitenaf (een schuif ernaast) neemt het de nieuwe waarde over.
 */
@Composable
fun VoedingVeld(
    waarde: String, label: String, modifier: Modifier = Modifier, hint: String = "", soort: KeyboardType = KeyboardType.Text, breedte: Dp? = null,
    regels: Int = 1, zoek: (() -> Unit)? = null, wijzig: (String) -> Unit,
) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    val midden = breedte != null
    BasicTextField(
        waarde, wijzig, (if (breedte == null) modifier.fillMaxWidth() else modifier.width(breedte)).typVeeg(waarde.isNotEmpty()).semantics { contentDescription = label }, singleLine = regels == 1, minLines = regels, maxLines = if (regels == 1) 1 else 8,
        textStyle = TextStyle(Kleur.tekst, 16.sp, fontFamily = Letter.tekst, textAlign = if (midden) TextAlign.Center else TextAlign.Start), cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = soort == KeyboardType.Text && zoek == null, keyboardType = soort, imeAction = if (zoek != null) ImeAction.Search else if (regels > 1) ImeAction.Default else ImeAction.Done, capitalization = if (soort == KeyboardType.Text && zoek == null) KeyboardCapitalization.Sentences else KeyboardCapitalization.None),
        keyboardActions = KeyboardActions(onSearch = { zoek?.invoke() }),
        decorationBox = { veld ->
            Box(Modifier.heightIn(min = 48.dp).clip(rond12).background(Kleur.veld).border(if (actief) 2.dp else 1.dp, if (actief) Kleur.accent else Kleur.lijn, rond12).padding(14.dp, if (regels > 1) 12.dp else 0.dp), if (regels > 1) Alignment.TopStart else Alignment.CenterStart) {
                if (waarde.isEmpty()) Tekst(hint, 16.sp, Modifier.fillMaxWidth(), VoedingKleur.dimmer, regel = if (regels > 1) 22.sp else androidx.compose.ui.unit.TextUnit.Unspecified, regels = regels, midden = midden)
                Box(Modifier.fillMaxWidth(), propagateMinConstraints = true) { veld() }
            }
        },
    )
}

/** Een getalveld naast een schuif: wat je typt blijft staan zolang je erin staat. */
@Composable
fun GetalVeld(waarde: Double?, label: String, breedte: Dp = 84.dp, decimaal: Boolean = false, zet: (Double?) -> Unit) {
    var tekst by remember { mutableStateOf(Getal.veld(waarde)) }
    // Van buitenaf gewijzigd (de schuif), of de klant verliet een leeg vak: de echte waarde tonen.
    LaunchedEffect(waarde) { if (Getal.lees(tekst) != waarde) tekst = Getal.veld(waarde) }
    val verlaten = Modifier.onFocusChanged { if (!it.isFocused && Getal.lees(tekst) != waarde) tekst = Getal.veld(waarde) }
    VoedingVeld(tekst, label, verlaten, soort = if (decimaal) KeyboardType.Decimal else KeyboardType.Number, breedte = breedte) { nieuw ->
        tekst = nieuw.filter { it.isDigit() || decimaal && it in ",." }.take(6)
        zet(Getal.lees(tekst))
    }
}

/** De keuzepillen (.pill): de maaltijd. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> Pillen(keuzes: List<Pair<T, String>>, gekozen: T, naam: String, kies: (T) -> Unit) = FlowRow(
    Modifier.fillMaxWidth().semantics { contentDescription = naam }, Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp),
) {
    keuzes.forEach { (waarde, tekst) ->
        val actief = waarde == gekozen
        Box(
            Modifier.clip(CircleShape).background(if (actief) Kleur.accent.copy(alpha = 0.08f) else Color.Transparent).border(1.dp, if (actief) Kleur.accent else VoedingKleur.rand, CircleShape)
                .selectable(actief, role = Role.RadioButton) { kies(waarde) }.heightIn(min = 44.dp).padding(horizontal = 14.dp),
            Alignment.Center,
        ) { Tekst(tekst, 15.sp, kleur = if (actief) Kleur.accent else Kleur.stil) }
    }
}

/** De melding van de web-app (.melding): info, gelukt of fout. */
@Composable
fun MeldingRegel(tekst: String?, modifier: Modifier = Modifier, soort: Melding.Soort = Melding.Soort.FOUT) {
    if (tekst.isNullOrEmpty()) return
    val kleur = when (soort) { Melding.Soort.FOUT -> Kleur.fout; Melding.Soort.OK -> VoedingKleur.groen; Melding.Soort.INFO -> Kleur.dim }
    Tekst(
        tekst, 15.sp, modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(kleur.copy(alpha = 0.08f)).border(1.dp, kleur.copy(alpha = 0.45f), RoundedCornerShape(10.dp)).padding(12.dp)
            .semantics { liveRegion = LiveRegionMode.Polite; if (soort == Melding.Soort.FOUT) contentDescription = t("Fout: {tekst}", "tekst" to tekst) },
        if (soort == Melding.Soort.INFO) Kleur.tekst else kleur, regel = 21.sp,
    )
}

/** Een vinkje met een tekst ernaast ("Bewaar ook in Mijn maaltijden"). */
@Composable
fun Vinkje(tekst: String, aan: Boolean, zet: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().toggleable(aan, role = Role.Checkbox, onValueChange = zet).heightIn(min = 48.dp).semantics { stateDescription = if (aan) t("aan") else t("uit") },
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Canvas(Modifier.size(22.dp)) {
        val r = CornerRadius(5.dp.toPx())
        if (aan) drawRoundRect(Kleur.accent, cornerRadius = r) else drawRoundRect(Kleur.lijn, cornerRadius = r, style = androidx.compose.ui.graphics.drawscope.Stroke(1.5.dp.toPx()))
        if (aan) {
            val d = 2.2.dp.toPx()
            drawLine(Kleur.bg, Offset(size.width * 0.26f, size.height * 0.52f), Offset(size.width * 0.43f, size.height * 0.7f), d, StrokeCap.Round)
            drawLine(Kleur.bg, Offset(size.width * 0.43f, size.height * 0.7f), Offset(size.width * 0.76f, size.height * 0.32f), d, StrokeCap.Round)
        }
    }
    Tekst(tekst, 16.sp, Modifier.weight(1f), regel = 21.sp)
}

// --- het venster en wat erin staat (schetsen van 22/12/2026)

private val rond13 = RoundedCornerShape(13.dp)
private val rond14 = RoundedCornerShape(14.dp)

/** Hoe het scherm onder deze stap van een blad heet, en hoe je er komt: de knop "‹ Lunch". */
class StapTerug(val naam: String, val tik: () -> Unit)
val LocalStapTerug = compositionLocalOf<StapTerug?> { null }

/** De titel van een blad, met het kruisje ernaast en eventueel één regel eronder ("Bij je ontbijt, 105 kcal"). Is het een stap, dan staat "‹ Lunch" erboven. */
@Composable
private fun VoedingTitel(titel: String, onder: String?, sluit: () -> Unit) = Column(Modifier.fillMaxWidth()) {
    @Composable fun kruis() = Box(Modifier.size(44.dp).clip(CircleShape).clickable(role = Role.Button, onClick = sluit).semantics { contentDescription = t("Sluiten") }, Alignment.Center) { Kruis(Kleur.dim, 15f) }
    @Composable fun kop(modifier: Modifier) = Kop(titel.uppercase(Taal.locale), 42.sp, modifier.lucht(42.sp).semantics { heading(); contentDescription = titel }, regels = 3)
    val stap = LocalStapTerug.current
    if (stap == null) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.Top) { kop(Modifier.weight(1f)); kruis() }
    else {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { Box(Modifier.weight(1f)) { TerugKnop(stap.naam, stap.tik) }; kruis() }
        kop(Modifier)
    }
    if (onder != null) Tekst(onder, 16.sp, Modifier.padding(top = 2.dp).semantics { liveRegion = LiveRegionMode.Polite }, Kleur.dim, regel = 22.sp)
}

/** De opbouw van een blad van Voeding: de titel, en een inhoud die scrolt. `laag`: een blad dat zo hoog is als zijn inhoud. */
@Composable
fun VoedingVenster(sluit: () -> Unit, titel: String, onder: String? = null, laag: Boolean = false, scroll: ScrollState = rememberScrollState(), inhoud: @Composable ColumnScope.() -> Unit) = Column(
    (if (laag) Modifier.fillMaxWidth() else Modifier.fillMaxSize()).verticalScroll(scroll).padding(start = 18.dp, end = 18.dp, bottom = 22.dp),
) { VoedingTitel(titel, onder, sluit); inhoud() }

/** De knop met een dunne rand uit het blad ("Beschrijf het", "Foto"): zo hoog als een vinger, en hij groeit mee. */
@Composable
fun VoedingKnop(tekst: String, modifier: Modifier = Modifier, aan: Boolean = true, label: String? = null, tik: () -> Unit) = Box(
    modifier.alpha(if (aan) 1f else 0.5f).clip(rond13).border(1.dp, VoedingKleur.knopRand, rond13).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(8.dp)
        .semantics { label?.let { contentDescription = it } },
    Alignment.Center,
) { Tekst(tekst, 15.sp, gewicht = FontWeight.SemiBold, midden = true, regel = 20.sp) }

/** Knoppen naast elkaar, twee per rij en even hoog. Past er één niet (grote letters, een smal toestel), dan staan ze onder elkaar. */
@Composable
fun VoedingRaster(modifier: Modifier = Modifier, gat: Dp = 8.dp, inhoud: @Composable () -> Unit) = Layout(inhoud, modifier.fillMaxWidth()) { delen, ruimte ->
    val g = gat.roundToPx(); val half = (ruimte.maxWidth - g) / 2
    val naast = if (delen.size > 1 && delen.all { it.maxIntrinsicWidth(Constraints.Infinity) <= half }) 2 else 1
    val breed = if (naast == 2) half else ruimte.maxWidth
    val rijen = delen.chunked(naast).map { rij -> val hoog = rij.maxOf { it.minIntrinsicHeight(breed) }; rij.map { it.measure(Constraints(breed, breed, hoog)) } }
    layout(ruimte.maxWidth, rijen.sumOf { rij -> rij.maxOf { it.height } } + g * maxOf(0, rijen.size - 1)) {
        var y = 0
        for (rij in rijen) { rij.forEachIndexed { i, deel -> deel.placeRelative(i * (breed + g), y) }; y += rij.maxOf { it.height } + g }
    }
}

/** Twee stukken naast elkaar als ze op één regel passen (het tweede rechts), anders onder elkaar. `gat`: de ruimte ertussen. */
@Composable
fun VoedingNaast(modifier: Modifier = Modifier, gat: Dp = 12.dp, onder: Dp = 2.dp, tweedeRekt: Boolean = false, inhoud: @Composable () -> Unit) = Layout(inhoud, modifier.fillMaxWidth()) { delen, ruimte ->
    val breed = ruimte.maxWidth; val g = gat.roundToPx()
    val eerste = delen[0]; val tweede = delen[1]
    val links = eerste.maxIntrinsicWidth(Constraints.Infinity)
    // Wat meerekt, mag ook op twee regels: dan telt het langste woord.
    val rechts = if (tweedeRekt) tweede.minIntrinsicWidth(Constraints.Infinity) else tweede.maxIntrinsicWidth(Constraints.Infinity)
    if (links + g + rechts <= breed) {
        val a = eerste.measure(Constraints(maxWidth = links)); val rest = breed - a.width - g
        val b = tweede.measure(if (tweedeRekt) Constraints(rest, rest) else Constraints(maxWidth = rest)); val hoog = maxOf(a.height, b.height)
        layout(breed, hoog) { a.placeRelative(0, (hoog - a.height) / 2); b.placeRelative(breed - b.width, (hoog - b.height) / 2) }
    } else {
        val a = eerste.measure(Constraints(maxWidth = breed)); val b = tweede.measure(Constraints(maxWidth = breed)); val o = onder.roundToPx()
        // De ring en zijn getal staan onder elkaar in het midden; een titel en de dag ernaast staan links.
        layout(breed, a.height + o + b.height) { a.placeRelative(if (tweedeRekt) (breed - a.width) / 2 else 0, 0); b.placeRelative(if (tweedeRekt) (breed - b.width) / 2 else 0, a.height + o) }
    }
}

/** "Zelfde als gisteren", "Vaak bij je lunch". */
@Composable
fun VoedingTussenkop(tekst: String, modifier: Modifier = Modifier) = Tekst(tekst, 16.sp, modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 21.sp)

/** De naam boven een veld of een groep. */
@Composable
fun VoedingLabel(tekst: String, modifier: Modifier = Modifier) = Tekst(tekst, 15.sp, modifier, Kleur.dim, regel = 20.sp)

/** Uitleg of een stille regel. */
@Composable
fun VoedingUitleg(tekst: String, modifier: Modifier = Modifier, midden: Boolean = false) = Tekst(tekst, 15.sp, modifier, Kleur.dim, regel = 21.sp, midden = midden)

/** De zoekregel: "Zoek een product", met een kruisje om hem leeg te maken. */
@Composable
fun VoedingZoekVeld(waarde: String, hint: String, label: String, modifier: Modifier = Modifier, zoek: () -> Unit = {}, wijzig: (String) -> Unit) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    Row(
        modifier.fillMaxWidth().clip(rond14).background(Kleur.veld).border(if (actief) 2.dp else 1.dp, if (actief) Kleur.accent else Color(0xFF454545), rond14).heightIn(min = 52.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicTextField(
            waarde, wijzig, Modifier.weight(1f).typVeeg(waarde.isNotEmpty()).semantics { contentDescription = label }, singleLine = true,
            textStyle = TextStyle(Kleur.tekst, 17.sp, fontFamily = Letter.tekst), cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { zoek() }),
            decorationBox = { veld ->
                Box(Modifier.heightIn(min = 52.dp).padding(start = 16.dp, end = 8.dp), Alignment.CenterStart) {
                    if (waarde.isEmpty()) Tekst(hint, 17.sp, kleur = VoedingKleur.dimmer, regels = 1)
                    veld()
                }
            },
        )
        if (waarde.isNotEmpty()) Box(Modifier.size(44.dp, 52.dp).clickable(role = Role.Button) { wijzig("") }.semantics { contentDescription = t("Zoekveld leegmaken") }, Alignment.Center) { Kruis(Kleur.dim, 12f) }
    }
}

/** Het ronde plusje van 44. Tijdens het bewaren draait het; daarna staat er even een vinkje. */
@Composable
fun VoedingPlus(naam: String, bezig: Boolean = false, klaar: Boolean = false, tik: () -> Unit) = Box(
    Modifier.size(44.dp).clip(CircleShape).border(1.dp, if (klaar) Kleur.accent else VoedingKleur.knopRand, CircleShape).clickable(!bezig, role = Role.Button, onClick = tik).semantics { contentDescription = naam },
    Alignment.Center,
) {
    when {
        bezig -> VoedingDraaier(18.dp)
        klaar -> Canvas(Modifier.size(16.dp)) {
            val d = 2.2.dp.toPx()
            drawLine(Kleur.accent, Offset(size.width * 0.08f, size.height * 0.54f), Offset(size.width * 0.38f, size.height * 0.82f), d, StrokeCap.Round)
            drawLine(Kleur.accent, Offset(size.width * 0.38f, size.height * 0.82f), Offset(size.width * 0.94f, size.height * 0.2f), d, StrokeCap.Round)
        }
        else -> PlusTeken(true, 15f)
    }
}

/** Een kleine draaiende ring. Stil voor een schermlezer: de knop of de regel ernaast zegt al wat er gebeurt. */
@Composable
fun VoedingDraaier(maat: Dp = 20.dp) = Box(Modifier.size(maat).clearAndSetSemantics { }, Alignment.Center) { Draaier(Modifier.size(maat)) }

/** Eén rij in het blad: de naam met de portie en de kcal eronder (een tik kiest de hoeveelheid), en het plusje (meteen toegevoegd). */
@Composable
fun VoedingRij(naam: String, onder: String, lijn: Boolean, bezig: Boolean, klaar: Boolean, plus: () -> Unit, kies: () -> Unit) = Row(
    Modifier.fillMaxWidth().lijnBoven(lijn).padding(vertical = 8.dp).heightIn(min = 46.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Column(
        Modifier.weight(1f).clickable(role = Role.Button, onClick = kies).heightIn(min = 46.dp).semantics(mergeDescendants = true) { contentDescription = t("{naam}, {onder}. Hoeveelheid kiezen", "naam" to naam, "onder" to onder) },
        Arrangement.spacedBy(1.dp, Alignment.CenterVertically),
    ) {
        Tekst(naam, 16.sp, gewicht = FontWeight.Medium, regel = 21.sp)
        Tekst(onder, 14.5.sp, kleur = Kleur.dim, regel = 19.sp)
    }
    VoedingPlus(t("{naam} toevoegen, {onder}", "naam" to naam, "onder" to onder), bezig, klaar, plus)
}

/** Wie animaties op zijn toestel uitzette, krijgt ook hier geen beweging. */
@Composable
fun voedingStil(): Boolean {
    val context = LocalContext.current
    return remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
}

/** Het toetsenbord staat klaar in dit veld zodra het scherm opent. Wie er later naar terugkomt, krijgt het niet weer voor zijn neus. */
@Composable
fun MeteenTypen(veld: FocusRequester, aan: Boolean = true) {
    var al by rememberSaveable { mutableStateOf(!aan) }
    LaunchedEffect(Unit) { if (!al) { al = true; veld.requestFocus() } }
}

/** De dunne lijn tussen twee rijen. */
fun Modifier.lijnBoven(aan: Boolean = true) = if (!aan) this else drawBehind { drawLine(VoedingKleur.rand, Offset(0f, 0f), Offset(size.width, 0f), 1.dp.toPx()) }
