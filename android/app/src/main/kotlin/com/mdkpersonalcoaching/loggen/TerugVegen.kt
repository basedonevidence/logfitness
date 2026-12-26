// Naar rechts vegen brengt je overal terug naar het vorige scherm (Max, 23/12/2026), zoals TerugVegen.swift. Een veeg doet
// wat de knop "‹ Terug" van dat scherm doet, één stap per veeg, en anders sluit ze het blad:
//
//     TerugVegen(plek, vorige, open, terug) { ... }   de pagina's (Schil.kt) en de stappen in een blad (VoedingZoekBlad.kt)
//     rememberVeeg + Modifier.vegen                   een heel blad (Blad.kt)
//     Modifier.eigenVeeg(), Modifier.typVeeg(vol)     hier begint geen terugveeg: een schuif, een veld waarin je typt
//
// Het bovenste scherm volgt de vinger en het vorige ligt er al onder. De systeemknop en de systeemveeg vanaf de rand gaan
// langs dezelfde weg, dus altijd evenveel stappen. Wie animaties uitzette op zijn toestel, gaat terug zonder schuiven.
package com.mdkpersonalcoaching.loggen

import androidx.activity.OnBackPressedDispatcher
import androidx.activity.OnBackPressedDispatcherOwner
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.pointer.util.addPointerInputChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs

/** Voorbij dit deel van de breedte, of sneller dan dit (dp per seconde), is het scherm weg. Anders veert het terug. */
private const val VER = 0.32f
private const val VAART = 650f
/** Zo snel ging de vinger al weer naar links: de klant bedacht zich, hoe ver het scherm ook stond. */
private const val BEDACHT = -200f
/** Hoeveel breder dan hoog een beweging moet zijn om een veeg opzij te zijn. */
private const val OPZIJ = 1.4f
private val UIT = CubicBezierEasing(0f, 0f, 0.58f, 1f)

/**
 * Eén scherm dat weg kan: hoe ver het staat, en wat er gebeurt als je loslaat. Hoort bij dat ene scherm: is het weg, dan
 * is ook de veeg op, zodat er nooit twee stappen van één beweging komen.
 */
@Stable
class Veeg internal constructor(private val scope: CoroutineScope) {
    /** Hoeveel het scherm naar rechts staat, in pixels. Lees dit enkel bij het tekenen. */
    var weg by mutableFloatStateOf(0f); private set
    /** Van het begin van de veeg tot het scherm weer stilstaat. */
    var bezig by mutableStateOf(false); private set
    internal var breed = 1f
    internal var punt = 1f
    /** Is er iets om naar terug te gaan? Zo niet, dan is de veeg voor het scherm eromheen. */
    internal var kan = false
    /** Onwaar: dit scherm stelt eerst een vraag. Het veert terug, en `terug` toont de vraag. */
    internal var glijdt = true
    internal var stil = false
    internal var terug: () -> Unit = {}
    internal var landt: (Boolean) -> Unit = {}
    internal var laatLos: () -> Unit = {}
    private var basis = 0f
    private var hand = 0f
    private var loopt: Job? = null
    private var landing = false
    private var op = false
    /** Het scherm is op weg naar buiten: tot het stilstaat, telt geen enkele tik, ook niet voor wat eronder ligt. */
    internal val vast get() = landing

    /** 0 = op zijn plaats, 1 = helemaal weg. */
    val deel get() = (weg / breed).coerceIn(0f, 1f)

    /** De veeg begint, ook als het scherm nog aan het terugveren is. Het toetsenbord gaat dicht; wat in een veld stond, is daarmee bewaard. */
    internal fun begin(): Boolean {
        if (op || landing) return false
        loopt?.cancel(); basis = weg; hand = basis; laatLos()
        if (!stil) bezig = true
        return true
    }
    internal fun sleep(x: Float) { hand = (basis + x).coerceAtLeast(0f); if (!stil && !landing) weg = hand }

    /** Losgelaten met deze vaart (pixels per seconde). `zeker`: het toestel besliste zelf al dat het terug is. */
    internal fun los(vaart: Float, zeker: Boolean = false) {
        if (op || landing) return
        val snel = vaart / punt
        when {
            !zeker && (snel <= BEDACHT || hand <= breed * VER && snel <= VAART) -> veer()
            stil -> terug()
            !glijdt -> { veer(); terug() }
            else -> land(vaart)
        }
    }

    /** De knop van het toestel: meteen, zonder schuiven. */
    internal fun druk() { if (!op && !landing) { if (bezig) veer(); terug() } }

    internal fun veer() {
        if (op || landing) return
        loopt?.cancel()
        if (!bezig) { weg = 0f; return }
        loopt = scope.launch { animate(weg, 0f, animationSpec = spring(0.9f, 440f, 1f)) { x, _ -> weg = x.coerceAtLeast(0f) }; bezig = false }
    }

