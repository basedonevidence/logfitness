// Kleine bouwstenen van Training, met de maten uit de schetsen van 22/12/2026: rijen met een dunne lijn ertussen, het
// beeldje naast een oefening, stille links van een hele vinger hoog.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object TrainingKleur {
    /** Een voorbeeldwaarde in een leeg vak: leesbaar, maar duidelijk nog niet ingevuld. */
    val dimmer = Color(0xFF9A9A9A)
    /**
     * Het voorbeeld in een leeg vak van een set: duidelijk zachter dan het wit dat je typt, zodat het niet ingevuld lijkt
     * (24/12/2026). Dezelfde kleur als op het web en op de iPhone.
     */
    val setVoorbeeld = Color(0xFF757575)
    val lijn = Color(0xFF2A2A2A)
    /** De rand van de kaart met je volgende training. */
    val volgende = Color(0xFF6A5A20)
    val vak = Color(0xFF242424)
    val vakRand = Color(0xFF383838)
}

private val getalWoordGetal = Regex("""(\d) (\p{L}+) (?=\d)""")
private val getalWoord = Regex("""(\d) (?=\p{L})""")

/** Voor een zin met cijfers: "85 kg", "6 tot 8" en "17 december" breken nooit in twee over de rand van een regel. */
fun samen(tekst: String) = tekst.replace(getalWoordGetal, "$1\u00A0$2\u00A0").replace(getalWoord, "$1\u00A0")

/** Te weinig plaats om naast elkaar te zetten: een smal toestel, of grote letters op een gewoon toestel. */
@Composable
fun krap(): Boolean = LocalConfiguration.current.screenWidthDp / LocalDensity.current.fontScale < 300

/** Een stille keuze in een rij: zo breed als haar woorden, wel een hele vinger hoog. `label`: wat een schermlezer zegt als de tekst op zich niet volstaat. */
@Composable
fun TrainLink(tekst: String, modifier: Modifier = Modifier, kleur: Color = Kleur.stil, label: String? = null, tik: () -> Unit) = Box(
    modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = tik).heightIn(min = 48.dp).widthIn(min = 48.dp)
        .then(if (label == null) Modifier else Modifier.semantics(mergeDescendants = true) { contentDescription = label }),
    Alignment.CenterStart,
) { Tekst(tekst, 15.5.sp, if (label == null) Modifier else Modifier.clearAndSetSemantics { }, kleur, FontWeight.SemiBold, regel = 21.sp) }

/** Een knop met een gele rand, voor wat helpt maar niet de hoofdknop is ("Zelfde invullen"). */
@Composable
fun TrainRandKnop(tekst: String, aan: Boolean = true, tik: () -> Unit) = Box(
    Modifier.fillMaxWidth().alpha(if (aan) 1f else 0.45f).clip(RoundedCornerShape(14.dp)).border(1.dp, Kleur.accent, RoundedCornerShape(14.dp))
        .clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(12.dp, 8.dp), Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, midden = true, regel = 21.sp) }

/** Eén rij in een lijst: een titel, een regel (en eventueel nog iets) eronder, en rechts het pijltje. `label`: wat een schermlezer zegt in plaats van de losse stukken. */
@Composable
fun TrainRij(
    titel: String, regel: String?, hoog: Dp = 66.dp, label: String? = null, links: (@Composable () -> Unit)? = null, onder: (@Composable () -> Unit)? = null, rechts: (@Composable () -> Unit)? = null, tik: () -> Unit,
) = Box(
    Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = tik).then(if (label == null) Modifier else Modifier.semantics(mergeDescendants = true) { contentDescription = label }),
) {
    Row(
        Modifier.fillMaxWidth().then(if (label == null) Modifier else Modifier.clearAndSetSemantics { })
            .drawBehind { drawRect(TrainingKleur.lijn, Offset(0f, size.height - 1.dp.toPx()), size.copy(height = 1.dp.toPx())) }.heightIn(min = hoog).padding(vertical = 9.dp),
        Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
    ) {
        links?.invoke()
        Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
            Tekst(titel, 17.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
            if (!regel.isNullOrEmpty()) Tekst(samen(regel), 15.sp, kleur = Kleur.dim, regel = 20.sp)
            onder?.invoke()
        }
        rechts?.invoke()
        TrainPijl()
    }
}

