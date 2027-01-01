// De kalender van Progressie (26/12/2026, schets van Max). Op het hoofdscherm staat hij tussen het bericht van je coach en de
// kaarten, in drie standen: een strook met dagen, een maand en een jaar. De strook draait onder je vinger als een wiel met
// balletjes; waar je landt, springt de dag naar boven met wat er gelogd is. Een tik op een dag of op "Meer zien" opent een apart
// scherm met dezelfde kalender en daaronder wat je die dag logde. Het rekenwerk staat in KalenderRekenen.kt.
package com.mdkpersonalcoaching.loggen

import androidx.annotation.DrawableRes
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement

private val KalBol.naam get() = when (this) { KalBol.TRAINING -> t("Training"); KalBol.VOEDING -> t("Voeding"); KalBol.BEWEGING -> t("Beweging") }
private val KalBol.beeld get() = when (this) { KalBol.TRAINING -> R.drawable.menu_training; KalBol.VOEDING -> R.drawable.menu_voeding; KalBol.BEWEGING -> R.drawable.stappen }
private val GEKOZEN_RAND = Color(0xFF5A5231); private val LATER = Color(0xFF6F6F6F)

/** Voor de schermlezer: "Vandaag", "Gisteren", "Dinsdag 22 december". In een kop staat altijd de datum zelf. */
private fun dagNaam(iso: String) = Opmaak.vandaag().let { nu -> if (iso == nu || iso == Progressie.terug(nu, 1)) ProgressieDetail.dag(iso) else Datum.voluit(iso) }
private fun stappenTekst(n: Double) = t("{n} stappen", "n" to ProgressieDetail.heel(n))

// --- de kalender zelf

/**
 * Een strook, een maand of een jaar. `op`: mag de dag waarop de strook ligt opspringen? `kiesDag` krijgt elke dag waarop je tikt.
 * `opMaand` is het scherm van een dag: daar kies je na een maand nog een dag, en schuift de strook naar de dag die je aantikt.
 */
@Composable
private fun Kalender(stand: KalStand, dagen: Map<String, KalDag>, op: Boolean, zet: (KalStand) -> Unit, opMaand: Boolean = false, kiesDag: (String) -> Unit) {
    // In vakjes van vaste breedte groeien de letters hoogstens een kwart mee.
    val dichtheid = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(dichtheid.density, dichtheid.fontScale.coerceAtMost(1.25f))) {
        val duur = if (voedingStil()) 0 else 220
        AnimatedContent(stand.weergave, Modifier.fillMaxWidth().semantics { contentDescription = t("Kalender") }, { fadeIn(tween(duur)) togetherWith fadeOut(tween(duur / 2)) }, label = "kalender") { weergave ->
            when (weergave) {
                KalStand.Weergave.WEEK -> WeekDeel(stand, dagen, op, zet, if (opMaand) null else kiesDag)
                KalStand.Weergave.MAAND -> MaandDeel(stand, dagen, zet, kiesDag)
                KalStand.Weergave.JAAR -> JaarDeel(stand, dagen, zet, opMaand)
            }
        }
    }
}

@Composable
private fun KalKop(tekst: String, modifier: Modifier) = Tekst(tekst, 19.sp, modifier.padding(start = 4.dp).semantics { heading() }, gewicht = FontWeight.Bold, regel = 24.sp)

@Composable
private fun KalKnop(naam: String, aan: Boolean = true, tik: () -> Unit, teken: @Composable (Color) -> Unit) = Box(
    Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = naam }, Alignment.Center,
) { teken(if (aan) Kleur.accent else Color(0xFF555555)) }