    private fun land(vaart: Float) {
        loopt?.cancel(); landing = true; landt(true)
        loopt = scope.launch {
            val rest = breed - weg
            animate(weg, breed + 24 * punt, animationSpec = tween((rest / maxOf(1100 * punt, vaart) * 1000).coerceIn(140f, 300f).toInt(), easing = UIT)) { x, _ -> weg = x }
            terug()
            // Is dit scherm er na enkele beelden nog, dan wou het niet weg (er klopt iets niet in wat je typte): het komt terug.
            repeat(4) { withFrameNanos { } }
            landing = false; landt(false); veer()
        }
    }

    /** Het scherm is weg, of er staat een ander. */
    internal fun klaar() { op = true; loopt?.cancel() }
}

/** Een veeg voor het scherm `van`. Verandert dat, dan begint er een nieuwe. */
@Composable
fun rememberVeeg(van: Any?, kan: Boolean, glijdt: Boolean = true, landt: (Boolean) -> Unit = {}, terug: () -> Unit): Veeg {
    val scope = rememberCoroutineScope()
    val veeg = remember(van) { Veeg(scope) }
    val focus = LocalFocusManager.current
    val stil = voedingStil()
    SideEffect { veeg.kan = kan; veeg.glijdt = glijdt; veeg.stil = stil; veeg.terug = terug; veeg.landt = landt; veeg.laatLos = { focus.clearFocus() } }
    DisposableEffect(veeg) { onDispose { veeg.klaar() } }
    return veeg
}

// --- de vinger

/** Van wie de aanraking is die nu bezig is: het binnenste scherm dat terug kan. `dicht`: ze begon op iets met een eigen beweging. */
private object Beurt { var van: Veeg? = null; var dicht = false }

/** Luistert op dit hele vlak naar een veeg naar rechts, ook als ze op een knop of een grafiek begint. */
fun Modifier.vegen(veeg: Veeg): Modifier = onSizeChanged { veeg.breed = it.width.coerceAtLeast(1).toFloat() }.pointerInput(veeg) {
    veeg.punt = density
    awaitEachGesture {
        val neer = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        Beurt.van = null; Beurt.dicht = false
        // Slikte een scherm eromheen de tik al, dan is er hier niets meer te doen.
        if (neer.isConsumed) return@awaitEachGesture
        if (veeg.vast) { neer.consume(); slik(); return@awaitEachGesture }
        // Van binnen naar buiten: het binnenste scherm dat terug kan, krijgt de veeg.
        awaitPointerEvent(PointerEventPass.Main)
        if (veeg.kan && Beurt.van == null) Beurt.van = veeg
        if (Beurt.van !== veeg) return@awaitEachGesture

        val grens = viewConfiguration.touchSlop
        val vaart = VelocityTracker().apply { addPointerInputChange(neer) }
        var begin = Float.NaN
        while (true) {
            val beeld = awaitPointerEvent(PointerEventPass.Initial)
            val vinger = beeld.changes.firstOrNull { it.id == neer.id }
            if (vinger == null) { if (!begin.isNaN()) veeg.veer(); return@awaitEachGesture }
            vaart.addPointerInputChange(vinger)
            if (begin.isNaN()) {
                val opzij = vinger.position.x - neer.position.x; val op = abs(vinger.position.y - neer.position.y)
                if (vinger.changedToUpIgnoreConsumed() || Beurt.dicht || beeld.changes.count { it.pressed } > 1) return@awaitEachGesture
                if (opzij >= grens && opzij > op * OPZIJ) {
                    if (!veeg.begin()) return@awaitEachGesture
                    begin = vinger.position.x
                    beeld.changes.forEach { it.consume() }
                } else {
                    // Naar boven, naar beneden of naar links: geen terugveeg. Ook niet als wat eronder ligt de beweging al nam.
                    if (op >= grens || opzij <= -grens) return@awaitEachGesture
                    if (awaitPointerEvent(PointerEventPass.Final).changes.any { it.isConsumed }) return@awaitEachGesture
                }
            } else if (vinger.changedToUpIgnoreConsumed()) {
                // Het toestel nam de vinger over (een systeemgebaar of een melding): dan gaat er niets terug.
                if (vinger.isConsumed) veeg.veer() else veeg.los(vaart.calculateVelocity().x)
                beeld.changes.forEach { it.consume() }
                return@awaitEachGesture
            } else {
                veeg.sleep(vinger.position.x - begin)
                beeld.changes.forEach { it.consume() }
            }
        }
    }
}

/** Alles van deze aanraking weg, tot de laatste vinger los is. */
private suspend fun AwaitPointerEventScope.slik() {
    do { val beeld = awaitPointerEvent(PointerEventPass.Initial); beeld.changes.forEach { it.consume() } } while (beeld.changes.any { it.pressed })
}

/** Iets met een eigen beweging opzij: wie hier begint, veegt niet terug. */
@Composable
fun Modifier.eigenVeeg(aan: Boolean = true): Modifier {
    val nu by rememberUpdatedState(aan)
    return pointerInput(Unit) { awaitEachGesture { awaitFirstDown(requireUnconsumed = false); if (nu) Beurt.dicht = true } }
}

/** Een tekstveld. Ben je er aan het typen en staat er iets in (`vol`), dan verplaatst een veeg de cursor. */
@Composable
fun Modifier.typVeeg(vol: Boolean): Modifier {
    var typt by remember { mutableStateOf(false) }
    return onFocusChanged { typt = it.hasFocus }.eigenVeeg(typt && vol)
}

