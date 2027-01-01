// Progressie (22/12/2026, werklijst nrs. 16 en 26, zelfde opbouw als app/progressie.html): een hoofdscherm met een kalender
// (ProgressieKalender.kt, schets van Max van 26/12/2026) en vier kaarten eronder. Een tik op een kaart opent de rest: Gewicht, Kracht, Training en Voeding.
// Onder de kaarten staan je lijn van begin tot nu, je spieren en je deelkaarten (ProgressieOnder.kt). Dit bestand is de
// wijzer (welk pad welke pagina is, en waar de weg terug heen gaat) met het hoofdscherm, Jouw doelen en Van je coach. Wat de
// kaarten zeggen, rekent de server uit.
package com.mdkpersonalcoaching.loggen

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement

/** Het pad van het aparte scherm van één dag: "dag/2026-12-26". */
const val KALENDERDAG = "dag"

/** De naam van een pagina: haar titel, en wat er staat bij de weg terug ernaartoe. */
fun progressieNaam(pad: String) = when (pad) {
    "" -> t("Progressie"); "gewicht" -> t("Gewicht"); "kracht" -> t("Kracht"); "kracht/oefeningen" -> t("Alle oefeningen"); "kracht/records" -> t("Records"); "spieren", "kracht/spieren" -> t("Spieren")
    "kracht/trainingen" -> t("Vorige trainingen"); "voeding" -> t("Voeding"); "doelen" -> t("Jouw doelen"); "dagboek" -> t("Dagboek"); "feedback" -> t("Van je coach"); else -> if (pad.startsWith("$KALENDERDAG/")) t("Kalender") else t("Training")
}

/**
 * De pagina waar de weg terug van `pad` naartoe gaat: "" is het hoofdscherm, en daar zelf is er geen. De knop bovenaan, de
 * terugknop van het toestel en de veeg volgen alle drie deze regel.
 */
fun progressieOuder(pad: String): String? {
    if (pad.isEmpty()) return null
    if (pad.startsWith("kracht/training/")) return "kracht/trainingen"
    if (pad.startsWith("$KALENDERDAG/")) return ""
    val delen = pad.split('/')
    // Een dag uit "Alle metingen" gaat terug naar de lijst. Een andere dag bij "Meting" is nog altijd diezelfde pagina.
    val weg = if (isMeting(pad) && Progressie.geldig(delen.last()) && delen[delen.size - 2] == METING) 2 else 1
    return delen.dropLast(weg).joinToString("/")
}

/**
 * `pad`: leeg is het hoofdscherm, "gewicht", "kracht/records" … een pagina erachter, en "feedback" wat je coach schreef.
 * "voeding", "training" en "dagboek" tonen een Kompas-lid ook zijn data per dag. `terug`: hoe de knop terug heet als de eerste
 * pagina vanaf een ander tabblad openging ("Training"); `ga("")` brengt je dan weer daar.
 *
 * Tijdens een veeg terug staat de vorige pagina er al onder: ze tekent wat er al is, maar vraagt niets en opent niets.
 */
@Composable
fun ProgressieTab(kern: Kern, pad: String, ga: (String) -> Unit, naar: (Tab) -> Unit, terug: String? = null) {
    val model = viewModel(key = "progressie-${kern.sessie.tokens?.userId}-${Taal.code}") { ProgressieModel(kern) }
    val plaatsen = rememberSaveableStateHolder(); val ouder = progressieOuder(pad); val bovenaan = !LocalOnder.current
    // Wie terugkomt, staat weer waar hij stond. Wie dieper gaat, begint bovenaan.
    val open = { p: String -> if (generateSequence(ouder, ::progressieOuder).none { it == p }) plaatsen.removeState(p); ga(p) }
    val naam = { p: String -> if (p.isEmpty()) t(terug ?: Tab.PROGRESSIE.label) else progressieNaam(p) }
    LifecycleResumeEffect(model, bovenaan) { if (bovenaan) model.open(); onPauseOrDispose { } }
    plaatsen.SaveableStateProvider(pad) {
        if (isMeting(pad)) MetingPaginas(kern, pad, open, naam)
        else {
            val stap = { ouder?.let(open); Unit }
            BackHandler(ouder != null && bovenaan, stap)
            val weg = Weg(pad, ouder?.let(naam), bovenaan, stap, open, naar)
            when (pad) {
                "gewicht" -> GewichtPagina(model, weg)
                "kracht" -> KrachtPagina(model, weg)
                "kracht/oefeningen" -> OefeningenPagina(model, weg)
                "kracht/records" -> RecordsPagina(model, weg)
                "spieren", "kracht/spieren" -> SpierenPagina(model, weg)
                "kracht/trainingen" -> VorigeTrainingen(model, weg)
                "training" -> TrainingPagina(kern, model, weg)
                "voeding" -> VoedingPagina(kern, model, weg)
                "doelen" -> DoelenPagina(model, weg)
                "dagboek" -> DagboekPagina(kern, model, weg)
                "feedback" -> CoachPagina(model, weg)
                else -> if (pad.startsWith("kracht/training/")) EenTraining(model, weg, pad.substringAfterLast('/')) else if (pad.startsWith("$KALENDERDAG/")) DagPagina(model, weg, pad.substringAfterLast('/').takeIf(Progressie::geldig) ?: model.vandaag) else Hoofdscherm(model, weg)
            }
        }
    }
}

