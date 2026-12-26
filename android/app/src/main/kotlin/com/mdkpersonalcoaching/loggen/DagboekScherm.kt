// De twee pagina's van het dagboek: de kaart van een dag (app/daglog.html) en de eerdere dagen (app/dagboek.html). Eén tik
// op hoe je je voelt en je bent klaar; al de rest mag. De regels staan in DagboekKaart.kt, de stand in DagboekModel.kt, de
// bladen in DagboekBlad.kt. De weekreflectie bestaat sinds versie 1.1 niet meer.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

const val DAGBOEK_OVERZICHT = "overzicht"

/**
 * `pad`: leeg is de kaart van vandaag, een datum de kaart van die dag, "overzicht" zijn de eerdere dagen, en
 * "overzicht/<datum>" is een dag die je vandaar opende: terug gaat dan weer naar de lijst (Navigatie.kt).
 * `naarChat`: bij Slaap de weg naar het MDK'tje voor een schermafbeelding van een slaapapp; zonder komt de regel er niet.
 */
@Composable
fun DagboekTab(kern: Kern, pad: String, ga: (String) -> Unit, naarChat: (() -> Unit)? = null, naarVandaag: () -> Unit) {
    val wie = kern.sessie.tokens?.userId.orEmpty()
    if (pad == DAGBOEK_OVERZICHT) {
        val model = viewModel(key = "dagen-$wie") { OverzichtModel(kern) }
        LaunchedEffect(model) { model.laad() }
        EerdereDagen(model, { ga("") }) { ga("$DAGBOEK_OVERZICHT/$it") }
        return
    }
    val uitLijst = pad.startsWith(DAGBOEK_OVERZICHT)
    val dag = pad.substringAfterLast('/').ifEmpty { Opmaak.vandaag() }
    val model = viewModel(key = "dagboek-$wie") { DagboekModel(kern) }
    DisposableEffect(model) { model.inBeeld = true; onDispose { model.inBeeld = false } }
    LaunchedEffect(model) { model.begin(dag) }
    LaunchedEffect(model, dag) { model.kies(dag) }
    LifecycleResumeEffect(model) { model.hervat(); onPauseOrDispose { } }
    KaartScherm(kern, model, { d -> model.kies(d); ga(if (uitLijst) "$DAGBOEK_OVERZICHT/$d" else if (d == Opmaak.vandaag()) "" else d) }, { ga(DAGBOEK_OVERZICHT) }, naarChat, naarVandaag)
}

/** Welk blad er open is: niets, de vraag van een rij, "toevoegen" of "datum". */
private const val TOEVOEGEN = "toevoegen"; private const val KIES_DATUM = "datum"

@Composable
private fun KaartScherm(kern: Kern, model: DagboekModel, naarDag: (String) -> Unit, eerder: () -> Unit, naarChat: (() -> Unit)?, klaar: () -> Unit) = VlakPagina(t("Dagboek")) {
    val kaart = model.kaart
    var blad by rememberSaveable { mutableStateOf("") }
    DagRegel(kaart, { blad = KIES_DATUM }, eerder)
    Week(kaart, naarDag)
    KopieRegel(model.standVan)
    val online by kern.online.collectAsStateWithLifecycle()
    model.fout?.let { VlakMelding(it, if (online) t("Opnieuw proberen") else null, Modifier.padding(bottom = 12.dp)) { model.laad() } }
    model.concept?.let { (dag, _) -> ConceptVraag(t("Op {dag} vulde je iets in dat nooit verstuurd is. Wil je het bewaren?", "dag" to Datum.voluit(dag, kaart.vandaag).lowercase())) { bewaren -> model.kiesConcept(bewaren); if (bewaren) naarDag(dag) } }
    VlakKaart(boven = 12.dp) {
        VlakKop(if (kaart.datum == kaart.vandaag) t("Hoe voel je je vandaag?") else t("Hoe voelde je je die dag?"))
        Standen(kaart.gevoel) { model.bewaar(mapOf("energie" to "$it")) }
        StandRegel(model)
    }
    // Zolang de dag nog niet gelezen is, staan de woorden er al, zonder antwoord. Lukt het lezen niet, dan kan invullen toch.
    val gelezen = model.geladen || model.fout != null
    val vragen = DagVragen.VAST + kaart.extra + DagVragen.COACH
    VlakKaart(Modifier.padding(top = 9.dp).semantics { contentDescription = t("De rest mag, maar moet niet") }, 1.dp, 1.dp) {
        vragen.forEachIndexed { plek, vraag ->
            val rij = kaart.rij(vraag, model.gewichtVerborgen)
            if (gelezen) VlakRij(rij.naam, rij.onder, rij.waarde, rij.vulIn, rij.eigenTekst, plek == vragen.lastIndex) { blad = vraag.id } else VlakRij(rij.naam, laatste = plek == vragen.lastIndex) { }
        }
    }
    Row(Modifier.fillMaxWidth().padding(top = 7.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) { VlakLink(t("+ Iets toevoegen")) { blad = TOEVOEGEN } }
        VlakKnop(t("Klaar"), half = true, tik = klaar)
    }
    if (model.lid) AdviesRij(kern, "dagboek", Modifier.padding(top = 12.dp))

    when (blad) {
        "" -> { }
        KIES_DATUM -> DatumBlad(t("Kies een andere dag"), kaart.datum, kaart.vandaag, { blad = "" }, naarDag)
        TOEVOEGEN -> BijhoudBlad(model) { blad = "" }
        else -> DagVragen.van(blad)?.let { vraag -> key(blad, kaart.datum) { DagVraagBlad(vraag, kaart, kaart.vorigGewicht.takeIf { !model.gewichtVerborgen }, model::bewaar, naarChat?.let { ga -> { blad = ""; ga() } }) { blad = "" } } }
    }
}