// --- de knop en de veeg van het toestel

/** Ligt dit scherm onder een ander dat net weggeveegd wordt? Dan opent er niets en luistert er niets. */
val LocalOnder = compositionLocalOf { false }
/** Ligt er een blad boven? Dan is de terugknop voor dat blad. */
val LocalBedekt = compositionLocalOf { false }
private val LocalSysteem = compositionLocalOf<OnBackPressedDispatcherOwner?> { null }

/** Roep dit voor de inhoud: wat dieper zit, meldt zich later en komt dan eerst aan de beurt. */
@Composable
fun SysteemTerug(veeg: Veeg, aan: Boolean) {
    val systeem = LocalSysteem.current ?: LocalOnBackPressedDispatcherOwner.current ?: return
    CompositionLocalProvider(LocalOnBackPressedDispatcherOwner provides systeem) {
        PredictiveBackHandler(aan) { gebaar ->
            var beweegt = false
            try {
                gebaar.collect { if (!beweegt) beweegt = veeg.begin(); if (beweegt) veeg.sleep(it.progress * veeg.breed) }
                if (beweegt) veeg.los(0f, zeker = true) else veeg.druk()
            } catch (weg: CancellationException) { if (beweegt) veeg.veer(); throw weg }
        }
    }
}

/** De terugknop van een scherm in `TerugVegen` gaat langs `SysteemTerug`: een eigen BackHandler op dat scherm doet niets. */
private class GeenSysteem(override val lifecycle: Lifecycle) : OnBackPressedDispatcherOwner { override val onBackPressedDispatcher = OnBackPressedDispatcher(null) }

// --- twee schermen op elkaar

/** Het scherm onder de vinger, met een zachte schaduw links. */
fun Modifier.boven(veeg: Veeg) = graphicsLayer { translationX = veeg.weg }.drawBehind {
    if (veeg.weg > 0f) 18.dp.toPx().let { breed -> drawRect(Brush.horizontalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.5f)), -breed, 0f), Offset(-breed, 0f), Size(breed, size.height)) }
}

/** Het vorige scherm: het komt een stukje mee naar voren en wordt lichter. Het bestaat nog niet voor een schermlezer en neemt geen toetsenbord. */
private fun Modifier.eronder(veeg: Veeg) = graphicsLayer { translationX = (veeg.weg - veeg.breed).coerceAtMost(0f) * 0.28f }
    .drawWithContent { drawContent(); drawRect(Color.Black.copy(alpha = 0.45f * (1 - veeg.deel))) }
    .clearAndSetSemantics { }.focusProperties { onEnter = { cancelFocusChange() } }.focusGroup()

/**
 * Tekent `plek`, en tijdens een veeg `vorige` eronder. `vorige` leeg: hier kan je niet terug, de veeg is voor wat eromheen
 * staat. `open`: alle plekken waar je nog naar terug kan. Hun plaats in de lijst en wat er ingevuld staat, blijven bewaard;
 * wat er niet meer bij staat, begint de volgende keer vers. `glijdt` en `landt`: zie Veeg.
 */
@Composable
fun <P : Any> TerugVegen(
    plek: P, vorige: P?, open: Collection<P>, terug: () -> Unit, modifier: Modifier = Modifier, glijdt: Boolean = true, kleur: Color = Kleur.bg,
    landt: (Boolean) -> Unit = {}, sleutel: (P) -> String = { "$it" }, inhoud: @Composable (P) -> Unit,
) {
    val onder = LocalOnder.current
    val nu = sleutel(plek); val kan = vorige != null && !onder
    val veeg = rememberVeeg(nu, kan, glijdt, landt, terug)
    SysteemTerug(veeg, kan && !LocalBedekt.current)

    val plaatsen = rememberSaveableStateHolder()
    val bewaard = remember { mutableSetOf<String>() }
    val sleutels = open.map(sleutel) + nu
    DisposableEffect(sleutels) {
        (bewaard - sleutels.toSet()).forEach(plaatsen::removeState)
        bewaard.clear(); bewaard += sleutels
        onDispose { }
    }

    val systeem = LocalSysteem.current ?: LocalOnBackPressedDispatcherOwner.current
    val geen = remember(systeem) { systeem?.let { GeenSysteem(it.lifecycle) } }
    Box(modifier.fillMaxSize().clipToBounds().vegen(veeg)) {
        listOfNotNull(vorige?.takeIf { veeg.bezig }, plek).forEach { deze ->
            val dit = sleutel(deze); val bovenste = dit == nu
            key(dit) {
                Box((if (bovenste) Modifier.boven(veeg) else Modifier.eronder(veeg)).fillMaxSize().background(kleur)) {
                    val waarden = listOfNotNull(LocalOnder provides (onder || !bovenste), LocalSysteem provides systeem, geen?.let { LocalOnBackPressedDispatcherOwner provides it })
                    CompositionLocalProvider(*waarden.toTypedArray()) { plaatsen.SaveableStateProvider(dit) { inhoud(deze) } }
                }
            }
        }
    }
}
