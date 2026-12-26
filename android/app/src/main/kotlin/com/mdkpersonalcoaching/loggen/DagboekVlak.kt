// De bouwstenen van Dagboek, Metingen en Progressie, met de maten en kleuren van de schetsen van 22/12/2026 (zelfde als
// assets/features/client/dagboek-kaart.css van de web-app): een pagina met een grote titel, een kaart, een rij met rechts
// het antwoord, een blad zo hoog als zijn inhoud, en één groot vak voor een getal. Geen letter onder 13 sp, elk tikvlak
// minstens 44 dp. Hoogtes zijn een minimum: bij grote letters groeit alles mee.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.delay

object Vlak {
    val kaart = Color(0xFF181818); val rand = Color(0xFF2E2E2E); val lijn = Color(0xFF2A2A2A)
    val zacht = Color(0xFFECECEC); val dim = Color(0xFFB0B0B0); val link = Color(0xFFCFCFCF); val pijl = Color(0xFF8D8D8D)
    val knop = Color(0xFF1F1F1F); val knopRand = Color(0xFF3A3A3A); val vak = Color(0xFF242424); val vakRand = Color(0xFF555555); val kleinRand = Color(0xFF454545)
    val hint = Color(0xFF8A8A8A); val opGeel = Color(0xFF131313); val gekozen = Kleur.accent.copy(alpha = 0.11f)
    val rond = RoundedCornerShape(14.dp)
    /** Zo lang wacht een tekst of een cijfer voor het vanzelf bewaart, en zo lang blijft een gekozen antwoord nog even staan. */
    const val STILTE = 800L; const val TOON_KEUZE = 260L
}

/** Een pagina: de weg terug, een grote titel (met eventueel een pictogram rechts) en de inhoud. Een nieuwe pagina begint bovenaan. */
@Composable
fun VlakPagina(titel: String, terug: String? = null, naarTerug: () -> Unit = {}, rechts: (@Composable () -> Unit)? = null, inhoud: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    key(titel) {
        Column(Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = if (terug == null) 18.dp else 4.dp, bottom = 28.dp)) {
            if (terug != null) TerugKnop(terug, naarTerug)
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                Kop(titel.uppercase(), 52.sp, Modifier.weight(1f).semantics { heading() })
                rechts?.invoke()
            }
            inhoud()
        }
    }
}

/** Het haakje aan het einde van een rij, of andersom bij een weg terug. */
@Composable
fun VlakPijl(kleur: Color = Vlak.pijl, terug: Boolean = false, omlaag: Boolean = false) = Canvas(if (omlaag) Modifier.size(11.dp, 7.dp) else Modifier.size(7.dp, 12.dp)) {
    val d = 1.7.dp.toPx(); val r = d / 2; val b = size.width - r; val h = size.height - r
    val (a, m, c) = if (omlaag) Triple(Offset(r, r), Offset(size.width / 2, h), Offset(b, r)) else if (terug) Triple(Offset(b, r), Offset(r, size.height / 2), Offset(b, h)) else Triple(Offset(r, r), Offset(b, size.height / 2), Offset(r, h))
    drawLine(kleur, a, m, d, StrokeCap.Round); drawLine(kleur, m, c, d, StrokeCap.Round)
}

@Composable
fun VlakKaart(modifier: Modifier = Modifier, boven: Dp = 14.dp, onder: Dp = 14.dp, inhoud: @Composable ColumnScope.() -> Unit) =
    Column(modifier.fillMaxWidth().kaartVlak().padding(start = 16.dp, end = 16.dp, top = boven, bottom = onder), content = inhoud)

fun Modifier.kaartVlak(rond: Dp = 16.dp): Modifier = clip(RoundedCornerShape(rond)).background(Vlak.kaart).border(1.dp, Vlak.rand, RoundedCornerShape(rond))

/** De vraag of de naam bovenaan een kaart. */
@Composable
fun VlakKop(tekst: String, modifier: Modifier = Modifier) = Tekst(tekst, 20.sp, modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 26.sp)

/**
 * Een rij in een kaart: het woord links, klein eronder waar het vandaan komt, en rechts het antwoord. `vulIn`: er staat nog
 * niets, dit kan je doen (geel). `eigen`: eronder staat wat de klant zelf schreef, op één regel. Zonder `tik` is het enkel tekst.
 */
