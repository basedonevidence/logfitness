// Jouw MDK'tje, het scherm: het figuurtje naast de titel, het gesprek in ballonnen, en onderaan de foto, het invoerveld en
// de verzendknop. De eerdere gesprekken zijn een eigen pagina daarboven. Zelfde opbouw als ChatScherm.swift.
// Het gesprek begint met één bericht van het MDK'tje, zonder knoppen eronder (ChatOpening.kt, nr. 7 van de werklijst).
// De regels en het netwerk staan in ChatModel.kt, de kaarten in ChatKaarten.kt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

private val rond13 = RoundedCornerShape(13.dp)
private val rond16 = RoundedCornerShape(16.dp)

/** `keer`: elke keer dat de chat opent, begint een nieuw gesprek. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatTab(kern: Kern, keer: String, naarTraining: (List<String>) -> Unit, naar: (Tab) -> Unit, privacy: () -> Unit) {
    val wie = kern.sessie.tokens?.userId
    val model = viewModel(key = "chat-$wie-$keer") { ChatModel(kern) }
    val porties = viewModel(key = "porties-$wie") { PortieModel(kern) }
    val maaltijdfoto = viewModel(key = "maaltijdfoto-$wie") { ChatMaaltijdfoto(kern) }
    val overname = viewModel(key = "overname-$wie-$keer") { ChatOvernameModel(kern) }
    var blad by remember { mutableStateOf<Kaartplek?>(null) }
    var fotoblad by remember { mutableStateOf<Kaartplek?>(null) }
    var klaar by remember { mutableStateOf<Pair<TrainingModel, JsonElement>?>(null) }
    /** De klant kiest zelf tussen zijn camera en zijn foto's. */
    var keuze by rememberSaveable { mutableStateOf(false) }
    val wegen = chatFotoWegen(model::kies, model::meldFout)
    val kiesFoto = { if (wegen.camera != null) keuze = true else wegen.bibliotheek() }
    fun openVoeding(p: Kaartplek) {
        val a = model.actie(p) ?: return
        if (a["foto"].waar != true) { porties.begin(a["tekst"].tekst.orEmpty(), a["maaltijd"].tekst); blad = p }
        // De foto zelf staat er enkel zolang de chat open is: bij de vraag vlak voor dit antwoord.
        else if (maaltijdfoto.begin(p, model.fotoBij(p), a["maaltijd"].tekst)) fotoblad = p
        else { model.werkBij(p, "stand" to js("gesloten")); model.meldFout(t("Deze foto staat niet meer klaar. Stuur ze opnieuw.")) }
    }
    LaunchedEffect(model.opent) { model.opent?.let { model.opent = null; openVoeding(it) } }

    TerugVegen(model.paneelOpen, if (model.paneelOpen) false else null, listOf(false, true), model::wisselPaneel) { gesprekken -> if (gesprekken) Gesprekken(model) else BoxWithConstraints(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
        val hoogte = maxHeight
        Column(Modifier.widthIn(max = 680.dp).fillMaxSize().padding(20.dp, 10.dp)) {
            KopBalk(model)
            when (model.stand) {
                ChatModel.Stand.LADEN -> Box(Modifier.fillMaxSize(), Alignment.Center) { Draaier() }
                ChatModel.Stand.FOUT -> Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 8.dp)) { PaginaFout(model.fout.orEmpty(), opnieuw = model::start) }
                ChatModel.Stand.TOESTEMMING -> Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 8.dp, bottom = 12.dp)) {
                    ChatToestemming(ChatVraagOm.LOGBOEK, model.bezig, model.fout, privacy, ja = model::zetAan)
                }
                ChatModel.Stand.KLAAR -> {
                    var typt by remember { mutableStateOf(false) }
                    Gesprek(kern, model, overname, typt, Modifier.weight(1f), ::openVoeding, { model.werkBij(it, "stand" to js("gesloten")); maaltijdfoto.laatLos(it) }, naarTraining, naar) { training, rij -> klaar = training to rij }
                    ChatRegels.rest(model.over)?.let { Tekst(it, 14.sp, Modifier.padding(bottom = 8.dp), Kleur.dim, regel = 20.sp) }
                    // Ligt Gesprekken er nog boven, dan staat de fout daar.
                    if (!model.fotoVraag && !model.paneelOpen) model.fout?.let { FoutVak(it) }
                    // De eerste keer een foto: eerst de vraag, dan pas de camera of de bibliotheek. Zonder ja gaat er niets weg.
                    if (model.fotoVraag) Column(Modifier.heightIn(max = hoogte * 0.8f).verticalScroll(rememberScrollState())) {
                        ChatToestemming(ChatVraagOm.FOTO, model.bezig, model.fout, privacy, nee = model::fotoNietNu) { model.zetFotoAan(kiesFoto) }
                    } else Invoer(model, kiesFoto) { typt = it }
                }
            }
        }
    } }
    if (keuze) VraagBlad({ keuze = false }, t("Foto meesturen")) {
        Knop(t("Foto nemen")) { keuze = false; wegen.camera?.invoke() }
        Knop(t("Kies uit je bibliotheek")) { keuze = false; wegen.bibliotheek() }
        StilleKnop(t("Annuleren")) { keuze = false }
    }
    blad?.let { p ->
        val dicht = { blad = null; porties.sluit() }
        Blad(dicht, t("Voeding loggen")) { PortieBlad(porties, dicht, model::meldFout) { data, nog -> if (nog) dicht(); model.voedingGelogd(p, data) } }
    }
    fotoblad?.let { p -> Blad({ fotoblad = null }, t("Foto van je eten")) {
        ChatMaaltijdfotoBlad(maaltijdfoto, { fotoblad = null }, { data -> model.voedingGelogd(p, data) }) { fotoblad = null; model.werkBij(p, "stand" to js("gesloten")) }
    } }
    klaar?.let { (training, rij) -> val sluit = { klaar = null; training.klaar = null }; Blad(sluit, t("Training afgerond")) { KlaarBlad(training, rij, sluit) } }
}

