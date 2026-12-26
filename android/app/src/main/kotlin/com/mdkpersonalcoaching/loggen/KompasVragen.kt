// De vragen voor een nieuw schema (intakeView in client/kompas.js): dagen per week, ervaring, materiaal en eventuele
// beperkingen. Daarna maakt Kompas een voorstel, of bouwt de klant zelf. De AI doet enkel iets na de knop, en enkel na een
// ja: weigert de server omdat dat er nog niet is, dan staat er wat er naar de AI-dienst gaat, met een knop om ze aan te zetten.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val rond12 = RoundedCornerShape(12.dp)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KompasVragen(model: KompasModel, terug: () -> Unit) = PaginaMetTerug(t("Nieuw schema"), t("Mijn schema’s"), terug) {
    val i = model.intake
    Kopje(t("Trainingsdagen per week"))
    FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) {
        (1..7).forEach { n -> KompasKeuze("$n", i.dagen == n, t("{veld}: {waarde}", "veld" to t("Trainingsdagen per week"), "waarde" to n)) { model.intake = i.copy(dagen = n) } }
    }
    Kopje(t("Ervaring"))
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { KompasRegels.ervaring.forEach { (sleutel, naam) -> KompasRadio(naam, i.ervaring == sleutel) { model.intake = i.copy(ervaring = sleutel) } } }
    Kopje(t("Materiaal"))
    FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp), Arrangement.spacedBy(6.dp)) {
        KompasRegels.materiaal.forEach { (sleutel, naam) -> val aan = sleutel in i.materiaal; Vink(naam, aan) { model.intake = i.copy(materiaal = if (aan) i.materiaal - sleutel else i.materiaal + sleutel) } }
    }
    Beperkingen(i.beperkingen) { model.intake = i.copy(beperkingen = it) }
    GeleKnop(t("Laat Kompas een voorstel maken"), !model.bezig, tik = model::vraagVoorstel)
    Knop(t("Zelf bouwen"), !model.bezig, tik = model::bouwZelf)
    if (model.zoekt) KompasZoekt()
    FoutRegel(model.vraagFout)
    if (model.aiUit) AiAan(model)
}

@Composable
private fun Kopje(tekst: String) = Tekst(tekst, 16.sp, Modifier.padding(top = 6.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 22.sp)

/** Kompas maakt een voorstel: een draaier met wat er gebeurt. */
@Composable
fun KompasZoekt() = Row(Modifier.padding(vertical = 4.dp).fillMaxWidth().semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    Draaier(); Tekst(t("Kompas stelt een schema voor… dit duurt tot een minuut."), 16.sp, Modifier.weight(1f), regel = 22.sp)
}

@Composable
private fun Beperkingen(tekst: String, zet: (String) -> Unit) {
    var open by rememberSaveable { mutableStateOf(tekst.isNotEmpty()) }
    val naam = t("Beperkingen of klachten (optioneel)")
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.heightIn(min = 48.dp).semantics(mergeDescendants = true) { stateDescription = if (open) t("open") else t("dicht") },
        Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
    ) { KompasPijl(Modifier.rotate(if (open) 0f else -90f)); Tekst(naam, 16.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, regel = 22.sp) }
    if (open) VoedingVeld(tekst, naam, hint = t("Bijvoorbeeld: gevoelige onderrug, geen sprongen"), regels = 3) { zet(it.take(600)) }
}

@Composable
private fun AiAan(model: KompasModel) = Column(Modifier.fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(10.dp)) {
    Tekst(t(Toestemming.onderwerpen.getValue(Toestemming.VRAAG)), 17.sp, Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite }, gewicht = FontWeight.SemiBold, regel = 23.sp)
    Tekst(t(Advies.UITLEG), 15.sp, kleur = Kleur.dim, regel = 21.sp)
    KleineKnop(if (model.bezig) t("Bezig…") else t("AI aanzetten"), !model.bezig, Modifier.fillMaxWidth(), model::zetAiAan)
    KaartFout(model.aiFout)
}

