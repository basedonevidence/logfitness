// Metingen (nr. 21), zoals app/metingen.html: "Meting" van één dag met enkel je gewicht, de rest van de weegschaal en je
// taille elk op een blad, en "Alle metingen". De regels en de stand staan in MetingenModel.kt. Je komt hier vanaf Progressie,
// Gewicht; de weg terug zegt waar je naartoe gaat.
package com.mdkpersonalcoaching.loggen

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

/** "meting" is die van vandaag, "meting/<dag>" die van een andere dag, "metingen" de lijst en "metingen/<dag>" een dag uit de lijst. */
const val METING = "meting"; const val METINGEN = "metingen"

/** Hoort dit pad bij Metingen? Ervoor kan staan vanwaar je kwam: "gewicht/meting". */
fun isMeting(pad: String) = pad.split('/').any { it == METING || it == METINGEN }

/** Metingen, op het tabblad van waaruit je kwam. `naam`: hoe de pagina heet waar de weg terug naartoe gaat. */
@Composable
fun MetingPaginas(kern: Kern, pad: String, ga: (String) -> Unit, naam: (String) -> String) {
    val model = viewModel(key = "metingen-${kern.sessie.tokens?.userId}") { MetingenModel(kern) }
    val ouder = progressieOuder(pad).orEmpty(); val waarheen = if (ouder.endsWith(METINGEN)) t("Alle metingen") else naam(ouder); val terug = { ga(ouder) }
    // Ligt ze tijdens een veeg onder een andere pagina, dan laadt ze niets.
    val bovenaan = !LocalOnder.current
    BackHandler(bovenaan, terug)
    val delen = pad.split('/'); val dag = delen.last().takeIf(Progressie::geldig); val plek = if (dag == null) delen else delen.dropLast(1)
    if (dag == null && plek.last() == METINGEN) {
        LifecycleResumeEffect(model, bovenaan) { if (bovenaan) model.laadAlles(); onPauseOrDispose { } }
        AlleMetingen(model, waarheen, terug) { ga("$pad/$it") }
    } else {
        LifecycleResumeEffect(model, dag, bovenaan) { if (bovenaan) model.open(dag ?: Opmaak.vandaag()); onPauseOrDispose { } }
        MetingScherm(kern, model, waarheen, terug, { ga((plek + it).joinToString("/")) }) { ga((plek.dropLast(1) + METINGEN).joinToString("/")) }
    }
}

private const val WEEGSCHAAL = "weegschaal"; private const val TAILLE = "taille"; private const val DAG = "dag"

@Composable
private fun MetingScherm(kern: Kern, model: MetingenModel, vanwaar: String, terug: () -> Unit, naarDag: (String) -> Unit, alle: () -> Unit) = VlakPagina(t("Meting"), vanwaar, terug) {
    var blad by rememberSaveable { mutableStateOf("") }
    val toetsen = LocalFocusManager.current
    val online by kern.online.collectAsStateWithLifecycle()
    VlakDag(Datum.voluit(model.datum, model.vandaag)) { blad = DAG }
    KopieRegel(model.standVan)
    model.fout?.let { VlakMelding(it, if (online) t("Opnieuw proberen") else null, Modifier.padding(bottom = 12.dp)) { model.laad() } }
    VlakKaart(Modifier.padding(top = if (model.standVan == null) 4.dp else 12.dp), onder = 16.dp) {
        // Het toetsenbord gaat dicht: het antwoord staat onder de knop.
        val bewaar = { toetsen.clearFocus(); model.bewaar(listOf(MetingRegels.gewicht)) }
        VlakKop(t("Wat zegt de weegschaal?"))
        MetingVak(model, MetingRegels.gewicht, Modifier.padding(top = 12.dp).fillMaxWidth(), klaar = bewaar)
        VlakFout(model.fouten[MetingRegels.gewicht.sleutel].orEmpty())
        if (!model.gewichtVerborgen) model.vorige(MetingRegels.gewicht)?.let { Bij(t("Vorige keer, {datum}: {kg} kg", "datum" to Datum.inZin(it.datum, model.vandaag), "kg" to Opmaak.getal(it.waarde, 2))) }
        VlakKnop(if (model.bezig) t("Bezig…") else t("Bewaren"), Modifier.padding(top = 14.dp), !model.bezig, tik = bewaar)
        VlakStand(model.toon)
    }
    VlakKaart(Modifier.padding(top = 9.dp), 1.dp, 1.dp) {
        val nog = t("Nog niet bewaard"); val taille = MetingRegels.waarde(model.data, MetingRegels.taille)
        val tailleWacht = model.onbewaard(listOf(MetingRegels.taille))
        VlakRij(t("Meer van je weegschaal"), if (model.onbewaard(MetingRegels.weegschaal)) nog else MetingRegels.zin(model.data).ifEmpty { t("Vetpercentage, spiermassa, water") }) { toetsen.clearFocus(); blad = WEEGSCHAAL }
        VlakRij(
            t("Taille"), if (tailleWacht) nog else if (taille == null) t("Meten zonder weegschaal") else "",
            if (taille == null || tailleWacht) "" else MetingRegels.toon(taille, MetingRegels.taille), laatste = true,
        ) { toetsen.clearFocus(); blad = TAILLE }
    }
    if (model.meer) VlakLink(t("Alle metingen"), Modifier.padding(top = 6.dp), Vlak.zacht, pijl = true, tik = alle)

    when (blad) {
        DAG -> DatumBlad(t("Kies een andere dag"), model.datum, model.vandaag, { blad = "" }, naarDag)
        WEEGSCHAAL -> MetingBlad(model, t("Meer van je weegschaal"), MetingRegels.weegschaal) { blad = "" }
        TAILLE -> MetingBlad(model, t("Taille"), listOf(MetingRegels.taille)) { blad = "" }
    }
}

