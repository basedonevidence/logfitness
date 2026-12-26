// Het tabblad Voeding (schetsen van 22/12/2026, nrs. 2, 5, 10 en 11), zoals VoedingScherm.swift en app/voeding.html: de dag,
// de Kookboek-kaart, de ring met de macro's en de vier maaltijden, liefst op één scherm. Een plusje opent het blad om eten
// toe te voegen; een tik op iets wat er al staat, wijzigt het. De cijfers komen van de server (log/voeding-dag), zodat web,
// iPhone en Android hetzelfde tonen; wat nog op verbinding wacht, telt mee.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlin.math.abs
import kotlinx.coroutines.delay

/**
 * `pad` is leeg (de dag), "maaltijden" (Mijn maaltijden) of "kookboek". `naarCijfers`: de cijfers per dag van een
 * Kompas-lid (nr. 26). `doelen`: het blad om zijn doelen aan te passen staat open; dat kan ook van daaruit.
 */
@Composable
fun VoedingTab(kern: Kern, pad: String, ga: (String) -> Unit, naarCijfers: () -> Unit, doelen: Boolean, zetDoelen: (Boolean) -> Unit, naarVandaag: () -> Unit) {
    val wie = kern.sessie.tokens?.userId.orEmpty()
    val model = viewModel(key = "voeding-$wie") { VoedingModel(kern) }
    LifecycleResumeEffect(model) { model.volgDag(); model.volgLid(); onPauseOrDispose { } }
    Box(Modifier.fillMaxSize()) {
        when (pad) {
            "maaltijden" -> MaaltijdenScherm(model) { ga("") }
            "kookboek" -> KookboekScherm(kern) { ga(""); naarVandaag() }
            else -> VoedingPagina(kern, model, doelen, zetDoelen, naarCijfers) { ga("kookboek") }
        }
        // Net boven het menu. Staat het blad open, dan staat de balk daarin.
        if (!model.flow.open) VoedingTerugBalk(model.terug, Modifier.align(Alignment.BottomCenter))
    }
    VoedingFlowBlad(model.flow, model) { ga("maaltijden") }
    FotoPlek(model.foto, model.flow.open)
}

/** Zoveel plaats neemt de balk met "Zet terug" in. */
private val BALK = 62.dp