@Composable
fun VlakRij(naam: String, onder: String = "", waarde: String = "", vulIn: String = "", eigen: Boolean = false, laatste: Boolean = false, kleurWaarde: Color = Kleur.tekst, pijl: Boolean = true, regels: Int = 3, tik: (() -> Unit)?) = Row(
    Modifier.fillMaxWidth().then(if (laatste) Modifier else Modifier.drawBehind { drawLine(Vlak.lijn, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) })
        .then(if (tik == null) Modifier else Modifier.clickable(role = Role.Button, onClick = tik)).heightIn(min = 54.dp).padding(vertical = 5.dp).semantics(mergeDescendants = true) { },
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    val rechts = waarde.ifEmpty { vulIn }
    Column(Modifier.weight(1f)) {
        Tekst(naam, 16.sp, kleur = Vlak.zacht, regel = 21.5.sp)
        if (onder.isNotEmpty()) Tekst(onder, 14.sp, kleur = Vlak.dim, regel = 19.sp, regels = if (eigen) 1 else regels)
    }
    // Een lang antwoord ("Meerdere alarms en koffie nodig") krijgt hoogstens drie vijfde van de rij en breekt dan af.
    if (rechts.isNotEmpty()) BasicText(
        rechts, if (rechts.length > 14) Modifier.weight(1.15f) else Modifier,
        TextStyle(if (waarde.isEmpty()) Kleur.accent else kleurWaarde, 17.sp, FontWeight.SemiBold, fontFamily = Letter.tekst, lineHeight = 22.sp, textAlign = TextAlign.End),
    )
    if (pijl && tik != null) VlakPijl()
}

/** De gele hoofdknop, hoogstens één per scherm. `half`: naast iets anders, zo breed als nodig. */
@Composable
fun VlakKnop(tekst: String, modifier: Modifier = Modifier, aan: Boolean = true, half: Boolean = false, tik: () -> Unit) = Box(
    (if (half) modifier.widthIn(min = 124.dp) else modifier.fillMaxWidth()).alpha(if (aan) 1f else 0.6f).clip(Vlak.rond).background(Kleur.accent).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = if (half) 44.dp else 56.dp).padding(18.dp, 8.dp),
    Alignment.Center,
) { Tekst(tekst, if (half) 16.sp else 18.sp, kleur = Vlak.opGeel, gewicht = FontWeight.Bold, midden = true, regel = 23.sp) }

/** Een gewone knop: doorzichtig met een dunne rand. */
@Composable
fun VlakRandKnop(tekst: String, modifier: Modifier = Modifier, aan: Boolean = true, tik: () -> Unit) = Box(
    modifier.fillMaxWidth().alpha(if (aan) 1f else 0.6f).clip(Vlak.rond).border(1.dp, Color(0xFF4A4A4A), Vlak.rond).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(16.dp, 8.dp),
    Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = Vlak.zacht, gewicht = FontWeight.SemiBold, midden = true, regel = 21.sp) }

/** Een tekst waarop je tikt. Geel, of stil als er al iets geels op het scherm staat. */
@Composable
fun VlakLink(tekst: String, modifier: Modifier = Modifier, kleur: Color = Kleur.accent, pijl: Boolean = false, tik: () -> Unit) = Row(
    modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = tik).heightIn(min = 44.dp), Arrangement.spacedBy(7.dp), Alignment.CenterVertically,
) { Tekst(tekst, 16.sp, kleur = kleur, gewicht = FontWeight.SemiBold, regel = 21.sp); if (pijl) VlakPijl(kleur) }

/** Een keuze die aan of uit staat: gele rand en gele letters als ze aanstaat. `een`: er is er altijd maar één aan. */
@Composable
fun VlakChip(tekst: String, aan: Boolean, modifier: Modifier = Modifier, een: Boolean = false, tik: () -> Unit) = Box(
    modifier.clip(CircleShape).background(Vlak.knop).border(1.dp, if (aan) Kleur.accent else Vlak.knopRand, CircleShape)
        .then(if (een) Modifier.selectable(aan, role = Role.RadioButton, onClick = tik) else Modifier.toggleable(aan, role = Role.Checkbox) { tik() }).heightIn(min = 46.dp).padding(horizontal = 16.dp, vertical = 8.dp),
    Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = if (aan) Kleur.accent else Vlak.zacht, gewicht = FontWeight.SemiBold, midden = true, regel = 21.sp) }

/** De dag waarover het gaat; een tik kiest een andere. `naam`: de dag zoals een schermlezer ze hoort. */
@Composable
fun VlakDag(tekst: String, naam: String = tekst, kies: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = kies).heightIn(min = 44.dp).semantics(mergeDescendants = true) { contentDescription = "$naam. ${t("Kies een andere dag")}" },
    Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
) { Tekst(tekst, 16.sp, Modifier.weight(1f, fill = false).clearAndSetSemantics { }, Vlak.dim, regel = 21.sp); VlakPijl(omlaag = true) }