@Composable
private fun Bij(tekst: String) = Tekst(tekst, 14.sp, Modifier.padding(top = 9.dp), Vlak.dim, regel = 20.sp)

/** Een vak dat volgt wat de pagina weet. Wie erin tikt, heeft alles geselecteerd: overtypen is genoeg. */
@Composable
private fun MetingVak(model: MetingenModel, veld: MetingRegels.Veld, modifier: Modifier = Modifier, klein: Boolean = false, focus: FocusRequester? = null, volgende: Boolean = false, klaar: () -> Unit) {
    val tekst = model.nu(veld)
    var plek by remember { mutableStateOf(TextFieldValue()) }
    var actief by remember { mutableStateOf(false) }
    LaunchedEffect(actief) { if (actief) { withFrameNanos { }; model.nu(veld).let { plek = TextFieldValue(it, TextRange(0, it.length)) } } }
    GrootVak(
        if (plek.text == tekst) plek else TextFieldValue(tekst, TextRange(tekst.length)), listOf(veld.naam, veld.op).filter { it.isNotEmpty() }.joinToString(". ") { t(it) },
        if (veld.eenheid.isEmpty()) "" else t(veld.eenheid), t(veld.voorbeeld), modifier, fout = veld.sleutel in model.fouten, focus = focus, volgende = volgende, klein = klein, klaar = klaar, bijFocus = { actief = it },
    ) { plek = it; if (it.text != tekst) model.typ(veld, it.text) }
}

/**
 * De rest van de weegschaal, of je taille. In het Dagboek bewaart een blad vanzelf; hier hoort alles bij één meting en bewaart
 * de knop. Sluit je zonder te bewaren, dan blijft wat je typte staan: de rij op de pagina zegt dan "Nog niet bewaard".
 */
@Composable
private fun MetingBlad(model: MetingenModel, titel: String, velden: List<MetingRegels.Veld>, sluit: () -> Unit) {
    val vakken = remember { velden.map { FocusRequester() } }
    val bewaar = { model.bewaar(velden, sluit) }
    // Klopt er iets niet, dan staat het toetsenbord meteen op het eerste vak dat niet klopt.
    LaunchedEffect(model.fouten) { velden.indexOfFirst { it.sleutel in model.fouten }.takeIf { it >= 0 }?.let { withFrameNanos { }; vakken[it].requestFocus() } }
    VlakBlad(sluit, titel, {
        Column { VlakFout((model.toon as? KaartStand.Fout)?.tekst.orEmpty(), Modifier.padding(bottom = 12.dp)); VlakKnop(if (model.bezig) t("Bezig…") else t("Bewaren"), aan = !model.bezig, tik = bewaar) }
    }) {
        velden.singleOrNull()?.let { veld ->
            LaunchedEffect(Unit) { withFrameNanos { }; vakken[0].requestFocus() }
            MetingVak(model, veld, Modifier.fillMaxWidth(), focus = vakken[0], klaar = bewaar)
            VlakFout(model.fouten[veld.sleutel].orEmpty())
            model.vorige(veld)?.let { Bij(t("Vorige keer, {datum}: {waarde}", "datum" to Datum.inZin(it.datum, model.vandaag), "waarde" to MetingRegels.toon(it.waarde, veld))) }
        } ?: velden.forEachIndexed { plek, veld -> WeegRij(model, veld, vakken[plek], plek == velden.lastIndex, bewaar) }
    }
}