/** Naar de week, de maand of het jaar, elk met zijn eigen tekening. */
@Composable
private fun Wissel(naar: KalStand.Weergave, stand: KalStand, zet: (KalStand) -> Unit) =
    KalKnop(when (naar) { KalStand.Weergave.WEEK -> t("Week"); KalStand.Weergave.MAAND -> t("Maand"); KalStand.Weergave.JAAR -> t("Jaar") }, tik = { zet(stand.toon(naar)) }) { kleur ->
        Canvas(Modifier.size(24.dp)) {
            val e = size.width / 24; val dik = 1.7f * e
            if (naar == KalStand.Weergave.JAAR) { for (rij in 0..2) for (k in 0..2) drawRoundRect(kleur, Offset((3.5f + 6.25f * k) * e, (3.5f + 6.25f * rij) * e), Size(4.5f * e, 4.5f * e), CornerRadius(1.2f * e), Stroke(dik)) }
            else {
                fun lijn(x1: Float, y1: Float, x2: Float, y2: Float) = drawLine(kleur, Offset(x1 * e, y1 * e), Offset(x2 * e, y2 * e), dik, StrokeCap.Round)
                drawRoundRect(kleur, Offset(3.5f * e, 5 * e), Size(17 * e, 15.5f * e), CornerRadius(3 * e), Stroke(dik)); lijn(3.5f, 10f, 20.5f, 10f); lijn(8f, 3f, 8f, 6.5f); lijn(16f, 3f, 16f, 6.5f)
                if (naar == KalStand.Weergave.WEEK) lijn(7.5f, 15.2f, 16.5f, 15.2f) else for (y in listOf(13.4f, 17f)) for (x in listOf(8f, 12f, 16f)) drawCircle(kleur, 1.1f * e, Offset(x * e, y * e))
            }
        }
    }

/** Wat een schermlezer van een dag hoort: de datum en wat er gelogd is. Op het wiel (`stil`) licht er niets op onder een vinger die voorbijveegt. */
private fun Modifier.dagKnop(datum: String, dag: KalDag?, gekozen: Boolean, kies: (String) -> Unit, stil: Boolean = false) = (if (stil) clickable(interactionSource = null, indication = null, role = Role.Button) { kies(datum) } else clickable(role = Role.Button) { kies(datum) }).clearAndSetSemantics {
    contentDescription = (listOf(dagNaam(datum)) + KalBol.entries.filter { dag?.gelogd(it) == true }.map { it.naam }).joinToString(", ")
    role = Role.Button; selected = gekozen; onClick { kies(datum); true }
}

@Composable
private fun DagCijfer(datum: String, stand: KalStand) {
    val gekozen = datum == stand.dag
    Box(
        Modifier.size(32.dp).then(if (gekozen) Modifier.background(Kleur.accent, CircleShape) else Modifier).then(if (datum == stand.vandaag) Modifier.border(1.5.dp, Kleur.accent, CircleShape) else Modifier), Alignment.Center,
    ) { Tekst("${datum.takeLast(2).toInt()}", 16.sp, kleur = if (gekozen) Vlak.opGeel else Kleur.tekst, gewicht = if (gekozen) FontWeight.Bold else FontWeight.SemiBold, regels = 1) }
}

// --- door de dagen vegen

/** Opspringen gaat verend: even voorbij de plaats waar het hoort, en terug. */
private val VEER = CubicBezierEasing(0.34f, 1.75f, 0.5f, 1f); private val VAK_VEER = CubicBezierEasing(0.34f, 1.45f, 0.5f, 1f)

/** Waar het wiel staat: opgeschoven met n dagen ligt dag n in het midden. */
private class Wiel(private val lijst: LazyListState, private val breed: Int, private val aantal: Int) {
    private val schuif get() = (lijst.firstVisibleItemIndex * breed + lijst.firstVisibleItemScrollOffset).toFloat()
    val plek get() = KalenderRekenen.strookPlek(schuif, breed.toFloat(), aantal)
    fun dag(nr: Int) = KalenderRekenen.opWiel(if (breed > 0) nr - schuif / breed else 0f)
}

/**
 * De strook: een rij dagen waar je doorheen veegt, met altijd een hele week in beeld. Ze liggen als balletjes op een wiel: klein aan
 * de kant, en groter als ze door het midden komen. Pas als ze op een dag blijft liggen en je vinger er af is, ben je geland: dan
 * springt die dag naar boven, op de plaats van de weekdag (die staat al voluit in de kop). Is er geen `tik`, dan schuift de strook
 * naar de dag die je aantikt.
 */