/** Het pijltje rechts: hier gaat het verder. */
@Composable
fun TrainPijl() = Canvas(Modifier.size(7.dp, 13.dp)) {
    val d = 1.8.dp.toPx(); val r = d / 2; val kleur = Color(0xFF8D8D8D)
    drawLine(kleur, Offset(r, r), Offset(size.width - r, size.height / 2), d, StrokeCap.Round); drawLine(kleur, Offset(size.width - r, size.height / 2), Offset(r, size.height - r), d, StrokeCap.Round)
}

/** Een blokje dat in zijn geheel een knop is, met een rand en afgeronde hoeken. `label`: wat een schermlezer zegt. */
@Composable
fun TrainBlokje(label: String, rand: Color, rond: Dp, tik: () -> Unit, inhoud: @Composable () -> Unit) = Box(
    Modifier.fillMaxWidth().kaart(rand, rond).clickable(role = Role.Button, onClick = tik).semantics(mergeDescendants = true) { contentDescription = label },
) { Box(Modifier.clearAndSetSemantics { }) { inhoud() } }

/** Er is niets te tonen: één zin, en een knop met de volgende stap. */
@Composable
fun LeegKaart(tekst: String, knop: String, tik: () -> Unit) = Column(Modifier.fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(14.dp)) {
    Tekst(tekst, 16.sp, regel = 23.sp)
    Knop(knop, tik = tik)
}

/** Het beeld van een oefening uit haar eigen video, met afgeronde hoeken. Is er geen, of laadt het niet: een halter in lijnen. */
@Composable
fun OefenBeeldje(model: TrainingModel, oefening: Oefening, zijde: Dp = 58.dp) {
    val beeld by produceState(model.beeldNu(oefening.id), oefening.id, model.boek) { value = model.beeldNu(oefening.id) ?: model.beeld(oefening.id) }
    val vorm = RoundedCornerShape(zijde * 0.21f)
    val nu = beeld
    if (nu != null) Image(nu, null, Modifier.size(zijde).clip(vorm).background(Color.White))
    else Box(Modifier.size(zijde).clip(vorm).background(TrainingKleur.vak).border(1.dp, TrainingKleur.vakRand, vorm), Alignment.Center) {
        Image(painterResource(R.drawable.menu_training), null, Modifier.fillMaxSize(0.42f), colorFilter = ColorFilter.tint(TrainingKleur.dimmer))
    }
}

/** Een titel over een paar regels die nooit midden in een woord breekt: past het langste woord niet, dan worden alle letters kleiner. */
@Composable
fun WoordKop(tekst: String, maat: TextUnit, modifier: Modifier = Modifier, regels: Int = 2, glans: Brush = Kleur.glans) = BoxWithConstraints(modifier) {
    val meter = rememberTextMeasurer(); val vlak = LocalDensity.current
    val langste = remember(tekst, maat, vlak) { tekst.split(' ').maxOf { meter.measure(it, TextStyle(fontSize = maat, fontFamily = Letter.kop), softWrap = false, constraints = Constraints()).size.width } }
    Kop(tekst, if (langste > constraints.maxWidth) maat * (constraints.maxWidth / (langste + 1f)) else maat, Modifier.semantics { heading() }, glans, regels = regels)
}

/** Links verdeeld naast elkaar zolang ze passen, en anders twee aan twee. */
@Composable
fun LinksNaastElkaar(modifier: Modifier = Modifier, inhoud: @Composable () -> Unit) = Layout(inhoud, modifier.fillMaxWidth()) { stukken, grens ->
    val breed = grens.maxWidth; val tussen = 10.dp.roundToPx()
    val los = stukken.map { it.maxIntrinsicWidth(Constraints.Infinity) }
    val perRij = if (los.sum() + tussen * (stukken.size - 1) <= breed) stukken.size else 2
    val rijen = stukken.zip(los).chunked(perRij).map { rij -> rij.map { (stuk, b) -> stuk.measure(Constraints(maxWidth = if (rij.size == 1) breed else b.coerceAtMost(breed - tussen))) } }
    layout(breed, rijen.sumOf { rij -> rij.maxOf { it.height } }) {
        var y = 0
        for (rij in rijen) {
            val gat = if (rij.size > 1) (breed - rij.sumOf { it.width }) / (rij.size - 1) else 0
            var x = 0
            for (stuk in rij) { stuk.placeRelative(x, y); x += stuk.width + gat }
            y += rij.maxOf { it.height }
        }
    }
}
