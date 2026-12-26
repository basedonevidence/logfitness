// De hoeveelheid kiezen (schets van 22/12/2026, kolom 2): − 1 stuk +, met het gewicht eronder en "Liever in gram". Drie
// bladen: een product toevoegen, een recept uit het kookboek (Small, Medium, Large), en iets wijzigen wat er al staat.
// Een ander gewicht vertrekt altijd van de waarden van voor het typen: dat doet VoedingBasis (VoedingHoeveelheid.kt).
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** "Bij je lunch, 280 kcal"; bij een maaltijd in opbouw enkel de kcal. */
private fun regel(m: Maaltijd?, kcal: Double) = if (m == null) VoedingTekst.kcal(kcal) else t("Bij je {maaltijd}, {kcal} kcal", "maaltijd" to m.inZin, "kcal" to VoedingTekst.heel(kcal))

/** De macro's onder de kiezer. Van een recept uit het kookboek zijn de vezels niet gekend: dan staat er geen "0 g vezels". */
@Composable
private fun Macroregel(k: VoedingKeuze, m: Macro) = Tekst(VoedingTekst.macros(m, vezels = k.basis.item["source"].tekst != "kookboek"), 15.sp, Modifier.padding(top = 8.dp).fillMaxWidth(), Kleur.dim, regel = 21.sp, midden = true)

@Composable
fun VoedingPortieBlad(flow: VoedingFlow, model: VoedingModel) {
    val k = flow.keuze ?: return; val macro = k.macro(flow.hoeveel)
    VoedingVenster(flow::kruis, k.naam, regel(flow.maaltijd.takeIf { flow.los }, macro.kcal)) {
        Ruimte(22)
        HoeveelheidKiezer(k.basis, k.maat, flow.hoeveel, model.portie.inGram, model.portie::kies) { flow.hoeveel = it }
        Macroregel(k, macro)
        if (k.merk) VoedingUitleg(t("Uit Open Food Facts. Kijk de waarden na op het etiket."), Modifier.padding(top = 10.dp).fillMaxWidth(), midden = true)
        MeldingRegel(flow.fout, Modifier.padding(top = 14.dp))
        Ruimte(22)
        val bezig = flow.bewaart(k)
        GeleKnop(voegToe(flow, bezig), !bezig, tik = flow::voegKeuzeToe)
        if (flow.los && flow.vanProduct) { Ruimte(4); StilleKnop(t("Maak een maaltijd"), !bezig, flow::maakMaaltijd) }
    }
}

private fun voegToe(flow: VoedingFlow, bezig: Boolean) = when { bezig -> t("Bezig…"); flow.los -> t("Toevoegen aan dag"); else -> t("Toevoegen aan maaltijd") }

/** Een recept heeft geen gewicht, wel vaste porties. De vezels kent het kookboek niet. */
@Composable
fun VoedingReceptBlad(flow: VoedingFlow) {
    val r = flow.recept ?: return; val macro = r.recept.porties.getValue(r.portie); val bezig = flow.bewaart(r)
    VoedingVenster(flow::kruis, r.recept.titel, regel(flow.maaltijd.takeIf { flow.los }, macro.kcal)) {
        Ruimte(22)
        Pillen(r.recept.porties.keys.map { it to VoedingRecept.label(it) }, r.portie, t("Portie")) { r.portie = it }
        Tekst(VoedingTekst.macros(macro, vezels = false), 15.sp, Modifier.padding(top = 14.dp), Kleur.dim, regel = 21.sp)
        MeldingRegel(flow.fout, Modifier.padding(top = 14.dp))
        Ruimte(22)
        GeleKnop(voegToe(flow, bezig), !bezig, tik = flow::voegReceptToe)
        if (flow.los) { Ruimte(4); StilleKnop(if (r.bewaard) t("Bewaard in Mijn maaltijden") else t("Bewaar in Mijn maaltijden"), !bezig && !r.bewaard, flow::bewaarRecept) }
    }
}

/**
 * Iets wat er al staat, met de hoeveelheid die de klant ervan maakt. Hoort bij het model: het overleeft een andere
 * lettergrootte. Komen de maten pas binnen als het blad al open is, dan toont het ze alsnog; het gewicht blijft wat het was.
 */
class VoedingBewerking(val regel: VoedingRegel, maten: () -> VoedingMaten) {
    val keuze by derivedStateOf { VoedingKeuze.item(regel.item, maten()) }
    var hoeveel by mutableStateOf(keuze.basis.start)
    var bezig by mutableStateOf(false)
    var fout by mutableStateOf<String?>(null)
}

/** Het lage blad met "Bewaren" en "Verwijderen". */
@Composable
fun VoedingBewerkBlad(model: VoedingModel, b: VoedingBewerking, sluit: () -> Unit, metFotoWeg: (VoedingRegel) -> Unit) {
    val k = b.keuze; val macro = k.macro(b.hoeveel); val metFoto = b.regel.foto != null && !b.regel.wacht
    VoedingVenster(sluit, k.naam, regel(b.regel.maaltijd, macro.kcal), laag = true) {
        Ruimte(22)
        HoeveelheidKiezer(k.basis, k.maat, b.hoeveel, model.portie.inGram, model.portie::kies) { b.hoeveel = it }
        Macroregel(k, macro)
        MeldingRegel(b.fout, Modifier.padding(top = 14.dp))
        Ruimte(22)
        GeleKnop(if (b.bezig) t("Bezig…") else t("Bewaren"), !b.bezig) { model.bewaarBewerking() }
        Ruimte(4)
        StilleKnop(if (metFoto) t("Maaltijd en foto verwijderen") else t("Verwijderen"), !b.bezig) { sluit(); if (metFoto) metFotoWeg(b.regel) else model.taak { model.verwijder(b.regel) } }
    }
}