@Composable
private fun WeekDeel(stand: KalStand, dagen: Map<String, KalDag>, op: Boolean, zet: (KalStand) -> Unit, tik: ((String) -> Unit)?) = Column {
    Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) { Wissel(KalStand.Weergave.MAAND, stand, zet); KalKop(Datum.voluit(stand.midden), Modifier.weight(1f)) }
    val strook = remember(stand.vandaag) { KalenderRekenen.strook(stand.vandaag) }
    val lijst = rememberLazyListState(strook.indexOf(stand.dag).coerceAtLeast(0)); val werk = rememberCoroutineScope(); val tril = LocalHapticFeedback.current
    // Hier schuif je door de dagen: de veeg terug begint niet op de strook.
    BoxWithConstraints(Modifier.padding(horizontal = 12.dp).fillMaxWidth().eigenVeeg().vervaagt()) {
        val stap = constraints.maxWidth / 7; val breed = with(LocalDensity.current) { stap.toDp() }
        val wiel = remember(lijst, stap, strook) { Wiel(lijst, stap, strook.size) }; val plek by remember(wiel) { derivedStateOf { wiel.plek } }; val beweegt = lijst.isScrollInProgress
        LaunchedEffect(plek.nr) { if (lijst.isScrollInProgress) tril.performHapticFeedback(HapticFeedbackType.TextHandleMove) }
        LaunchedEffect(plek, beweegt, stand.onderweg, stand.dag, strook) {
            val hier = strook[plek.nr]
            if (beweegt) { if (!plek.geland || hier != stand.midden) zet(stand.copy(onderweg = hier)) }
            // Ze ligt stil: geland op een dag, of ertussen, en dan gaat ze naar de dichtste.
            else if (stand.onderweg != null) { if (plek.geland) zet(stand.kies(hier)) else werk.launch { lijst.animateScrollToItem(plek.nr) } }
            // Kwam er een andere dag van buiten de strook (een tik, middernacht), dan ligt die straks in het midden.
            else strook.indexOf(stand.dag).let { if (it >= 0 && it != plek.nr) lijst.scrollToItem(it) }
        }
        val kies = tik ?: { datum: String -> werk.launch { lijst.animateScrollToItem(strook.indexOf(datum)) }; Unit }
        // Er liggen aan elke kant twee dagen meer klaar dan er in een week passen: aan de rand van het wiel schuiven die nog in beeld.
        LazyRow(Modifier.requiredWidth(breed * 11), lijst, PaddingValues(horizontal = breed * 5), flingBehavior = rememberSnapFlingBehavior(lijst, SnapPosition.Center)) {
            itemsIndexed(strook, { _, datum -> datum }) { nr, datum ->
                val gekozen = datum == stand.midden
                Box(Modifier.width(breed)) {
                    WielDag(datum, if (nr == 0 || datum.endsWith("-01")) Opmaak.kortDatum(datum) else Datum.weekdag(datum), stand, gekozen && op, Modifier.dagKnop(datum, dagen[datum], gekozen, kies, stil = true)) { wiel.dag(nr) }
                    // De dagen die nog komen, vullen rechts de week aan. Daar kan je niet landen.
                    if (nr == strook.lastIndex) Row(Modifier.wrapContentWidth(Alignment.Start, true).offset(breed).clearAndSetSemantics { }) {
                        for (n in 1..4) Progressie.terug(datum, -n).let { later -> Box(Modifier.width(breed)) { WielDag(later, if (later.endsWith("-01")) Opmaak.kortDatum(later) else Datum.weekdag(later), stand, false, Modifier) { wiel.dag(nr + n) } } }
                    }
                }
            }
        }
    }
}

/** Aan de randen loopt het wiel weg in de kaart. */
private fun Modifier.vervaagt() = graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen).drawWithContent {
    drawContent(); drawRect(Brush.horizontalGradient(0f to Color.Transparent, 0.14f to Color.Black, 0.86f to Color.Black, 1f to Color.Transparent), blendMode = BlendMode.DstIn)
}