/** Het figuurtje ademt in rust, wiegt terwijl het denkt en springt even als er iets gelukt is. */
@Composable
fun Mdktje(maat: Dp, denkt: Boolean = false, gebaar: Int = 0) {
    val tijd by rememberInfiniteTransition("mdktje").animateFloat(0f, (2 * Math.PI).toFloat(), infiniteRepeatable(tween(if (denkt) 1100 else 3200, easing = LinearEasing), RepeatMode.Restart), "tijd")
    val sprong = remember { Animatable(0f) }
    LaunchedEffect(gebaar) { if (gebaar > 0) { sprong.animateTo(1f, tween(170)); sprong.animateTo(0f, tween(240)) } }
    Image(painterResource(R.drawable.mdktje), null, Modifier.size(maat).graphicsLayer {
        transformOrigin = TransformOrigin(0.5f, 1f)
        rotationZ = if (denkt) 7f * sin(tijd) else 0f
        scaleY = 1f + 0.025f * sin(tijd) + 0.08f * sprong.value
        translationY = -size.height * 0.22f * sprong.value
    })
}

/** De titel met het figuurtje. Past de link er niet naast (smal toestel, grote letters), dan staat hij eronder. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun KopBalk(model: ChatModel) = FlowRow(Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 10.dp), Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
    val naam = t("Jouw MDK’tje")
    Row(Modifier.heightIn(min = 54.dp).padding(end = 12.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Mdktje(54.dp, model.bezig && !model.welkomBezig, model.gebaar)
        Kop(naam.uppercase(), 44.sp, Modifier.semantics { heading(); text = AnnotatedString(naam) })
    }
    if (model.stand != ChatModel.Stand.KLAAR || model.bezig) return@FlowRow
    // Met de lijst uit de databank staat hier Gesprekken (Nieuw gesprek zit dan in de lijst); zonder lijst Nieuw gesprek.
    val lijst = model.gesprekken
    if (lijst != null) { if (lijst.isNotEmpty() || model.gevraagd) KaartLink(t("Gesprekken"), model::wisselPaneel) }
    else if (model.gevraagd) KaartLink(t("Nieuw gesprek"), model::nieuw)
}

@Composable
private fun FoutVak(tekst: String) = Tekst(
    tekst, 15.sp,
    Modifier.padding(bottom = 8.dp).fillMaxWidth().clip(rond12).background(Color(0xFF351D1C)).border(1.dp, Color(0xFF8C4B48), rond12).padding(12.dp, 10.dp)
        .semantics { liveRegion = LiveRegionMode.Polite; contentDescription = t("Fout: {tekst}", "tekst" to tekst) },
    Color(0xFFFFB8AD), regel = 21.sp,
)
private val rond12 = RoundedCornerShape(12.dp)

// Het gesprek

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Gesprek(kern: Kern, model: ChatModel, overname: ChatOvernameModel, typt: Boolean, modifier: Modifier, openVoeding: (Kaartplek) -> Unit, sluitVoeding: (Kaartplek) -> Unit, naarTraining: (List<String>) -> Unit, naar: (Tab) -> Unit, klaar: (TrainingModel, JsonElement) -> Unit) {
    val rol = rememberLazyListState()
    val aantal = model.berichten.size + if (model.bezig) 1 else 0
    // Ook als het toetsenbord opent, blijft het laatste bericht in beeld. Wie een set invult, blijft bij zijn veld.
    val toetsen = typt && WindowInsets.isImeVisible
    // Wie terugkomt van een andere pagina, vindt het gesprek waar hij het liet: enkel iets nieuws schuift het naar het einde.
    val einde = "${model.berichten.firstOrNull()?.id} $aantal $toetsen"
    var gezien by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(einde) { if (aantal > 0 && gezien != einde) rol.animateScrollToItem(aantal - 1); gezien = einde }
    LazyColumn(modifier.fillMaxWidth(), rol, PaddingValues(top = 4.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        itemsIndexed(model.berichten, { _, b -> b.id }) { _, b -> Ballon(model, b) { plek, actie ->
            when (actie["soort"].tekst) {
                "voeding" -> ChatVoedingKaart(actie, { openVoeding(plek) }, { sluitVoeding(plek) }) { naar(Tab.VOEDING) }
                "training" -> TrainingKaart(kern, model, plek, actie, naarTraining, klaar)
                "overname" -> ChatOvernameKaart(model, overname, plek, actie, naar)
            }
        } }
        if (model.bezig) item("wacht") {
            ChatPlaats(false, false) { ChatVlak(false) {
                ChatWie()
                val tekst = if (model.berichten.lastOrNull()?.foto.waar == true) t("Ik bekijk je foto…") else t("Even denken…")
                Tekst(AnnotatedString(tekst, SpanStyle(fontStyle = FontStyle.Italic)), 17.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Kleur.dim, regel = 25.sp)
            } }
        }
    }
}

/** Eén bericht: de klant rechts in het geel, het MDK'tje links met zijn figuurtje erboven. */
@Composable
private fun Ballon(model: ChatModel, b: Bericht, actieKaart: @Composable (Kaartplek, JsonObject) -> Unit) {
    val breed = b.voorstellen.isNotEmpty() || b.acties.isNotEmpty()
    ChatPlaats(b.vanMij, breed) { ChatVlak(b.vanMij, breed) {
        if (!b.vanMij) ChatWie()
        val alleenFoto = b.tekst == ChatRegels.FOTO_TEKST
        val beeld = b.bijlage?.beeld
        if (beeld != null) Image(beeld, t("Je foto"), Modifier.padding(bottom = if (alleenFoto) 0.dp else 6.dp).widthIn(max = 220.dp).heightIn(max = 260.dp).clip(RoundedCornerShape(10.dp)), contentScale = ContentScale.Fit)
        // Een foto uit een eerder gesprek: het beeld is er niet meer, alleen het woord.
        else if (b.vanMij && b.foto != null && !alleenFoto) Tekst(t("Foto"), 13.sp, Modifier.padding(bottom = 4.dp), Kleur.opGeel.copy(alpha = 0.75f), FontWeight.SemiBold)
        if (beeld == null || !alleenFoto) SelectionContainer { Tekst(b.tekst, 17.sp, kleur = if (b.vanMij) Kleur.opGeel else Kleur.tekst, regel = 25.sp) }
        b.voorstellen.forEachIndexed { i, v -> ChatVoorstelKaart(model, Kaartplek(b.id, i), v) }
        b.acties.forEachIndexed { i, a -> actieKaart(Kaartplek(b.id, i), a) }
    } }
}

