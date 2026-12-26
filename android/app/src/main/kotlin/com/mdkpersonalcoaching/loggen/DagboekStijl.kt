// Bouwstenen die het dagboek deelt met Metingen, Progressie en de chat: een label boven een veld, twee velden naast elkaar,
// het driehoekje van een uitklapblok, en een datum kiezen in een eigen kalender.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

/** Het driehoekje voor een uitklapblok. */
@Composable
fun Pijl(open: Boolean) = Canvas(Modifier.size(9.dp, 11.dp).rotate(if (open) 90f else 0f)) {
    drawPath(Path().apply { lineTo(size.width, size.height / 2); lineTo(0f, size.height); close() }, Kleur.accent)
}

@Composable
fun VeldLabel(tekst: String, hulp: String? = null) = Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(3.dp)) {
    Tekst(tekst, 16.sp, kleur = Vlak.dim, regel = 21.sp)
    hulp?.let { Tekst(it, 14.sp, kleur = Vlak.dim, regel = 19.sp) }
}

/** Twee velden naast elkaar. */
@Composable
fun Paar(inhoud: @Composable (Modifier) -> Unit) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.Bottom) { inhoud(Modifier.weight(1f)) }

/** Een datumveld: toont de dag voluit; een tik opent de kalender. `tot`: geen latere dag kiezen. */
@Composable
fun DatumVeld(label: String, iso: String, modifier: Modifier = Modifier, tot: String? = null, kies: (String) -> Unit) = Column(modifier.padding(top = 14.dp), Arrangement.spacedBy(8.dp)) {
    var open by remember { mutableStateOf(false) }
    VeldLabel(label)
    Box(
        Modifier.fillMaxWidth().clip(Vlak.rond).background(Vlak.vak).border(1.dp, Color(0xFF454545), Vlak.rond).clickable(role = Role.Button) { open = true }
            .heightIn(min = 52.dp).padding(14.dp, 8.dp).semantics(mergeDescendants = true) { contentDescription = "$label: ${Datum.inZin(iso)}" },
        Alignment.CenterStart,
    ) { Tekst(Datum.inZin(iso), 16.sp, Modifier.clearAndSetSemantics { }, regel = 21.sp) }
    if (open) DatumBlad(label, iso, tot, { open = false }, kies)
}

/** Een blad met de kalender. Een tik op een dag kiest hem en sluit het blad. */
@Composable
fun DatumBlad(titel: String, iso: String, tot: String?, sluit: () -> Unit, kies: (String) -> Unit) = VlakBlad(sluit, titel) { Kalender(iso, tot) { sluit(); kies(it) } }

/** Een maand met dagen, van maandag tot zondag. */
@Composable
fun Kalender(gekozen: String, tot: String?, kies: (String) -> Unit) {
    var maand by remember { mutableStateOf(YearMonth.from(LocalDate.parse(gekozen))) }
    val vandaag = Opmaak.vandaag()
    val laatste = tot?.let { YearMonth.from(LocalDate.parse(it)) }
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            MaandKnop(t("Vorige maand"), true) { maand = maand.minusMonths(1) }
            Tekst(maand.format(DateTimeFormatter.ofPattern("MMMM yyyy", Taal.locale)).replaceFirstChar(Char::uppercase), 18.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, midden = true)
            MaandKnop(t("Volgende maand"), false, laatste == null || maand < laatste) { maand = maand.plusMonths(1) }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp)) { (1..7).forEach { Box(Modifier.weight(1f), Alignment.Center) { Tekst(Datum.weekdag("2024-01-0$it"), 13.sp, kleur = Vlak.dim) } } }
        val voor = maand.atDay(1).dayOfWeek.value - 1
        (List(voor) { null } + (1..maand.lengthOfMonth()).toList()).chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth()) {
                (0..6).forEach { i ->
                    val dag = week.getOrNull(i)?.let { maand.atDay(it).toString() }
                    Box(Modifier.weight(1f).aspectRatio(1f).heightIn(min = 40.dp).padding(1.dp), Alignment.Center) {
                        if (dag != null) {
                            val kan = tot == null || dag <= tot; val aan = dag == gekozen
                            Box(
                                Modifier.matchParentSize().alpha(if (kan) 1f else 0.35f).clip(CircleShape).background(if (aan) Kleur.accent else Color.Transparent)
                                    .border(1.5.dp, if (dag == vandaag && !aan) Kleur.accent else Color.Transparent, CircleShape)
                                    .selectable(aan, kan, Role.Button) { kies(dag) }.semantics { contentDescription = Datum.voluit(dag, vandaag) },
                                Alignment.Center,
                            ) { Tekst(dag.takeLast(2).trimStart('0'), 16.sp, Modifier.clearAndSetSemantics { }, if (aan) Vlak.opGeel else Kleur.tekst, if (aan) FontWeight.Bold else FontWeight.Normal) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MaandKnop(naam: String, terug: Boolean, aan: Boolean = true, tik: () -> Unit) = Box(
    Modifier.size(46.dp).alpha(if (aan) 1f else 0.35f).clip(Vlak.rond).border(1.dp, Vlak.knopRand, Vlak.rond).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = naam }, Alignment.Center,
) { VlakPijl(Vlak.zacht, terug = terug) }
