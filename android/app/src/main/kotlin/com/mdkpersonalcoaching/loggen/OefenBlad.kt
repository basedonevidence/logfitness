// Het blad van één oefening tijdens een training (schets van 22/12/2026, bijgestuurd door Max op 23/12): de naam met ernaast
// het vakje waarin de uitvoering speelt, de tip van de coach in het kort, vorige keer met "Zelfde invullen", de sets, en dan
// door naar de volgende oefening zonder langs de lijst. De knoppen blijven onderaan staan, de rest begint bovenaan en schuift
// erachter. Alles wat de klant typt, staat meteen op het toestel: het blad wegvegen verliest niets. De bladen die eruit
// openen, staan in TrainingBladen.kt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val rond12 = RoundedCornerShape(12.dp)

/** Wat er bij één oefening openstaat. De inhoud en de knoppen onderaan delen het. */
private class BladStand(notitie: Boolean) {
    var blad by mutableStateOf<String?>(null)
    var notitieOpen by mutableStateOf(notitie)
    val inNotitie = FocusRequester()
    /** Loopt op bij elke tik op "+ Set": dan komt de nieuwe set in beeld. */
    var setErbij by mutableIntStateOf(0)
}

/**
 * `naar`: door naar een andere oefening in hetzelfde blad. `rondAf`: de knop op de laatste oefening.
 *
 * De knoppen staan vast onderaan en blijven staan als je naar de volgende oefening gaat (Max, 23/12/2026). Terwijl je typt, op
 * een heel laag scherm en bij heel grote letters staan ze onder de sets: anders blijft er te weinig over om in te vullen.
 */
@Composable
fun OefenBlad(model: TrainingModel, sleutel: String, naar: (Slot) -> Unit, rondAf: () -> Unit, sluit: () -> Unit) {
    val standen = remember { mutableMapOf<String, BladStand>() }
    fun stand(slot: Slot) = standen.getOrPut(slot.sleutel) { BladStand(!model.concept.notities[slot.sleutel].isNullOrEmpty()) }
    // De plaats die het toetsenbord inneemt en niet of het open wil: zo wisselen de knoppen pas van plek als het helemaal weg is,
    // en blijft de lijst op dat moment gewoon liggen.
    val ime = WindowInsets.ime; val dichtheid = LocalDensity.current
    val toetsen by remember(ime, dichtheid) { derivedStateOf { ime.getBottom(dichtheid) > 0 } }
    val vast = !toetsen && LocalConfiguration.current.screenHeightDp / dichtheid.fontScale >= 480
    Column(Modifier.fillMaxSize()) {
        AnimatedContent(
            sleutel, Modifier.weight(1f).fillMaxWidth(), label = "oefening",
            transitionSpec = { slideInHorizontally(tween(280)) { it } togetherWith slideOutHorizontally(tween(280)) { -it / 3 } + fadeOut(tween(200)) using null },
        ) { deze ->
            model.slots.firstOrNull { it.sleutel == deze }?.let { slot -> Oefeningblad(model, slot, stand(slot), sluit) { if (!vast) Voet(model, slot, stand(slot), naar, rondAf, sluit) } }
        }
        if (vast) model.slots.firstOrNull { it.sleutel == sleutel }?.let { Voet(model, it, stand(it), naar, rondAf, sluit, Modifier.overgang()) }
    }
}

/** Wat eronder schuift, vervaagt net boven de vaste knoppen. */
private fun Modifier.overgang() = drawBehind {
    val hoog = 18.dp.toPx()
    drawRect(Brush.verticalGradient(listOf(VoedingKleur.blad.copy(alpha = 0f), VoedingKleur.blad), -hoog, 0f), Offset(0f, -hoog), Size(size.width, hoog))
}