/** Waar een ballon staat: rechts bij de klant, links bij het MDK'tje. Met een kaart erin krijgt ze de hele breedte. */
@Composable
private fun ChatPlaats(vanMij: Boolean, breed: Boolean, inhoud: @Composable () -> Unit) =
    Box(Modifier.fillMaxWidth().padding(start = if (vanMij) 40.dp else 0.dp, end = if (vanMij || breed) 0.dp else 40.dp), if (vanMij) Alignment.CenterEnd else Alignment.CenterStart) { inhoud() }

/** De vorm van een ballon: het puntje rechtsonder bij de klant, linksonder bij het MDK'tje. */
@Composable
fun ChatVlak(vanMij: Boolean, breed: Boolean = false, onder: Dp = 14.dp, inhoud: @Composable ColumnScope.() -> Unit) {
    val vorm = RoundedCornerShape(18.dp, 18.dp, if (vanMij) 5.dp else 18.dp, if (vanMij) 18.dp else 5.dp)
    Column(
        (if (breed) Modifier.fillMaxWidth() else Modifier).clip(vorm).background(if (vanMij) Kleur.accent else Color(0xFF1A1A1A))
            .then(if (vanMij) Modifier else Modifier.border(1.dp, Color(0xFF3A3A3A), vorm)).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = onder),
        content = inhoud,
    )
}

