// De bouwstenen van Progressie: de pagina die haar gegevens zelf vraagt, het grote getal, de keuzes, de rijen, de tegels en
// de tabellen. Maten zoals progress.css van de web-app; de kaart, de knoppen en het blad staan in DagboekVlak.kt en de
// grafieken in ProgressieGrafiek.kt. Geen letter onder 13 sp, elk tikvlak minstens 44 dp.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlin.math.max
import kotlin.math.min

fun Modifier.lijnBoven(): Modifier = drawBehind { drawLine(Kleur.lijn, Offset.Zero, Offset(size.width, 0f), 1.dp.toPx()) }
/** De dunne lijn tussen twee rijen. */
fun Modifier.rijLijn(laatste: Boolean = false): Modifier = if (laatste) this else drawBehind { drawLine(Vlak.lijn, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) }

/**
 * Waar een pagina van Progressie staat: de weg terug (op het hoofdscherm is er geen), dieper gaan in dit tabblad, of naar een
 * ander tabblad. `bovenaan`: onwaar zolang ze tijdens een veeg onder een andere pagina ligt. Dan toont ze enkel wat er al is.
 */
class Weg(val pad: String, val waarheen: String?, val bovenaan: Boolean, val terug: () -> Unit, val ga: (String) -> Unit, val naar: (Tab) -> Unit)

/**
 * Een pagina die zelf vraagt wat ze nodig heeft. Zonder `nodig` staat er niets; wat in `extra` staat, mag mislukken: dan
 * blijft enkel dat stuk weg.
 */
@Composable
fun ProgPagina(titel: String, weg: Weg, nodig: List<Bron<*>>, extra: List<Bron<*>> = emptyList(), rechts: (@Composable () -> Unit)? = null, inhoud: @Composable ColumnScope.() -> Unit) = VlakPagina(titel, weg.waarheen, weg.terug, rechts) {
    nodig.mapNotNull { it.standVan }.minOrNull()?.let { KopieRegel(it); Ruimte(4) }
    Geladen(weg, nodig, extra, inhoud)
}

/** Vraagt de bronnen en toont de inhoud zodra ze er zijn. Tot dan staat er dat het laadt, of waarom het niet lukte. */
@Composable
fun ColumnScope.Geladen(weg: Weg, nodig: List<Bron<*>>, extra: List<Bron<*>> = emptyList(), inhoud: @Composable ColumnScope.() -> Unit) {
    LifecycleResumeEffect(weg.pad, weg.bovenaan, nodig) { if (weg.bovenaan) (nodig + extra).forEach { it.vraag() }; onPauseOrDispose { } }
    val stuk = nodig.firstOrNull { it.waarde == null && it.klaar }
    if (stuk != null) VlakMelding(stuk.fout.orEmpty(), t("Opnieuw proberen"), Modifier.padding(top = 8.dp)) { nodig.forEach { it.vraag() } }
    else if (nodig.any { it.waarde == null } || extra.any { !it.klaar }) Stil(t("Progressie laden…"))
    else inhoud()
}

/** Het getal waar de pagina over gaat, met de korte zin ernaast. Past die er niet naast, dan staat hij eronder. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GrootCijfer(getal: String, zin: String) = FlowRow(Modifier.fillMaxWidth().padding(top = 6.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(10.dp)) {
    Tekst(getal, 32.sp, Modifier.alignByBaseline(), gewicht = FontWeight.Bold, regel = 40.sp)
    if (zin.isNotEmpty()) Tekst(zin, 16.sp, Modifier.alignByBaseline(), Vlak.dim, regel = 22.sp)
}

/** Een zin waarvan de regels ongeveer even lang worden: zo staat er nooit één los woord of getal op de laatste regel. */
@Composable
fun Zin(tekst: String, maat: TextUnit, modifier: Modifier = Modifier, kleur: Color = Kleur.tekst, gewicht: FontWeight = FontWeight.Normal, midden: Boolean = false, regel: TextUnit) = BasicText(
    tekst, modifier, TextStyle(kleur, maat, gewicht, fontFamily = Letter.tekst, lineHeight = regel, textAlign = if (midden) TextAlign.Center else TextAlign.Unspecified, lineBreak = LineBreak.Heading),
)