/** Een dag op het wiel: de weekdag met het bolletje eronder. */
@Composable
private fun WielDag(datum: String, weekdag: String, stand: KalStand, springt: Boolean, modifier: Modifier, wiel: () -> OpWiel) {
    // Weggaan gaat meteen: onderweg telt enkel de strook.
    val hoog by animateFloatAsState(if (springt) 1f else 0f, if (voedingStil()) snap() else if (springt) tween(440, easing = VEER) else tween(150), label = "dag")
    val gekozen = datum == stand.midden; val later = datum > stand.vandaag
    Column(
        Modifier.fillMaxWidth().graphicsLayer {
            val nu = wiel(); translationX = nu.schuif * size.width; scaleX = nu.diep; scaleY = nu.diep; alpha = nu.zicht
            // Alles draait rond het midden van het bolletje: zo blijven ze op een lijn.
            transformOrigin = TransformOrigin(0.5f, 1 - 26.dp.toPx() / size.height)
        }.then(modifier).padding(top = 2.dp, bottom = 6.dp), Arrangement.spacedBy(5.dp), Alignment.CenterHorizontally,
    ) {
        Tekst(weekdag, 13.sp, Modifier.graphicsLayer { translationY = (1 - wiel().bol) * 14.dp.toPx(); alpha = 1 - hoog.coerceIn(0f, 1f) }.krimp(), if (later) LATER else Vlak.dim, regel = 18.sp, regels = 1)
        Box(
            Modifier.size(40.dp).graphicsLayer { val groot = wiel().bol * (1 + 0.2f * hoog); scaleX = groot; scaleY = groot; translationY = -12.dp.toPx() * hoog }
                .drawBehind { drawCircle(lerp(if (gekozen) Color(0xFF2E2B20) else Color(0xFF242424), Kleur.accent, hoog.coerceIn(0f, 1f))) }
                .then(if (datum == stand.vandaag && !springt) Modifier.border(2.dp, Kleur.accent, CircleShape) else Modifier), Alignment.Center,
        ) { Tekst("${datum.takeLast(2).toInt()}", 20.sp, Modifier.graphicsLayer { val maat = wiel().cijfer; scaleX = maat; scaleY = maat }, if (springt) Vlak.opGeel else if (later) LATER else Kleur.tekst, if (gekozen) FontWeight.Bold else FontWeight.SemiBold, regels = 1) }
    }
}

@Composable
private fun RondIcoon(@DrawableRes beeld: Int, vak: Int, maat: Int, vlak: Color, kleur: Color) = Box(Modifier.size(vak.dp).background(vlak, CircleShape), Alignment.Center) { Image(painterResource(beeld), null, Modifier.size(maat.dp), colorFilter = ColorFilter.tint(kleur)) }

@Composable
private fun MaandDeel(stand: KalStand, dagen: Map<String, KalDag>, zet: (KalStand) -> Unit, kiesDag: (String) -> Unit) = Column(Modifier.padding(horizontal = 12.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        KalKop(ProgressieDetail.hoofdletter(ProgressieDetail.maand(stand.maand, stand.vandaag)), Modifier.weight(1f)); Wissel(KalStand.Weergave.WEEK, stand, zet); Wissel(KalStand.Weergave.JAAR, stand, zet)
    }
    val rooster = remember(stand.maand) { KalenderRekenen.rooster(stand.maand).chunked(7) }
    // Een maand die op maandag begint, enkel voor de namen van de dagen.
    Row(Modifier.fillMaxWidth().padding(bottom = 2.dp).clearAndSetSemantics { }) { KalenderRekenen.rooster("2024-01").take(7).filterNotNull().forEach { Box(Modifier.weight(1f), Alignment.Center) { Tekst(Datum.weekdag(it), 13.sp, kleur = Vlak.dim, regel = 17.sp, regels = 1) } } }
    rooster.forEach { week ->
        Row(Modifier.fillMaxWidth()) {
            (week + List(7 - week.size) { null }).forEach { datum ->
                val dag = datum?.let(dagen::get)
                Column(
                    Modifier.weight(1f).then(if (datum == null) Modifier else if (datum > stand.vandaag) Modifier.clearAndSetSemantics { } else Modifier.clip(RoundedCornerShape(12.dp)).dagKnop(datum, dag, datum == stand.dag, kiesDag)).heightIn(min = if (datum == null) 0.dp else 50.dp).padding(vertical = 3.dp),
                    Arrangement.spacedBy(5.dp), Alignment.CenterHorizontally,
                ) {
                    if (datum == null) return@Column
                    if (datum > stand.vandaag) Box(Modifier.size(32.dp), Alignment.Center) { Tekst("${datum.takeLast(2).toInt()}", 16.sp, kleur = LATER, regels = 1) }
                    else { DagCijfer(datum, stand); Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) { KalBol.entries.forEach { Box(Modifier.size(6.dp).background(if (dag?.gelogd(it) == true) Kleur.accent else Color(0xFF383838), CircleShape)) } } }
                }
            }
        }
    }
}