/** "MDK'tje" met het kleine figuurtje, boven elk antwoord. */
@Composable
fun ChatWie() = Row(Modifier.padding(bottom = 4.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
    Image(painterResource(R.drawable.mdktje), null, Modifier.size(22.dp)); Tekst(t("MDK’tje"), 13.sp, kleur = Kleur.dim, regel = 18.sp)
}

// Eerdere gesprekken

/** Een eigen pagina boven het gesprek: "‹ Jouw MDK'tje" en een veeg naar rechts gaan daarnaar terug. */
@Composable
private fun Gesprekken(model: ChatModel) = MeerPagina(t("Gesprekken"), t("Jouw MDK’tje"), model::wisselPaneel) { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Box(Modifier.padding(bottom = 4.dp)) { GeleKnop(t("Nieuw gesprek"), tik = model::nieuw) }
    val lijst = model.gesprekken.orEmpty()
    if (lijst.isEmpty()) Tekst(t("Je hebt nog geen eerdere gesprekken."), 16.sp, Modifier.padding(vertical = 6.dp), Kleur.dim, regel = 23.sp)
    lijst.forEach { g -> key(g.id) {
        // Verwijderen vraagt een tweede tik.
        var zeker by remember { mutableStateOf(false) }
        LaunchedEffect(zeker) { if (zeker) { delay(4000); zeker = false } }
        val naam = if (zeker) t("Zeker? Tik nog eens om te verwijderen") else t("Verwijder het gesprek {titel}", "titel" to g.titel)
        val kader = Modifier.fillMaxWidth().clip(rond16).background(Kleur.kaart).border(1.dp, if (g.id == model.gesprekId) Kleur.accent else Kleur.kaartRand, rond16)
        // Met grote letters staat "Verwijder" onder de titel, en krijgt die meer regels.
        val krap = krap()
        @Composable fun titel(m: Modifier) = Column(m.clickable(role = Role.Button) { model.open(g.id) }.heightIn(min = 60.dp).padding(16.dp, 10.dp), Arrangement.spacedBy(2.dp, Alignment.CenterVertically)) {
            Tekst(g.titel, 16.sp, gewicht = FontWeight.Medium, regel = 22.sp, regels = if (krap) 4 else 2); Tekst(ChatRegels.datum(g.gewijzigd), 14.sp, kleur = Kleur.dim, regel = 19.sp)
        }
        @Composable fun verwijder() = Box(Modifier.clickable(role = Role.Button) { if (zeker) model.verwijder(g.id) else zeker = true }.heightIn(min = if (krap) 48.dp else 60.dp).padding(horizontal = 16.dp).semantics { contentDescription = naam }, Alignment.Center) {
            Tekst(onderstreept(if (zeker) t("Zeker?") else t("Verwijder")), 14.sp, kleur = if (zeker) Kleur.fout else Kleur.dim)
        }
        if (krap) Column(kader) { titel(Modifier.fillMaxWidth()); verwijder() } else Row(kader, verticalAlignment = Alignment.CenterVertically) { titel(Modifier.weight(1f)); verwijder() }
    } }
    FoutRegel(model.fout)
} }