// --- kleine keuzes, ook in de oefenbibliotheek

/** Eén uit een rij korte keuzes, zoals het aantal dagen. */
@Composable
fun KompasKeuze(tekst: String, gekozen: Boolean, label: String, kies: () -> Unit) = Box(
    Modifier.clip(rond12).background(if (gekozen) Kleur.accent else TrainingKleur.vak).border(1.dp, if (gekozen) Kleur.accent else TrainingKleur.vakRand, rond12)
        .selectable(gekozen, role = Role.RadioButton, onClick = kies).widthIn(min = 46.dp).heightIn(min = 48.dp).padding(8.dp).semantics(mergeDescendants = true) { contentDescription = label },
    Alignment.Center,
) { Tekst(tekst, 17.sp, Modifier.clearAndSetSemantics { }, if (gekozen) Kleur.opGeel else Kleur.tekst, FontWeight.SemiBold, regel = 22.sp) }

/** Eén uit een lijst onder elkaar: de gekozen rij heeft een gele rand en een bol. */
@Composable
fun KompasRadio(tekst: String, gekozen: Boolean, kies: () -> Unit) = Row(
    Modifier.fillMaxWidth().clip(rond12).background(TrainingKleur.vak).border(1.dp, if (gekozen) Kleur.accent else TrainingKleur.vakRand, rond12)
        .selectable(gekozen, role = Role.RadioButton, onClick = kies).heightIn(min = 48.dp).padding(14.dp, 8.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    Canvas(Modifier.size(20.dp)) {
        drawCircle(if (gekozen) Kleur.accent else Color(0xFF8D8D8D), size.width / 2 - 1.dp.toPx(), style = Stroke(1.5.dp.toPx()))
        if (gekozen) drawCircle(Kleur.accent, size.width * 0.27f)
    }
    Tekst(if (krap()) samen(tekst) else tekst, 16.sp, Modifier.weight(1f), regel = 22.sp)
}

/** Aan of uit, zo breed als zijn woorden: het materiaal. */
@Composable
private fun Vink(tekst: String, aan: Boolean, zet: () -> Unit) = Row(
    Modifier.clip(rond12).background(TrainingKleur.vak).border(1.dp, if (aan) Kleur.accent else TrainingKleur.vakRand, rond12).toggleable(aan, role = Role.Checkbox) { zet() }.heightIn(min = 48.dp).padding(12.dp, 8.dp),
    Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Canvas(Modifier.size(20.dp)) {
        val r = CornerRadius(5.dp.toPx()); val d = 2.dp.toPx()
        if (!aan) drawRoundRect(Color(0xFF8D8D8D), Offset(d / 2, d / 2), size.copy(size.width - d, size.height - d), r, Stroke(1.5.dp.toPx())) else {
            drawRoundRect(Kleur.accent, cornerRadius = r)
            drawLine(Kleur.opGeel, Offset(size.width * 0.25f, size.height * 0.52f), Offset(size.width * 0.43f, size.height * 0.7f), d, StrokeCap.Round)
            drawLine(Kleur.opGeel, Offset(size.width * 0.43f, size.height * 0.7f), Offset(size.width * 0.76f, size.height * 0.32f), d, StrokeCap.Round)
        }
    }
    Tekst(tekst, 16.sp, Modifier.weight(1f, fill = false), regel = 22.sp)
}

/** Een pijltje naar beneden. */
@Composable
fun KompasPijl(modifier: Modifier = Modifier) = Canvas(modifier.size(13.dp, 7.dp)) {
    val d = 1.8.dp.toPx(); val r = d / 2
    drawLine(Kleur.stil, Offset(r, r), Offset(size.width / 2, size.height - r), d, StrokeCap.Round); drawLine(Kleur.stil, Offset(size.width / 2, size.height - r), Offset(size.width - r, r), d, StrokeCap.Round)
}
