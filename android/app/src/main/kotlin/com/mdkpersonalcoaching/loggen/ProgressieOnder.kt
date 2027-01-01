// Wat onder de vier kaarten van Progressie staat (gevraagd door Max op 23/12/2026): één lijn van begin tot nu, de figuur met
// je spieren en je drie deelkaarten. Elk deel verschijnt zodra het er is. Het zijn extra's: lukt er een niet, dan blijft dat
// deel weg.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/** Een lijn van begin tot nu. `eenheid` staat boven de schaal, `tekst` in het vakje als je erop tikt. */
private enum class Lang {
    VOLUME, TRAININGEN, GEWICHT;
    val naam get() = when (this) { GEWICHT -> t("Gewicht"); VOLUME -> t("Volume"); TRAININGEN -> t("Trainingen") }
    val eenheid get() = when (this) { GEWICHT -> "kg"; VOLUME -> t("kg per week"); TRAININGEN -> t("per week") }
    fun tekst(w: Double) = when (this) {
        GEWICHT -> "${ProgressieDetail.cijfer(w)} kg"; VOLUME -> t("{kg} kg per week", "kg" to ProgressieDetail.heel(w)); TRAININGEN -> t("{n} per week", "n" to ProgressieDetail.cijfer(w))
    }
}

/** Alles wat je ooit logde, op één lijn. Wie de kaart Gewicht verbergt, ziet zijn gewicht hier ook niet. */
@Composable
fun VanBegin(model: ProgressieModel, weg: Weg) {
    // Eerst je totale volume en je trainingen (schets van Max, 26/12/2026), dan pas je gewicht.
    val lijnen = mapOf(Lang.VOLUME to model.langTraining.volume, Lang.TRAININGEN to model.langTraining.aantal, Lang.GEWICHT to if (model.verborgen) emptyList() else model.langGewicht).filterValues { it.isNotEmpty() }
    var keuze by rememberSaveable { mutableStateOf<Lang?>(null) }
    val soort = keuze?.takeIf { it in lijnen } ?: lijnen.keys.firstOrNull()
    if (soort == null && model.zoekbaar.isEmpty()) return
    Kopje(t("Van begin tot nu"))
    if (soort != null) LangeLijn(lijnen, soort) { keuze = it }
    if (model.zoekbaar.isNotEmpty()) Zoek(model, weg)
}

@Composable
private fun LangeLijn(lijnen: Map<Lang, List<PLang>>, soort: Lang, kies: (Lang) -> Unit) {
    val lijn = lijnen.getValue(soort)
    ProgKeuzes(t("Wat je wil zien"), lijnen.keys.map { it to it.naam }, soort, kies = kies)
    key(soort) {
        GroteLijnen(
            listOf(Reeks(soort.name, soort.naam, Kleur.accent, lijn.map { it.waarde })), lijn.map { ProgressieDetail.kort(it.datum) }, soort.eenheid, "${soort.naam}, ${t("Van begin tot nu")}",
            Opmaak.datumInZin(lijn.first().datum), t("vandaag"), vanNul = soort != Lang.GEWICHT, verbind = true, schrijf = soort::tekst,
        )
    }
}

private const val HOOGSTENS = 6

/**
 * Typ een oefening ("bench") en je opent haar blad; typ een programma en zijn lijn staat eronder. Zonder tekst staan er
 * voorstellen: waar je het laatst mee trainde.
 */
