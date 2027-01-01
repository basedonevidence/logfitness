// De grafieken van Progressie: de kleine op een kaart en de grote op de detailpagina's. Geel is wat telt: de lijn, en de staaf
// die je aantikte (anders de laatste). Gedempt is wat voorbij is, roze enkel voor calorieën boven je doel. Elke macro heeft
// overal haar eigen kleur. Een doel is altijd een stippellijn. Tik op een grafiek, of schuif erover met je vinger, en je leest
// de waarde en de dag; nog eens tikken en het vakje is weg. Zelfde maten als ProgressieGrafiek.swift van de iPhone-app. Een schermlezer hoort één zin die
// zegt wat erop staat, en stapt dan van waarde naar waarde.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

object GrafiekKleur {
    val vorige = Color(0xFF85753A); val leeg = Color(0xFF333333); val punt = Color(0xFF6B6B6B)
    val doel = Color(0xFF9A9A9A); val doelStaaf = Color(0xFFB5B5B5); val onderhoud = Color(0xFF8A8A8A); val tekst = Color(0xFFC2C2C2)
    /** Boven je doel, enkel bij calorieën. De gekozen staaf krijgt de volle kleur. */
    val over = Color(0xFFA96567)
    /** Het vakje met wat je aantikte, de streep ernaartoe, en de rand rond een punt op een lijn. */
    val wolk = Color(0xFF2C2C2C); val wijzer = Color(0xFF6F6F6F); val vlak = Color(0xFF151515)
    /** De stippellijn over de toppen van de staven. */
    val toplijn = Color(0xFFF4F4F4)
}

/** Staat dit toestel smaller dan 360 dp, dan is alles op een kaart wat kleiner. */
@Composable
fun smal() = LocalConfiguration.current.screenWidthDp < 360

