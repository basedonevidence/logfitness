// Progressie, de figuur met je spieren (nr. 16, terug op het hoofdscherm sinds 23/12/2026): de voor- en achterkant van je
// lichaam, gekleurd naar je aantal sets, met eronder de spieren die je trainde. Tik op een spier en je ziet met welke
// oefeningen. "Alle spieren" is de pagina met de hele lijst en de keuze van het lichaam.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** De periode, de figuur en de spieren die je trainde, de meeste eerst. `hoogstens`: enkel de eerste. */
@Composable
fun SpierVak(model: ProgressieModel, bron: SpierBron, weg: Weg, hoogstens: Int = Int.MAX_VALUE) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    val dagen = model.spierDagen; val vandaag = model.vandaag; val vanaf = Progressie.terug(vandaag, dagen - 1); val rijen = bron.trainingen.rijen
    val stand = remember(rijen, bron.catalogus, vanaf, vandaag) { Progressie.spierSets(rijen, bron.catalogus, vanaf, vandaag) }
    val niveaus = remember(stand, dagen) { stand.associate { it.spier to Progressie.niveau(it.sets, dagen) } }
    val getraind = stand.filter { it.sets > 0 }; val kies = { spier: String -> open = spier }
    ProgKeuzes(t("Periode"), listOf(7, 30).map { it to ProgressieDetail.periode(it) }, dagen) { model.spierDagen = it }
    Row(Modifier.fillMaxWidth().padding(top = 16.dp), Arrangement.spacedBy(12.dp)) {
        Box(Modifier.weight(1f), Alignment.TopCenter) { Lichaam(bron.figuur.kaart.voor, niveaus, t("Voorkant van het lichaam"), tik = kies) }
        Box(Modifier.weight(1f), Alignment.TopCenter) { Lichaam(bron.figuur.kaart.achter, niveaus, t("Achterkant van het lichaam"), tik = kies) }
    }
    if (getraind.isEmpty()) {
        val sets = remember(rijen, vanaf, vandaag) { rijen.any { rij -> Progressie.datumVan(rij) in vanaf..vandaag && Progressie.setsVan(rij).any { (Progressie.reps(it) ?: 0.0) > 0 } } }
        Stil(if (sets) t("Van je oefeningen in deze periode weten we nog niet welke spieren ze trainen.") else t("Geen training in deze periode."))
    } else VlakKaart(Modifier.padding(top = 14.dp), 0.dp, 0.dp) {
        val lijst = getraind.take(hoogstens); val onderElkaar = krap(); val breed = if (smal()) 44.dp else 84.dp
        // Even breed op elke rij, ook met grotere letters: dan beginnen de balkjes onder elkaar.
        val setsBreed = with(LocalDensity.current) { 62.sp.toDp() }
        lijst.forEachIndexed { i, s ->
            val rij = Modifier.fillMaxWidth().rijLijn(i == lijst.lastIndex).clickable(role = Role.Button) { open = s.spier }.heightIn(min = 48.dp)
            val deel = maxOf(4.dp / breed, (s.sets / getraind.first().sets).toFloat()).toDouble()
            @Composable fun naam(modifier: Modifier = Modifier) = Tekst(t(s.label), 16.sp, modifier, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
            @Composable fun sets() = Tekst(Progressie.setsTekst(s.sets), 15.sp, kleur = Vlak.link, regel = 20.sp)
            // Met heel grote letters staan de sets en het balkje onder de naam.
            if (onderElkaar) Column(rij.padding(vertical = 14.dp), Arrangement.spacedBy(6.dp)) { naam(); sets(); Balk(deel, Modifier.fillMaxWidth()) }
            else Row(rij.padding(vertical = 6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { naam(Modifier.weight(1f)); Balk(deel, Modifier.width(breed)); Box(Modifier.widthIn(min = setsBreed), Alignment.CenterEnd) { sets() } }
        }
    }
    if (weg.bovenaan) getraind.firstOrNull { it.spier == open }?.let { SpierBlad(it, dagen) { open = null } }
}

@Composable
private fun SpierBlad(s: SpierStand, dagen: Int, sluit: () -> Unit) = VlakBlad(sluit, t(s.label)) {
    Uitleg(t("{sets} in {periode}", "sets" to Progressie.setsTekst(s.sets), "periode" to ProgressieDetail.periode(dagen)), 0.dp)
    Column(Modifier.padding(top = 4.dp)) { s.oefeningen.forEachIndexed { i, (naam, sets) -> TabelRij(listOf(naam, Progressie.setsTekst(sets)), listOf(0.7f, 0.3f), laatste = i == s.oefeningen.lastIndex) } }
}

/** Alle spieren die je traint, op het lichaam van je keuze. */
@Composable
fun SpierenPagina(model: ProgressieModel, weg: Weg) = ProgPagina(t("Spieren"), weg, listOf(model.trainingen, model.catalogus, model.figuur)) {
    val bron = model.spieren ?: return@ProgPagina
    SpierVak(model, bron, weg)
    // De keuze gaat naar het account en geldt ook op het blad na een training.
    ProgKeuzes(t("Lichaam"), listOf("man" to t("Man"), "vrouw" to t("Vrouw")), bron.figuur.wie, boven = 18.dp, midden = true, kies = model::kiesLichaam)
}
