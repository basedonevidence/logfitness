// De bladen die uit een oefening openen (alle vorige keren, de uitleg, een oefening wisselen), en het blad na een
// afgeronde training.
package com.mdkpersonalcoaching.loggen

import android.os.Build
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement

private fun Modifier.lijnEronder() = drawBehind { drawRect(TrainingKleur.lijn, Offset(0f, size.height - 1.dp.toPx()), size.copy(height = 1.dp.toPx())) }

@Composable
fun VorigeKerenBlad(slot: Slot, keren: List<Sessieregel>, fout: String?, sluit: () -> Unit) = BladInhoud(sluit, slot.oefening.naam, t("Vorige keren")) {
    FoutRegel(fout, Modifier.padding(top = 14.dp))
    TrainingRegels.zwaarste(keren)?.takeIf { it.kg > 0 }?.let {
        Column(Modifier.padding(top = 16.dp).fillMaxWidth().kaart().padding(16.dp, 13.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) {
            Tekst(samen(t("Je zwaarste set, {dag}", "dag" to Opmaak.datumInZin(it.datum))), 14.sp, kleur = Kleur.dim, regel = 19.sp)
            Tekst(t("{kg} kg × {n}", "kg" to TrainingTekst.nl(it.kg), "n" to TrainingTekst.nl(it.reps)), 19.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 25.sp)
        }
    }
    if (keren.isEmpty() && fout == null) Tekst(t("Na je eerste keer staan je cijfers hier."), 16.sp, Modifier.padding(top = 16.dp), Kleur.dim, regel = 23.sp)
    keren.forEachIndexed { i, keer ->
        Column((if (i < keren.lastIndex) Modifier.lijnEronder() else Modifier).fillMaxWidth().padding(vertical = 13.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(3.dp)) {
            Tekst(TrainingTekst.hoofdletter(Opmaak.datumInZin(keer.datum)), 14.sp, kleur = Kleur.dim, regel = 19.sp)
            Tekst(samen(TrainingTekst.sets(keer.sets)), 17.sp, gewicht = FontWeight.SemiBold, regel = 23.sp)
            TrainingTekst.zwaarte(keer.sets)?.let { Tekst(it, 15.sp, kleur = Kleur.dim, regel = 20.sp) }
        }
    }
}

/** De beweging in het groot met haar tekst. Zonder eigen video blijven de spieren en de noot van de oefening. */
@Composable
fun UitlegBlad(model: TrainingModel, o: Oefening, video: OefenVideo?, sluit: () -> Unit) = BladInhoud(sluit, o.naam, t("Uitleg")) {
    if (video != null) Beweging(model, video) else if (!o.tekening.isNullOrEmpty()) Voordoen(model, o)
    Column(Modifier.padding(top = 18.dp), Arrangement.spacedBy(14.dp)) {
        video?.titel?.takeIf { it.isNotEmpty() && !it.equals(o.naam.trim(), true) }?.let { Tekst(it, 20.sp, Modifier.semantics { heading() }, gewicht = FontWeight.Bold, regel = 26.sp) }
        video?.intro?.ifEmpty { null }?.let { Tekst(it, 16.sp, regel = 24.sp) }
        val spieren = video?.spieren?.joinToString(", ")?.ifEmpty { null } ?: TrainingTekst.spieren(o)
        listOf(t("Spieren") to spieren, t("Helpen mee") to video?.hulpspieren?.joinToString(", "), t("Materiaal") to video?.materiaal).forEach { (label, tekst) ->
            if (!tekst.isNullOrEmpty()) Column(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) { Tekst(label, 15.sp, kleur = Kleur.dim, regel = 20.sp); Tekst(tekst, 16.sp, regel = 23.sp) }
        }
        video?.cues?.let { Lijst(t("Zo doe je het"), it) { i -> "${i + 1}" } }
        video?.fouten?.let { Lijst(t("Let op"), it) { "•" } }
        // De noot zegt wat er anders is aan een geleende beweging ("neem de stang breed vast"); bij een video van de oefening zelf hoort ze niet.
        if (video?.eigen != true) o.noot?.ifEmpty { null }?.let { Tekst(it, 15.sp, kleur = Kleur.dim, regel = 21.sp) }
    }
}

/**
 * De video: die met uitleg komt rechtstreeks van de server. Lukt dat niet, dan de korte, die op het toestel blijft staan.
 * Is die er ook niet, dan staat er wat de klant kan doen.
 */
@Composable
private fun Beweging(model: TrainingModel, video: OefenVideo) {
    var poging by remember(video) { mutableIntStateOf(0) }
    var zonderUitleg by remember(video, poging) { mutableStateOf(!video.heeftUitleg) }
    // Vanaf Android 15 telt de schermhoogte de balken boven en onder mee.
    val balken = if (Build.VERSION.SDK_INT >= 35) WindowInsets.systemBars.asPaddingValues().run { calculateTopPadding() + calculateBottomPadding() } else 0.dp
    val scherm = LocalConfiguration.current; val hoogte = scherm.screenHeightDp.dp - balken; val hoog = video.hoog(scherm.screenWidthDp, hoogte.value.toInt())
    // Boven de video: het kruisje, de randen en de naam, tot drie regels in de letter van de klant.
    val erboven = with(LocalDensity.current) { 120.dp + 120.sp.toDp() }
    if (!zonderUitleg) {
        // De hoge past in het blad, met de bediening in beeld.
        Box(Modifier.padding(top = 14.dp).fillMaxWidth(), Alignment.TopCenter) {
            // De andere vorm (een vouwtelefoon gaat open) is een ander bestand: dat krijgt een eigen speler.
            key(hoog) { Film(model.adres(video.uitlegPad(hoog)), false, Modifier.heightIn(max = (hoogte - erboven).coerceAtLeast(240.dp)).aspectRatio(if (hoog) 9f / 16 else 16f / 9).clip(RoundedCornerShape(14.dp))) { zonderUitleg = true } }
        }
        return
    }
    /** `null` terwijl ze laadt, leeg als dat niet lukte. */
    var kort by remember(video, poging) { mutableStateOf<String?>(null) }
    LaunchedEffect(video, poging) { kort = model.film(video.kortPad)?.let { "file://${it.path}" }.orEmpty() }
    if (kort == "") LaadtNiet { poging++ } else Vierkant(Color.White) { kort?.let { Film(it, true, Modifier.fillMaxSize()) { kort = "" } } ?: Draaier() }
}

/** Zonder eigen video: het figuur dat de oefening voordoet. */
@Composable
private fun Voordoen(model: TrainingModel, o: Oefening) {
    var poging by remember(o.id) { mutableIntStateOf(0) }
    var laadt by remember(o.id, poging) { mutableStateOf(true) }
    val figuur by produceState<OefenFiguur?>(null, o.id, poging) { value = model.figuur(o); laadt = false }
    if (figuur == null && !laadt) LaadtNiet { poging++ } else Vierkant(TrainingKleur.vak) { figuur?.let { Figuur(it, Modifier.fillMaxSize().padding(12.dp)) } ?: Draaier() }
}

@Composable
private fun LaadtNiet(opnieuw: () -> Unit) = Box(Modifier.padding(top = 14.dp)) { PaginaFout(t("De uitleg laadt niet. Kijk je verbinding na en probeer opnieuw."), opnieuw = opnieuw) }

@Composable
private fun Vierkant(achter: Color, inhoud: @Composable () -> Unit) = Box(Modifier.padding(top = 14.dp).fillMaxWidth(), Alignment.Center) {
    Box(Modifier.widthIn(max = 320.dp).fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(14.dp)).background(achter), Alignment.Center) { inhoud() }
}

@Composable
private fun Lijst(kop: String, regels: List<String>, teken: (Int) -> String) {
    if (regels.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Tekst(kop, 16.sp, Modifier.padding(top = 4.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 22.sp)
        regels.forEachIndexed { i, r -> Row(Modifier.semantics(mergeDescendants = true) { }) { Tekst(teken(i), 16.sp, Modifier.widthIn(min = 26.dp), Kleur.accent, FontWeight.SemiBold, regel = 23.sp); Tekst(r, 16.sp, Modifier.weight(1f), regel = 23.sp) } }
    }
}

/**
 * Een oefening kiezen. Met `huidig` is het een andere voor vandaag: de oefeningen die erop lijken staan bovenaan, daaronder
 * zoek je in de volledige lijst. Zonder is het er een om toe te voegen.
 */
@Composable
fun OefeningKiezer(model: TrainingModel, huidig: Oefening?, sluit: () -> Unit, kies: (Oefening) -> Unit) {
    var vraag by rememberSaveable { mutableStateOf("") }
    var poging by remember { mutableIntStateOf(0) }
    /** Leeg terwijl de lijst laadt; een lege lijst als ze niet laadde. */
    val lijst by produceState<List<Oefening>?>(null, poging) { value = null; value = model.kiesbaar().orEmpty() }
    val treffers by produceState<List<Oefening>?>(null, lijst, vraag) {
        val anderen = lijst?.filter { it.id != huidig?.id } ?: return@produceState
        value = withContext(Dispatchers.Default) {
            when {
                vraag.isNotBlank() -> TrainingZoek.zoek(anderen, vraag)
                // Zonder zoekvraag: eerst dezelfde spiergroep, want daar zit het alternatief meestal.
                huidig != null -> anderen.partition { it.spiergroep == huidig.spiergroep }.let { it.first + it.second }
                else -> anderen
            }.take(60)
        }
    }
    // Alleen wat ook in de lijst staat om te kiezen.
    val gelijk = remember(lijst, huidig) { val ids = lijst.orEmpty().map { it.id }.toSet(); huidig?.let { h -> model.boek.gelijk(h.id).filter { it.id in ids } }.orEmpty() }
    val bron = remember { MutableInteractionSource() }
    val zoekt by bron.collectIsFocusedAsState()

    @Composable fun rij(o: Oefening) = TrainRij(o.naam, TrainingTekst.spieren(o), links = { OefenBeeldje(model, o, 52.dp) }) { kies(o) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 18.dp, end = 18.dp, bottom = 28.dp)) {
        item("kop") {
            BladKop(sluit, if (huidig == null) t("Oefening toevoegen") else t("Wissel oefening"))
            if (huidig != null) Tekst(t("In plaats van {naam}, enkel vandaag.", "naam" to huidig.naam), 16.sp, Modifier.padding(top = 4.dp), Kleur.dim, regel = 22.sp)
        }
        // Terwijl je zoekt, maken de voorstellen plaats voor wat je vindt.
        if (gelijk.isNotEmpty() && !zoekt && vraag.isEmpty()) {
            item("gelijk") { Tekst(t("Lijkt hierop"), 16.sp, Modifier.padding(top = 20.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 22.sp) }
            items(gelijk, { "gelijk-${it.id}" }) { rij(it) }
        }
        item("zoek") {
            BasicTextField(
                vraag, { vraag = it.take(80) }, Modifier.padding(top = 20.dp, bottom = 4.dp).fillMaxWidth().typVeeg(vraag.isNotEmpty()).semantics { contentDescription = t("Zoek een oefening op naam, spier of materiaal") }, singleLine = true, interactionSource = bron,
                textStyle = TextStyle(Kleur.tekst, 16.sp, fontFamily = Letter.tekst), cursorBrush = SolidColor(Kleur.accent), keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
                decorationBox = { veld ->
                    val vorm = RoundedCornerShape(12.dp)
                    Row(Modifier.fillMaxWidth().clip(vorm).background(TrainingKleur.vak).border(if (zoekt) 2.dp else 1.dp, if (zoekt) Kleur.accent else TrainingKleur.vakRand, vorm).heightIn(min = 50.dp).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).padding(vertical = 12.dp), Alignment.CenterStart) { if (vraag.isEmpty()) Tekst(t("Zoek op naam, spier of materiaal"), 16.sp, Modifier.clearAndSetSemantics { }, TrainingKleur.dimmer, regel = 21.sp); Box(Modifier.fillMaxWidth()) { veld() } }
                        if (vraag.isNotEmpty()) Box(Modifier.size(48.dp).clickable(role = Role.Button) { vraag = "" }.semantics { contentDescription = t("Zoekveld leegmaken") }, Alignment.Center) { Kruis(Kleur.dim, 13f) }
                        else Ruimte(breed = 14)
                    }
                },
            )
        }
        when {
            lijst == null || lijst!!.isNotEmpty() && treffers == null -> item("laadt") { Box(Modifier.fillMaxWidth().padding(28.dp), Alignment.Center) { Draaier() } }
            lijst!!.isEmpty() -> item("fout") { Box(Modifier.padding(top = 12.dp)) { PaginaFout(t("De oefeningen laden niet. Kijk je verbinding na en probeer opnieuw.")) { poging++ } } }
            treffers!!.isEmpty() -> item("niets") { Tekst(t("Niets gevonden. Probeer een ander woord, bijvoorbeeld een spier of een toestel."), 16.sp, Modifier.padding(vertical = 20.dp), Kleur.dim, regel = 23.sp) }
            else -> items(treffers!!, { it.id }) { rij(it) }
        }
    }
}