@Composable
private fun JaarDeel(stand: KalStand, dagen: Map<String, KalDag>, zet: (KalStand) -> Unit, opMaand: Boolean) = Column(Modifier.padding(horizontal = 12.dp)) {
    val jaar = stand.maand.take(4).toInt(); val gelogd = remember(dagen) { dagen.keys.map { it.take(7) }.toSet() }
    fun blader(naar: Int) = zet(stand.kiesMaand("$naar${stand.maand.drop(4)}", dagen))
    Row(verticalAlignment = Alignment.CenterVertically) {
        KalKop("$jaar", Modifier.weight(1f))
        KalKnop(t("Vorig jaar"), jaar > KalenderRekenen.eersteJaar(dagen, stand.vandaag), { blader(jaar - 1) }) { VlakPijl(it, terug = true) }
        KalKnop(t("Volgend jaar"), jaar < stand.vandaag.take(4).toInt(), { blader(jaar + 1) }) { VlakPijl(it) }
        Wissel(KalStand.Weergave.WEEK, stand, zet); Wissel(KalStand.Weergave.MAAND, stand, zet)
    }
    Column(Modifier.padding(top = 6.dp), Arrangement.spacedBy(8.dp)) {
        KalenderRekenen.maanden(jaar).chunked(4).forEach { rij ->
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                rij.forEach { maand ->
                    val gekozen = maand == stand.maand; val later = maand > stand.vandaag.take(7); val vol = maand in gelogd; val rond = RoundedCornerShape(12.dp)
                    Box(
                        Modifier.weight(1f).scale(if (gekozen) 1.06f else 1f).clip(rond).then(if (gekozen) Modifier.background(Kleur.accent) else Modifier.border(1.dp, if (vol) GEKOZEN_RAND else Vlak.rand, rond))
                            .clickable(!later, role = Role.Button) { zet(stand.kiesMaand(maand, dagen).let { if (opMaand) it.toon(KalStand.Weergave.MAAND) else it }) }
                            .semantics { selected = gekozen; contentDescription = ProgressieDetail.maand(maand, "$jaar-01-01") }.heightIn(min = 52.dp),
                        Alignment.Center,
                    ) { Tekst(Opmaak.kortDatum("$maand-01").filter(Char::isLetter), 16.sp, Modifier.krimp().clearAndSetSemantics { }, if (gekozen) Vlak.opGeel else if (later) Color(0xFF565656) else if (vol) Kleur.tekst else Vlak.pijl, FontWeight.SemiBold, regels = 1) }
                }
            }
        }
    }
}

// --- op het hoofdscherm

/** De kalender staat er meteen; zodra geweten is wat er gelogd is, springt de gekozen dag op. */
@Composable
fun KalenderBlok(model: ProgressieModel, weg: Weg) {
    val stand = model.kalender; val dagen = model.kalenderDagen
    LaunchedEffect(stand.verderTerug, weg.bovenaan) { if (stand.verderTerug && weg.bovenaan) model.voedingHeel.vraag() }
    val open = { dag: String -> model.kalender = stand.kies(dag); weg.ga("$KALENDERDAG/$dag") }
    // Onderweg toont de strook enkel dagen; wat er gelogd is, komt als je landt.
    val op = stand.weergave != KalStand.Weergave.WEEK || model.kalenderKlaar && stand.onderweg == null
    Column(Modifier.fillMaxWidth().padding(top = 10.dp).kaartVlak().padding(top = 6.dp, bottom = 14.dp)) {
        Kalender(stand, dagen, op, { model.kalender = it }, kiesDag = open)
        // Training, voeding en beweging naast elkaar: van de gekozen dag, of het gemiddelde van de gekozen maand.
        val kop = when (stand.weergave) { KalStand.Weergave.WEEK -> ""; KalStand.Weergave.MAAND -> Datum.voluit(stand.dag); KalStand.Weergave.JAAR -> t("Gemiddeld in {maand}", "maand" to ProgressieDetail.maand(stand.maand, stand.vandaag)) }
        if (kop.isNotEmpty()) Tekst(kop, 16.sp, Modifier.padding(16.dp, 12.dp, 16.dp, 0.dp), gewicht = FontWeight.SemiBold, regel = 21.5.sp)
        BoxWithConstraints(Modifier.fillMaxWidth().padding(12.dp, 10.dp, 12.dp, 0.dp)) {
            // Zolang we het niet weten, zegt de kalender niet dat er niets gelogd werd.
            fun geen(bol: KalBol) = if (model.kalenderBekend && (bol != KalBol.VOEDING || !stand.verderTerug || model.voedingBekend)) t("niet gelogd") else "…"
            // Met heel grote letters passen er geen drie naast elkaar.
            if (maxWidth / LocalDensity.current.fontScale < 259.dp) Column(Modifier.padding(horizontal = 4.dp).alpha(if (op) 1f else 0f).then(if (op) Modifier else Modifier.clearAndSetSemantics { })) { KalBol.entries.forEach { SomRegel(it.naam, waarde(it, stand, dagen), geen(it)) } }
            else Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { KalBol.entries.forEach { SomVak(it, waarde(it, stand, dagen), geen(it), op, Modifier.weight(1f)) } }
        }
        VlakKnop(t("Meer zien"), Modifier.padding(16.dp, 12.dp, 16.dp, 0.dp)) { open(stand.midden) }
    }
}