/** Een periode, een lichaam of een weergave: er is er altijd één gekozen. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> ProgKeuzes(naam: String, opties: List<Pair<T, String>>, gekozen: T, modifier: Modifier = Modifier, midden: Boolean = false, boven: Dp = 10.dp, kies: (T) -> Unit) = FlowRow(
    modifier.fillMaxWidth().padding(top = boven).selectableGroup().semantics { contentDescription = naam }, Arrangement.spacedBy(8.dp, if (midden) Alignment.CenterHorizontally else Alignment.Start), Arrangement.spacedBy(8.dp),
) {
    opties.forEach { (waarde, tekst) ->
        val aan = waarde == gekozen
        Box(
            Modifier.clip(CircleShape).border(1.dp, if (aan) Kleur.accent else Vlak.knopRand, CircleShape).selectable(aan, role = Role.RadioButton) { kies(waarde) }.heightIn(min = 44.dp).padding(15.dp, 6.dp), Alignment.Center,
        ) { Tekst(tekst, 15.sp, kleur = if (aan) Kleur.accent else Vlak.link, gewicht = FontWeight.SemiBold, midden = true, regel = 20.sp) }
    }
}

/** Een rij in een kaart. Bij grote letters op een smal toestel staat wat rechts hoort onder de naam. */
@Composable
fun ProgRij(titel: String, onder: String = "", rechts: String = "", geel: Boolean = false, klein: Boolean = false, laatste: Boolean = false, tik: () -> Unit) = Row(
    Modifier.fillMaxWidth().rijLijn(laatste).clickable(role = Role.Button, onClick = tik).heightIn(min = 56.dp).padding(vertical = 8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    val eronder = rechts.isNotEmpty() && krap()
    val kant = @Composable { Tekst(rechts, if (klein) 14.sp else 15.sp, kleur = if (geel) Kleur.accent else if (klein) Vlak.dim else Vlak.link, gewicht = if (klein) FontWeight.Normal else FontWeight.SemiBold, regel = 20.sp) }
    Column(Modifier.weight(1f)) {
        Tekst(titel, 16.sp, gewicht = if (klein) FontWeight.Normal else FontWeight.SemiBold, regel = 21.5.sp)
        if (onder.isNotEmpty()) Zin(onder, 14.sp, kleur = Vlak.dim, regel = 19.5.sp)
        if (eronder) kant()
    }
    if (rechts.isNotEmpty() && !eronder) kant()
    VlakPijl()
}

/** De naam van een groep, boven een kaart of een grafiek. */
@Composable
fun Kopje(tekst: String, modifier: Modifier = Modifier) = Tekst(tekst, 16.sp, modifier.padding(start = 2.dp, end = 2.dp, top = 22.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 21.5.sp)

/** Een zin uitleg onder of boven een grafiek. */
@Composable
fun Uitleg(tekst: String, boven: Dp = 8.dp) = Tekst(tekst, 14.sp, Modifier.padding(start = 2.dp, end = 2.dp, top = boven), Vlak.dim, regel = 20.sp)

/** Waar de pagina over gaat, of dat er (nog) niets staat. */
@Composable
fun Stil(tekst: String, boven: Dp = 16.dp) = Tekst(tekst, 16.sp, Modifier.padding(start = 2.dp, end = 2.dp, top = boven), Vlak.dim, regel = 23.sp)

/** Een leeg scherm: één zin en een knop naar wat je kunt doen. */
@Composable
fun LeegScherm(tekst: String, knop: String, tik: () -> Unit) {
    Tekst(tekst, 18.sp, Modifier.padding(top = 18.dp, bottom = 16.dp), regel = 25.sp)
    VlakKnop(knop, tik = tik)
}

/**
 * `kleur`: die van deze waarde in de grafieken, als puntje voor de naam en als rand om de gekozen tegel. Met `tik` is de tegel
 * een keuze: ze toont haar waarde in de grafiek.
 */
class Tegel(val naam: String, val waarde: String, val onder: String = "", val kleur: Color? = null, val gekozen: Boolean = false, val tik: (() -> Unit)? = null)

/** Tegels van minstens 136 dp breed; de laatste rij vult de hele breedte. `breed`: een tegel die alleen op de eerste rij staat. */
@Composable
fun Tegels(tegels: List<Tegel>, breed: Tegel? = null) {
    if (tegels.isNotEmpty() || breed != null) BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 14.dp)) {
        val naast = max(1, ((maxWidth + 8.dp) / (136.dp * LocalDensity.current.fontScale.coerceAtLeast(1f) + 8.dp)).toInt())
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            (listOfNotNull(breed?.let(::listOf)) + tegels.chunked(naast)).forEach { rij ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp)) { rij.forEach { TegelVak(it, Modifier.weight(1f).fillMaxHeight()) } }
            }
        }
    }
}