/** De datum (een tik kiest een andere dag) en de weg naar de eerdere dagen. Op een smal scherm valt de weekdag weg; past het dan nog niet, dan staan ze onder elkaar. */
@Composable
private fun DagRegel(kaart: DagKaart, kies: () -> Unit, eerder: () -> Unit) = BoxWithConstraints(Modifier.fillMaxWidth().heightIn(min = 44.dp)) {
    val lang = Datum.voluit(kaart.datum, kaart.vandaag); val kort = Datum.inZin(kaart.datum, kaart.vandaag)
    val rest = maxWidth - breedte(t("Eerdere dagen"), 16.sp, FontWeight.SemiBold) - 58.dp
    val past = breedte(lang, 16.sp) <= rest; val naast = past || breedte(kort, 16.sp) <= rest
    val datum = @Composable { VlakDag(if (past || !naast) lang else kort, lang, kies) }
    val link = @Composable { VlakLink(t("Eerdere dagen"), kleur = Vlak.zacht, pijl = true, tik = eerder) }
    if (naast) Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) { datum(); link() } else Column { datum(); link() }
}

/** Hoe breed een tekst op één regel is, met de letterinstelling van het toestel. */
@Composable
fun breedte(tekst: String, maat: TextUnit, gewicht: FontWeight = FontWeight.Normal): Dp {
    val meter = rememberTextMeasurer()
    return with(LocalDensity.current) { meter.measure(tekst, TextStyle(fontSize = maat, fontWeight = gewicht, fontFamily = Letter.tekst), softWrap = false, maxLines = 1).size.width.toDp() }
}

/** De laatste zeven dagen: vol = ingevuld, gele rand = vandaag, witte ring = de dag die je bekijkt. */
@Composable
private fun Week(kaart: DagKaart, naarDag: (String) -> Unit) = Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 14.dp).semantics { contentDescription = t("De laatste zeven dagen") }, Arrangement.SpaceBetween) {
    kaart.week.forEach { (dag, vol) ->
        val nu = dag == kaart.vandaag; val gekozen = dag == kaart.datum
        val naam = Datum.voluit(dag, kaart.vandaag)
        val vlak by animateColorAsState(if (vol) Kleur.accent else Color.Transparent, label = "dag")
        Column(
            Modifier.weight(1f).selectable(gekozen, role = Role.Button) { naarDag(dag) }.semantics(mergeDescendants = true) { contentDescription = if (vol) t("{dag}, ingevuld", "dag" to naam) else t("{dag}, nog niet ingevuld", "dag" to naam) }.padding(bottom = 5.dp),
            Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally,
        ) {
            Tekst(Datum.weekdag(dag), 13.sp, Modifier.clearAndSetSemantics { }, Vlak.dim, midden = true)
            Box(
                Modifier.size(38.dp).drawBehind { if (gekozen && !nu) drawCircle(Vlak.zacht, size.minDimension / 2 + 4.dp.toPx(), style = Stroke(2.dp.toPx())) }
                    .clip(CircleShape).background(vlak).border(1.5.dp, if (vol || nu) Kleur.accent else Vlak.knopRand, CircleShape),
                Alignment.Center,
            ) { Tekst(dag.takeLast(2).trimStart('0'), 15.sp, Modifier.clearAndSetSemantics { }, if (vol) Color(0xFF141414) else Vlak.zacht, if (vol) FontWeight.SemiBold else FontWeight.Normal, regels = 1, kleinste = 13.sp) }
        }
    }
}