private fun waarde(bol: KalBol, stand: KalStand, dagen: Map<String, KalDag>): String? {
    if (stand.weergave == KalStand.Weergave.JAAR) {
        val g = KalenderRekenen.gemiddelde(dagen, stand.maand, stand.vandaag)
        return when (bol) {
            KalBol.TRAINING -> g.trainingen?.let { t("{n} per week", "n" to ProgressieDetail.cijfer(it)) }
            KalBol.VOEDING -> g.kcal?.let { t("{n} kcal per dag", "n" to ProgressieDetail.heel(it)) }
            KalBol.BEWEGING -> g.stappen?.let { t("{n} stappen per dag", "n" to ProgressieDetail.heel(it)) }
        }
    }
    val dag = dagen[stand.dag] ?: return null
    return when (bol) {
        KalBol.TRAINING -> if (dag.trainingen.size > 1) t("{n} trainingen", "n" to dag.trainingen.size) else dag.trainingen.firstOrNull()?.let { ProgressieDetail.trainingNaam(it).ifEmpty { t("1 training") } }
        KalBol.VOEDING -> dag.kcal?.let { "${ProgressieDetail.heel(it)} kcal" }
        KalBol.BEWEGING -> dag.stappen?.let(::stappenTekst)
    }
}

/** Een rond icoon met eronder wat er gelogd is. Ze komen een voor een van achter het bolletje, en gaan daar in een keer weer heen. */
@Composable
private fun SomVak(bol: KalBol, waarde: String?, geen: String, op: Boolean, modifier: Modifier) {
    val uit by animateFloatAsState(if (op) 1f else 0f, if (voedingStil()) snap() else if (op) tween(460, 50 * bol.ordinal, VAK_VEER) else tween(150), label = "vak")
    Column(
        modifier.graphicsLayer {
            val weg = 1 - uit; val groot = 1 - 0.6f * weg; scaleX = groot; scaleY = groot; alpha = uit.coerceIn(0f, 1f); translationX = (1 - bol.ordinal) * 0.7f * size.width * weg; translationY = -26.dp.toPx() * weg
        }.then(if (op) Modifier.semantics(mergeDescendants = true) { } else Modifier.clearAndSetSemantics { }), horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        RondIcoon(bol.beeld, 40, 23, if (waarde == null) Color(0xFF242424) else Kleur.accent, if (waarde == null) Color(0xFF7A7A7A) else Vlak.opGeel)
        Tekst(bol.naam, 13.sp, Modifier.padding(top = 5.dp).krimp(), Vlak.dim, regel = 17.5.sp, regels = 1)
        // Er is altijd plaats voor twee regels: zo verspringt er niets van dag tot dag.
        Tekst(waarde ?: geen, 15.sp, Modifier.heightIn(min = with(LocalDensity.current) { 40.sp.toDp() }).krimpWoord(), if (waarde == null) Vlak.dim else Kleur.tekst, if (waarde == null) FontWeight.Normal else FontWeight.SemiBold, regel = 20.sp, midden = true, regels = 3)
    }
}