/** Wat er met een antwoord gebeurde, met een teken ervoor: bewaard, bewaard op je toestel, of wat er scheelt. `stil`: er gebeurde nog niets. */
@Composable
fun VlakStand(stand: KaartStand?, bewaard: String = t("Bewaard."), stil: String = "") {
    val tekst = when (stand) {
        null -> stil
        is KaartStand.Fout -> stand.tekst
        is KaartStand.Wacht -> if (stand.online) t("Bewaard op je toestel. We proberen het zo opnieuw.") else t("Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.")
        KaartStand.Bewaard -> bewaard
    }
    if (tekst.isNotEmpty()) Row(Modifier.fillMaxWidth().padding(top = 12.dp).heightIn(min = 24.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        if (stand == KaartStand.Bewaard) Vink() else if (stand is KaartStand.Wacht) Toestel()
        Tekst(tekst, 16.sp, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, if (stand == null) Vlak.dim else if (stand is KaartStand.Fout) Kleur.fout else Vlak.zacht, regel = 21.5.sp)
    }
}

@Composable
private fun Vink() = Canvas(Modifier.size(22.dp)) {
    val d = 1.9.dp.toPx(); val s = size.width / 24
    drawCircle(Kleur.accent, 10 * s, style = Stroke(d))
    drawPath(Path().apply { moveTo(7.6f * s, 12.4f * s); lineTo(10.6f * s, 15.4f * s); lineTo(16.4f * s, 9.2f * s) }, Kleur.accent, style = Stroke(d, cap = StrokeCap.Round, join = StrokeJoin.Round))
}

@Composable
private fun Toestel() = Canvas(Modifier.size(22.dp)) {
    val d = 1.9.dp.toPx(); val s = size.width / 24
    drawRoundRect(Kleur.accent, Offset(7 * s, 3 * s), Size(10 * s, 18 * s), CornerRadius(2.5f * s), Stroke(d)); drawLine(Kleur.accent, Offset(11 * s, 17.5f * s), Offset(13 * s, 17.5f * s), d, StrokeCap.Round)
}

/** Een melding met wat je kunt doen, boven de inhoud. */
@Composable
fun VlakMelding(tekst: String, knop: String? = null, modifier: Modifier = Modifier, tik: () -> Unit = {}) = Column(modifier.fillMaxWidth().kaartVlak().padding(16.dp, 14.dp), Arrangement.spacedBy(12.dp)) {
    Tekst(tekst, 16.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Vlak.zacht, regel = 23.sp)
    if (knop != null) VlakRandKnop(knop, tik = tik)
}

/** Wat er onder een vak staat als het niet klopt: wat je moet typen. */
@Composable
fun VlakFout(tekst: String, modifier: Modifier = Modifier) {
    if (tekst.isNotEmpty()) Tekst(tekst, 16.sp, modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Assertive }, Kleur.fout, regel = 22.sp)
}

/**
 * Een blad van onderaan, zo hoog als zijn inhoud, met een grote kop. `onder` (de knop) blijft altijd in beeld. `kruis` is wat
 * het kruisje naast de titel doet: voor een blad waarvan de knop bewaart of deelt, en dus niet gewoon sluit.
 */
@Composable
fun VlakBlad(sluit: () -> Unit, titel: String, onder: (@Composable () -> Unit)? = null, kruis: (() -> Unit)? = null, maat: TextUnit = 42.sp, inhoud: @Composable ColumnScope.() -> Unit) =
    Blad(sluit, titel, laag = true) { VlakInhoud(titel, onder, kruis, maat, inhoud) }

/** Wat er in zo'n blad staat. */
@Composable
fun VlakInhoud(titel: String, onder: (@Composable () -> Unit)?, kruis: (() -> Unit)?, maat: TextUnit = 42.sp, inhoud: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxWidth(), Alignment.TopCenter) {
    Column(Modifier.widthIn(max = 640.dp).fillMaxWidth()) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, top = 4.dp, bottom = if (onder == null) 22.dp else 6.dp)) {
            if (kruis == null) Kop(titel.uppercase(), maat, Modifier.padding(bottom = 14.dp).semantics { heading() }, regels = 3)
            else Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Kop(titel.uppercase(), maat, Modifier.weight(1f).semantics { heading() }, regels = 3)
                Box(Modifier.align(Alignment.Top).size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = kruis).semantics { contentDescription = t("Sluiten") }, Alignment.Center) { Kruis(Kleur.dim, 15f) }
            }
            inhoud()
        }
        if (onder != null) Box(Modifier.padding(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 22.dp)) { onder() }
    }
}