/** Het blad na een afgeronde training. De cijfers en de records komen van de server, gelijk aan de web-app. */
@Composable
fun KlaarBlad(model: TrainingModel, rij: JsonElement, sluit: () -> Unit) {
    val sets = rij["data"]["sets"].lijst
    val cijfers by produceState<JsonElement?>(null, rij) { value = rij["id"].id?.let { model.cijfers(it) } }
    // Tot de server antwoordt: wat de app zelf uit de bewaarde rij kan tellen.
    val aantal = cijfers["oefeningen"].getal?.toInt() ?: sets.distinctBy { it["exercise_id"].tekst }.size
    val volume = cijfers["volume"].getal ?: sets.sumOf { (it["reps"].getal ?: 0.0) * (it["weight_kg"].getal ?: 0.0) }
    val records = cijfers["records"].lijst
    BladInhoud(sluit, rij["data"]["workout_name"].tekst ?: t("Training"), t("Training afgerond"), { GeleKnop(t("Klaar"), tik = sluit) }) {
        // Zonder verbinding (geen id van de server): de training staat op het toestel en gaat vanzelf mee.
        if (rij["id"] == null) Tekst(Wachtrij.wachtTekst("workout_logs"), 15.sp, Modifier.padding(top = 10.dp, bottom = 4.dp).fillMaxWidth().kaart(rond = 12.dp).padding(14.dp, 11.dp), regel = 21.sp)
        Tekst(meervoud(aantal, "{n} oefening gedaan", "{n} oefeningen gedaan"), 16.sp, Modifier.padding(top = 4.dp), Kleur.dim, regel = 22.sp)
        if (volume > 0) Tekst(buildAnnotatedString { append(t("Totaal volume")); append(" "); withStyle(SpanStyle(Kleur.accent, fontWeight = FontWeight.SemiBold)) { append(t("{n} kg", "n" to TrainingTekst.nl(Math.round(volume).toDouble()))) } }, 16.sp, Modifier.padding(top = 2.dp), Kleur.dim, regel = 22.sp)
        if (records.isNotEmpty()) Column(Modifier.padding(top = 14.dp).fillMaxWidth().border(1.dp, Kleur.accent, RoundedCornerShape(12.dp)).padding(14.dp, 12.dp), Arrangement.spacedBy(10.dp)) {
            Tekst(if (records.size == 1) t("Nieuw record") else t("{n} nieuwe records", "n" to records.size), 16.sp, Modifier.semantics { heading() }, Kleur.accent, FontWeight.SemiBold, regel = 22.sp)
            records.take(6).forEach { r ->
                Column(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(2.dp)) {
                    Tekst(r["naam"].tekst.orEmpty(), 16.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
                    r["regels"].lijst.forEach { Tekst(samen(TrainingTekst.record(it)), 15.sp, regel = 21.sp) }
                }
            }
            if (records.size > 6) Tekst(meervoud(records.size - 6, "en nog {n} oefening met een record", "en nog {n} oefeningen met een record"), 15.sp, kleur = Kleur.dim, regel = 21.sp)
        }
        Column(Modifier.padding(top = 12.dp)) {
            val perOefening = sets.groupBy { it["exercise_name"].tekst.orEmpty() }.entries.toList()
            perOefening.forEachIndexed { i, (naam, lijst) ->
                Column((if (i < perOefening.lastIndex) Modifier.lijnEronder() else Modifier).fillMaxWidth().padding(vertical = 11.dp).semantics(mergeDescendants = true) { }, Arrangement.spacedBy(3.dp)) {
                    Tekst(naam, 16.sp, gewicht = FontWeight.SemiBold, regel = 22.sp); Tekst(samen(TrainingTekst.sets(lijst)), 15.sp, kleur = Kleur.dim, regel = 21.sp)
                }
            }
        }
    }
}
