// Progressie, Gewicht (22/12/2026, werklijst nr. 16, zoals progressie-gewicht.js): je gemiddelde van zeven dagen als gele
// lijn, de losse wegingen als grijze punten en je doel als stippellijn. Tik op de lijn en je leest je gemiddelde van die dag.
// Daaronder vetpercentage, spiermassa en taille, en alle metingen onder elkaar. Geen kleur voor goed of slecht: of een kilo
// erbij of eraf de bedoeling is, hangt af van wat je wil.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Verder terug dan iemand ooit iets kan bijgehouden hebben. */
private const val ALLES = 36_500

@Composable
fun GewichtPagina(model: ProgressieModel, weg: Weg) = ProgPagina(t("Gewicht"), weg, listOf(model.gewicht), listOf(model.maten, model.doelRij)) {
    val stand = model.gewicht.waarde ?: return@ProgPagina
    // De tegels zijn extra: lukt dat lezen niet, dan staat de lijn er gewoon.
    val maten = model.maten.waarde; val doelen = model.doelRij.waarde
    val dagen = model.gewichtDagen; val terug = if (dagen == 0) ALLES else dagen; val vandaag = model.vandaag
    val tegels = remember(maten, doelen, terug, vandaag) {
        listOfNotNull(
            tegel(t("Vetpercentage"), maten?.vet, "%", DoelenRegels.van(doelen, "doel_vet_pct"), vandaag, terug),
            tegel(t("Spiermassa"), maten?.spier, "kg", DoelenRegels.van(doelen, "doel_spiermassa_kg"), vandaag, terug),
            tegel(t("Taille"), maten?.taille, "cm", null, vandaag, terug),
        )
    }
    val voet = @Composable {
        Voet {
            if (stand.getal.isNotEmpty() && stand.aantal > 0) VoetLink(if (stand.aantal > 1) t("Alle {n} metingen", "n" to Opmaak.getal(stand.aantal.toDouble(), 0)) else t("Alle metingen")) { weg.ga("gewicht/$METINGEN") }
            VoetLink(if (model.verborgen) t("Kaart terugzetten") else t("Kaart verbergen"), stil = true) { model.verberg(!model.verborgen); weg.terug() }
        }
    }
    if (stand.getal.isEmpty()) {
        LeegScherm(t("Vul je gewicht in, dan zie je hier je lijn."), t("Meting toevoegen")) { weg.ga("gewicht/$METING") }
        Tegels(tegels); voet()
        return@ProgPagina
    }

    // De server geeft de wegingen van 90 dagen met hun gemiddelde; verder terug rekent de app zelf, met dezelfde regel.
    val stuk = remember(stand, maten, terug, vandaag) { ProgressieDetail.gewicht(if (terug > 90 && maten != null) ProgressieDetail.metGemiddelde(maten.gewicht) else stand.punten, vandaag, terug) }
    val vlak = remember(stuk, stand.doel) { ProgressieDetail.gewichtVlak(stuk.punten, stand.doel) }
    GrootCijfer(stand.getal, if (dagen == 90) stand.zin else ProgressieDetail.gewichtVerschil(stuk, dagen))
    ProgKeuzes(t("Periode"), listOf(30, 90, 365, 0).map { it to ProgressieDetail.periode(it) }, dagen) { model.gewichtDagen = it }
    if (vlak == null) Stil(if (stuk.punten.isEmpty()) t("Geen metingen in deze periode.") else t("Nog één meting erbij en je ziet hier je lijn."))
    else {
        val eerste = stuk.punten.first(); val laatste = stuk.punten.last(); val van = Opmaak.datumInZin(eerste.datum); val tot = Opmaak.datumInZin(laatste.datum)
        val doel = vlak.doel?.let { t("doel {doel}", "doel" to Opmaak.getal(it.first)) }.orEmpty()
        val zin = t("Gewicht van {van} tot {tot}: gemiddeld van {eerste} naar {laatste} kg", "van" to van, "tot" to tot, "eerste" to Opmaak.getal(eerste.gemiddelde), "laatste" to Opmaak.getal(laatste.gemiddelde))
        GroteLijn(vlak, if (doel.isEmpty()) zin else "$zin, $doel", van, tot, stuk.punten.map { Lees("${ProgressieDetail.cijfer(it.gemiddelde)} kg", ProgressieDetail.kort(it.datum)) }, doel = doel)
        Uitleg(t("De gele lijn is je gemiddelde van zeven dagen. De grijze punten zijn losse wegingen: die mogen schommelen."))
    }
    Tegels(tegels)
    VlakKnop(t("Meting toevoegen"), Modifier.padding(top = 14.dp)) { weg.ga("gewicht/$METING") }
    voet()
}

private fun tegel(naam: String, reeks: List<Punt>?, eenheid: String, doel: Double?, vandaag: String, dagen: Int): Tegel? {
    val laatste = reeks?.lastOrNull() ?: return null
    val zin = listOf(ProgressieDetail.verschil(Progressie.periode(reeks, vandaag, dagen).verschil), doel?.let { t("doel {doel}", "doel" to Opmaak.getal(it)) }.orEmpty())
    return Tegel(naam, Opmaak.getal(laatste.waarde) + if (eenheid == "%") Opmaak.procent else " $eenheid", zin.filter { it.isNotEmpty() }.joinToString(", "))
}