/** Past het langste woord niet op een regel, dan wordt de tekst kleiner in plaats van middenin te breken. */
private fun Modifier.krimpWoord() = layout { tekst, ruimte ->
    val nodig = maxOf(tekst.minIntrinsicWidth(Constraints.Infinity), ruimte.maxWidth); val deel = ruimte.maxWidth.toFloat() / nodig; val p = tekst.measure(Constraints(maxWidth = nodig))
    layout(ruimte.maxWidth, ruimte.constrainHeight((p.height * deel).roundToInt())) { p.placeWithLayer((ruimte.maxWidth - p.width) / 2, 0) { scaleX = deel; scaleY = deel; transformOrigin = TransformOrigin(0.5f, 0f) } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SomRegel(naam: String, waarde: String?, geen: String) = FlowRow(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }.padding(vertical = 5.dp), Arrangement.SpaceBetween) {
    Tekst(naam, 16.sp, Modifier.padding(end = 14.dp), Vlak.dim, regel = 22.sp)
    Tekst(waarde ?: geen, 16.sp, kleur = if (waarde == null) Vlak.dim else Kleur.tekst, gewicht = if (waarde == null) FontWeight.Normal else FontWeight.SemiBold, regel = 22.sp)
}

// --- het aparte scherm

/** Het eindpunt van elke tik op een datum: een maand, met daaronder de workout, de voeding, de beweging en het dagboek van die dag. */
@Composable
fun DagPagina(model: ProgressieModel, weg: Weg, begin: String) = ProgPagina(t("Kalender"), weg, listOf(model.trainingen, model.maten, model.voeding), listOf(model.programmas)) {
    var dag by rememberSaveable { mutableStateOf(begin) }; var maand by rememberSaveable { mutableStateOf(begin.take(7)) }; var weergave by rememberSaveable { mutableStateOf(KalStand.Weergave.MAAND) }; var geraden by rememberSaveable { mutableStateOf(false) }; var onderweg by remember { mutableStateOf<String?>(null) }
    val dagen = model.kalenderDagen; val stand = KalStand(model.vandaag, minOf(dag, model.vandaag), weergave, maand, geraden, onderweg).ververs(dagen, model.vandaag)
    val zet = { s: KalStand -> dag = s.dag; maand = s.maand; weergave = s.weergave; geraden = s.isGeraden; onderweg = s.onderweg }
    LaunchedEffect(stand.verderTerug, weg.bovenaan) { if (stand.verderTerug && weg.bovenaan) model.voedingHeel.vraag() }
    Column(Modifier.fillMaxWidth().padding(top = 10.dp).kaartVlak().padding(top = 6.dp, bottom = 14.dp)) { Kalender(stand, dagen, stand.onderweg == null, zet, opMaand = true) { zet(stand.kies(it)) } }
    Kopje(Datum.voluit(stand.dag))
    // Een andere dag begint dichtgeklapt.
    key(stand.dag) {
        val nu = dagen[stand.dag] ?: KalDag(); val namen = remember(model.programmas.waarde) { KalenderRekenen.namen(model.programmas.waarde.orEmpty()) }
        Column(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp)) {
            KalDeel(R.drawable.menu_training, if (nu.trainingen.isEmpty()) t("Geen training gelogd") else meervoud(nu.trainingen.size, "1 training gelogd", "{n} trainingen gelogd"), nu.trainingen.map { trainingKlap(it, namen) })
            if (nu.voeding.isEmpty() && stand.verderTerug && !model.voedingBekend) KalDeel(R.drawable.menu_voeding, model.voedingHeel.fout ?: t("Voeding laden…"))
            else KalDeel(R.drawable.menu_voeding, if (nu.voeding.isEmpty()) t("Geen voeding gelogd") else t("Voeding gelogd"), listOfNotNull(voedingKlap(nu.voeding)))
            KalDeel(R.drawable.stappen, nu.stappen?.let(::stappenTekst) ?: t("Geen beweging gelogd"), leeg = nu.stappen == null)
            val dagboek = if (nu.ingevuld) antwoorden(nu.dagboek, model.verborgen) else emptyList()
            KalDeel(
                R.drawable.tegel_dagboek, if (dagboek.isEmpty()) t("Geen dagboek gelogd") else t("Dagboek gelogd"),
                if (dagboek.isEmpty()) emptyList() else listOf(Klap(dagboek.take(2).joinToString(", ") { if (it.waarde.isEmpty()) it.naam else "${it.naam}: ${it.waarde}" }, "", dagboek)),
            )
        }
    }
}

private class KlapRij(val naam: String, val waarde: String = "", val bij: String = "")
private class Klap(val titel: String, val onder: String, val rijen: List<KlapRij>)

private fun trainingKlap(rij: JsonElement, namen: Map<String, String>): Klap {
    val delen = ProgressieDetail.inhoud(rij); val programma = rij["data"]["program_id"].id?.let(namen::get).orEmpty(); val naam = ProgressieDetail.trainingNaam(rij).ifEmpty { t("Training") }
    val sets = Progressie.setsTekst(delen.sumOf { it.sets.size }.toDouble())
    return Klap(programma.ifEmpty { naam }, if (programma.isEmpty()) sets else "$naam, $sets", delen.map { d ->
        KlapRij(d.naam.ifEmpty { t("Oefening") }, bij = d.sets.mapNotNull { s ->
            if (d.cardio) listOfNotNull(t("{n} min", "n" to Progressie.nl(s.minuten ?: 0.0)), s.km?.takeIf { it > 0 }?.let { "${Progressie.nl(it)} km" }).joinToString(", ") else s.reps?.let { Progressie.setTekst(s.kg ?: 0.0, it.toInt()) }
        }.joinToString(", "))
    })
}

