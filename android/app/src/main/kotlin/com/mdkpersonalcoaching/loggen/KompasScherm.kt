// Schema bouwen (Kompas): een klant met Kompas maakt en wijzigt zelf zijn schema's, zoals app/kompas.html in de web-app.
// Eén ding per scherm (nr. 33): de lijst, en daarboven de vragen voor een nieuw schema (KompasVragen.kt) of de bouwer met een
// schema, een training en een oefening (KompasBouwer.kt). Rusttijd staat nergens in beeld, maar gaat ongewijzigd mee.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.serialization.json.JsonElement

/** `naarTraining` met het id van een schema opent dat schema om het te doen; zonder is het de eerste pagina van Training. */
@Composable
fun KompasTab(kern: Kern, naarTraining: (String?) -> Unit, naarChat: () -> Unit) {
    val model = viewModel(key = "kompas-${kern.sessie.tokens?.userId}") { KompasModel(kern) }
    LifecycleResumeEffect(model) { model.laad(); onPauseOrDispose { } }
    val terug = model::terug; val plek = model.plek
    TerugVegen(
        plek, when { plek == KompasModel.LIJST -> null; '/' in plek -> KompasModel.SCHEMA; else -> KompasModel.LIJST },
        listOfNotNull(KompasModel.LIJST, KompasModel.SCHEMA.takeIf { '/' in plek }), terug, glijdt = !model.houdt,
    ) { hier ->
        if (hier == KompasModel.VRAGEN) KompasVragen(model, terug)
        else if (hier != KompasModel.LIJST) model.concept?.let { KompasBouwer(kern, model, it, hier, terug) }
        else if (model.stand == KompasModel.Stand.OPEN) Lijst(model, { naarTraining(null) }, { naarTraining(it) }, naarChat)
        else PaginaMetTerug(t("Schema bouwen"), t("Training"), { naarTraining(null) }) {
            when (model.stand) {
                KompasModel.Stand.LADEN -> Box(Modifier.fillMaxWidth().padding(top = 40.dp), Alignment.Center) { Draaier() }
                KompasModel.Stand.FOUT -> PaginaFout(model.fout.orEmpty(), opnieuw = model::laad)
                else -> Poort { naarTraining(null) }
            }
        }
    }
    if (model.stand == KompasModel.Stand.OPEN) model.concept?.let { KompasBladen(kern, model, it, model.training) }
}

@Composable
private fun Poort(naarTraining: () -> Unit) = Column(Modifier.padding(top = 4.dp).fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(6.dp)) {
    Tekst(t("Kompas is nog niet actief voor jouw account."), 17.sp, gewicht = FontWeight.SemiBold, regel = 23.sp)
    Tekst(t("Je coach kan het voor je aanzetten."), 16.sp, kleur = Kleur.dim, regel = 22.sp)
    PaginaLink(t("Naar je trainingen"), tik = naarTraining)
}

@Composable
private fun Lijst(model: KompasModel, terug: () -> Unit, voerUit: (String) -> Unit, naarChat: () -> Unit) = PaginaMetTerug(t("Schema bouwen"), t("Training"), terug) {
    MeerMelding(model.melding, Modifier.padding(top = 2.dp)) { model.melding = it }
    FoutRegel(model.fout, Modifier.padding(top = 2.dp))
    if (model.zoekt) KompasZoekt()
    Row(Modifier.padding(top = 6.dp).fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Tekst(t("Mijn schema’s"), 18.sp, Modifier.weight(1f).semantics { heading() }, gewicht = FontWeight.Bold, regel = 24.sp)
        if (model.schemas.isNotEmpty()) Tekst(meervoud(model.schemas.size, "{n} schema", "{n} schema’s"), 15.sp, kleur = Kleur.dim, regel = 20.sp)
    }
    if (model.schemas.isEmpty()) Tekst(t("Nog geen eigen schema. Begin met je dagen en je materiaal."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
    model.schemas.forEach { SchemaKaart(model, it, voerUit) }
    Ruimte(4)
    GeleKnop(t("Nieuw schema maken"), !model.bezig, tik = model::nieuwSchema)
    Knop(t("Jouw MDK’tje"), tik = naarChat)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SchemaKaart(model: KompasModel, rij: JsonElement, voerUit: (String) -> Unit) {
    val p = rij["data"]; val status = p["status"].tekst.orEmpty(); val trainingen = p["workouts"].lijst
    val naam = p["program_name"].tekst?.ifBlank { null } ?: t("Naamloos schema")
    val regel = listOfNotNull(
        meervoud(trainingen.size, "{n} training", "{n} trainingen"), meervoud(trainingen.sumOf { it["exercises"].lijst.size }, "{n} oefening", "{n} oefeningen"),
        p["intake"]["goal"].tekst?.let { doel -> KompasRegels.doelen.firstOrNull { it.first == doel }?.second },
    ).joinToString(", ")
    Column(Modifier.fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(12.dp)) {
        Column(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(3.dp)) {
            Tekst(naam, 18.sp, gewicht = FontWeight.Bold, regel = 24.sp)
            Tekst(samen(regel), 15.sp, kleur = Kleur.dim, regel = 21.sp)
            if (status != "actief") Tekst(KompasRegels.statusTekst(status), 15.sp, kleur = if (status == "concept") Kleur.accent else Kleur.dim, gewicht = FontWeight.SemiBold, regel = 21.sp)
        }
        FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
            @Composable fun knop(tekst: String, label: String, tik: () -> Unit) = KaartNee(tekst, !model.bezig, Modifier.semantics { contentDescription = label }, tik)
            if (KompasRegels.uitvoerbaar(status)) knop(t("Uitvoeren"), t("{naam} uitvoeren", "naam" to naam)) { voerUit(p["program_id"].id.orEmpty()) }
            knop(t("Bewerken"), t("{naam} bewerken", "naam" to naam)) { model.bewerk(rij) }
            if (status == "pauze") knop(t("Activeren"), t("{naam} activeren", "naam" to naam)) { model.wissel(rij) }
            else knop(t("Offline halen"), t("{naam} offline halen", "naam" to naam)) { model.wissel(rij) }
        }
    }
}

/**
 * Op Training, enkel voor wie Kompas heeft: de weg naar zijn cijfers en naar zijn eigen schema's. `anders` staat er als er
 * nog geen programma is: dan krijgt een klant met Kompas de knop om er een te bouwen, en elke andere klant `anders`.
 */
@Composable
fun KompasIngang(kern: Kern, ga: (List<String>) -> Unit, anders: (@Composable () -> Unit)? = null) {
    val model = viewModel(key = "kompas-ingang-${kern.sessie.tokens?.userId}") { KompasIngangModel(kern) }
    LifecycleResumeEffect(model) { model.laad(); onPauseOrDispose { } }
    if (!model.lid) { anders?.invoke(); return }
    val stand = if (model.klad) t("Je schema is nog niet bewaard.") else if (model.concept) t("Je hebt een schema in concept.") else null
    if (anders != null) LeegKaart(stand ?: t("Je hebt nog geen schema."), t("Schema bouwen")) { ga(KOMPAS_PAD) }
    Column(Modifier.padding(top = 10.dp)) {
        TrainRij(t("Mijn training-data"), null, 58.dp) { ga(KOMPAS_CIJFERS) }
        if (anders == null) TrainRij(t("Schema bouwen"), stand, 58.dp) { ga(KOMPAS_PAD) }
    }
}