/**
 * De vijf standen naast elkaar. Passen de woorden niet (een smal toestel met grote letters), dan staan ze in minder
 * kolommen; de letters worden nooit kleiner.
 */
@Composable
private fun Standen(gekozen: Gevoel?, kies: (Int) -> Unit) = BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 12.dp)) {
    val standen = Gevoel.STANDEN
    val nodig = standen.map { breedte(it.naam, 13.sp, FontWeight.SemiBold) + 5.dp }
    val gat = if (maxWidth < 290.dp) 2.dp else 4.dp
    val kolommen = if (nodig.fold(gat * 4) { a, b -> a + b } <= maxWidth) 5 else listOf(3, 2).firstOrNull { nodig.max() <= (maxWidth - gat * (it - 1)) / it } ?: 1
    val breed = if (kolommen == 5) verdeel(maxWidth - gat * 4, nodig) else null
    val figuur = minOf(46.dp, (breed?.min() ?: 48.dp) - 2.dp)
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(gat + 2.dp)) {
        standen.withIndex().chunked(kolommen).forEach { rij ->
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(gat)) {
                rij.forEach { (plek, stand) -> StandVak(stand, stand === gekozen, gekozen != null, figuur, Modifier.weight(breed?.get(plek)?.value ?: 1f)) { kies(stand.waarde) } }
                repeat(kolommen - rij.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** Iedereen evenveel plaats; wie meer nodig heeft, krijgt net genoeg en de rest deelt wat overblijft. */
private fun verdeel(breedte: Dp, nodig: List<Dp>): List<Dp> {
    var vast = emptySet<Int>()
    while (true) {
        val rest = (breedte - vast.fold(0.dp) { som, i -> som + nodig[i] }) / (nodig.size - vast.size).coerceAtLeast(1)
        val krap = nodig.indices.filter { it !in vast && nodig[it] > rest }
        if (krap.isEmpty()) return nodig.mapIndexed { i, n -> if (i in vast) n else rest }
        vast = vast + krap
    }
}

@Composable
private fun StandVak(stand: Gevoel, aan: Boolean, erIsEen: Boolean, figuur: Dp, modifier: Modifier, tik: () -> Unit) {
    val helder by animateFloatAsState(if (aan || !erIsEen) 1f else 0.45f, label = "stand")
    Column(
        modifier.alpha(helder).clip(Vlak.rond).background(if (aan) Vlak.gekozen else Vlak.knop).border(if (aan) 2.dp else 1.dp, if (aan) Kleur.accent else Color(0xFF303030), Vlak.rond)
            .selectable(aan, role = Role.RadioButton, onClick = tik).heightIn(min = 92.dp).padding(top = 8.dp, bottom = 9.dp),
        Arrangement.spacedBy(6.dp, Alignment.Bottom), Alignment.CenterHorizontally,
    ) {
        Image(painterResource(stand.figuur), null, Modifier.size(figuur))
        Tekst(stand.naam, 13.sp, kleur = if (aan) Kleur.tekst else Color(0xFFD8D8D8), gewicht = if (aan) FontWeight.SemiBold else FontWeight.Normal, midden = true, regel = 16.sp, regels = 1)
    }
}

/** Wat er met je tik gebeurde: bewaard, bewaard op je toestel, of wat er scheelt. */
@Composable
private fun StandRegel(model: DagboekModel) {
    val gekozen = model.kaart.gevoel != null; val stand = model.stand
    val nu = if (stand is KaartStand.Fout || stand is KaartStand.Bewaard) stand else if (model.wachtNog) stand ?: KaartStand.Wacht(false) else if (stand != null || gekozen) KaartStand.Bewaard else null
    VlakStand(nu, if (gekozen) t("Bewaard. De rest mag, maar moet niet.") else t("Bewaard."), t("Eén tik en je bent klaar. De rest mag."))
}

@Composable
private fun ConceptVraag(tekst: String, kies: (Boolean) -> Unit) = Column(Modifier.padding(bottom = 12.dp).fillMaxWidth().kaartVlak().padding(16.dp, 14.dp), Arrangement.spacedBy(12.dp)) {
    Tekst(tekst, 16.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Vlak.zacht, regel = 23.sp)
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { VlakRandKnop(t("Bewaren"), Modifier.weight(1f)) { kies(true) }; VlakRandKnop(t("Weggooien"), Modifier.weight(1f)) { kies(false) } }
}

// --- de eerdere dagen

@Composable
private fun EerdereDagen(model: OverzichtModel, terug: () -> Unit, open: (String) -> Unit) = VlakPagina(t("Eerdere dagen"), t("Dagboek"), terug) {
    KopieRegel(model.standVan)
    Paar { m -> DatumVeld(t("Van"), model.van, m) { model.van = it }; DatumVeld(t("Tot en met"), model.tot, m) { model.tot = it } }
    VlakRandKnop(t("Toon periode"), Modifier.padding(top = 12.dp), !model.bezig) { model.toon() }
    Tekst(t("{van} tot en met {tot}, nieuwste dagen eerst.", "van" to Datum.inZin(model.toegepast.first), "tot" to Datum.inZin(model.toegepast.second)), 14.sp, Modifier.padding(top = 14.dp), Vlak.dim, regel = 19.sp)
    val fout = model.fout
    when {
        fout != null -> VlakMelding(fout, if (model.van <= model.tot) t("Opnieuw proberen") else null, Modifier.padding(top = 12.dp)) { model.laad() }
        model.bezig && model.dagen.isEmpty() -> Tekst(t("Je dagboek laden…"), 16.sp, Modifier.padding(top = 12.dp), Vlak.dim)
        model.dagen.isEmpty() -> VlakMelding(t("In deze periode vulde je niets in."), t("Open je Dagboek"), Modifier.padding(top = 12.dp), terug)
        else -> Column(Modifier.padding(top = 12.dp).alpha(if (model.bezig) 0.5f else 1f), Arrangement.spacedBy(9.dp)) { model.dagen.forEach { dag -> key(dag.datum) { EerdereDag(dag) { open(dag.datum) } } } }
    }
    if (model.pagina > 0 || model.heeftVolgende) Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        VlakRandKnop(t("Nieuwere dagen"), Modifier.weight(1f), !model.bezig && model.pagina > 0) { model.laad(model.pagina - 1) }
        VlakRandKnop(t("Oudere dagen"), Modifier.weight(1f), !model.bezig && model.heeftVolgende) { model.laad(model.pagina + 1) }
    }
}

/** Eén dag: wat ook op de kaart staat, wat je schreef, en al de rest achter een tik. */
@Composable
private fun EerdereDag(dag: DagboekDag, open: () -> Unit) {
    var alles by rememberSaveable { mutableStateOf(false) }
    val naam = Datum.voluit(dag.datum); val kort = dag.kort; val meer = dag.meer
    VlakKaart(boven = 8.dp, onder = 10.dp) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Tekst(naam, 18.sp, Modifier.weight(1f).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 23.sp)
            Box(Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = open).heightIn(min = 44.dp).widthIn(min = 44.dp).semantics(mergeDescendants = true) { contentDescription = t("{dag} aanpassen", "dag" to naam) }, Alignment.CenterEnd) {
                Tekst(t("Aanpassen"), 16.sp, Modifier.clearAndSetSemantics { }, Vlak.zacht, FontWeight.SemiBold)
            }
        }
        VeldRijen(kort)
        dag.notities?.let { Tekst(it, 16.sp, Modifier.padding(vertical = 7.dp), Vlak.zacht, regel = 23.sp) }
        if (kort.isEmpty() && dag.notities == null && meer.isEmpty()) Tekst(t("Hier vulde je niets in."), 16.sp, Modifier.padding(bottom = 6.dp), Vlak.dim, regel = 23.sp)
        if (meer.isNotEmpty()) {
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { alles = !alles }.heightIn(min = 48.dp).semantics(mergeDescendants = true) { contentDescription = t("Meer van {dag}", "dag" to naam); stateDescription = if (alles) t("open") else t("dicht") },
                Arrangement.spacedBy(9.dp), Alignment.CenterVertically,
            ) { VlakPijl(omlaag = alles); Tekst(t("Meer van deze dag"), 16.sp, Modifier.clearAndSetSemantics { }, Vlak.zacht, FontWeight.SemiBold) }
            if (alles) meer.forEach { (titel, velden) ->
                Tekst(titel, 16.sp, Modifier.padding(top = 8.dp, bottom = 2.dp).semantics { heading() }, gewicht = FontWeight.SemiBold)
                VeldRijen(velden)
            }
        }
    }
}

/** Woord links, antwoord rechts; een lang antwoord loopt door op de volgende regel. */
@Composable
private fun VeldRijen(velden: List<Pair<String, String>>) = velden.forEach { (label, waarde) ->
    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(12.dp)) {
        Tekst(label, 16.sp, Modifier.weight(0.42f), Vlak.dim, regel = 21.5.sp)
        Tekst(waarde, 16.sp, Modifier.weight(0.58f), gewicht = FontWeight.SemiBold, regel = 21.5.sp)
    }
}