// Onderaan: de foto die klaarstaat, het invoerveld en de verzendknop

@Composable
private fun Invoer(model: ChatModel, kiesFoto: () -> Unit, typt: (Boolean) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    val focus = LocalFocusManager.current
    model.bijlage?.let { b ->
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Image(b.beeld, t("Je foto"), Modifier.size(56.dp).clip(RoundedCornerShape(10.dp)).border(1.dp, Kleur.lijn, RoundedCornerShape(10.dp)), contentScale = ContentScale.Crop)
            Tekst(t("Foto klaar. Typ er een vraag bij of verstuur."), 15.sp, Modifier.weight(1f), Kleur.dim, regel = 21.sp)
            val naam = t("Foto weghalen")
            Box(Modifier.size(48.dp).clip(rond13).clickable(role = Role.Button) { model.bijlage = null }.semantics { contentDescription = naam }, Alignment.Center) { Kruis(Kleur.dim, 14f) }
        }
    }
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.Bottom) {
        if (model.fotoKan) VierkanteKnop(R.drawable.chat_camera, t("Foto meesturen"), !model.bezig) { focus.clearFocus(); model.fotoErbij(kiesFoto) }
        VraagVeld(model, Modifier.weight(1f), typt)
        VierkanteKnop(if (model.bezig) null else R.drawable.chat_verstuur, t("Verstuur"), !model.bezig && model.beschikbaar && model.over != 0, model::stuur)
    }
}

/** Een gele knop van 48 bij 48 met een icoon; zonder icoon staan er drie puntjes. */
@Composable
private fun VierkanteKnop(icoon: Int?, naam: String, aan: Boolean, tik: () -> Unit) = Box(
    Modifier.alpha(if (aan) 1f else 0.5f).size(48.dp).clip(rond13).background(Kleur.accent).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = naam }, Alignment.Center,
) { if (icoon != null) Image(painterResource(icoon), null, Modifier.size(24.dp), colorFilter = ColorFilter.tint(Kleur.opGeel)) else Tekst("…", 22.sp, kleur = Kleur.opGeel, gewicht = FontWeight.Bold) }