/** Door naar de volgende oefening (of afronden), met de vier stille keuzes eronder. Scheelt er iets, dan staat dat er vlak boven. */
@Composable
private fun Voet(model: TrainingModel, slot: Slot, stand: BladStand, naar: (Slot) -> Unit, rondAf: () -> Unit, sluit: () -> Unit, modifier: Modifier = Modifier) = Column(modifier.padding(start = 18.dp, end = 18.dp, bottom = 6.dp)) {
    model.fout?.let { FoutRegel(it, Modifier.padding(bottom = 10.dp)) }
    val volgende = model.na(slot)
    when {
        volgende != null -> GeleKnop(t("Volgende: {naam}", "naam" to volgende.oefening.naam)) { model.fout = null; naar(volgende) }
        model.bewaard && !model.heeftWijzigingen -> GeleKnop(t("Klaar"), tik = sluit)
        // Nog nergens iets ingevuld: dan valt er niets af te ronden, en dat staat hier meteen.
        else -> GeleKnop(if (model.bewaard) t("Wijzigingen bewaren") else t("Training afronden")) { if (model.begonnen) rondAf() else model.fout = t("Vul eerst minstens één set in.") }
    }
    LinksNaastElkaar(Modifier.padding(top = 6.dp)) {
        TrainLink(t("+ Set"), label = t("Een set erbij")) { model.voegSetToe(slot); stand.setErbij++ }
        TrainLink(t("Notitie")) { if (stand.notitieOpen) stand.inNotitie.requestFocus() else stand.notitieOpen = true }
        if (!slot.extra) TrainLink(t("Wissel oefening")) { stand.blad = "wissel" }
        else TrainLink(t("Weghalen"), label = t("Deze oefening weghalen")) { if (model.isBegonnen(slot)) stand.blad = "weg" else { sluit(); model.verwijderExtra(slot) } }
        TrainLink(t("Overzicht"), label = t("Terug naar het overzicht"), tik = sluit)
    }
}

@Composable
private fun Oefeningblad(model: TrainingModel, slot: Slot, stand: BladStand, sluit: () -> Unit, voet: @Composable () -> Unit) {
    val o = slot.oefening
    // Na een wissel begint dit leeg: anders hoort de uitleg nog even bij de vorige oefening.
    var video by remember(o.id, model.boek) { mutableStateOf<OefenVideo?>(null) }
    LaunchedEffect(o.id, model.boek) { video = model.video(o.id) }
    val rol = rememberScrollState()
    LaunchedEffect(stand.setErbij) { if (stand.setErbij > 0) { withFrameNanos { }; rol.animateScrollTo(rol.maxValue) } }

    // Zijn er weinig sets, dan staan de knoppen ook terwijl je typt onderaan: vlak boven het toetsenbord.
    BoxWithConstraints(Modifier.fillMaxSize()) { Column(Modifier.verticalScroll(rol).heightIn(min = maxHeight), Arrangement.SpaceBetween) { Column(Modifier.padding(start = 18.dp, end = 18.dp, bottom = 18.dp)) {
        val kop = @Composable { m: Modifier ->
            Column(m, Arrangement.spacedBy(4.dp)) {
                WoordKop(o.naam.uppercase(), 42.sp, Modifier.lucht(42.sp).semantics { liveRegion = LiveRegionMode.Polite }, regels = 4)
                if (slot.extra) Tekst(t("Zelf toegevoegd"), 15.sp, kleur = Kleur.dim, regel = 20.sp)
                TrainingTekst.spieren(o)?.let { Tekst(it, 15.sp, kleur = Kleur.dim, regel = 20.sp) }
            }
        }
        val vak = @Composable { key(o.id) { UitlegVak(model, o, video) { stand.blad = "uitleg" } } }
        if (krap()) Column(Modifier.padding(top = 8.dp).fillMaxWidth(), Arrangement.spacedBy(14.dp)) { kop(Modifier); vak() }
        else Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(14.dp)) { kop(Modifier.weight(1f)); vak() }
        if (slot.gewisseld) Row(Modifier.padding(top = 12.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            val naam = "naam" to slot.origineelNaam
            Tekst(if (slot.uitleg.isNullOrEmpty()) t("In plaats van {naam}, enkel vandaag.", naam) else t("In plaats van {naam}, enkel vandaag. De tip hoort daarbij.", naam), 15.sp, Modifier.weight(1f), Kleur.dim, regel = 21.sp)
            TrainLink(t("Terugzetten"), kleur = Kleur.accent) { model.wissel(slot, null) }
        }
        slot.uitleg?.let { key(it) { Tip(it) } }
        VorigeKeer(model, slot) { stand.blad = "vorige" }
        Sets(model, slot)
        if (stand.notitieOpen) Notitie(model, slot, stand.inNotitie)
    }; voet() } }

    val dicht = { stand.blad = null }
    when (stand.blad) {
        "vorige" -> Blad(dicht, t("Vorige keren")) { VorigeKerenBlad(slot, model.historiek(slot).take(100).toList(), model.historieFout, dicht) }
        "uitleg" -> Blad(dicht, t("Uitleg")) { UitlegBlad(model, o, video, dicht) }
        "wissel" -> Blad(dicht, t("Wissel oefening")) { OefeningKiezer(model, o, dicht) { nieuw -> stand.blad = null; model.wissel(slot, nieuw) } }
        "weg" -> VraagBlad(dicht, t("{naam} weghalen? Je ingevulde sets gaan mee weg.", "naam" to o.naam)) {
            Knop(t("Weghalen"), rood = true) { sluit(); model.verwijderExtra(slot) }
            StilleKnop(t("Laten staan"), tik = dicht)
        }
    }
}

