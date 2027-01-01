// Progressie, Kracht (22/12/2026, werklijst nr. 16, zoals progressie-kracht.js): je oefeningen met "Gaat vooruit", "Blijft
// gelijk" of "Iets minder", en achter een tik je records, de spieren die je traint (ProgressieSpieren.kt) en je vorige
// trainingen, elk met haar sets. Welke groep een oefening krijgt en de regel eronder rekent de server uit; de beste sets en
// de records rekent de app zelf.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.YearMonth
import kotlinx.serialization.json.JsonElement

private const val EERSTE = 5
private const val PER_KEER = 30
private val groepen = listOf("vooruit", "gelijk", "minder")

@Composable
private fun GeenTraining(weg: Weg) = LeegScherm(t("Na je eerste training zie je hier hoe je sterker wordt."), t("Naar je training")) { weg.naar(Tab.TRAINING) }

@Composable
private fun OefenRij(o: KrachtRij, laatste: Boolean, metGroep: Boolean = true, open: (String) -> Unit) =
    ProgRij(o.naam, o.tekst, if (metGroep) ProgressieDetail.groep(o.groep) else "", geel = o.groep == "vooruit", laatste = laatste) { open(o.id) }

@Composable
fun KrachtPagina(model: ProgressieModel, weg: Weg) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    ProgPagina(t("Kracht"), weg, listOf(model.kracht)) {
        val stand = model.kracht.waarde ?: return@ProgPagina
        if (stand.alle.isEmpty() && stand.trainingen == 0) { GeenTraining(weg); return@ProgPagina }
        val eerste = stand.alle.take(EERSTE)
        if (eerste.isNotEmpty()) VlakKaart(Modifier.padding(top = 14.dp), 0.dp, 0.dp) { eerste.forEachIndexed { i, o -> OefenRij(o, i == eerste.lastIndex) { open = it } } }
        if (stand.aantal > eerste.size) VoetLink(t("Alle {n} oefeningen", "n" to Opmaak.getal(stand.aantal.toDouble(), 0))) { weg.ga("kracht/oefeningen") }
        VlakKaart(Modifier.padding(top = if (stand.aantal > eerste.size) 4.dp else 14.dp), 0.dp, 0.dp) {
            ProgRij(t("Records"), rechts = "${stand.records}", klein = true) { weg.ga("kracht/records") }
            ProgRij(t("Welke spieren je traint"), rechts = ProgressieDetail.periode(model.spierDagen), klein = true) { weg.ga("kracht/spieren") }
            ProgRij(t("Vorige trainingen"), rechts = "${stand.trainingen}", klein = true, laatste = true) { weg.ga("kracht/trainingen") }
        }
    }
    if (weg.bovenaan) open?.let { OefeningBlad(model, it) { open = null } }
}

/** Alle oefeningen, per groep. Wat nog niet te vergelijken valt (minder dan vier keer gedaan, of al vijf weken niet), staat onderaan. */
@Composable
fun OefeningenPagina(model: ProgressieModel, weg: Weg) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    ProgPagina(t("Alle oefeningen"), weg, listOf(model.kracht)) {
        val stand = model.kracht.waarde ?: return@ProgPagina
        if (stand.alle.isEmpty()) GeenTraining(weg)
        (groepen.map { groep -> ProgressieDetail.groep(groep) to stand.beoordeeld.filter { it.groep == groep } } + (t("Andere oefeningen") to stand.beoordeeld.filter { it.groep !in groepen } + stand.rest)).filter { it.second.isNotEmpty() }.forEach { (kop, lijst) ->
            Kopje(kop)
            VlakKaart(Modifier.padding(top = 8.dp), 0.dp, 0.dp) { lijst.forEachIndexed { i, o -> OefenRij(o, i == lijst.lastIndex, metGroep = false) { open = it } } }
        }
    }
    if (weg.bovenaan) open?.let { OefeningBlad(model, it) { open = null } }
}

/** Eén oefening: hoe het gaat, de beste set van elke keer als lijn, en het beste ooit en van de laatste 30 dagen. */
/**
 * Boven de grafiek kies je je zwaarste set of je volume (schets van Max, 26/12/2026). Je beste sets en elke keer dat je de
 * oefening deed, zitten achter de knop "Volledige historiek".
 */