@Composable
private fun TegelVak(tegel: Tegel, modifier: Modifier) {
    val tril = LocalHapticFeedback.current
    Column(
        // De rand in kleur komt over de grijze van de kaart heen: wat buiten staat, wordt het laatst getekend.
        modifier.then(if (tegel.gekozen) Modifier.border(1.5.dp, tegel.kleur ?: Kleur.accent, RoundedCornerShape(16.dp)) else Modifier).kaartVlak()
            .then(if (tegel.tik == null) Modifier.semantics(mergeDescendants = true) { } else Modifier.selectable(tegel.gekozen, role = Role.Button) { tril.performHapticFeedback(HapticFeedbackType.TextHandleMove); tegel.tik.invoke() })
            .padding(14.dp, 12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
            tegel.kleur?.let { Box(Modifier.size(9.dp).background(it, CircleShape)) }
            Tekst(tegel.naam, 14.sp, Modifier.krimp(), if (tegel.gekozen) Kleur.tekst else Vlak.dim, regel = 19.5.sp, regels = 1)
        }
        Tekst(tegel.waarde, 21.sp, gewicht = FontWeight.Bold, regel = 27.sp)
        if (tegel.onder.isNotEmpty()) Zin(tegel.onder, 14.sp, kleur = Vlak.dim, regel = 19.5.sp)
    }
}

/** Voor een naam van één regel: past hij niet, dan wordt hij kleiner. Zo breekt er nooit een woord middenin af, ook bij grote letters. */
fun Modifier.krimp(): Modifier = layout { tekst, ruimte ->
    val p = tekst.measure(Constraints()); val deel = if (ruimte.hasBoundedWidth && p.width > ruimte.maxWidth) ruimte.maxWidth.toFloat() / p.width else 1f
    layout(ruimte.constrainWidth(p.width), p.height) { p.placeWithLayer(0, 0) { scaleX = deel; scaleY = deel; transformOrigin = TransformOrigin(0f, 0.5f) } }
}

/** De naam onder een kaartje of een rond knopje. Er staan er enkele naast elkaar, dus hij groeit hoogstens een derde mee met de letterinstelling. */
@Composable
fun NaamOnder(naam: String, modifier: Modifier = Modifier, gewicht: FontWeight = FontWeight.Normal) {
    val groei = (1.35f / LocalDensity.current.fontScale).coerceAtMost(1f)
    Tekst(naam, 14.sp * groei, modifier.krimp(), Vlak.link, gewicht, regel = 19.sp * groei, regels = 1)
}