// Het hoofdscherm

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Hoofdscherm(model: ProgressieModel, weg: Weg) {
    var delen by rememberSaveable { mutableStateOf<DeelSoort?>(null) }
    val stand = model.overzicht.waarde; val context = LocalContext.current
    // De kaarten staan er eerst. Pas dan komt wat eronder hoort, en daarna de rest.
    LaunchedEffect(stand?.nieuw, weg.bovenaan) { if (stand != null && weg.bovenaan) { if (!stand.nieuw) model.vraagOnder(context); model.warmOp() } }
    ProgPagina(t("Progressie"), weg, listOf(model.overzicht), rechts = if (stand == null || stand.nieuw) null else ({ DeelKnop { delen = DeelSoort.MAAND } })) {
        if (stand == null) return@ProgPagina
        val doelen = model.lid || model.doelRij.waarde?.let(ProgressieDetail::heeftDoelen) == true
        if (stand.nieuw) { NieuweKlant(weg); if (model.lid) KleineRijen(4.dp) { KleineRij(t("Jouw doelen")) { weg.ga("doelen") } }; return@ProgPagina }
        if (stand.coachRegel.isNotEmpty()) CoachKaart(stand) { weg.ga("feedback") }
        KalenderBlok(model, weg)
        Column(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp)) {
            // Een kaart zonder gegevens komt niet: een leeg vak zegt niets.
            if (!model.verborgen) stand.gewicht?.let { Kaart(t("Gewicht"), it) { weg.ga("gewicht") } }
            stand.kracht?.let { Kaart(t("Kracht"), it) { weg.ga("kracht") } }
            stand.training?.let { Kaart(t("Training"), it) { weg.ga("training") } }
            stand.voeding?.let { Kaart(t("Voeding"), it) { weg.ga("voeding") } }
        }
        VanBegin(model, weg)
        SpierDeel(model, weg)
        DeelKaarten(model) { delen = it }
        // Wat maar enkelen nodig hebben, staat klein onderaan en blijft zo één tik ver.
        KleineRijen(14.dp) {
            if (stand.gewicht == null && !model.verborgen) KleineRij(t("Vul je gewicht in")) { weg.ga(METING) }
            if (doelen) KleineRij(t("Jouw doelen")) { weg.ga("doelen") }
            if (model.lid) KleineRij(t("Mijn dagboek-data")) { weg.ga("dagboek") }
            // Wie de kaart Gewicht verbergt, moet nog altijd iets kunnen invullen, bijvoorbeeld zijn taille.
            if (model.verborgen) { KleineRij(t("Metingen")) { weg.ga(METING) }; KleineRij(t("Kaart Gewicht terugzetten"), pijl = false) { model.verberg(false) } }
        }
    }
    if (weg.bovenaan) delen?.let { DeelBlad(model, weg, it) { delen = null } }
}

@Composable
private fun CoachKaart(stand: ProgOverzicht, tik: () -> Unit) = Row(
    Modifier.fillMaxWidth().padding(top = 8.dp).kaartVlak().clickable(role = Role.Button, onClick = tik).padding(16.dp, 11.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Zin(t("Van je coach") + stand.coachDatum?.let { ", ${Opmaak.datumInZin(it)}" }.orEmpty(), 14.sp, kleur = Vlak.dim, regel = 19.5.sp)
        // Het begin van wat je coach schreef; een tik toont alles. Met grote letters past er minder op een regel.
        Tekst(stand.coachRegel, 16.sp, Modifier.padding(top = 1.dp), regel = 22.5.sp, regels = if (krap()) 5 else 2)
    }
    VlakPijl()
}