/** De tip van de coach in hoogstens twee zinnen. Een langere klapt open met "Meer". */
@Composable
private fun Tip(tip: String) {
    val kort = remember { TrainingTekst.kortTip(tip) }
    var heel by rememberSaveable { mutableStateOf(false) }
    val woord = if (heel) t("Minder") else t("Meer")
    Box(
        Modifier.padding(top = 14.dp).fillMaxWidth().drawBehind { drawRect(Kleur.accent, size = Size(3.dp.toPx(), size.height)) }
            .then(if (kort == null) Modifier else Modifier.clickable(onClickLabel = woord, role = Role.Button) { heel = !heel }.heightIn(min = 48.dp)).padding(start = 15.dp, top = 2.dp, bottom = 2.dp),
        Alignment.CenterStart,
    ) {
        Tekst(buildAnnotatedString {
            append(t("Tip van je coach: {tip}", "tip" to if (heel) tip else kort ?: tip))
            if (kort != null) { append("  "); withStyle(SpanStyle(Kleur.accent, fontWeight = FontWeight.SemiBold)) { append(woord) } }
        }, 15.5.sp, regel = 23.sp)
    }
}

/**
 * Boven "Uitleg", eronder de uitvoering die vanzelf speelt, zonder geluid (tekening van Max, 23/12/2026). Een tik toont ze in
 * het groot, met de tekst. Heeft de oefening geen beeld, dan blijft alleen de knop, of niets.
 */