/**
 * Een vak waarin je typt. Het bewaart na 0,8 seconde stilte, bij het verlaten van het vak en bij het sluiten. Een antwoord
 * dat niet klopt, wordt niet bewaard; zolang je nog typt, zegt het vak daar niets over.
 */
class TypVak(val veld: DagVeld, tekst: String, min: String = "", private val bewaar: (String?) -> Unit) {
    // Overtypen is genoeg: wat er staat, is al geselecteerd. In een langere tekst schrijf je gewoon verder.
    var tekst by mutableStateOf(TextFieldValue(tekst, if (veld.lang) TextRange(tekst.length) else TextRange(0, tekst.length))); private set
    /** De minuten, bij een slaapduur. */
    var min by mutableStateOf(TextFieldValue(min, TextRange(0, min.length))); private set
    var fout by mutableStateOf(""); private set
    /** Telt elke aanslag, zodat de stilte opnieuw begint. */
    var keer by mutableIntStateOf(0); private set
    private var vuil = false
    private val focus = mutableStateListOf(false, false)
    /** Van uren naar minuten springen is nog bezig zijn: pas buiten de twee vakken wordt er nagekeken. */
    val actief get() = focus.any { it }

    fun focus(aan: Boolean, minuten: Boolean = false) { focus[if (minuten) 1 else 0] = aan }

    fun typ(nieuw: TextFieldValue, minuten: Boolean = false) {
        val was = if (minuten) min else tekst
        if (minuten) min = nieuw else tekst = nieuw
        if (nieuw.text != was.text) { vuil = true; fout = ""; keer++ }
    }

    /** Geeft false als het antwoord niet klopt. `stil`: zeg daar nog niets over. */
    fun bewaarNu(stil: Boolean = false): Boolean {
        if (!vuil) return fout.isEmpty()
        return when (val uit = if (veld.soort == VeldSoort.SLAAP) DagInvoer.slaap(veld, tekst.text, min.text) else DagInvoer.van(veld, tekst.text)) {
            is DagInvoer.Fout -> { if (!stil) fout = uit.tekst; false }
            is DagInvoer.Goed -> { fout = ""; vuil = false; bewaar(uit.waarde); true }
        }
    }
}

/** Bewaart wat getypt is na 0,8 seconde stilte, bij het verlaten van het vak en als de app naar de achtergrond gaat. */
@Composable
fun BewaartVanzelf(vak: TypVak) {
    LaunchedEffect(vak, vak.keer) { if (vak.keer > 0) { delay(Vlak.STILTE); vak.bewaarNu(stil = true) } }
    var was by remember(vak) { mutableStateOf(false) }
    LaunchedEffect(vak, vak.actief) { if (was && !vak.actief) vak.bewaarNu(); was = vak.actief }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vak.bewaarNu(stil = true) }
    DisposableEffect(vak) { onDispose { vak.bewaarNu(stil = true) } }
}