@Composable
private fun VoedingPagina(kern: Kern, model: VoedingModel, doelen: Boolean, zetDoelen: (Boolean) -> Unit, naarCijfers: () -> Unit, naarKookboek: () -> Unit) {
    val wachtend by model.wachtrij.collectAsStateWithLifecycle()
    // Een dag die niet laadde, toont geen nullen en ook niet de cijfers van een andere dag: enkel wat er scheelt.
    val mislukt = model.fout != null && !model.dagKlopt
    val dag = if (mislukt) null else model.weergave(wachtend)
    val rijen = if (mislukt) wachtendeVoeding(wachtend, model.datum, emptyList()) else dag?.rijen.orEmpty()
    var open by rememberSaveable { mutableStateOf(setOf<String>()) }
    var oplichten by remember { mutableStateOf<Maaltijd?>(null) }
    var fotoWeg by remember { mutableStateOf<VoedingRegel?>(null) }
    var fotoZien by remember { mutableStateOf<VoedingRegel?>(null) }
    LaunchedEffect(model.netToegevoegd) {
        val nieuw = model.netToegevoegd ?: return@LaunchedEffect
        model.netToegevoegd = null; oplichten = nieuw; delay(1200); if (oplichten == nieuw) oplichten = null
    }

    // Past de dag niet op het scherm, dan kan ze verder schuiven dan haar einde: zo dekt "Zet terug" de laatste rij nooit af.
    val schuif = rememberScrollState(); var langer by remember { mutableStateOf(false) }; val balk = with(LocalDensity.current) { BALK.roundToPx() }
    LaunchedEffect(schuif.maxValue) { val over = schuif.maxValue; if (over != Int.MAX_VALUE) langer = over > if (langer) balk else 0 }
    Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(schuif).padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = if (langer) 16.dp + BALK else 16.dp), Arrangement.spacedBy(7.dp)) {
            Dagkop(model)
            KopieRegel(model.standVan)
            model.melding?.let { MeldingRegel(it.tekst, soort = it.soort) }
            WachtrijMelding(kern, "nutrition_logs")
            KookboekKaart(naarKookboek)
            model.fout?.let { PaginaFout(it, model.laden) { model.taak { model.laad() } } }
            // Kennen we de dag niet, dan staan er geen totalen. De plus bij elke maaltijd blijft: toevoegen kan altijd.
            Column(Modifier.alpha(if (dag != null && dag.datum != model.datum) 0.45f else 1f), Arrangement.spacedBy(7.dp)) {
                if (!mislukt) Totalen(dag?.stand, if (model.lid) ({ zetDoelen(true) }) else null)
                Maaltijd.entries.forEach { m ->
                    MaaltijdKaart(
                        m, model.regels(rijen, m), dag != null, m.sleutel in open, oplichten == m, model, { open = if (m.sleutel in open) open - m.sleutel else open + m.sleutel },
                        { regel -> if (regel.foto != null && !regel.wacht) fotoWeg = regel else model.taak { model.verwijder(regel) } }, { fotoZien = it },
                    )
                }
            }
            if (model.lid) Row(
                Modifier.fillMaxWidth().kaart().clickable(role = Role.Button, onClick = naarCijfers).heightIn(min = 48.dp).padding(16.dp, 8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
            ) { Tekst(t("Mijn voeding-data"), 16.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, regel = 21.sp); Haak(false, Kleur.dim) }
        }
    }

    model.bewerking?.let { b ->
        val dicht = { model.bewerking = null }
        // Terwijl het bewaart, werkt enkel het kruisje.
        androidx.compose.runtime.key(b) { Blad({ if (!b.bezig) dicht() }, b.keuze.naam, laag = true, glijdt = !b.bezig) { VoedingBewerkBlad(model, b, dicht) { fotoWeg = it } } }
    }
    fotoWeg?.let { regel ->
        val dicht = { fotoWeg = null }
        val namen = VoedingReken.items(regel.rij).joinToString(", ") { model.maten.vanItem(it["name"].tekst.orEmpty()) }
        VraagBlad(dicht, t("Maaltijd en foto verwijderen?")) {
            VoedingUitleg(t("Je staat op het punt maaltijd “{namen}” en de bijbehorende foto te verwijderen.", "namen" to namen))
            VoedingUitleg(t("Deze dagregistratie en de bijbehorende foto worden verwijderd. Een kopie in Mijn maaltijden blijft bewaard."))
            Knop(t("Maaltijd en foto verwijderen"), rood = true) { dicht(); model.taak { model.verwijderMetFoto(regel) } }
            StilleKnop(t("Annuleren"), tik = dicht)
        }
    }
    if (doelen) VoedingDoelenBlad(model) { zetDoelen(false) }
    fotoZien?.let { regel -> MaaltijdfotoBlad(kern, regel, VoedingNamen.opsomming(VoedingReken.items(regel.rij))) { fotoZien = null } }
}

// --- de kop met de dag

@Composable
private fun Dagkop(model: VoedingModel) = Column(Modifier.fillMaxWidth()) {
    VoedingNaast(gat = 8.dp, onder = 0.dp) {
        Kop(t("Voeding").uppercase(Taal.locale), 44.sp, Modifier.semantics { heading(); contentDescription = t("Voeding") })
        Row(verticalAlignment = Alignment.CenterVertically) {
            DagKnop(true, t("Vorige dag"), true) { model.verzet(-1) }
            Tekst(VoedingTekst.dagLabel(model.datum), 16.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, midden = true, regel = 21.sp, regels = 1)
            DagKnop(false, t("Volgende dag"), model.kanVerder) { model.verzet(1) }
        }
    }
    if (!model.isVandaag) Box(Modifier.align(Alignment.End)) { PaginaLink(t("Naar vandaag")) { model.gaNaar(Opmaak.vandaag()) } }
}

@Composable
private fun DagKnop(links: Boolean, naam: String, aan: Boolean, tik: () -> Unit) = Box(
    Modifier.size(44.dp).alpha(if (aan) 1f else 0.45f).clip(CircleShape).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = naam }, Alignment.Center,
) { Haak(links, Kleur.tekst) }