@Composable
private fun UitlegVak(model: TrainingModel, o: Oefening, video: OefenVideo?, open: () -> Unit) {
    // Tot de film er is, en zonder verbinding, staat zijn eerste beeld er stil.
    var beeld by remember { mutableStateOf(model.beeldNu(o.id)) }
    var film by remember { mutableStateOf<String?>(null) }
    var figuur by remember { mutableStateOf<OefenFiguur?>(null) }
    var zoekt by remember { mutableStateOf(true) }
    val bedekt = LocalBedekt.current
    // Lukte het niet, dan probeert het vakje opnieuw zodra het blad erboven weer dicht is.
    LaunchedEffect(model.boek, bedekt) {
        if (bedekt || film != null || figuur != null) return@LaunchedEffect
        beeld = model.beeld(o.id) ?: beeld
        val eigen = model.video(o.id)
        if (eigen != null) film = model.film(eigen.kortPad)?.let { "file://${it.path}" } else figuur = model.figuur(o)
        zoekt = false
    }
    val wit = beeld != null || film != null; val venster = zoekt || wit || figuur != null
    if (!venster && video == null && o.tekening.isNullOrEmpty() && o.noot.isNullOrEmpty()) return

    val zijde = (118 * LocalDensity.current.fontScale).coerceIn(118f, 200f).dp; val vorm = RoundedCornerShape(14.dp)
    Column(
        Modifier.width(zijde).clip(vorm).background(TrainingKleur.lijn).border(1.dp, Color(0xFF3D3D3D), vorm).clickable(role = Role.Button, onClick = open)
            .semantics(mergeDescendants = true) { contentDescription = t("Uitleg bij {naam}", "naam" to o.naam) },
    ) {
        Row(Modifier.fillMaxWidth().heightIn(min = if (venster) 38.dp else 48.dp).padding(horizontal = 6.dp), Arrangement.spacedBy(7.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
            Canvas(Modifier.size(11.dp, 13.dp)) { drawPath(Path().apply { lineTo(size.width, size.height / 2); lineTo(0f, size.height); close() }, Kleur.accent) }
            Tekst(t("Uitleg"), 15.sp, Modifier.clearAndSetSemantics { }, gewicht = FontWeight.SemiBold, regels = 1, kleinste = 13.sp)
        }
        if (venster) Box(Modifier.size(zijde).background(if (wit) Color.White else TrainingKleur.vak)) {
            beeld?.let { Image(it, null, Modifier.fillMaxSize()) }
            film?.let { Film(it, true, Modifier.fillMaxSize(), Color.Transparent) { film = null } }
            figuur?.let { Figuur(it, Modifier.fillMaxSize().padding(8.dp)) }
        }
    }
}

/** Wat je de laatste keer deed, met de weg naar alle vorige keren en "Zelfde invullen". */
@Composable
private fun VorigeKeer(model: TrainingModel, slot: Slot, alle: () -> Unit) {
    val vorige = model.vorige(slot)
    if (vorige == null) { Tekst(model.historieFout ?: t("Nog geen vorige keer."), 15.sp, Modifier.padding(top = 16.dp), Kleur.dim, regel = 21.sp); return }
    Column(Modifier.padding(top = 16.dp).fillMaxWidth().kaart().padding(start = 16.dp, end = 16.dp, top = 13.dp, bottom = 15.dp), Arrangement.spacedBy(11.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) {
                Tekst(samen(t("Vorige keer, {dag}", "dag" to Opmaak.datumInZin(vorige.datum))), 14.sp, kleur = Kleur.dim, regel = 19.sp)
                Tekst(samen(TrainingTekst.sets(vorige.sets)), 19.sp, gewicht = FontWeight.SemiBold, regel = 25.sp)
            }
            Box(Modifier.size(48.dp).clip(rond12).border(1.dp, Color(0xFF4A4A4A), rond12).clickable(role = Role.Button, onClick = alle).semantics { contentDescription = t("Alle vorige keren van {naam}", "naam" to slot.oefening.naam) }, Alignment.Center) {
                Canvas(Modifier.size(20.dp)) {
                    val d = 1.6.dp.toPx(); val kleur = Color(0xFFECECEC)
                    drawRoundRect(kleur, Offset(d / 2, d * 1.4f), Size(size.width - d, size.height - d * 1.9f), CornerRadius(3.5.dp.toPx()), Stroke(d))
                    drawLine(kleur, Offset(d / 2, size.height * 0.4f), Offset(size.width - d / 2, size.height * 0.4f), d)
                    listOf(0.28f, 0.72f).forEach { drawLine(kleur, Offset(size.width * it, d / 2), Offset(size.width * it, size.height * 0.2f), d, StrokeCap.Round) }
                }
            }
        }
        TrainRandKnop(t("Zelfde invullen"), model.kanZelfde(slot)) { model.vulZelfdeIn(slot) }
    }
}