/** De vorm op een kaart, zonder getallen. Met minder dan twee punten is er niets te zien. */
@Composable
fun MiniGrafiek(staven: Boolean, punten: List<Double>, doel: Double?, modifier: Modifier = Modifier) {
    val top = max(punten.maxOrNull() ?: 0.0, doel ?: 0.0)
    if (punten.size < 2 || staven && top <= 0) return
    Canvas(modifier.then(if (smal()) Modifier.size(76.dp, 34.dp) else Modifier.size(104.dp, 46.dp)).clearAndSetSemantics { }) {
        // Getekend op een veld van 104 bij 46.
        scale(size.width / 104, size.height / 46, Offset.Zero) {
            val streep = PathEffect.dashPathEffect(floatArrayOf(4f, 4f))
            if (staven) {
                val b = 100f / punten.size
                punten.forEachIndexed { i, v ->
                    val hoog = max(2.0, 38 * v / top).toFloat(); val rond = min(4f, 0.2f * b)
                    drawRoundRect(if (i == punten.lastIndex) Kleur.accent else GrafiekKleur.vorige, Offset(2 + (i + 0.14f) * b, 46 - hoog), Size(0.72f * b, hoog), CornerRadius(rond))
                }
                if (doel != null) (46 - 38 * doel / top).toFloat().let { drawLine(GrafiekKleur.doelStaaf, Offset(0f, it), Offset(104f, it), 1.4f, pathEffect = streep) }
            } else {
                val alle = punten + listOfNotNull(doel); val laag = alle.min(); val hoog = alle.max()
                fun y(v: Double) = (4 + 38 * (1 - if (hoog > laag) (v - laag) / (hoog - laag) else 0.5)).toFloat()
                fun x(i: Int) = 4 + 92f * i / (punten.size - 1)
                if (doel != null) drawLine(GrafiekKleur.onderhoud, Offset(2f, y(doel)), Offset(102f, y(doel)), 1.4f, pathEffect = streep)
                drawPath(Path().apply { punten.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }, Kleur.accent, style = Stroke(2.6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawCircle(Kleur.accent, 4.2f, Offset(x(punten.lastIndex), y(punten.last())))
            }
        }
    }
}

/** Links en rechts onder een grafiek: van wanneer tot wanneer. */
@Composable
private fun Onderschrift(links: String, rechts: String) = Row(Modifier.fillMaxWidth().padding(top = 8.dp), Arrangement.spacedBy(12.dp)) {
    Tekst(links, 13.sp, Modifier.weight(1f), Vlak.dim, regel = 17.sp)
    if (rechts.isNotEmpty()) BasicText(rechts, Modifier.weight(1f), TextStyle(Vlak.dim, 13.sp, fontFamily = Letter.tekst, lineHeight = 17.sp, textAlign = TextAlign.End))
}

// --- wat je aantikte

/** Wat je op een grafiek aantikte. `vorige` en `deel` laten het vakje en de kleuren vervagen in plaats van te springen. */
@Stable
private class Keuze(private val scope: CoroutineScope, private val tril: HapticFeedback) {
    var nu by mutableStateOf<Int?>(null); private set
    private var vorige by mutableStateOf<Int?>(null)
    private var deel by mutableFloatStateOf(1f)
    private var bezig: Job? = null

    fun kies(punt: Int?) {
        if (punt == nu) return
        vorige = nu; nu = punt; deel = 0f; tril.performHapticFeedback(HapticFeedbackType.TextHandleMove); bezig?.cancel()
        bezig = scope.launch { animate(0f, 1f, animationSpec = tween(180, easing = LinearOutSlowInEasing)) { v, _ -> deel = v } }
    }
    /** Nog eens tikken op hetzelfde, en het vakje is weg. Wie schuift, houdt wat onder zijn vinger ligt. */
    fun raak(punt: Int?, tik: Boolean) { if (punt != null) kies(if (tik && punt == nu) null else punt) }

    /** Tekent wat gekozen is, en tijdens de wissel ook nog wat het was. */
    fun toon(teken: (Int, Float) -> Unit) { vorige?.let { if (deel < 1f) teken(it, 1 - deel) }; nu?.let { teken(it, deel) } }
    /** Hoe sterk dit punt gekozen is, van 0 tot 1. */
    fun gekozen(i: Int) = lerp(if (vorige == i) 1f else 0f, if (nu == i) 1f else 0f, deel)
    /** Hoe sterk dit punt eruit springt: wat je aantikte, en anders het laatste. */
    fun aan(i: Int, laatste: Boolean) = lerp(if (vorige?.let { it == i } ?: laatste) 1f else 0f, if (nu?.let { it == i } ?: laatste) 1f else 0f, deel)
}

/** Andere dagen: dan slaat wat je aantikte nergens meer op. Andere waarden bij dezelfde dagen mogen blijven staan. */
@Composable
private fun rememberKeuze(dagen: List<String>): Keuze { val scope = rememberCoroutineScope(); val tril = LocalHapticFeedback.current; return remember(dagen, tril) { Keuze(scope, tril) } }

/** Enkel een tik. Een vinger die verschuift, hoort bij het scrollen of bij de veeg naar het vorige scherm: die kiest niets en wordt niet opgegeten. */
fun Modifier.tikOp(vararg sleutels: Any?, tik: PointerInputScope.(Offset) -> Unit) = pointerInput(*sleutels) {
    var neer = Offset.Zero
    detectTapGestures(onPress = { neer = it }, onTap = { if ((it - neer).getDistance() <= viewConfiguration.touchSlop) tik(it) })
}

/**
 * Een tik, of een vinger die opzij schuift: `raak` krijgt waar hij staat, en of het een tik was. De veeg naar het vorige scherm
 * begint hier niet (Max, 26/12/2026): anders veegde je het scherm weg terwijl je over de lijn schoof. Op en neer rolt de pagina.
 */
@Composable
private fun Modifier.schuifOp(vararg sleutels: Any?, raak: PointerInputScope.(Offset, Boolean) -> Unit) = eigenVeeg().tikOp(*sleutels) { raak(it, true) }.pointerInput(*sleutels) {
    detectHorizontalDragGestures(onDragStart = { raak(it, false) }) { vinger, _ -> vinger.consume(); raak(vinger.position, false) }
}

/** Wat een schermlezer hoort: eerst de zin, en dan van punt naar punt (omhoog is later, omlaag is vroeger). */
private fun Modifier.leesbaar(zin: String, aantal: Int, keuze: Keuze, lees: (Int) -> String) = clearAndSetSemantics {
    contentDescription = zin
    if (aantal > 0) {
        stateDescription = keuze.nu?.let(lees).orEmpty()
        progressBarRangeInfo = ProgressBarRangeInfo((keuze.nu ?: aantal).toFloat(), 0f..aantal.toFloat(), aantal - 1)
        setProgress { keuze.kies(it.roundToInt().coerceIn(0, aantal - 1)); true }
    }
}

/** Wat er in het vakje staat: de waarde en de dag. */
class Lees(val waarde: String, val bij: String) { val hardop get() = "$waarde, $bij" }

private fun letters(kleur: Color, maat: Int, gewicht: FontWeight = FontWeight.Normal) = TextStyle(kleur, maat.sp, gewicht, fontFamily = Letter.tekst)
private val wolkWaarde = letters(Kleur.tekst, 15, FontWeight.Bold); private val wolkBij = letters(Vlak.link, 13)

/** Het vakje boven een grafiek. Past het niet op één regel, dan staat de dag eronder. */
private class Wolk(val waarde: TextLayoutResult, val bij: TextLayoutResult?, val naast: Boolean, val breed: Float, val hoog: Float)
private fun Density.wolk(meter: TextMeasurer, lees: Lees, ruimte: Float): Wolk {
    val opzij = 20.dp.toPx(); val binnen = Constraints(maxWidth = max(1, (ruimte - opzij).toInt()))
    val waarde = meter.measure(lees.waarde, wolkWaarde, constraints = binnen); val bij = if (lees.bij.isEmpty()) null else meter.measure(lees.bij, wolkBij, constraints = binnen)
    val samen = waarde.size.width + (bij?.let { 8.dp.toPx() + it.size.width } ?: 0f); val naast = samen <= ruimte - opzij
    return Wolk(waarde, bij, naast, opzij + if (naast) samen else maxOf(waarde.size.width, bij?.size?.width ?: 0).toFloat(), 10.dp.toPx() + waarde.size.height + if (naast) 0 else bij?.size?.height ?: 0)
}
/** Hoeveel plaats er boven de grafiek blijft voor het vakje: de langste tekst past erin, ook bij grote letters. */
private fun Density.hoofd(meter: TextMeasurer, lees: List<Lees>, ruimte: Float): Float =
    lees.maxByOrNull { it.waarde.length + it.bij.length }?.let { max(34.dp.toPx(), wolk(meter, it, ruimte).hoog + 4.dp.toPx()) } ?: 0f

/** Het vakje boven `x`, en altijd binnen de grafiek, ook aan de rand. */
private fun DrawScope.wolk(w: Wolk, x: Float, y: Float, breed: Float, sterkte: Float) {
    val links = if (w.breed > breed) breed - w.breed else (x - w.breed / 2).coerceIn(0f, breed - w.breed); val a = Offset(links + 10.dp.toPx(), y + 5.dp.toPx())
    drawRoundRect(GrafiekKleur.wolk, Offset(links, y), Size(w.breed, w.hoog), CornerRadius(9.dp.toPx()), alpha = sterkte)
    drawText(w.waarde, topLeft = a, alpha = sterkte)
    w.bij?.let { drawText(it, topLeft = a + if (w.naast) Offset(w.waarde.size.width + 8.dp.toPx(), w.waarde.firstBaseline - it.firstBaseline) else Offset(0f, w.waarde.size.height.toFloat()), alpha = sterkte) }
}

/** Een punt op een lijn, met een randje in de kleur van de achtergrond. */
private fun DrawScope.punt(kleur: Color, plek: Offset, maat: Float, sterkte: Float = 1f) {
    drawCircle(GrafiekKleur.vlak, (maat / 2 + 2).dp.toPx(), plek, sterkte); drawCircle(kleur, (maat / 2).dp.toPx(), plek, sterkte)
}
private fun DrawScope.streep(kleur: Color, y: Float, breed: Float, dik: Float, aan: Float, uit: Float, rond: Boolean = false) =
    drawLine(kleur, Offset(0f, y), Offset(breed, y), dik.dp.toPx(), if (rond) StrokeCap.Round else StrokeCap.Butt, PathEffect.dashPathEffect(floatArrayOf(aan.dp.toPx(), uit.dp.toPx())))
private fun pad(punten: List<Offset>) = Path().apply { punten.forEachIndexed { i, p -> if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y) } }

// --- groot: een lijn

/**
 * Een gele lijn, met eventueel losse punten eronder en het doel als stippellijn. `waarden`: het eerste en het laatste getal
 * bij hun punt. `lees`: per punt de waarde en de dag voor het vakje. `achter`: de kleur waar de grafiek op staat.
 */
@Composable
fun GroteLijn(
    vlak: LijnVlak, omschrijving: String, links: String, rechts: String, lees: List<Lees>, modifier: Modifier = Modifier, doel: String = "", waarden: Pair<String, String>? = null, achter: Color = Kleur.bg,
) {
    val keuze = rememberKeuze(lees.map { it.bij }); val meter = rememberTextMeasurer(16)
    BoxWithConstraints(modifier.fillMaxWidth().padding(top = 6.dp).leesbaar(omschrijving, lees.size, keuze) { lees[it].hardop }) {
        val dichtheid = LocalDensity.current; val ruimte = constraints.maxWidth - with(dichtheid) { 13.dp.toPx() }
        val hoofd = remember(lees, ruimte, dichtheid) { dichtheid.hoofd(meter, lees, ruimte) }
        Column {
            Canvas(Modifier.fillMaxWidth().height(with(dichtheid) { hoofd.toDp() } + 174.dp).schuifOp(vlak, keuze) { plek, tik ->
                val x = 100 * (plek.x - 5.dp.toPx()) / max(1f, size.width - 13.dp.toPx())
                keuze.raak(vlak.lijn.indices.minByOrNull { abs(vlak.lijn[it].x - x) }, tik)
            }) {
                val b = size.width - 13.dp.toPx(); val h = 174.dp.toPx()
                fun plek(p: Plek) = Offset(b * (p.x / 100).toFloat(), h * (p.y / 100).toFloat())
                val eerste = vlak.lijn.first(); val laatste = vlak.lijn.last()
                translate(5.dp.toPx(), hoofd) {
                    keuze.toon { i, sterkte -> plek(vlak.lijn[i]).x.let { drawLine(GrafiekKleur.wijzer, Offset(it, -6.dp.toPx()), Offset(it, h), 1.dp.toPx(), alpha = sterkte) } }
                    vlak.doel?.let { streep(GrafiekKleur.doel, h * (it.second / 100).toFloat(), b, 1.5f, 5f, 6f) }
                    vlak.punten.forEach { drawCircle(GrafiekKleur.punt, 3.dp.toPx(), plek(it)) }
                    drawPath(pad(vlak.lijn.map(::plek)), Kleur.accent, style = Stroke(3.2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                    drawCircle(achter, 8.5.dp.toPx(), plek(laatste)); drawCircle(Kleur.accent, 6.5.dp.toPx(), plek(laatste))
                    if (doel.isNotEmpty()) vlak.doel?.let { (_, y) ->
                        // Aan de kant van de lijn waar het laatste punt niet staat, zodat tekst en lijn elkaar niet raken.
                        val onder = y >= laatste.y && y < 88 || y < 12; val op = h * (y / 100).toFloat()
                        meter.measure(doel, letters(GrafiekKleur.tekst, 13), maxLines = 1).let { drawText(it, topLeft = Offset(b - it.size.width, if (onder) op + 4.dp.toPx() else op - 4.dp.toPx() - it.size.height)) }
                    }
                    waarden?.let { (van, tot) ->
                        // Boven het punt, of eronder als het punt tegen de bovenrand staat. Passen ze niet naast elkaar, dan worden ze allebei wat kleiner.
                        var teksten = listOf(van, tot).map { meter.measure(it, letters(Kleur.tekst, 14, FontWeight.SemiBold), maxLines = 1) }
                        val samen = teksten.sumOf { it.size.width } + 14.dp.toPx()
                        if (samen > b) teksten = listOf(van, tot).map { meter.measure(it, letters(Kleur.tekst, 14, FontWeight.SemiBold).copy(fontSize = 14.sp * (b / samen)), maxLines = 1) }
                        fun y(p: Plek, hoog: Int) = plek(p).y + if (p.y < 18) 10.dp.toPx() else -10.dp.toPx() - hoog
                        drawText(teksten[0], topLeft = Offset(0f, y(eerste, teksten[0].size.height))); drawText(teksten[1], topLeft = Offset(b - teksten[1].size.width, y(laatste, teksten[1].size.height)))
                    }
                    keuze.toon { i, sterkte -> plek(vlak.lijn[i]).let { punt(Kleur.tekst, it, 11f, sterkte); wolk(wolk(meter, lees[i], b), it.x, -hoofd, b, sterkte) } }
                }
            }
            Onderschrift(links, rechts)
        }
    }
}

// --- groot: staven

/** `tekst`: wat er boven staat. `over`: boven je doel (roze). `lees` en `bij` staan in het vakje als je op de staaf tikt ("46.010 kg", "week van 9 nov"). */
class Staaf(val waarde: Double, val lees: String, val bij: String, val tekst: String = "", val nu: Boolean = false, val over: Boolean = false)

/** Hoe hoog de staven en de lijnen staan (van 0 tot 1) en in welke kleur, gedempt en vol. */
private data class StaafBeeld(val hoog: List<Float>, val kleuren: List<Pair<Color, Color>>, val lijnen: List<Float>)
/** Andere waarden bij dezelfde dagen (een andere stof): de staven groeien of krimpen naar hun nieuwe hoogte. */
private class Groei { var van: StaafBeeld? = null; var naar: StaafBeeld? = null; var deel by mutableFloatStateOf(1f) }
@Composable
private fun rememberGroei(beeld: StaafBeeld): Groei {
    val groei = remember { Groei() }
    if (groei.naar != beeld) { groei.van = groei.naar?.takeIf { it.hoog.size == beeld.hoog.size }; groei.naar = beeld; groei.deel = if (groei.van == null) 1f else 0f }
    LaunchedEffect(beeld) { if (groei.deel < 1f) animate(groei.deel, 1f, animationSpec = tween(250, easing = LinearOutSlowInEasing)) { v, _ -> groei.deel = v } }
    return groei
}

/**
 * Een staaf per dag, week, maand of keer. Wat je aantikte is vol gekleurd, en anders de laatste. `toppen`: een stippellijn met
 * een puntje op elke top, zodat je het verloop over de staven heen ziet. Valt er niets te tonen, dan komt er niets.
 */
@Composable
fun GroteStaven(
    staven: List<Staaf>, omschrijving: String, links: String, rechts: String, modifier: Modifier = Modifier, doel: Double? = null, onderhoud: Double? = null, kleur: Color = Kleur.accent, toppen: Boolean = false,
) {
    val top = maxOf(staven.maxOfOrNull { it.waarde } ?: 0.0, doel ?: 0.0, onderhoud ?: 0.0)
    if (top <= 0) return
    val lees = staven.map { Lees(it.lees, it.bij) }; val keuze = rememberKeuze(staven.map { it.bij }); val meter = rememberTextMeasurer(48)
    val groei = rememberGroei(StaafBeeld(
        staven.map { (it.waarde / top).toFloat() },
        staven.map { if (it.waarde <= 0) GrafiekKleur.leeg to GrafiekKleur.punt else if (it.over) GrafiekKleur.over to Kleur.fout else (if (kleur == Kleur.accent) GrafiekKleur.vorige else kleur.copy(alpha = 0.5f)) to kleur },
        listOfNotNull(onderhoud, doel).map { (it / top).toFloat() },
    ))
    BoxWithConstraints(modifier.fillMaxWidth().padding(top = 2.dp).leesbaar(omschrijving, staven.size, keuze) { lees[it].hardop }) {
        val dichtheid = LocalDensity.current; val breed = constraints.maxWidth.toFloat()
        val gat = with(dichtheid) { 2.dp.toPx() }; val kolom = (breed - gat * (staven.size - 1)) / staven.size
        val hoofd = remember(breed, dichtheid, staven.map { it.lees }) { dichtheid.hoofd(meter, lees, breed) }
        Column {
            Canvas(Modifier.fillMaxWidth().height(with(dichtheid) { hoofd.toDp() } + 138.dp).schuifOp(staven.size, kolom, keuze) { plek, tik -> keuze.raak((plek.x / (kolom + gat)).toInt().coerceIn(0, staven.lastIndex), tik) }) {
                // Een getal boven een smalle staaf krimpt mee tot het in zijn kolom past.
                val stijl = letters(Kleur.tekst, 13, FontWeight.SemiBold)
                val getallen = staven.map { s ->
                    if (s.tekst.isEmpty()) null else meter.measure(s.tekst, stijl, maxLines = 1, softWrap = false).let { if (it.size.width <= kolom) it else meter.measure(s.tekst, stijl.copy(fontSize = stijl.fontSize * (kolom / it.size.width)), maxLines = 1, softWrap = false) }
                }
                // Staan er getallen boven de staven, dan blijft daar plaats voor.
                val boven = getallen.maxOfOrNull { it?.size?.height ?: 0 }?.takeIf { it > 0 }?.let { max(22.dp.toPx(), it + 4.dp.toPx()) } ?: 0f
                val voet = size.height; val vlak = 138.dp.toPx() - boven; val dik = min(34.dp.toPx(), kolom * 0.76f); val rond = CornerRadius(min(4.dp.toPx(), dik / 2)); val scherp = CornerRadius(1.dp.toPx())
                fun midden(i: Int) = i * (kolom + gat) + kolom / 2
                val nu = groei.naar!!; val was = groei.van ?: nu
                fun hoog(i: Int) = max(3.dp.toPx(), vlak * lerp(was.hoog[i], nu.hoog[i], groei.deel))
                // Een zachte band van het vakje tot de voet: zo zie je ook bij een lege week waar je tikte.
                keuze.toon { i, sterkte -> drawRoundRect(Color.White, Offset(midden(i) - kolom / 2, 4.dp.toPx()), Size(kolom, voet - 4.dp.toPx()), CornerRadius(5.dp.toPx()), alpha = 0.07f * sterkte) }
                staven.forEachIndexed { i, s ->
                    val y = voet - hoog(i); val x = midden(i) - dik / 2; val aan = if (s.waarde <= 0) keuze.gekozen(i) else keuze.aan(i, s.nu)
                    val (zacht, vol) = nu.kleuren[i]; val (wasZacht, wasVol) = was.kleuren[i]
                    drawPath(Path().apply { addRoundRect(RoundRect(Rect(x, y, x + dik, voet), rond, rond, scherp, scherp)) }, lerp(lerp(wasZacht, wasVol, aan), lerp(zacht, vol, aan), groei.deel))
                    getallen[i]?.let { drawText(it, lerp(Vlak.dim, Kleur.tekst, keuze.aan(i, s.nu)), Offset(midden(i) - it.size.width / 2f, y - 3.dp.toPx() - it.size.height)) }
                }
                fun lijn(plek: Int) = voet - vlak * lerp(was.lijnen.getOrNull(plek).takeIf { was.lijnen.size == nu.lijnen.size } ?: nu.lijnen[plek], nu.lijnen[plek], groei.deel)
                if (onderhoud != null) streep(GrafiekKleur.onderhoud, lijn(0), size.width, 2f, 0.1f, 4f, rond = true)
                if (doel != null) streep(GrafiekKleur.doelStaaf, lijn(nu.lijnen.lastIndex), size.width, 1.5f, 5f, 4f)
                if (toppen && staven.size > 1) {
                    val punten = staven.indices.map { Offset(midden(it), voet - hoog(it)) }
                    drawPath(pad(punten), GrafiekKleur.toplijn, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 6.dp.toPx()))))
                    punten.forEachIndexed { i, p -> punt(GrafiekKleur.toplijn, p, 6 + 4 * keuze.gekozen(i)) }
                }
                keuze.toon { i, sterkte -> wolk(wolk(meter, lees[i], size.width), midden(i), 0f, size.width, sterkte) }
            }
            Onderschrift(links, rechts)
        }
    }
}