/** Een naam met rechts een klein vak. Bij grote letters op een smal toestel staan ze onder elkaar. */
@Composable
private fun WeegRij(model: MetingenModel, veld: MetingRegels.Veld, focus: FocusRequester, laatste: Boolean, bewaar: () -> Unit) = Column(
    Modifier.fillMaxWidth().then(if (laatste) Modifier else Modifier.drawBehind { drawLine(Vlak.lijn, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) }).heightIn(min = 60.dp).padding(vertical = 6.dp),
    Arrangement.Center,
) {
    // Een schermlezer hoort de naam bij het vak zelf.
    val woord = @Composable { m: Modifier ->
        Column(m.pointerInput(Unit) { detectTapGestures { focus.requestFocus() } }.clearAndSetSemantics { }) {
            Tekst(t(veld.naam), 16.sp, kleur = Vlak.zacht, regel = 21.5.sp)
            if (veld.op.isNotEmpty()) Tekst(t(veld.op), 14.sp, kleur = Vlak.dim, regel = 19.sp)
        }
    }
    val vak = @Composable { m: Modifier -> MetingVak(model, veld, m, true, focus, !laatste, bewaar) }
    if (krap()) { woord(Modifier.fillMaxWidth().padding(bottom = 6.dp)); vak(Modifier.fillMaxWidth()) }
    else Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { woord(Modifier.weight(1f)); vak(Modifier.width(136.dp * LocalDensity.current.fontScale.coerceIn(1f, 1.3f))) }
    VlakFout(model.fouten[veld.sleutel].orEmpty(), Modifier.padding(bottom = 6.dp))
}

/** Elke dag waarop je je woog of mat, nieuwste eerst, met het verschil tegenover de vorige keer. Een tik past de meting aan. */
@Composable
private fun AlleMetingen(model: MetingenModel, vanwaar: String, terug: () -> Unit, open: (String) -> Unit) = VlakPagina(t("Alle metingen"), vanwaar, terug) {
    var getoond by rememberSaveable { mutableIntStateOf(PER_KEER) }
    val lijst = model.lijst
    KopieRegel(model.standVan)
    when {
        lijst == null && model.fout != null -> VlakMelding(t("Je metingen laden niet. Kijk je verbinding na en probeer opnieuw."), t("Opnieuw proberen"), Modifier.padding(top = 8.dp)) { model.laadAlles() }
        lijst == null -> Box(Modifier.fillMaxWidth().heightIn(min = 160.dp), Alignment.Center) { Draaier() }
        lijst.isEmpty() -> VlakMelding(t("Je hebt nog geen metingen."), t("Meting toevoegen"), Modifier.padding(top = 8.dp)) { open(model.vandaag) }
        else -> {
            VlakKaart(Modifier.padding(top = 12.dp), 1.dp, 1.dp) {
                lijst.take(getoond).forEachIndexed { plek, rij ->
                    val onder = listOf(if (rij.wacht) t("Wacht op verbinding") else "", MetingRegels.verschilZin(rij.verschil), rij.rest, if (rij.uitDagboek) t("Uit je dagboek") else "")
                    VlakRij(
                        Datum.voluit(rij.datum, model.vandaag), onder.filter { it.isNotEmpty() }.joinToString("\n"), rij.kg?.let { "${Opmaak.getal(it, 2)} kg" }.orEmpty(),
                        laatste = plek == minOf(getoond, lijst.size) - 1, regels = 8, tik = if (rij.uitDagboek) null else ({ open(rij.datum) }),
                    )
                }
            }
            if (lijst.size > getoond) VlakRandKnop(t("Toon meer"), Modifier.padding(top = 12.dp)) { getoond += PER_KEER }
        }
    }
}

private const val PER_KEER = 30