// --- de sets

@Composable
private fun Sets(model: TrainingModel, slot: Slot) = BoxWithConstraints(Modifier.padding(top = 16.dp).fillMaxWidth()) {
    val sets = model.sets(slot)
    val tussen = 8.dp; val nummer = 26.dp; val smal = krap(); val zwaar = if (smal) 66.dp else 78.dp
    // Een set die je er zelf bij zette, kan weer weg. Op een smal toestel staat dat onder de sets: de vakken hebben de plaats nodig.
    val metWeg = sets.size > slot.sets && !smal
    val vak = (maxWidth - nummer - zwaar - tussen * 3 - if (metWeg) 32.dp + tussen else 0.dp) / 2
    val echt = LocalDensity.current
    var kies by remember { mutableStateOf<Int?>(null) }
    // De cijfers groeien mee met de letters van het toestel, zolang "107,5" in zijn vak past.
    CompositionLocalProvider(LocalDensity provides Density(echt.density, echt.fontScale.coerceAtMost((vak - 12.dp) / 50.dp).coerceAtLeast(1f))) {
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(tussen)) {
            // Wat nog niet past, krimpt tot 13 dp en niet verder.
            val kleinste = with(LocalDensity.current) { 13.dp.toSp() }
            Row(horizontalArrangement = Arrangement.spacedBy(tussen)) {
                @Composable fun kop(tekst: String, m: Modifier) = Tekst(tekst, if (smal) kleinste else 13.5.sp, m.alignByBaseline().clearAndSetSemantics { }, Kleur.dim, FontWeight.Medium, midden = true, regels = 1, kleinste = kleinste)
                kop(t("Set"), Modifier.width(nummer)); kop(if (slot.cardio) t("Minuten") else t("Herhalingen"), Modifier.weight(1f)); kop(if (slot.cardio) t("Km") else t("Kg"), Modifier.weight(1f)); kop(t("Hoe zwaar"), Modifier.width(zwaar))
                if (metWeg) Ruimte(breed = 32)
            }
            sets.forEachIndexed { i, set ->
                val n = i + 1; val hint = model.hint(slot, i); val mist = set.mist(slot.cardio)
                // Of de klant in een vak van deze set typt.
                var typt by remember { mutableStateOf(false) }
                @Composable fun vak(vak: Vak, label: String, m: Modifier) = SetVak(set[vak], hint[vak], mist == vak, typt, vak.heel, label, m) { model.zetSet(slot, i, set.met(vak, it)) }
                Row(Modifier.onFocusChanged { typt = it.hasFocus }, Arrangement.spacedBy(tussen), Alignment.CenterVertically) {
                    // Eén tik op het nummer neemt de grijze voorbeeldwaarde over voor wat nog leeg is.
                    Box(Modifier.width(nummer).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { model.neemHintOver(slot, i) }.heightIn(min = 50.dp).semantics(mergeDescendants = true) { contentDescription = t("Set {n}: neem het voorbeeld over", "n" to n) }, Alignment.Center) {
                        Tekst("$n", 17.sp, Modifier.clearAndSetSemantics { }, Kleur.dim, FontWeight.Medium)
                    }
                    if (slot.cardio) { vak(Vak.MIN, t("Set {n} minuten", "n" to n), Modifier.weight(1f)); vak(Vak.KM, t("Set {n} kilometers", "n" to n), Modifier.weight(1f)) }
                    else { vak(Vak.REPS, t("Set {n} herhalingen", "n" to n), Modifier.weight(1f)); vak(Vak.KG, t("Set {n} gewicht in kilogram", "n" to n), Modifier.weight(1f)) }
                    Box(
                        Modifier.width(zwaar).vakRand().clickable(role = Role.Button) { kies = i }.heightIn(min = 50.dp).padding(horizontal = 4.dp).semantics(mergeDescendants = true) { contentDescription = t("Set {n} hoe zwaar", "n" to n); stateDescription = set.rpe.ifEmpty { t("leeg") } }, Alignment.Center,
                    ) { Tekst(set.rpe.ifEmpty { t("1 tot 10") }, if (set.rpe.isEmpty()) 15.sp else 19.sp, Modifier.clearAndSetSemantics { }, if (set.rpe.isEmpty()) TrainingKleur.setVoorbeeld else Kleur.tekst, if (set.rpe.isEmpty()) FontWeight.Normal else FontWeight.SemiBold, regels = 1, kleinste = kleinste) }
                    if (metWeg) {
                        if (i < slot.sets) Ruimte(breed = 32)
                        else Box(Modifier.size(32.dp, 50.dp).clickable(role = Role.Button) { model.haalSetWeg(slot, i) }.semantics { contentDescription = t("Set {n} weghalen", "n" to n) }, Alignment.Center) { Kruis(TrainingKleur.dimmer, 12f) }
                    }
                }
            }
            if (smal && sets.size > slot.sets) TrainLink(t("Set {n} weghalen", "n" to sets.size)) { model.haalSetWeg(slot, sets.lastIndex) }
        }
    }
    kies?.let { i -> sets.getOrNull(i)?.let { set -> ZwaarteBlad("${t("Set {n}", "n" to i + 1)}, ${t("Hoe zwaar").lowercase(Taal.locale)}", set.rpe, { kies = null }) { model.zetSet(slot, i, set.copy(rpe = it)); kies = null } } }
}