@Composable
private fun VraagVeld(model: ChatModel, modifier: Modifier, typt: (Boolean) -> Unit) = BoxWithConstraints(modifier) {
    val focus = LocalFocusManager.current
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    val plaats = remember { FocusRequester() }
    LaunchedEffect(actief) { typt(actief) }
    // De suggesties in het lege veld: zolang de klant in dit gesprek nog niets vroeg en niets typte.
    val tips = model.beschikbaar && !model.bezig && model.bijlage == null && model.vraag.isEmpty() && !model.gevraagd
    val ruimte = maxWidth - 22.dp
    Box(
        Modifier.typVeeg(model.vraag.isNotEmpty()).fillMaxWidth().clip(rond13).background(Kleur.veld).border(if (actief) 2.dp else 1.dp, if (actief) Kleur.accent else Color(0xFF454545), rond13).heightIn(min = 48.dp)
            // Ook een tik naast de regel zelf zet de cursor in het veld.
            .pointerInput(Unit) { detectTapGestures { runCatching { plaats.requestFocus() } } },
        Alignment.CenterStart,
    ) {
        val naam = t("Jouw vraag")
        BasicTextField(
            model.vraag, model::typ, Modifier.fillMaxWidth().focusRequester(plaats).semantics { contentDescription = naam }, enabled = model.beschikbaar, maxLines = 4, interactionSource = bron,
            textStyle = TextStyle(Kleur.tekst, 17.sp, fontFamily = Letter.tekst, lineHeight = 23.sp), cursorBrush = SolidColor(Kleur.accent), keyboardOptions = KeyboardOptions(KeyboardCapitalization.Sentences),
            decorationBox = { veld ->
                Box(Modifier.padding(14.dp, 12.dp)) {
                    if (model.vraag.isEmpty() && !tips) Tekst(t("Typ je vraag hier"), 17.sp, kleur = Kleur.dim, regel = 23.sp)
                    veld()
                }
            },
        )
        if (tips) TipsZin(ruimte, Modifier.padding(start = 14.dp, end = 8.dp)) { training -> focus.clearFocus(); model.snel(training) }
    }
}

/**
 * "Typ je vraag hier, log eten of sport": één zin op de plaats van de voorbeeldtekst. "log eten" en "sport" zijn een
 * tik; de rest van de zin laat de tik door naar het veld. De zin staat het liefst op één regel, zo nodig iets kleiner;
 * past dat niet, dan breekt hij na de komma.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TipsZin(ruimte: Dp, modifier: Modifier, snel: (Boolean) -> Unit) {
    val begin = t("Typ je vraag hier,"); val eten = t("log eten"); val of = t("of"); val sport = t("sport")
    val meter = rememberTextMeasurer(); val dichtheid = LocalDensity.current
    val opEenRegel = remember(begin, eten, of, sport, ruimte, dichtheid) { listOf(16, 15, 14).firstOrNull { maat ->
        val stijl = TextStyle(fontSize = maat.sp, fontFamily = Letter.tekst)
        listOf(begin, eten, of, sport).sumOf { meter.measure(it, stijl, maxLines = 1, softWrap = false).size.width + 1 } <= with(dichtheid) { (ruimte - 12.dp).toPx() }
    } }
    val maat = opEenRegel ?: 16
    @Composable fun woord(tekst: String, m: Modifier = Modifier) = Tekst(tekst, maat.sp, m, Kleur.dim, regels = if (opEenRegel != null) 1 else 3)
    @Composable fun knop(tekst: String, naam: String, training: Boolean) =
        Box(Modifier.clickable(role = Role.Button) { snel(training) }.heightIn(min = 44.dp).semantics { contentDescription = naam }, Alignment.CenterStart) { Tekst(onderstreept(tekst), maat.sp, kleur = Kleur.dim, regels = 1) }
    if (opEenRegel != null) Row(modifier.heightIn(min = 48.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) { woord(begin); knop(eten, t("Eten loggen"), false); woord(of); knop(sport, t("Training starten"), true) }
    else Column(modifier) {
        woord(begin, Modifier.padding(top = 12.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp), itemVerticalAlignment = Alignment.CenterVertically) { knop(eten, t("Eten loggen"), false); woord(of); knop(sport, t("Training starten"), true) }
    }
}
