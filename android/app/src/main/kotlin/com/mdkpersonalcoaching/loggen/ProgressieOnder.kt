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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Een lijn van begin tot nu. `eenheid` staat boven de schaal, `tekst` in het vakje als je erop tikt. */
private enum class Lang {
    GEWICHT, VOLUME, TRAININGEN;
    val naam get() = when (this) { GEWICHT -> t("Gewicht"); VOLUME -> t("Volume"); TRAININGEN -> t("Trainingen") }
    val eenheid get() = when (this) { GEWICHT -> "kg"; VOLUME -> t("kg per week"); TRAININGEN -> t("per week") }
    fun tekst(w: Double) = when (this) {
        GEWICHT -> "${ProgressieDetail.cijfer(w)} kg"; VOLUME -> t("{kg} kg per week", "kg" to ProgressieDetail.heel(w)); TRAININGEN -> t("{n} per week", "n" to ProgressieDetail.cijfer(w))
    }
}

/** Alles wat je ooit logde, op één lijn. Wie de kaart Gewicht verbergt, ziet zijn gewicht hier ook niet. */
@Composable
fun VanBegin(model: ProgressieModel) {
    val lijnen = mapOf(Lang.GEWICHT to if (model.verborgen) emptyList() else model.langGewicht, Lang.VOLUME to model.langTraining.volume, Lang.TRAININGEN to model.langTraining.aantal).filterValues { it.isNotEmpty() }
    var keuze by rememberSaveable { mutableStateOf<Lang?>(null) }
    val soort = keuze?.takeIf { it in lijnen } ?: lijnen.keys.firstOrNull() ?: return
    val lijn = lijnen.getValue(soort)
    Kopje(t("Van begin tot nu"))
    ProgKeuzes(t("Wat je wil zien"), lijnen.keys.map { it to it.naam }, soort) { keuze = it }
    key(soort) {
        GroteLijnen(
            listOf(Reeks(soort.name, soort.naam, Kleur.accent, lijn.map { it.waarde })), lijn.map { ProgressieDetail.kort(it.datum) }, soort.eenheid, "${soort.naam}, ${t("Van begin tot nu")}",
            Opmaak.datumInZin(lijn.first().datum), t("vandaag"), vanNul = soort != Lang.GEWICHT, verbind = true, schrijf = soort::tekst,
        )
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