private fun Modifier.vakRand(geel: Boolean = false, dik: Boolean = false) = clip(rond12).background(TrainingKleur.vak).border(if (dik) 2.dp else 1.dp, if (geel) Kleur.accent else TrainingKleur.vakRand, rond12)

/**
 * Eén getal van een set. Leeg staat er in het grijs het cijfer van vorige keer, anders dat van je schema, zonder "bv."
 * ervoor (Max, 23/12/2026); wat je zelf invult, is wit. De dikke gele rand staat altijd en alleen op het vak waar je in typt.
 * Staat de andere helft van de set er al, dan krijgt het vak een dunne zodra je uit die set bent (`typt`, 24/12/2026), met
 * "vul in" als er geen cijfer is: de app vult zelf nooit iets in.
 */
@Composable
fun SetVak(waarde: String, voorbeeld: String, mist: Boolean, typt: Boolean, heel: Boolean, label: String, modifier: Modifier, zet: (String) -> Unit) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    val kleinste = with(LocalDensity.current) { 13.dp.toSp() }
    val stand = if (waarde.isNotEmpty()) null else if (mist) t("vul in") else if (voorbeeld.isEmpty()) t("leeg") else t("leeg, voorbeeld {n}", "n" to voorbeeld)
    // Staat er al een getal, dan kiest een tik het helemaal: wie iets anders deed, typt er gewoon over.
    var plek by remember { mutableStateOf(TextFieldValue(waarde)) }
    LaunchedEffect(actief) { if (actief && waarde.isNotEmpty()) { withFrameNanos { }; plek = TextFieldValue(waarde, TextRange(0, waarde.length)) } }
    BasicTextField(
        if (plek.text == waarde) plek else TextFieldValue(waarde, TextRange(waarde.length)), { nieuw ->
            val schoon = Getal.typ(nieuw.text, heel)
            // Verschuift enkel de cursor, dan is er niets gewijzigd aan de training.
            val anders = schoon != plek.text || schoon != waarde
            plek = if (schoon == nieuw.text) nieuw else TextFieldValue(schoon, TextRange(schoon.length))
            if (anders) zet(schoon)
        }, modifier.typVeeg(waarde.isNotEmpty()).vakRand(actief || (mist && !typt), actief).semantics { contentDescription = label; stand?.let { stateDescription = it } },
        textStyle = TextStyle(Kleur.tekst, 19.sp, FontWeight.SemiBold, fontFamily = Letter.tekst, textAlign = TextAlign.Center), singleLine = true, cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
        keyboardOptions = KeyboardOptions(keyboardType = if (heel) KeyboardType.Number else KeyboardType.Decimal, imeAction = ImeAction.Next),
        decorationBox = { veld ->
            var cijfer by remember { mutableIntStateOf(0) }
            Box(Modifier.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 4.dp), Alignment.Center) {
                val grijs = waarde.isEmpty() && voorbeeld.isNotEmpty()
                if (grijs) Tekst(voorbeeld, 19.sp, Modifier.onSizeChanged { cijfer = it.width }.clearAndSetSemantics { }, TrainingKleur.setVoorbeeld, regels = 1, kleinste = kleinste)
                else if (waarde.isEmpty() && mist && !actief) Tekst(t("vul in"), 15.sp, Modifier.clearAndSetSemantics { }, if (typt) TrainingKleur.setVoorbeeld else Kleur.accent, FontWeight.SemiBold, regels = 1)
                // Het streepje om te typen staat voor het grijze cijfer, en niet er dwars door.
                Box(Modifier.fillMaxWidth().graphicsLayer { translationX = if (grijs) -cijfer / 2f - 2.dp.toPx() else 0f }, propagateMinConstraints = true) { veld() }
            }
        },
    )
}