/** Eén kaart: een getal, een korte zin en een kleine lijn, altijd over 90 dagen. */
@Composable
private fun Kaart(naam: String, kaart: ProgKaart, tik: () -> Unit) = Row(
    Modifier.fillMaxWidth().kaartVlak().clickable(role = Role.Button, onClick = tik).heightIn(min = 92.dp).padding(start = 16.dp, end = if (smal()) 10.dp else 14.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Tekst(naam, 14.sp, kleur = Vlak.dim, regel = 19.sp)
        if (kaart.inname.isNotEmpty()) { InnameLijst(kaart.inname); return@Column }
        Tekst(kaart.getal, 23.sp, gewicht = FontWeight.Bold, regel = 28.5.sp)
        if (kaart.zin.isNotEmpty()) Zin(kaart.zin, 13.5.sp, kleur = Vlak.dim, regel = 18.sp)
    }
    // Bij heel grote letters gaat de zin voor op de tekening.
    if (!krap()) MiniGrafiek(kaart.staven, kaart.punten, kaart.doel, Modifier.padding(start = 8.dp))
    Box(Modifier.padding(start = 8.dp)) { VlakPijl() }
}

/** Bij Voeding staat wat je gemiddeld per dag eet naast je doel, per stof: "1.300 / 2.000". */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun InnameLijst(inname: List<Inname>) = Column(Modifier.widthIn(max = 250.dp), Arrangement.spacedBy(3.dp)) {
    fun stof(id: String) = when (id) { "kcal" -> t("Kcal"); "eiwit" -> t("Eiwitten"); "kh" -> t("Koolhydraten"); "vet" -> t("Vet"); "vezels" -> t("Vezels"); else -> null }
    Tekst(t("Gem. inname per dag"), 14.sp, Modifier.padding(bottom = 3.dp), Vlak.dim, regel = 19.sp)
    inname.forEach { rij ->
        FlowRow(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, Arrangement.SpaceBetween) {
            Tekst(stof(rij.stof) ?: return@FlowRow, 15.sp, Modifier.padding(end = 10.dp), regel = 20.sp)
            Tekst(buildAnnotatedString {
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(ProgressieDetail.heel(rij.gemiddeld)) }
                rij.doel?.let { withStyle(SpanStyle(Vlak.dim)) { append(" / ${ProgressieDetail.heel(it)}") } }
            }, 15.sp, regel = 20.sp, regels = 1)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun KleineRijen(boven: Dp, inhoud: @Composable () -> Unit) = FlowRow(Modifier.fillMaxWidth().padding(top = boven).semantics { contentDescription = t("Meer van jou") }, Arrangement.spacedBy(20.dp)) { inhoud() }

@Composable
private fun KleineRij(tekst: String, pijl: Boolean = true, tik: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = tik).heightIn(min = 44.dp).padding(horizontal = 2.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
) { Tekst(tekst, 15.sp, kleur = Vlak.link, regel = 20.sp); if (pijl) VlakPijl() }

@Composable
private fun NieuweKlant(weg: Weg) = Column(Modifier.fillMaxWidth().padding(top = 18.dp).kaartVlak().padding(start = 22.dp, end = 22.dp, top = 26.dp, bottom = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    Image(painterResource(R.drawable.mdktje_ster), null, Modifier.size(120.dp))
    Zin(t("Hier zie je straks hoe je vooruitgaat"), 23.sp, Modifier.padding(top = 14.dp).semantics { heading() }, gewicht = FontWeight.Bold, midden = true, regel = 29.sp)
    Tekst(t("Na je eerste training staat hier je eerste cijfer. Na drie weken teken ik er een lijn van."), 16.sp, Modifier.padding(top = 8.dp, bottom = 18.dp), Vlak.dim, midden = true, regel = 23.sp)
    VlakKnop(t("Naar je training")) { weg.naar(Tab.TRAINING) }
    VlakLink(t("Of vul je gewicht in"), Modifier.padding(top = 6.dp)) { weg.ga(METING) }
}

@Composable
private fun DeelKnop(tik: () -> Unit) = Box(Modifier.offset(x = 8.dp).size(44.dp).clip(CircleShape).clickable(role = Role.Button, onClick = tik).semantics { contentDescription = t("Delen") }, Alignment.Center) {
    Canvas(Modifier.size(24.dp)) { scale(size.width / 24, size.height / 24, Offset.Zero) { deelTeken(Vlak.dim) } }
}

// Jouw doelen

@Composable
private fun DoelenPagina(model: ProgressieModel, weg: Weg) {
    var blad by rememberSaveable { mutableStateOf(false) }
    /** Sloot je het blad terwijl het bewaarde en lukte dat niet, dan staat het hier. */
    var mislukt by rememberSaveable { mutableStateOf("") }
    ProgPagina(t("Jouw doelen"), weg, listOf(model.doelen)) {
        val lijst = model.doelen.waarde.orEmpty()
        if (lijst.isNotEmpty()) VlakKaart(Modifier.padding(top = 14.dp), 2.dp, 2.dp) { lijst.forEachIndexed { i, d -> DoelRij(d, i == lijst.lastIndex) } }
        else if (model.lid) Stil(t("Je hebt nog geen doel. Zet er een en volg hier hoe ver je staat."))
        else LeegScherm(t("Je coach stelt je doelen in."), t("Naar je progressie"), weg.terug)
        if (model.lid) { VlakKnop(if (lijst.isEmpty()) t("Stel je doelen in") else t("Pas je doelen aan"), Modifier.padding(top = 14.dp)) { mislukt = ""; blad = true }; VlakFout(mislukt) }
        else if (lijst.isNotEmpty()) Uitleg(t("Je coach stelt je doelen in."))
    }
    if (blad && weg.bovenaan) DoelenBlad(model, { mislukt = it }) { blad = false }
}

/** Een doel met waar je nu staat. Waar meer beter is (een oefening, trainingen, stappen), staat er een balk bij. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DoelRij(d: Doel, laatste: Boolean) = Column(Modifier.fillMaxWidth().rijLijn(laatste).semantics(mergeDescendants = true) { }.padding(vertical = 14.dp)) {
    val naam = when (d.soort) {
        "gewicht" -> t("Gewicht"); "vet" -> t("Vetpercentage"); "spier" -> t("Spiermassa"); "oefening" -> d.naam.orEmpty(); "workouts" -> t("Trainingen {jaar}", "jaar" to (d.jaar ?: "")); "stappen" -> t("Stappen"); else -> d.soort
    }
    val nog = if (d.huidig == null) t("nog niets gelogd") else if (d.richting == "gehaald") t("gehaald") else t("nog {rest}", "rest" to Opmaak.waarde(d.rest, d.eenheid))
    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
        Tekst(naam, 16.sp, Modifier.alignByBaseline().padding(end = 12.dp), gewicht = FontWeight.SemiBold, regel = 21.5.sp)
        if (d.huidig != null) Tekst(if (d.soort == "workouts") t("dit jaar") else Opmaak.datumInZin(d.datum), 14.sp, Modifier.alignByBaseline(), Vlak.dim, regel = 19.5.sp)
    }
    FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
        if (d.huidig != null) Tekst(Opmaak.waarde(d.huidig, d.eenheid), 23.sp, Modifier.alignByBaseline(), gewicht = FontWeight.Bold, regel = 31.sp)
        Tekst("${t("doel {doel}", "doel" to Opmaak.waarde(d.doel, d.eenheid))}, $nog", 15.sp, Modifier.alignByBaseline(), Vlak.dim, regel = 21.sp)
    }
    d.deel?.let { deel -> Balk(deel, Modifier.padding(top = 6.dp, bottom = 2.dp).fillMaxWidth().clearAndSetSemantics { contentDescription = t("{procent} % van je doel", "procent" to Math.round(deel * 100)) }) }
}

@Composable
fun Balk(deel: Double, modifier: Modifier) = Box(modifier.height(6.dp).clip(CircleShape).background(GrafiekKleur.leeg)) {
    Box(Modifier.fillMaxWidth(deel.coerceIn(0.0, 1.0).toFloat()).height(6.dp).clip(CircleShape).background(Kleur.accent))
}

/** Het formulier van een Kompas-lid. Een leeg veld is geen doel. `mislukt` krijgt wat er misging als het blad intussen dicht is. */
@Composable
private fun DoelenBlad(model: ProgressieModel, mislukt: (String) -> Unit, sluit: () -> Unit) {
    /** Wat er stond toen het blad openging, en wat er nu staat. */
    var begin by remember { mutableStateOf<Map<String, String>?>(null) }
    var invoer by remember { mutableStateOf<Map<String, String>?>(null) }
    var fout by remember { mutableStateOf<Pair<String?, String>?>(null) }
    var bezig by remember { mutableStateOf(false) }
    var keer by remember { mutableStateOf(0) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(keer) { fout = null; model.trainingen.vraag(); try { begin = model.doelInvoer(); invoer = begin } catch (f: AppFout) { fout = null to f.tekst } }
    val nu = invoer
    InvulBlad(sluit, t("Jouw doelen"), nu != begin, bezig, laag = true) { kruis -> VlakInhoud(t("Jouw doelen"), if (nu == null) null else ({
        Column {
            // Een fout bij een veld staat bij dat veld; hier wat over het geheel gaat.
            if (fout?.first == null) VlakFout(fout?.second.orEmpty(), Modifier.padding(bottom = 12.dp))
            VlakKnop(if (bezig) t("Doelen bewaren…") else t("Doelen bewaren"), aan = !bezig) {
                bezig = true; fout = null
                model.viewModelScope.launch {
                    try { model.bewaarDoelen(nu); if (scope.isActive) sluit() } catch (f: DoelenRegels.Fout) { fout = f.veld to f.message!! }
                    catch (f: AppFout) { if (scope.isActive) fout = null to f.tekst else mislukt(f.tekst) } finally { bezig = false }
                }
            }
        }
    }), kruis) {
        if (nu == null) { fout?.let { VlakMelding(it.second, t("Opnieuw proberen")) { keer++ } } ?: Stil(t("Laden…"), 0.dp); return@VlakInhoud }
        Uitleg(t("Laat een veld leeg als je daar geen doel voor hebt."), 0.dp)
        @Composable fun veld(sleutel: String, label: String, soort: KeyboardType) = Column(Modifier.padding(top = 14.dp), Arrangement.spacedBy(6.dp)) {
            VeldLabel(label)
            VoedingVeld(nu[sleutel].orEmpty(), label, soort = soort) { tekst -> invoer = nu + (sleutel to if (soort == KeyboardType.Text) tekst.take(80) else tekst.replace('.', ',').filter { it.isDigit() || it == ',' && soort == KeyboardType.Decimal }); fout = null }
            if (fout?.first == sleutel) VlakFout(fout!!.second)
        }
        DoelenRegels.velden.forEach { v ->
            if (v.sleutel == "doel_oefening_kg") {
                veld("doel_oefening", t("Oefening"), KeyboardType.Text)
                OefeningKeuze(model.trainingen.waarde?.oefeningen.orEmpty().filter { it.gewogen }.map { it.naam }) { invoer = nu + ("doel_oefening" to it) }
            }
            veld(v.sleutel, DoelenRegels.label(v.sleutel), if (v.heel) KeyboardType.Number else KeyboardType.Decimal)
        }
    } }
}

/** De oefeningen met gewicht die de klant al deed: het doel geldt voor de oefening met die naam. */
@Composable
private fun ColumnScope.OefeningKeuze(namen: List<String>, kies: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    if (namen.isEmpty()) return
    VlakLink(if (open) t("Sluiten") else t("Kies uit je oefeningen")) { open = !open }
    if (open) namen.forEach { naam -> Box(Modifier.fillMaxWidth().rijLijn().clickable(role = Role.Button) { kies(naam); open = false }.heightIn(min = 48.dp).padding(vertical = 8.dp), Alignment.CenterStart) { Tekst(naam, 16.sp, regel = 21.5.sp) } }
}

// Van je coach

private fun bericht(rij: JsonElement) = rij["data"]["text"].tekst ?: rij["data"]["algemeen"].tekst ?: ""

/** Alles wat je coach schreef, nieuwste eerst. Zijn eigen tekst wordt nooit vertaald. */
@Composable
private fun CoachPagina(model: ProgressieModel, weg: Weg) = ProgPagina(t("Van je coach"), weg, listOf(model.coach)) {
    val berichten = model.coach.waarde.orEmpty()
    if (berichten.isEmpty()) LeegScherm(t("Nog geen bericht. Schrijft je coach iets, dan lees je het hier."), t("Naar je dagboek")) { weg.naar(Tab.DAGBOEK) }
    berichten.forEach { rij ->
        VlakKaart(Modifier.padding(top = 12.dp)) {
            Tekst(ProgressieDetail.dag(rij["log_date"].tekst.orEmpty()), 14.sp, Modifier.semantics { heading() }, Vlak.dim, regel = 19.5.sp)
            SelectionContainer { Tekst(bericht(rij), 16.sp, Modifier.padding(top = 4.dp), regel = 24.sp) }
            rij["data"]["actions"].tekst?.ifEmpty { null }?.let {
                Tekst(t("Jouw volgende stap"), 16.sp, Modifier.padding(top = 14.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
                SelectionContainer { Tekst(it, 16.sp, Modifier.padding(top = 2.dp), regel = 24.sp) }
            }
        }
    }
}

// Het dagboek heeft geen eigen kaart: het is geen grafiek maar een lijst per dag.
@Composable
private fun DagboekPagina(kern: Kern, model: ProgressieModel, weg: Weg) = ProgPagina(t("Dagboek"), weg, if (model.lid) listOf(model.maten) else emptyList()) {
    if (model.lid) DagboekData(kern, model, weg) else LeegScherm(t("Wat je per dag invult, staat in je dagboek."), t("Naar je dagboek")) { weg.naar(Tab.DAGBOEK) }
}