@Composable
private fun Haak(links: Boolean, kleur: Color) = Canvas(Modifier.size(8.dp, 14.dp)) {
    val d = 2.dp.toPx(); val r = d / 2; val x = if (links) size.width - r else r; val punt = if (links) r else size.width - r
    drawLine(kleur, Offset(x, r), Offset(punt, size.height / 2), d, StrokeCap.Round); drawLine(kleur, Offset(punt, size.height / 2), Offset(x, size.height - r), d, StrokeCap.Round)
}

// --- de ring en de macro's

/** Een getal mag niet los op de volgende regel vallen van het woord ervoor: "Gegeten 851" en dan "van 2.300". */
private fun getalBijWoord(zin: String) = zin.replace(Regex(" (?=[0-9])"), "\u00A0")

/** `doelen`: enkel een Kompas-lid past zijn doelen zelf aan. */
@Composable
private fun Totalen(s: DagStand?, doelen: (() -> Unit)?) = Column(Modifier.fillMaxWidth().kaart().padding(16.dp, 12.dp).semantics { contentDescription = t("Dagtotalen") }, Arrangement.spacedBy(12.dp)) {
    VoedingNaast(gat = 20.dp, onder = 10.dp, tweedeRekt = true) {
        Ring(s?.kcal)
        Column {
            val k = s?.kcal
            when {
                k == null -> {}
                k.doel == null -> Tekst(t("Nog geen voedingsdoelen van je coach"), 16.sp, kleur = Kleur.dim, regel = 22.sp)
                // Boven het doel staan ze onder elkaar: het doel eerst, dan wat het geworden is.
                k.toon == "over" -> Column(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(4.dp)) { Waarde(t("Doel"), k.doel); Waarde(t("Gegeten"), k.gegeten) }
                else -> Tekst(getalBijWoord(t("Gegeten {gegeten} van {doel}", "gegeten" to VoedingTekst.heel(k.gegeten), "doel" to VoedingTekst.heel(k.doel))), 16.sp, regel = 23.sp)
            }
            if (doelen != null) PaginaLink(t("Doelen aanpassen"), tik = doelen)
        }
    }
    Balken(s)
}

@Composable
private fun Waarde(naam: String, n: Double) = Tekst(buildAnnotatedString { withStyle(SpanStyle(Kleur.dim)) { append("$naam ") }; append(VoedingTekst.heel(n)) }, 16.sp, regel = 22.sp)

/** Hoeveel er nog bij mag. Boven het doel staat de hele ring in het roze. */
@Composable
private fun Ring(k: KcalStand?) {
    val rest = k?.doel?.let { k.rest ?: (it - k.gegeten) }
    val groot = when { k == null -> null; rest != null -> VoedingTekst.heel(abs(rest)); else -> VoedingTekst.heel(k.gegeten) }
    val klein = when { k == null -> t("Laden…"); rest == null -> t("kcal gegeten"); rest >= 0 -> t("kcal over"); else -> t("kcal te veel") }
    val lees = when {
        k == null -> klein
        rest == null -> t("Kcal: {gegeten} gegeten, geen doel ingesteld", "gegeten" to VoedingTekst.heel(k.gegeten))
        else -> t(if (rest >= 0) "Kcal: {gegeten} van {doel} gegeten, {rest} over" else "Kcal: {gegeten} van {doel} gegeten, {rest} te veel", "gegeten" to VoedingTekst.heel(k.gegeten), "doel" to VoedingTekst.heel(k.doel), "rest" to VoedingTekst.heel(abs(rest)))
    }
    // Met grotere letters groeit de ring mee, tot hij te veel plaats zou nemen.
    val maat = (116 * LocalDensity.current.fontScale).coerceIn(116f, 200f).dp
    Box(Modifier.size(maat).clearAndSetSemantics { contentDescription = lees }, Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val d = 10.dp.toPx(); val r = Size(size.width - d, size.height - d); val o = Offset(d / 2, d / 2)
            drawArc(VoedingKleur.spoor, 0f, 360f, false, o, r, style = Stroke(d))
            val deel = if (k?.doel == null) 0.0 else k.deel.coerceIn(0.0, 1.0)
            if (deel > 0) drawArc(VoedingKleur.toon(k?.toon), -90f, (360 * deel).toFloat(), false, o, r, style = Stroke(d, cap = StrokeCap.Round))
        }
        Column(Modifier.padding(horizontal = 15.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            groot?.let { Tekst(it, 29.sp, gewicht = FontWeight.Bold, regel = 32.sp, regels = 1, kleinste = 18.sp) }
            Tekst(klein, 14.sp, kleur = Kleur.dim, midden = true, regel = 17.sp, regels = 2)
        }
    }
}