@Composable
private fun Notitie(model: TrainingModel, slot: Slot, focus: FocusRequester) {
    val tekst = model.concept.notities[slot.sleutel].orEmpty()
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    // Net geopend om te schrijven: meteen erin. Stond er al iets, dan blijft het toetsenbord weg.
    LaunchedEffect(Unit) { if (tekst.isEmpty()) focus.requestFocus() }
    BasicTextField(
        tekst, { model.zetNotitie(slot, it) }, Modifier.padding(top = 14.dp).fillMaxWidth().typVeeg(tekst.isNotEmpty()).vakRand(actief, actief).focusRequester(focus).semantics { contentDescription = t("Notitie bij deze oefening") },
        textStyle = TextStyle(Kleur.tekst, 16.sp, fontFamily = Letter.tekst, lineHeight = 22.sp), cursorBrush = SolidColor(Kleur.accent), minLines = 2, maxLines = 6, interactionSource = bron,
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.Sentences),
        decorationBox = { veld -> Box(Modifier.padding(12.dp)) { if (tekst.isEmpty()) Tekst(t("Bijvoorbeeld: voelde zwaar"), 16.sp, kleur = TrainingKleur.dimmer, regel = 22.sp); veld() } },
    )
}

/** Hoe zwaar een set voelde: van 10 tot 1 in halve stappen, of leeg. */
@Composable
private fun ZwaarteBlad(titel: String, nu: String, sluit: () -> Unit, kies: (String) -> Unit) = VraagBlad(sluit, titel) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        (20 downTo 2).map { Getal.veld(it / 2.0) }.chunked(4).forEach { rij ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                rij.forEach { keuze ->
                    Box(Modifier.weight(1f).vakRand(keuze == nu, keuze == nu).clickable(role = Role.Button) { kies(keuze) }.heightIn(min = 50.dp), Alignment.Center) { Tekst(keuze, 19.sp, kleur = if (keuze == nu) Kleur.accent else Kleur.tekst, gewicht = FontWeight.SemiBold) }
                }
                repeat(4 - rij.size) { Box(Modifier.weight(1f)) }
            }
        }
    }
    StilleKnop(t("Leeg laten")) { kies("") }
}