private fun voedingKlap(rijen: List<JsonElement>): Klap? {
    if (rijen.isEmpty()) return null
    fun som(m: String) = ProgressieDetail.heel(KompasData.totaal(rijen, m))
    return Klap("${som("kcal")} kcal", t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet", "eiwit" to som("eiwit"), "kh" to som("kh"), "vet" to som("vet")), KompasData.maaltijden(rijen).map { (naam, happen) ->
        KlapRij(naam, "${ProgressieDetail.heel(happen.sumOf { it.kcal })} kcal", happen.joinToString(", ") { it.naam })
    })
}

/** Wat je die dag antwoordde, in de volgorde van je Dagboek. De stappen staan al bij Beweging. */
private fun antwoorden(data: JsonElement?, gewichtVerborgen: Boolean): List<KlapRij> {
    fun lees(veld: String) = data[veld]?.id?.trim()?.ifEmpty { null }
    return listOfNotNull(lees("energie")?.let { Gevoel.van(it) }?.let { KlapRij(t("Gevoel"), it.naam) }) +
        (DagVragen.VAST + DagVragen.EXTRA + DagVragen.COACH).filter { it.id != "stappen" && !(gewichtVerborgen && it.id == "gewicht") }.mapNotNull { vraag ->
            val gevuld = vraag.velden.mapNotNull { veld -> lees(veld.veld)?.let { veld to it } }; if (gevuld.isEmpty()) return@mapNotNull null
            KlapRij(vraag.rijNaam, ProgressieDetail.hoofdletter(gevuld.filter { it.first.soort != VeldSoort.TEKST }.joinToString(", ") { (veld, w) -> DagTekst.veld(veld, w, kort = true) }), gevuld.firstOrNull { it.first.soort == VeldSoort.TEKST }?.second.orEmpty())
        }
}

/** Eén onderdeel van een dag: een rond icoon met wat er gelogd is, en eronder wat je kan openklappen. */
@Composable
private fun KalDeel(@DrawableRes beeld: Int, kop: String, klappen: List<Klap> = emptyList(), leeg: Boolean = klappen.isEmpty()) = VlakKaart(boven = 0.dp, onder = 0.dp) {
    Row(Modifier.fillMaxWidth().heightIn(min = 54.dp).padding(vertical = 8.dp).semantics(mergeDescendants = true) { heading() }, Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        RondIcoon(beeld, 30, 18, if (leeg) Vlak.vak else Kleur.accent, if (leeg) Color(0xFF7A7A7A) else Vlak.opGeel)
        Tekst(kop, 17.sp, Modifier.weight(1f), if (leeg) Vlak.dim else Kleur.tekst, if (leeg) FontWeight.Normal else FontWeight.SemiBold, regel = 22.5.sp)
    }
    klappen.forEach { klap ->
        var open by remember { mutableStateOf(false) }
        Column(Modifier.fillMaxWidth().animateContentSize(if (voedingStil()) tween(0) else tween(220))) {
            Box(Modifier.fillMaxWidth().rijLijn())
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.semantics(mergeDescendants = true) { stateDescription = if (open) t("Open") else t("Dicht") }.heightIn(min = 56.dp).padding(vertical = 8.dp),
                Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Tekst(klap.titel, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
                    if (klap.onder.isNotEmpty()) Tekst(klap.onder, 14.sp, kleur = Vlak.dim, regel = 19.5.sp)
                }
                MeerPijl(open)
            }
            if (open) Column(Modifier.padding(bottom = 10.dp)) { klap.rijen.forEach { KlapRegel(it) } }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun KlapRegel(rij: KlapRij) = Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }.padding(vertical = 8.dp)) {
    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
        Tekst(rij.naam, 15.sp, Modifier.padding(end = 14.dp), gewicht = FontWeight.SemiBold, regel = 21.sp)
        if (rij.waarde.isNotEmpty()) Tekst(rij.waarde, 15.sp, regel = 21.sp)
    }
    if (rij.bij.isNotEmpty()) Tekst(rij.bij, 14.sp, kleur = Vlak.dim, regel = 20.5.sp)
}