/** Een vak voor een getal, met de eenheid ernaast. Gewoon groot en gecentreerd; `klein`: rechts in een rij. */
@Composable
fun GrootVak(
    waarde: TextFieldValue, naam: String, eenheid: String, voorbeeld: String, modifier: Modifier = Modifier, heel: Boolean = false, fout: Boolean = false, lengte: Int = 9,
    focus: FocusRequester? = null, volgende: Boolean = false, klein: Boolean = false, klaar: () -> Unit = {}, bijFocus: (Boolean) -> Unit = {}, wijzig: (TextFieldValue) -> Unit,
) {
    var actief by remember { mutableStateOf(false) }
    val eigen = remember { FocusRequester() }; val richt = focus ?: eigen
    val rond = RoundedCornerShape(if (klein) 12.dp else 16.dp)
    Row(
        modifier.typVeeg(waarde.text.isNotEmpty()).clip(rond).background(Vlak.vak).border(if (actief || fout) 1.5.dp else 1.dp, if (fout) Kleur.fout else if (actief) Kleur.accent else if (klein) Vlak.kleinRand else Vlak.vakRand, rond)
            .pointerInput(Unit) { detectTapGestures { richt.requestFocus() } }.heightIn(min = if (klein) 48.dp else 74.dp).padding(horizontal = 12.dp),
        Arrangement.spacedBy(if (klein) 6.dp else 8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
        BasicTextField(
            waarde, { if (it.text.length <= lengte) wijzig(it) },
            (if (klein) Modifier.weight(1f) else Modifier.width(IntrinsicSize.Min).widthIn(min = 24.dp)).focusRequester(richt).onFocusChanged { if (it.isFocused != actief) { actief = it.isFocused; bijFocus(actief) } }
                .semantics { contentDescription = if (eenheid.isEmpty()) naam else "$naam, $eenheid" },
            singleLine = true, textStyle = TextStyle(Kleur.tekst, if (klein) 18.sp else 30.sp, FontWeight.Bold, fontFamily = Letter.tekst, textAlign = TextAlign.End), cursorBrush = SolidColor(Kleur.accent),
            keyboardOptions = KeyboardOptions(keyboardType = if (heel) KeyboardType.Number else KeyboardType.Decimal, imeAction = if (volgende) ImeAction.Next else ImeAction.Done),
            keyboardActions = if (volgende) KeyboardActions.Default else KeyboardActions(onDone = { klaar() }),
            decorationBox = { veld -> Box(contentAlignment = Alignment.CenterEnd) { if (waarde.text.isEmpty()) Tekst(voorbeeld.replace(' ', '\u00a0'), if (klein) 16.sp else 20.sp, kleur = Vlak.hint, regels = 1); veld() } },
        )
        if (eenheid.isNotEmpty()) Tekst(eenheid, if (klein) 15.sp else 20.sp, Modifier.clearAndSetSemantics { }, Vlak.dim)
    }
}

/** Een vak voor woorden: één regel, of een paar (`lang`). */
@Composable
fun TekstVak(waarde: TextFieldValue, naam: String, voorbeeld: String, lang: Boolean, focus: FocusRequester, klaar: () -> Unit, bijFocus: (Boolean) -> Unit, wijzig: (TextFieldValue) -> Unit) {
    var actief by remember { mutableStateOf(false) }
    BasicTextField(
        waarde, { if (it.text.length <= DagVragen.MAX) wijzig(it) },
        Modifier.fillMaxWidth().typVeeg(waarde.text.isNotEmpty()).focusRequester(focus).onFocusChanged { if (it.isFocused != actief) { actief = it.isFocused; bijFocus(actief) } }.semantics { contentDescription = naam },
        singleLine = !lang, maxLines = if (lang) 10 else 1, textStyle = TextStyle(Kleur.tekst, 16.sp, fontFamily = Letter.tekst, lineHeight = 23.sp), cursorBrush = SolidColor(Kleur.accent),
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = if (lang) ImeAction.Default else ImeAction.Done), keyboardActions = KeyboardActions(onDone = { klaar() }),
        decorationBox = { veld ->
            Box(
                Modifier.clip(Vlak.rond).background(Vlak.vak).border(if (actief) 1.5.dp else 1.dp, if (actief) Kleur.accent else Vlak.kleinRand, Vlak.rond).heightIn(min = if (lang) 132.dp else 52.dp).padding(14.dp, 13.dp),
                if (lang) Alignment.TopStart else Alignment.CenterStart,
            ) { if (waarde.text.isEmpty()) Tekst(voorbeeld, 16.sp, kleur = Vlak.hint, regel = 23.sp); Box(Modifier.fillMaxWidth(), propagateMinConstraints = true) { veld() } }
        },
    )
}

/** Eén vast antwoord. Een tik kiest het, nog een tik haalt het weer weg. */
@Composable
fun Antwoord(tekst: String, aan: Boolean, modifier: Modifier = Modifier, label: String = tekst, midden: Boolean = false, tik: () -> Unit) = Box(
    modifier.clip(Vlak.rond).background(if (aan) Vlak.gekozen else Vlak.knop).border(if (aan) 2.dp else 1.dp, if (aan) Kleur.accent else Vlak.knopRand, Vlak.rond)
        .selectable(aan, role = Role.RadioButton, onClick = tik).heightIn(min = if (midden) 54.dp else 52.dp).padding(if (midden) 4.dp else 16.dp, 8.dp).semantics(mergeDescendants = true) { contentDescription = label },
    if (midden) Alignment.Center else Alignment.CenterStart,
) { Tekst(tekst, if (midden) 18.sp else 16.sp, Modifier.clearAndSetSemantics { }, if (aan) Kleur.tekst else Vlak.zacht, FontWeight.SemiBold, midden = midden, regel = 21.5.sp) }