@Composable
fun OefeningBlad(model: ProgressieModel, sleutel: String, sluit: () -> Unit) {
    // Waar de sets staan, is een andere bron dan de lijst op de pagina.
    LaunchedEffect(Unit) { model.trainingen.vraag(); model.doelRij.vraag() }
    val o = model.trainingen.waarde?.oefeningen?.firstOrNull { it.sleutel == sleutel }
    val naam = o?.naam ?: model.kracht.waarde?.alle?.firstOrNull { it.id == sleutel }?.naam ?: t("Oefening")
    VlakBlad(sluit, naam) {
        when {
            o != null -> OefeningInhoud(o, model.doelRij.waarde, remember(model.trainingen.waarde, sleutel) { KalenderRekenen.historiek(model.trainingen.waarde?.rijen.orEmpty(), sleutel) })
            model.trainingen.waarde != null -> Stil(t("Van deze oefening staan er nog geen sets."), 0.dp)
            model.trainingen.klaar -> VlakMelding(model.trainingen.fout.orEmpty(), t("Opnieuw proberen")) { model.trainingen.laad() }
            else -> Stil(t("Progressie laden…"), 0.dp)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.OefeningInhoud(o: OefenOverzicht, doelen: JsonElement?, keren: List<OefenKeer>) {
    o.verloop?.let { v ->
        FlowRow(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, Arrangement.spacedBy(10.dp)) {
            Tekst(ProgressieDetail.groep(ProgressieDetail.groepVan(v.status)), 16.sp, Modifier.alignByBaseline(), if (v.status == "sterker") Kleur.accent else Kleur.tekst, FontWeight.SemiBold, regel = 24.sp)
            val recent = Progressie.setTekst(v.recentKg, v.recentReps)
            Tekst(if (v.status == "plateau") t("Je beste set blijft {recent}.", "recent" to recent) else t("Van {eerder} naar {recent}.", "eerder" to Progressie.setTekst(v.eerderKg, v.eerderReps), "recent" to recent), 16.sp, Modifier.alignByBaseline(), Vlak.dim, regel = 24.sp)
        }
    }
    val dagen = remember(o) { o.reeks.map { it.datum }.toSet() }
    val sets = ProgressieDetail.lijn(o).map { LijnPunt(it.datum, ProgressieDetail.waarde(o, it), Progressie.setTekst(it.topKg, it.topReps), if (o.gewogen) "${Progressie.nl(it.topKg)} kg" else Progressie.herhalingen(it.topReps)) }
    val volume = keren.reversed().filter { it.datum in dagen && it.volume > 0 }.map { k -> "${ProgressieDetail.heel(k.volume)} kg".let { LijnPunt(k.datum, k.volume, it, it) } }
    // Zonder kilo's is er geen volume: dan valt er niets te kiezen.
    val kiezen = volume.size > 1 && sets.size > 1; var opVolume by rememberSaveable { mutableStateOf(false) }; var historiek by rememberSaveable { mutableStateOf(false) }
    if (kiezen) ProgKeuzes(t("Wat je wil zien"), listOf(false to t("Gewicht"), true to t("Volume")), opVolume, boven = if (o.verloop == null) 0.dp else 12.dp) { opVolume = it }
    key(kiezen && opVolume) {
        if (kiezen && opVolume) OefenLijn(o, volume, t("Alles wat je optilde, elke keer."), null)
        else OefenLijn(o, sets, if (o.gewogen) t("Je zwaarste set, elke keer.") else t("Je beste set, elke keer."), DoelenRegels.van(doelen, "doel_oefening_kg")?.takeIf { o.gewogen && ProgressieDetail.zelfdeNaam(o.naam, DoelenRegels.oefening(doelen)) })
    }
    VlakRandKnop(t("Volledige historiek"), Modifier.padding(top = 16.dp).semantics { stateDescription = if (historiek) t("Open") else t("Dicht") }) { historiek = !historiek }
    if (!historiek) return
    BesteSets(o)
    Column(Modifier.padding(top = 14.dp)) {
        keren.forEachIndexed { i, k ->
            Column(Modifier.fillMaxWidth().rijLijn(i == keren.lastIndex).semantics(mergeDescendants = true) { }.padding(vertical = 10.dp)) {
                Tekst(ProgressieDetail.dag(k.datum), 15.sp, gewicht = FontWeight.SemiBold, regel = 20.sp)
                Tekst(k.sets.joinToString(", ") { samen(Progressie.setTekst(it.first, it.second)) }, 15.sp, Modifier.padding(top = 2.dp), Vlak.dim, regel = 21.5.sp)
            }
        }
    }
}

/** Een punt op de lijn van een oefening: `lees` staat in het vakje, `kort` naast de lijn. */
private class LijnPunt(val datum: String, val waarde: Double, val lees: String, val kort: String)

@Composable
private fun OefenLijn(o: OefenOverzicht, punten: List<LijnPunt>, zin: String, doel: Double?) {
    val vlak = ProgressieDetail.waardeVlak(punten.map { it.waarde }, doel) ?: return
    val eerste = punten.first(); val laatste = punten.last(); val van = Opmaak.datumInZin(eerste.datum); val tot = Opmaak.datumInZin(laatste.datum)
    Column {
        Uitleg(zin)
        GroteLijn(
            vlak, t("{naam}: van {eerste} ({van}) naar {laatste} ({tot})", "naam" to o.naam, "eerste" to eerste.lees, "van" to van, "laatste" to laatste.lees, "tot" to tot), van, tot,
            punten.map { Lees(it.lees, ProgressieDetail.kort(it.datum)) }, doel = vlak.doel?.let { t("doel {doel}", "doel" to Opmaak.getal(it.first)) }.orEmpty(), waarden = eerste.kort to laatste.kort, achter = Vlak.kaart,
        )
    }
}

/** Je beste sets, ooit en de laatste 30 dagen. */
@Composable
private fun BesteSets(o: OefenOverzicht) {
    // Een geschat maximum is een schatting: één cijfer na de komma volstaat.
    fun waarde(soort: String, w: Top?) = if (w == null) t("nog niets") else if (soort == "e1rm") "${Opmaak.getal(w.waarde)} kg" else Progressie.recordTekst(soort, w)
    fun wanneer(w: Top?) = w?.let { Opmaak.datumInZin(it.datum) }.orEmpty()
    Column(Modifier.padding(top = 12.dp)) {
        val delen = listOf(0.38f, 0.31f, 0.31f); val soorten = o.soorten.filter { it in o.ooit }
        TabelRij(listOf("", t("Ooit"), t("30 dagen")), delen, "", kop = true)
        soorten.forEachIndexed { i, soort ->
            val ooit = o.ooit[soort]; val recent = o.recent[soort]
            TabelRij(listOf(Progressie.soortLabel(soort), samen(waarde(soort, ooit)), samen(waarde(soort, recent))), delen, listOf("${Progressie.soortLabel(soort)}. ${t("Ooit")}: ${waarde(soort, ooit)}, ${wanneer(ooit)}", "${t("30 dagen")}: ${waarde(soort, recent)}${if (recent == null) "" else ", ${wanneer(recent)}"}").joinToString(". "), laatste = i == soorten.lastIndex, vet = true, zachteNaam = true, klein = listOf("", wanneer(ooit), wanneer(recent)))
        }
    }
}

/** Wat je beter deed dan ooit, met wat het daarvoor was. */
@Composable
fun RecordsPagina(model: ProgressieModel, weg: Weg) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    ProgPagina(t("Records"), weg, listOf(model.trainingen)) {
        val trainingen = model.trainingen.waarde ?: return@ProgPagina
        val records = remember(trainingen, model.vandaag) { ProgressieDetail.records(trainingen.per, model.vandaag) }
        if (records.isEmpty()) LeegScherm(t("Doe je het beter dan ooit, dan staat het hier 90 dagen lang."), t("Naar je training")) { weg.naar(Tab.TRAINING) }
        else VlakKaart(Modifier.padding(top = 14.dp), 0.dp, 0.dp) {
            records.forEachIndexed { i, r ->
                Row(Modifier.fillMaxWidth().rijLijn(i == records.lastIndex).clickable(role = Role.Button) { open = r.rij.sleutel }.heightIn(min = 56.dp).padding(vertical = 8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Tekst(r.rij.naam, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
                        Zin(ProgressieDetail.recordZin(r), 15.sp, regel = 21.sp)
                        Tekst(ProgressieDetail.dag(r.rij.datum), 14.sp, kleur = Vlak.dim, regel = 19.5.sp)
                    }
                    VlakPijl()
                }
            }
        }
    }
    if (weg.bovenaan) open?.let { OefeningBlad(model, it) { open = null } }
}

/** Al je trainingen, per maand. */
@Composable
fun VorigeTrainingen(model: ProgressieModel, weg: Weg) = ProgPagina(t("Vorige trainingen"), weg, listOf(model.trainingen)) {
    val trainingen = model.trainingen.waarde ?: return@ProgPagina
    var getoond by rememberSaveable { mutableStateOf(PER_KEER) }
    val alle = remember(trainingen) { ProgressieDetail.perMaand(trainingen.rijen).values.flatten() }
    if (alle.isEmpty()) GeenTraining(weg)
    alle.take(getoond).groupBy { it.datum.take(7) }.forEach { (maand, lijst) ->
        Kopje(maandNaam(maand, model.vandaag))
        VlakKaart(Modifier.padding(top = 8.dp), 0.dp, 0.dp) { lijst.forEachIndexed { i, r -> ProgRij(r.naam.ifEmpty { t("Training") }, ProgressieDetail.regel(r), laatste = i == lijst.lastIndex) { weg.ga("kracht/training/${r.id}") } } }
    }
    if (alle.size > getoond) VlakRandKnop(t("Toon meer"), Modifier.padding(top = 12.dp)) { getoond += PER_KEER }
}

/** "December", en in een ander jaar "December 2025". */
private fun maandNaam(maand: String, vandaag: String) = Opmaak.maand(YearMonth.parse(maand)).let { if (maand.take(4) == vandaag.take(4)) it.substringBeforeLast(' ') else it }

/** Eén training met al haar sets. Een kolom die nergens ingevuld is (kilo's bij lichaamsgewicht), staat er niet. */
@Composable
fun EenTraining(model: ProgressieModel, weg: Weg, id: String) {
    val rij = model.trainingen.waarde?.rijen?.firstOrNull { it["id"].id == id }
    ProgPagina(ProgressieDetail.trainingNaam(rij).ifEmpty { t("Training") }, weg, listOf(model.trainingen)) {
        if (rij == null) { LeegScherm(t("Deze training staat niet meer in je lijst."), t("Vorige trainingen"), weg.terug); return@ProgPagina }
        val oefeningen = remember(rij) { ProgressieDetail.inhoud(rij) }
        Uitleg(ProgressieDetail.regel(ProgressieDetail.trainingRij(rij)), 6.dp)
        if (oefeningen.isEmpty()) Stil(t("Van deze training staan er geen sets."))
        oefeningen.forEach { Oefening(it) }
    }
}

@Composable
private fun Oefening(o: OefenBlok) = VlakKaart(Modifier.padding(top = 14.dp), onder = 6.dp) {
    Tekst(o.naam.ifEmpty { t("Oefening") }, 17.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 23.sp)
    if (o.van.isNotEmpty()) Tekst(t("In plaats van {oefening}", "oefening" to o.van), 14.sp, Modifier.padding(top = 2.dp), Vlak.dim, regel = 20.sp)
    if (o.extra) Tekst(t("Zelf toegevoegd"), 14.sp, Modifier.padding(top = 2.dp), Vlak.dim, regel = 20.sp)
    val metKg = o.sets.any { (it.kg ?: 0.0) > 0 }; val metZwaar = o.sets.any { it.zwaar != null }
    fun n(waarde: Double?, decimalen: Int = 2) = waarde?.let { Opmaak.getal(it, decimalen) }.orEmpty()
    fun zwaar(s: SetRij) = s.zwaar?.let { t("Hoe zwaar: {n}", "n" to n(it, 1)) }.orEmpty()
    Column(Modifier.padding(top = 4.dp)) {
        if (o.cardio) o.sets.forEachIndexed { i, s ->
            val duur = listOfNotNull(t("{n} min", "n" to n(s.minuten ?: 0.0, 1)), s.km?.takeIf { it > 0 }?.let { "${n(it)} km" }).joinToString(", ")
            TabelRij(listOfNotNull("${s.nummer}", duur, if (metZwaar) zwaar(s) else null), listOf(0.14f, 0.43f, 0.43f), listOf(t("Set {n}", "n" to s.nummer), duur, zwaar(s)).filter { it.isNotEmpty() }.joinToString(", "), laatste = i == o.sets.lastIndex, hoog = 9.dp)
        } else {
            // Bij grote letters passen er geen vier kolommen: dan staat elke set in een zin.
            val zinnen = krap()
            val delen = listOfNotNull(0.11f, if (metKg || metZwaar) 0.37f else 0.89f, if (metKg) (if (metZwaar) 0.24f else 0.52f) else null, if (metZwaar) (if (metKg) 0.28f else 0.52f) else null)
            if (!zinnen) TabelRij(listOfNotNull(t("Set"), t("Herhalingen"), if (metKg) t("Kg") else null, if (metZwaar) t("Hoe zwaar") else null), delen, "", kop = true)
            o.sets.forEachIndexed { i, s ->
                val zin = listOf(s.reps?.let { Progressie.herhalingen(it.toInt()) }.orEmpty(), if (metKg && s.kg != null) "${n(s.kg)} kg" else "", zwaar(s)).filter { it.isNotEmpty() }.joinToString(", ")
                TabelRij(if (zinnen) listOf("${s.nummer}", samen(zin)) else listOfNotNull("${s.nummer}", n(s.reps), if (metKg) n(s.kg) else null, if (metZwaar) n(s.zwaar) else null), if (zinnen) listOf(0.14f, 0.86f) else delen, "${t("Set {n}", "n" to s.nummer)}, $zin", laatste = i == o.sets.lastIndex, hoog = 9.dp)
            }
        }
    }
    // Wat de klant of de coach zelf schreef, blijft zoals het is.
    o.notities.forEach { Tekst(it, 15.sp, Modifier.padding(top = 6.dp, bottom = 10.dp), regel = 22.sp) }
}
