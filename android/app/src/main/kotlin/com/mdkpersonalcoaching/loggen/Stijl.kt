// De stijl van Loggen 2: donker, geel accent, smalle koppen. Zelfde maten en kleuren als Stijl.swift van de
// iPhone-app. De app gebruikt bewust geen Material: ze heeft haar eigen vormen.
// Letters (22/12/2026, nr. 11 van de werklijst): nergens onder 13 sp, en alles groeit mee met de letterinstelling van de
// telefoon. Geef een tekst dus nooit een vaste hoogte: `heightIn(min = ...)`, dan valt er bij grote letters niets weg.
@file:OptIn(ExperimentalTextApi::class)

package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Kleur {
    val bg = Color(0xFF0F0F0F)
    val kaart = Color(0xFF181818)
    val veld = Color(0xFF2B2B2B)
    val accent = Color(0xFFF9D441)
    val tekst = Color.White
    val dim = Color(0xFFB0B0B0)
    val lijn = Color.White.copy(alpha = 0.18f)
    val fout = Color(0xFFFF989A)
    /** De rand van een kaart, en de lijn tussen twee rijen in een kaart. */
    val kaartRand = Color(0xFF2E2E2E)
    /** Tekst op geel. */
    val opGeel = Color(0xFF131313)
    /** Een weg terug of een stille link: goed leesbaar, zonder de aandacht te vragen. */
    val stil = Color(0xFFCFCFCF)
    /** De glans van een grote kop: wit bovenaan, grijs onderaan. */
    val glans = Brush.verticalGradient(0.1f to Color.White, 0.85f to Color(0xFFB4B4B4))
}

private fun hanken(gewicht: FontWeight) =
    Font(R.font.hanken, gewicht, variationSettings = FontVariation.Settings(FontVariation.weight(gewicht.weight)))

object Letter {
    val kop = FontFamily(Font(R.font.bebas_neue))
    val tekst = FontFamily(listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold, FontWeight.Bold).map(::hanken))
}

/** Gewone tekst. `kleinste` laat de tekst krimpen tot hij op één regel past, `breek` laat een woord dat niet past breken op zijn zachte streepje (\u00AD), met een koppelteken. */
@Composable
fun Tekst(
    tekst: String, maat: TextUnit, modifier: Modifier = Modifier, kleur: Color = Kleur.tekst, gewicht: FontWeight = FontWeight.Normal,
    ruimte: TextUnit = TextUnit.Unspecified, regel: TextUnit = TextUnit.Unspecified, midden: Boolean = false, regels: Int = Int.MAX_VALUE, kleinste: TextUnit? = null, familie: FontFamily = Letter.tekst, breek: Boolean = false,
) = Tekst(AnnotatedString(tekst), maat, modifier, kleur, gewicht, ruimte, regel, midden, regels, kleinste, familie, breek)

@Composable
fun Tekst(
    tekst: AnnotatedString, maat: TextUnit, modifier: Modifier = Modifier, kleur: Color = Kleur.tekst, gewicht: FontWeight = FontWeight.Normal,
    ruimte: TextUnit = TextUnit.Unspecified, regel: TextUnit = TextUnit.Unspecified, midden: Boolean = false, regels: Int = Int.MAX_VALUE, kleinste: TextUnit? = null, familie: FontFamily = Letter.tekst, breek: Boolean = false,
) = BasicText(
    tekst, modifier,
    TextStyle(color = kleur, fontSize = maat, fontWeight = gewicht, fontFamily = familie, letterSpacing = ruimte, lineHeight = regel, textAlign = if (midden) TextAlign.Center else TextAlign.Unspecified, hyphens = if (breek) Hyphens.Auto else Hyphens.Unspecified),
    maxLines = regels, softWrap = regels > 1, overflow = TextOverflow.Ellipsis,
    autoSize = kleinste?.let { TextAutoSize.StepBased(it, maat, 0.5.sp) },
)

/** Een zin met `<strong>...</strong>` erin, zoals in het woordenboek van de web-app: dat stuk wordt vet en wit. */
fun metVet(zin: String): AnnotatedString = buildAnnotatedString {
    zin.split("<strong>", "</strong>").forEachIndexed { i, stuk -> if (i % 2 == 1) withStyle(SpanStyle(Kleur.tekst, fontWeight = FontWeight.SemiBold)) { append(stuk) } else append(stuk) }
}

/** Een grote kop in de smalle letter, met de glans. Past hij niet op één regel, dan krimpt hij, tot `kleinste`. */
@Composable
fun Kop(tekst: String, maat: TextUnit, modifier: Modifier = Modifier, glans: Brush = Kleur.glans, midden: Boolean = false, regels: Int = 1, kleinste: TextUnit = maat * 0.5f) = BasicText(
    tekst, modifier,
    TextStyle(brush = glans, fontSize = maat, fontFamily = Letter.kop, textAlign = if (midden) TextAlign.Center else TextAlign.Unspecified),
    maxLines = regels, softWrap = regels > 1, autoSize = TextAutoSize.StepBased(kleinste, maat, 1.sp),
)

/** Lucht boven de smalle letter van deze maat: op de iPhone hoort die bij de letter zelf, hier niet. Ook een accent (Ë) past erin. */
@Composable
fun Modifier.lucht(maat: TextUnit): Modifier = padding(top = with(LocalDensity.current) { maat.toDp() } * 0.2f)

fun Modifier.kaart(rand: Color = Kleur.kaartRand, rond: Dp = 16.dp): Modifier =
    clip(RoundedCornerShape(rond)).background(Kleur.kaart).border(1.dp, rand, RoundedCornerShape(rond))

/** De achtergrond van een pagina: bijna zwart met een warme gloed links. */
fun Modifier.gloed(): Modifier = background(Kleur.bg).background(
    object : androidx.compose.ui.graphics.ShaderBrush() {
        override fun createShader(size: androidx.compose.ui.geometry.Size) = androidx.compose.ui.graphics.RadialGradientShader(
            Offset(size.width * 0.05f, size.height * 0.7f), (size.width * 1.05f).coerceAtLeast(1f), listOf(Color(0x21BD8E30), Color.Transparent),
        )
    }
)

@Composable
fun Draaier(modifier: Modifier = Modifier) {
    val hoek by rememberInfiniteTransition(label = "draaier").animateFloat(0f, 360f, infiniteRepeatable(tween(900, easing = LinearEasing)), label = "hoek")
    Canvas(modifier.size(26.dp).semantics { contentDescription = t("Bezig met laden") }) {
        drawArc(Kleur.accent, hoek, 270f, false, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
    }
}