@Composable
private fun Zoek(model: ProgressieModel, weg: Weg) {
    var tekst by rememberSaveable { mutableStateOf("") }; var programma by rememberSaveable { mutableStateOf<String?>(null) }; var oefening by rememberSaveable { mutableStateOf<String?>(null) }
    var zoekt by remember { mutableStateOf(false) }; val focus = LocalFocusManager.current; val inBeeld = remember { BringIntoViewRequester() }
    val alle = model.zoekbaar
    val gevonden = remember(alle, tekst) { (if (tekst.isBlank()) alle.filter { it.programma }.take(2) + alle.filter { !it.programma } else KalenderRekenen.zoek(alle, tekst)).take(HOOGSTENS) }
    val kies = { z: Zoekbaar -> tekst = ""; focus.clearFocus(); if (z.programma) programma = z.id else oefening = z.id }
    // Komt het toetsenbord erbij, dan rolt de pagina mee tot de voorstellen te zien zijn.
    LaunchedEffect(zoekt, gevonden.size) { if (zoekt) { delay(250); inBeeld.bringIntoView() } }
    Column(Modifier.fillMaxWidth().padding(top = 16.dp).bringIntoViewRequester(inBeeld).onFocusChanged { zoekt = it.hasFocus }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            VoedingVeld(tekst, t("Zoek een oefening of programma"), Modifier.weight(1f), hint = t("Zoek een oefening of programma"), zoek = { if (tekst.isNotBlank()) gevonden.firstOrNull()?.let(kies) }) { tekst = it }
            if (zoekt || tekst.isNotEmpty()) SluitKruis { tekst = ""; focus.clearFocus() }
        }
        if (zoekt) {
            if (gevonden.isEmpty()) Stil(t("Niets gevonden."), 12.dp)
            else VlakKaart(Modifier.padding(top = 8.dp), 0.dp, 0.dp) { gevonden.forEachIndexed { i, z -> ProgRij(z.naam, "${if (z.programma) t("Programma") else t("Oefening")}, ${Opmaak.datumInZin(z.laatste)}", laatste = i == gevonden.lastIndex) { kies(z) } } }
        }
    }
    alle.firstOrNull { it.programma && it.id == programma }?.let { ProgrammaDeel(model, it) { programma = null } }
    if (weg.bovenaan) oefening?.let { OefeningBlad(model, it) { oefening = null } }
}

@Composable
private fun SluitKruis(tik: () -> Unit) = Box(Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = tik).semantics { contentDescription = t("Sluiten") }, Alignment.Center) { Kruis(Kleur.dim, 14f) }

/** De lijn van één programma: je volume per week waarin je ermee trainde. */
@Composable
private fun ProgrammaDeel(model: ProgressieModel, programma: Zoekbaar, sluit: () -> Unit) {
    val rijen = model.trainingen.waarde?.rijen ?: return; val lijn = remember(rijen, programma.id, model.vandaag) { KalenderRekenen.programmaLijn(rijen, programma.id, model.vandaag) }
    Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        Tekst(programma.naam, 17.sp, Modifier.weight(1f).padding(start = 2.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 23.sp); SluitKruis(sluit)
    }
    if (lijn.punten.size < 2) { Stil(t("Na twee weken trainen staat hier je lijn."), 6.dp); return }
    val eenheid = if (lijn.sets) t("sets per week") else t("kg per week")
    key(programma.id) {
        GroteLijnen(
            listOf(Reeks("programma", programma.naam, Kleur.accent, lijn.punten.map { it.waarde })), lijn.punten.map { ProgressieDetail.week(it.datum, false) }, eenheid, "${programma.naam}, $eenheid",
            Opmaak.datumInZin(lijn.punten.first().datum), Opmaak.datumInZin(lijn.punten.last().datum), verbind = true,
        ) { if (lijn.sets) t("{n} sets", "n" to ProgressieDetail.heel(it)) else "${ProgressieDetail.heel(it)} kg" }
    }
}

/** De voor- en achterkant van je lichaam: hoe geler, hoe meer je die spier trainde. */
@Composable
fun SpierDeel(model: ProgressieModel, weg: Weg) {
    val bron = model.spieren?.takeIf { it.trainingen.rijen.isNotEmpty() } ?: return
    Kopje(t("Spieren"))
    SpierVak(model, bron, weg, hoogstens = 4)
    Box(Modifier.padding(top = 2.dp)) { VoetLink(t("Alle spieren")) { weg.ga("spieren") } }
}

/** Je deelkaarten in het klein. Een tik opent het blad om ze te delen. */
@Composable
fun DeelKaarten(model: ProgressieModel, open: (DeelSoort) -> Unit) {
    val kaarten = model.deelKaarten.orEmpty().ifEmpty { return }
    Kopje(t("Delen"))
    Row(Modifier.fillMaxWidth().padding(top = 12.dp), Arrangement.spacedBy(10.dp)) {
        kaarten.forEach { klein ->
            val soort = klein.kaart.soort; val rond = RoundedCornerShape(10.dp)
            Column(
                Modifier.weight(1f, fill = false).widthIn(max = 140.dp).clip(rond).clickable(role = Role.Button) { open(soort) }.semantics { contentDescription = t("{kaart} delen", "kaart" to soort.naam) }.padding(bottom = 4.dp),
                Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally,
            ) {
                Image(klein.beeld, null, Modifier.fillMaxWidth().aspectRatio(DeelTekening.B / DeelTekening.H).clip(rond).border(1.dp, Vlak.knopRand, rond))
                NaamOnder(soort.naam, Modifier.clearAndSetSemantics { }, FontWeight.SemiBold)
            }
        }
    }
}