private class Balk(val naam: String, val tekst: String, val lees: String, val stand: MacroStand?)

/** De vier macro's, twee per rij. Past dat niet (een smal toestel, grote letters), dan staan ze onder elkaar. */
@Composable
private fun Balken(s: DagStand?) {
    val balken = listOf(t("Eiwit") to s?.eiwit, t("Koolhydraten") to s?.kh, t("Vet") to s?.vet, t("Vezels") to s?.vezels).map { (naam, m) ->
        if (m == null) return@map Balk(naam, "", naam, null)
        // In hele grammen, zoals de schets; een schermlezer hoort ook wat er na de komma staat.
        val g = VoedingTekst.heel(m.gegeten); val lees = VoedingTekst.komma(m.gegeten); val doel = m.doel?.let(VoedingTekst::heel)
        if (doel == null) Balk(naam, t("{n} g", "n" to g), t("{naam}: {gram} gram, geen doel ingesteld", "naam" to naam, "gram" to lees), m)
        else Balk(naam, t("{gegeten} van {doel} g", "gegeten" to g, "doel" to doel), t("{naam}: {gram} gram van {doel} gram", "naam" to naam, "gram" to lees, "doel" to doel), m)
    }
    val meter = rememberTextMeasurer(); val scherm = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val vrij = constraints.maxWidth; val gat = with(scherm) { 14.dp.toPx() }
        fun breed(b: Balk, maat: TextUnit): Float { val stijl = TextStyle(fontSize = maat, fontFamily = Letter.tekst, fontWeight = FontWeight.Medium); return meter.measure(b.naam, stijl).size.width + meter.measure(b.tekst, stijl).size.width + with(scherm) { 10.dp.toPx() } }
        val past = listOf(14.5.sp, 13.sp).firstNotNullOfOrNull { maat ->
            val links = maxOf(breed(balken[0], maat), breed(balken[2], maat)); val rechts = maxOf(breed(balken[1], maat), breed(balken[3], maat))
            // "Koolhydraten" heeft meer plaats nodig dan "Eiwit": de linkerkolom geeft af wat ze over heeft.
            if (links + rechts + gat > vrij) null else maat to maxOf(links, minOf((vrij - gat) / 2, vrij - gat - rechts))
        }
        if (past == null) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { balken.forEach { MacroBalk(it, 14.5.sp, Modifier.fillMaxWidth()) } }
        else Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val links = with(scherm) { past.second.toDp() }
            for (rij in balken.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { MacroBalk(rij[0], past.first, Modifier.width(links)); MacroBalk(rij[1], past.first, Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun MacroBalk(b: Balk, maat: TextUnit, modifier: Modifier) = Column(modifier.clearAndSetSemantics { contentDescription = b.lees }, Arrangement.spacedBy(6.dp)) {
    val groen = b.stand?.toon == "groen"
    // Met heel grote letters past het getal niet meer naast de naam: dan staat het eronder.
    VoedingNaast(gat = 9.dp, onder = 0.dp) {
        Tekst(b.naam, maat, regel = maat * 1.3f, regels = 1)
        Tekst(b.tekst, maat, kleur = if (groen) VoedingKleur.groen else Kleur.dim, gewicht = if (groen) FontWeight.Medium else FontWeight.Normal, regel = maat * 1.3f, regels = 1)
    }
    Canvas(Modifier.fillMaxWidth().height(7.dp)) {
        val r = CornerRadius(size.height / 2)
        drawRoundRect(VoedingKleur.spoor, cornerRadius = r)
        val deel = ((b.stand?.procent ?: 0.0) / 100).coerceIn(0.0, 1.0).toFloat()
        if (deel > 0) drawRoundRect(VoedingKleur.toon(b.stand?.toon), size = Size(maxOf(size.height, size.width * deel), size.height), cornerRadius = r)
    }
}

// --- de maaltijden

@Composable
private fun MaaltijdKaart(
    m: Maaltijd, regels: List<VoedingRegel>, bekend: Boolean, isOpen: Boolean, licht: Boolean, model: VoedingModel, wissel: () -> Unit, verwijder: (VoedingRegel) -> Unit, foto: (VoedingRegel) -> Unit,
) {
    val leeg = regels.isEmpty(); val zichtbaar = isOpen && !leeg
    val inBeeld = remember { BringIntoViewRequester() }; var netOpen by remember { mutableStateOf(false) }
    // Onderaan opent de lijst buiten beeld: dan schuift de pagina mee.
    LaunchedEffect(zichtbaar) { if (zichtbaar && netOpen) inBeeld.bringIntoView(); netOpen = false }
    Column(Modifier.fillMaxWidth().bringIntoViewRequester(inBeeld).kaart().background(Kleur.accent.copy(alpha = if (licht) 0.1f else 0f))) {
        Row(Modifier.padding(start = 16.dp, end = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Column(
                Modifier.weight(1f).then(
                    if (leeg) Modifier.semantics(mergeDescendants = true) { }
                    else Modifier.clickable(onClickLabel = if (zichtbaar) t("Producten verbergen") else t("Producten tonen"), role = Role.Button) { netOpen = !zichtbaar; wissel() }.semantics { stateDescription = if (zichtbaar) t("open") else t("dicht") }
                ).heightIn(min = 56.dp).padding(vertical = 5.dp),
                Arrangement.Center,
            ) {
                Tekst(buildAnnotatedString {
                    append(m.label)
                    if (!leeg && bekend) withStyle(SpanStyle(Kleur.dim, 15.sp, FontWeight.Normal)) { append("  ${VoedingTekst.kcal(regels.sumOf { it.macro.kcal })}") }
                }, 18.sp, gewicht = FontWeight.SemiBold, regel = 23.sp)
                if (leeg) { if (bekend) Tekst(t("Nog niets"), 15.sp, kleur = Kleur.dim, regel = 20.sp) }
                else if (!zichtbaar) Tekst(VoedingNamen.opsommingVan(regels.map { it.rij }.distinct().map { it["data"] ?: it }), 15.sp, kleur = Kleur.dim, regel = 20.sp, regels = 1)
            }
            VoedingPlus(t("Toevoegen aan {maaltijd}", "maaltijd" to m.inZin)) { model.flow.start(m) }
        }
        if (zichtbaar) Column(Modifier.padding(start = 16.dp, end = 10.dp, bottom = 6.dp)) { regels.forEach { r -> ItemRij(r, model, { verwijder(r) }) { foto(r) } } }
    }
}

/** Een tik op de naam wijzigt de hoeveelheid; het kruisje haalt het meteen weg, met "Zet terug". */
@Composable
private fun ItemRij(r: VoedingRegel, model: VoedingModel, verwijder: () -> Unit, foto: () -> Unit) = Column(Modifier.lijnBoven()) {
    val maten = model.maten; val naam = maten.vanItem(r.naam); val metFoto = r.foto != null && !r.wacht
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).clickable(onClickLabel = t("Hoeveelheid wijzigen"), role = Role.Button) { model.bewerk(r) }.heightIn(min = 52.dp).padding(vertical = 6.dp), Arrangement.Center) {
            Tekst(naam, 16.sp, gewicht = FontWeight.Medium, regel = 21.sp, regels = 2)
            Tekst(maten.onder(r.item, model.portie.inGram), 14.5.sp, kleur = Kleur.dim, regel = 19.sp)
            if (r.wacht) Tekst(t("Wacht op verbinding"), 14.sp, kleur = VoedingKleur.oranje, regel = 19.sp)
        }
        VoedingWegKnop(if (metFoto) t("Verwijder {naam} en foto", "naam" to naam) else t("Verwijder {naam}", "naam" to naam), tik = verwijder)
    }
    // Eén foto hoort bij de hele registratie: ze staat bij het eerste product.
    if (metFoto && r.index == 0) Box(
        Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = foto).heightIn(min = 44.dp).semantics { contentDescription = t("Bekijk foto van {naam}", "naam" to naam) }, Alignment.CenterStart,
    ) { Tekst(t("Foto bekijken"), 15.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 20.sp) }
}