/** Wat de lijn met de puntjes betekent. Je doel heeft geen uitleg nodig: dat staat in de tegel eronder. */
@Composable
fun OnderhoudUitleg(tekst: String) = Row(Modifier.fillMaxWidth().padding(top = 8.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
    Canvas(Modifier.size(16.dp, 10.dp)) { streep(GrafiekKleur.onderhoud, size.height / 2, size.width, 2f, 0.1f, 4f, rond = true) }
    Tekst(tekst, 14.sp, Modifier.weight(1f), Vlak.dim, regel = 19.sp)
}

// --- groot: lijnen over lange tijd

/** Een lijn met een waarde per punt; zonder gegevens is er geen punt en onderbreekt de lijn. */
class Reeks(val id: String, val naam: String, val kleur: Color, val waarden: List<Double?>)

/** Letters in een grafiek groeien mee, maar niet verder dan er plaats is. */
private fun Density.hoogstens(keer: Float) = if (fontScale <= keer) this else Density(density, keer)

/**
 * Een of meer lijnen over lange tijd, op één schaal met dunne hulplijnen. Tik erop en je leest de waarden van dat moment.
 * `bij`: per punt de dag, zoals ze in het vakje staat. `vanNul`: de schaal begint bij nul; bij je gewicht niet, want daar zou
 * de lijn plat liggen. `uitgelicht`: deze lijn springt eruit en de andere worden zachter. `verbind`: de lijn loopt door over
 * een stuk zonder gegevens.
 */
@Composable
fun GroteLijnen(
    reeksen: List<Reeks>, bij: List<String>, eenheid: String, omschrijving: String, links: String, rechts: String, modifier: Modifier = Modifier, vanNul: Boolean = true, uitgelicht: String? = null, verbind: Boolean = false,
    schrijf: (Double) -> String,
) {
    val alle = reeksen.flatMap { it.waarden.filterNotNull() }
    if (alle.isEmpty() || bij.size < 2) return
    val keuze = rememberKeuze(bij); val meter = rememberTextMeasurer(32); val een = reeksen.size == 1
    val schaal = remember(alle, vanNul) { Progressie.schaal(alle.min(), alle.max(), vanNul) }
    fun hardop(i: Int) = (listOf(bij[i]) + reeksen.mapNotNull { r -> r.waarden[i]?.let { if (een) schrijf(it) else "${r.naam} ${schrijf(it)}" } }).joinToString(", ")
    val sterktes = reeksen.map { animateFloatAsState(if (uitgelicht == null || uitgelicht == it.id) 1f else 0.2f, tween(220)) }
    BoxWithConstraints(modifier.fillMaxWidth().padding(top = 6.dp).leesbaar(omschrijving, bij.size, keuze, ::hardop)) {
        val dichtheid = LocalDensity.current; val breed = constraints.maxWidth.toFloat()
        val stijl = letters(Vlak.hint, 13); val klein = dichtheid.hoogstens(1.6f)
        val cijfers = remember(schaal, dichtheid) { schaal.map { meter.measure(ProgressieDetail.cijfer(it), stijl, density = klein) } }
        val naam = remember(eenheid, dichtheid) { meter.measure(eenheid, stijl, density = klein) }
        val hoofd = remember(bij, breed, dichtheid, schaal) {
            // Eerst de eenheid, dan het bovenste getal: die twee mogen elkaar niet raken.
            val rand = naam.size.height + cijfers.last().size.height / 2f + with(dichtheid) { 2.dp.toPx() }
            max(max(with(dichtheid) { 34.dp.toPx() }, rand), if (een) dichtheid.hoofd(meter, bij.mapIndexed { i, dag -> Lees(reeksen[0].waarden[i]?.let(schrijf).orEmpty(), dag) }, breed) else 0f)
        }
        val van = cijfers.maxOf { it.size.width } + with(dichtheid) { 8.dp.toPx() }; val vak = breed - van - with(dichtheid) { 6.dp.toPx() }
        fun x(i: Int) = vak * i / (bij.size - 1)
        Column {
            Canvas(Modifier.fillMaxWidth().height(with(dichtheid) { hoofd.toDp() } + 190.dp).schuifOp(reeksen, van, vak, keuze) { plek, tik ->
                keuze.raak(bij.indices.filter { i -> reeksen.any { it.waarden[i] != null } }.minByOrNull { abs(x(it) + van - plek.x) }, tik)
            }) {
                val h = 190.dp.toPx(); fun y(w: Double) = h * (1 - ((w - schaal.first()) / max(0.0001, schaal.last() - schaal.first())).toFloat())
                translate(0f, hoofd) {
                    // Elk getal staat met zijn midden op zijn hulplijn.
                    cijfers.forEachIndexed { i, c -> drawText(c, topLeft = Offset(van - 8.dp.toPx() - c.size.width, y(schaal[i]) - c.size.height / 2f)) }
                    // De eenheid maakt plaats voor het vakje.
                    var weg = 0f; keuze.toon { _, sterkte -> weg = max(weg, sterkte) }
                    if (weg < 1f) drawText(naam, topLeft = Offset(0f, -hoofd), alpha = 1 - weg)
                }
                translate(van, hoofd) {
                    schaal.forEach { w -> drawLine(Vlak.lijn, Offset(0f, y(w)), Offset(vak + 6.dp.toPx(), y(w)), 1.dp.toPx()) }
                    keuze.toon { i, sterkte -> drawLine(GrafiekKleur.wijzer, Offset(x(i), 0f), Offset(x(i), h), 1.dp.toPx(), alpha = sterkte) }
                    reeksen.forEachIndexed { nr, r -> lijn(r, sterktes[nr].value, een, r.id == uitgelicht, verbind, ::x, ::y) }
                    keuze.toon { i, sterkte ->
                        reeksen.forEach { r -> r.waarden[i]?.let { punt(r.kleur, Offset(x(i), y(it)), 10f, sterkte) } }
                        if (een) reeksen[0].waarden[i]?.let { wolk(wolk(meter, Lees(schrijf(it), bij[i]), size.width), x(i), -hoofd, vak, sterkte) }
                        else kaartje(meter, bij[i], reeksen.mapNotNull { r -> r.waarden[i]?.let { r to schrijf(it) } }, x(i), vak, sterkte)
                    }
                }
            }
            Onderschrift(links, rechts)
        }
    }
}

private fun DrawScope.lijn(r: Reeks, sterkte: Float, een: Boolean, uitgelicht: Boolean, verbind: Boolean, x: (Int) -> Float, y: (Double) -> Float) {
    val punten = r.waarden.mapIndexedNotNull { i, w -> w?.let { i to Offset(x(i), y(it)) } }
    val pad = Path().apply { punten.forEachIndexed { nr, (i, p) -> if (nr > 0 && (verbind || punten[nr - 1].first == i - 1)) lineTo(p.x, p.y) else moveTo(p.x, p.y) } }
    drawPath(pad, r.kleur, sterkte, Stroke((if (een) 3f else if (uitgelicht) 3.4f else 2.4f).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    // Een punt zonder buren maakt geen lijn: dan staat er een bolletje. Het laatste punt krijgt er altijd een.
    punten.forEachIndexed { nr, (i, p) ->
        val alleen = !verbind && punten.getOrNull(nr - 1)?.first != i - 1 && punten.getOrNull(nr + 1)?.first != i + 1
        if (alleen || nr == punten.lastIndex) punt(r.kleur, p, if (een) 11f else 8f, sterkte)
    }
}

/** Bij meer dan één lijn: de dag met elke waarde onder elkaar, aan de kant waar je vinger niet staat. Een dag zonder waarden (die kiest enkel een schermlezer) heeft er geen. */
private fun DrawScope.kaartje(meter: TextMeasurer, dag: String, rijen: List<Pair<Reeks, String>>, x: Float, breed: Float, sterkte: Float) {
    if (rijen.isEmpty()) return
    val klein = hoogstens(1.35f); fun meet(tekst: String, stijl: TextStyle) = meter.measure(tekst, stijl, maxLines = 1, softWrap = false, density = klein)
    val kop = meet(dag, letters(Vlak.link, 13)); val regels = rijen.map { (r, waarde) -> Triple(r.kleur, meet(r.naam, letters(Vlak.link, 13)), meet(waarde, letters(Kleur.tekst, 14, FontWeight.Bold))) }
    val opzij = 12.dp.toPx(); val boven = 9.dp.toPx(); val tussen = 4.dp.toPx(); val rond = CornerRadius(11.dp.toPx())
    val b = 2 * opzij + max(kop.size.width.toFloat(), regels.maxOf { 39.dp.toPx() + it.second.size.width + it.third.size.width }); val h = 2 * boven + kop.size.height + regels.sumOf { max(it.second.size.height, it.third.size.height) } + tussen * regels.size
    val links = (if (x > breed / 2) x - b - 14.dp.toPx() else x + 14.dp.toPx()).coerceIn(0f, max(0f, breed - b))
    drawRoundRect(GrafiekKleur.wolk, Offset(links, 0f), Size(b, h), rond, alpha = sterkte); drawRoundRect(Vlak.knopRand, Offset(links, 0f), Size(b, h), rond, Stroke(1.dp.toPx()), sterkte)
    drawText(kop, topLeft = Offset(links + opzij, boven), alpha = sterkte)
    var y = boven + kop.size.height + tussen
    regels.forEach { (kleur, naam, waarde) ->
        val hoog = max(naam.size.height, waarde.size.height); val basis = max(naam.firstBaseline, waarde.firstBaseline)
        drawCircle(kleur, 4.dp.toPx(), Offset(links + opzij + 4.dp.toPx(), y + hoog / 2f), sterkte)
        drawText(naam, topLeft = Offset(links + opzij + 15.dp.toPx(), y + basis - naam.firstBaseline), alpha = sterkte)
        drawText(waarde, topLeft = Offset(links + b - opzij - waarde.size.width, y + basis - waarde.firstBaseline), alpha = sterkte); y += hoog + tussen
    }
}