/** Losse getallen onder elkaar: links wat het is, rechts hoeveel. */
@Composable
fun Feiten(feiten: List<Pair<String, String>>) = Column(Modifier.fillMaxWidth().padding(top = 18.dp)) {
    feiten.forEachIndexed { i, (naam, waarde) ->
        Row(Modifier.fillMaxWidth().rijLijn(i == feiten.lastIndex).semantics(mergeDescendants = true) { }.heightIn(min = 48.dp).padding(2.dp, 8.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
            Tekst(naam, 15.sp, Modifier.weight(1f), Vlak.dim, regel = 20.sp); Tekst(waarde, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
        }
    }
}

/** Een link onder een kaart. Stil: iets wat maar enkelen nodig hebben. */
@Composable
fun VoetLink(tekst: String, stil: Boolean = false, tik: () -> Unit) = Box(Modifier.clickable(role = Role.Button, onClick = tik).heightIn(min = 44.dp).padding(horizontal = 2.dp), Alignment.CenterStart) {
    Tekst(tekst, 16.sp, kleur = if (stil) Vlak.link else Kleur.accent, gewicht = if (stil) FontWeight.Medium else FontWeight.SemiBold, regel = 21.5.sp)
}

/** Links naast elkaar; past het niet, dan onder elkaar. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Voet(inhoud: @Composable () -> Unit) = FlowRow(Modifier.fillMaxWidth().padding(top = 4.dp), Arrangement.spacedBy(18.dp)) { inhoud() }

/**
 * Een rij van een tabel. De eerste kolom staat links, de andere staan rechts; `delen` zegt hoe breed elke kolom is. `klein`:
 * wat er onder een getal staat. Een schermlezer leest `label`.
 */
@Composable
fun TabelRij(cellen: List<String>, delen: List<Float>, label: String? = null, kop: Boolean = false, laatste: Boolean = false, hoog: Dp = 12.dp, vet: Boolean = false, zachteNaam: Boolean = false, klein: List<String> = emptyList()) = Row(
    Modifier.fillMaxWidth().rijLijn(laatste).then(if (label == null) Modifier.semantics(mergeDescendants = true) { } else Modifier.clearAndSetSemantics { if (label.isNotEmpty()) contentDescription = label }).padding(top = if (kop) 4.dp else hoog, bottom = if (kop) 8.dp else hoog),
    Arrangement.spacedBy(8.dp), if (kop) Alignment.Bottom else Alignment.Top,
) {
    cellen.forEachIndexed { i, cel ->
        val stijl = TextStyle(
            if (kop || i == 0 && zachteNaam) Vlak.dim else Kleur.tekst, if (kop) 14.sp else 16.sp, if (vet && i > 0) FontWeight.SemiBold else FontWeight.Normal, fontFamily = Letter.tekst, lineHeight = if (kop) 19.sp else 22.sp, textAlign = if (i == 0) TextAlign.Start else TextAlign.End,
        )
        Column(Modifier.weight(delen[i])) {
            BasicText(cel, Modifier.fillMaxWidth(), stijl)
            klein.getOrNull(i)?.takeIf { it.isNotEmpty() }?.let { BasicText(it, Modifier.fillMaxWidth().padding(top = 2.dp), stijl.copy(Vlak.dim, 13.sp, FontWeight.Normal, lineHeight = 17.sp)) }
        }
    }
}

/** Eén kant van het lichaam, gekleurd naar het aantal sets. Een tik op een gekleurde spier meldt welke het is. */
@Composable
fun Lichaam(kant: Spierkaart.Kant, niveaus: Map<String, Int>, label: String, modifier: Modifier = Modifier, tik: (String) -> Unit) {
    val kies by rememberUpdatedState(tik)
    Canvas(
        modifier.heightIn(max = 360.dp).aspectRatio(kant.vak.width / kant.vak.height).clearAndSetSemantics { contentDescription = label }.tikOp(kant, niveaus) { p ->
            val s = min(size.width / kant.vak.width, size.height / kant.vak.height)
            // Een vinger is breder dan een spier smal is: zoek ook vlak ernaast.
            val x = kant.vak.left + p.x / s; val y = kant.vak.top + p.y / s; val marge = 8.dp.toPx() / s
            val raak = kant.spieren.filter { (niveaus[it.first] ?: 0) > 0 }
            fun bij(dx: Float, dy: Float) = raak.firstOrNull { (_, pad) -> bevat(pad, x + dx, y + dy) }
            (bij(0f, 0f) ?: bij(marge, 0f) ?: bij(-marge, 0f) ?: bij(0f, marge) ?: bij(0f, -marge))?.let { kies(it.first) }
        },
    ) {
        val s = min(size.width / kant.vak.width, size.height / kant.vak.height)
        withTransform({ scale(s, s, Offset.Zero); translate(-kant.vak.left, -kant.vak.top) }) {
            drawPath(kant.omtrek, Color(0xFF1E1E1E))
            kant.spieren.forEach { (spier, pad) -> drawPath(pad, when (niveaus[spier] ?: 0) { 1 -> Kleur.accent.copy(alpha = 0.3f); 2 -> Kleur.accent.copy(alpha = 0.62f); 3 -> Kleur.accent; else -> Color(0xFF343434) }) }
        }
    }
}

/** Ligt een punt in het pad? De doorsnede met een vierkantje van één eenheid is dan niet leeg. */
fun bevat(pad: Path, x: Float, y: Float): Boolean {
    if (!pad.getBounds().contains(Offset(x, y))) return false
    val punt = Path().apply { addRect(Rect(Offset(x - 0.5f, y - 0.5f), Size(1f, 1f))) }
    return !Path.combine(PathOperation.Intersect, pad, punt).isEmpty
}
