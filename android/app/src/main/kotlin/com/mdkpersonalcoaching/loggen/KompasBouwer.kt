// De bouwer van een eigen schema (nr. 33, coach/schema-gsm.js in de web-app). Eén ding per scherm: het schema met een rij
// per training, een training met een rij per oefening, en per oefening een blad met sets, herhalingen, kg en hoe zwaar.
// Wat je typt staat meteen in het schema; onderaan staat altijd of het al bewaard is.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject

/** `hier`: het schema zelf, of een training daarin (KompasModel.plek). Tijdens een veeg staan ze allebei even in beeld. */
@Composable
fun KompasBouwer(kern: Kern, model: KompasModel, k: KompasConcept, hier: String, terug: () -> Unit) {
    val w = k.trainingen.firstOrNull { it.sleutel == hier.substringAfter('/') }
    key(w?.sleutel) {
        val rol = rememberScrollState()
        if (w == null) PaginaMetTerug(k.naam, t("Mijn schema’s"), terug, { Balk(model) }, if (k.data["proposal"].tekst == "ai") t("Voorstel van Kompas") else null, rol) {
            MeerMelding(model.melding, Modifier.padding(vertical = 2.dp)) { model.melding = it }
            if (k.trainingen.isEmpty()) Leeg(t("Nog geen trainingen in dit schema."))
            Rijen(kern, model, rol, k.trainingen.map { training ->
                val n = training.oefeningen.size; val mist = n == 0 || training.oefeningen.any { KompasRegels.oefeningFout(it.data) != null }
                val regel = if (n == 0) t("Nog geen oefeningen") else if (mist) t("Nog iets in te vullen") else listOfNotNull(training.focus, meervoud(n, "{n} oefening", "{n} oefeningen")).joinToString(", ")
                KompasRij(training.sleutel, training.naam, TrainingTekst.hoofdletter(regel), mist) { model.naar(training.sleutel) }
            })
            Knoppen(model, "+ " + t("Training toevoegen"), k.trainingen.size, model::trainingErbij)
            if (!model.schuift) TrainRij(t("Naam wijzigen"), null, 56.dp) { model.blad = KompasBlad.Schema() }
        }
        else PaginaMetTerug(w.naam, k.naam, terug, { Balk(model) }, TrainingTekst.hoofdletter(listOfNotNull(w.focus, w.data["duration_min"].getal?.let { t("ongeveer {n} minuten", "n" to TrainingTekst.nl(it)) }).joinToString(", ")), rol) {
            if (w.oefeningen.isEmpty()) Leeg(t("Nog geen oefeningen in deze training."))
            Rijen(kern, model, rol, w.oefeningen.map { x ->
                val fout = KompasRegels.oefeningFout(x.data)?.second
                KompasRij(x.sleutel, x.naam, fout ?: KompasRegels.zin(x.data), fout != null, x.id) { model.blad = KompasBlad.Oefening(x.sleutel) }
            })
            Knoppen(model, t("+ Oefening toevoegen"), w.oefeningen.size) { model.blad = KompasBlad.Kiezen() }
            if (!model.schuift) {
                TrainRij(t("Naam en focus"), null, 56.dp) { model.blad = KompasBlad.Training() }
                if (k.trainingen.size > 1) TrainLink(t("Training verwijderen"), kleur = Kleur.fout, tik = model::wisTraining)
            }
        }
    }
}

private val KompasTraining.focus get() = data["workout_focus"].tekst?.trim()?.ifEmpty { null }

@Composable
private fun Leeg(tekst: String) = Tekst(tekst, 16.sp, kleur = Kleur.dim, regel = 23.sp)

// --- de rijen

/** `mist`: er is nog iets in te vullen; de regel zegt wat. `beeld`: de oefening waarvan het beeld ervoor staat. */
private class KompasRij(val sleutel: String, val naam: String, val regel: String, val mist: Boolean, val beeld: String? = null, val tik: () -> Unit)

@Composable
private fun Rijen(kern: Kern, model: KompasModel, rol: ScrollState, rijen: List<KompasRij>) = Column {
    val hoogte = remember { mutableMapOf<String, Int>() }
    val scope = rememberCoroutineScope()
    rijen.forEachIndexed { i, rij ->
        key(rij.sleutel) {
            if (!model.schuift) TrainRij(
                rij.naam, rij.regel.takeIf { !rij.mist }, 78.dp, links = rij.beeld?.let { { KompasBeeld(kern, it) } },
                onder = if (rij.mist) ({ Tekst(samen(rij.regel), 15.sp, kleur = Kleur.accent, regel = 20.sp) }) else null, tik = rij.tik,
            )
            else SchuifRij(kern, rij, i, rijen.size, rij.sleutel == model.verschoven, Modifier.onSizeChanged { hoogte[rij.sleutel] = it.height }) { stap ->
                val buur = hoogte[rijen[i + stap].sleutel] ?: 0
                model.verschuif(rij.sleutel, stap)
                // De rij blijft onder je vinger: nog eens tikken schuift dezelfde rij verder.
                scope.launch { rol.scrollBy((stap * buur).toFloat()) }
            }
        }
    }
}

@Composable
private fun SchuifRij(kern: Kern, rij: KompasRij, i: Int, aantal: Int, net: Boolean, modifier: Modifier, schuif: (Int) -> Unit) = Row(
    modifier.fillMaxWidth().background(if (net) Kleur.accent.copy(alpha = 0.08f) else Color.Transparent)
        .drawBehind { drawRect(TrainingKleur.lijn, Offset(0f, size.height - 1.dp.toPx()), size.copy(height = 1.dp.toPx())) }.heightIn(min = 78.dp).padding(vertical = 9.dp),
    Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
) {
    if (rij.beeld != null && !krap()) KompasBeeld(kern, rij.beeld)
    Column(Modifier.weight(1f).semantics(mergeDescendants = true) { stateDescription = t("plaats {n} van {totaal}", "n" to i + 1, "totaal" to aantal); if (net) liveRegion = LiveRegionMode.Polite }, Arrangement.spacedBy(3.dp)) {
        Tekst(rij.naam, 17.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
        Tekst(samen(rij.regel), 15.sp, kleur = if (rij.mist) Kleur.accent else Kleur.dim, regel = 20.sp)
    }
    Row {
        Schuif(t("{naam} omhoog", "naam" to rij.naam), i > 0, omhoog = true) { schuif(-1) }
        Schuif(t("{naam} omlaag", "naam" to rij.naam), i < aantal - 1, omhoog = false) { schuif(1) }
    }
}

@Composable
private fun Schuif(label: String, aan: Boolean, omhoog: Boolean, tik: () -> Unit) = Box(
    Modifier.size(48.dp).alpha(if (aan) 1f else 0.3f).clip(RoundedCornerShape(10.dp)).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = label }, Alignment.Center,
) { KompasPijl(if (omhoog) Modifier.rotate(180f) else Modifier) }

/** Iets toevoegen, en zodra er twee zijn ook de volgorde wijzigen. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Knoppen(model: KompasModel, erbij: String, aantal: Int, doe: () -> Unit) = FlowRow(Modifier.padding(vertical = 6.dp).fillMaxWidth(), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
    if (!model.schuift) KaartNee(erbij, tik = doe)
    if (aantal > 1) KaartNee(if (model.schuift) t("Klaar") else t("Volgorde")) { model.volgorde = !model.volgorde }
}

/** Staan de rijen open om te verschuiven? Dat is altijd de pagina waar je bent, niet die eronder. */
private val KompasModel.schuift @Composable get() = volgorde && !LocalOnder.current

// --- de balk onderaan

@Composable
private fun Balk(model: KompasModel) = Column(Modifier.fillMaxWidth().background(Color(0xFF151515)).drawBehind { drawRect(TrainingKleur.lijn, size = size.copy(height = 1.dp.toPx())) }) {
    model.weg?.let { weg ->
        LaunchedEffect(weg) { delay(6000); if (model.weg === weg) model.weg = null }
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 4.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Tekst(t("{naam} verwijderd", "naam" to weg.naam), 15.sp, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, regel = 20.sp)
            TrainLink(t("Zet terug"), kleur = Kleur.accent, tik = model::zetTerug)
        }
    }
    val open = model.nieuw || model.gewijzigd; val fout = model.bewaarFout
    Row(Modifier.fillMaxWidth().padding(16.dp, 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Tekst(
            fout ?: if (model.bezig) t("Bewaren…") else if (open) t("Nog niet bewaard") else t("Alles is bewaard"), 15.sp,
            Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite; if (fout != null) contentDescription = t("Fout: {tekst}", "tekst" to fout) }, if (fout != null) Kleur.fout else if (open) Kleur.accent else Kleur.dim, regel = 20.sp,
        )
        KleineKnop(t("Bewaren"), open && !model.bezig, Modifier.widthIn(min = 132.dp), model::bewaar)
    }
}

// --- de bladen

private class KompasVak(val veld: String, val label: String, val hint: String = "", val soort: KeyboardType = KeyboardType.Text, val max: Int = 120, val regels: Int = 1)

/** Alles wat over de bouwer ligt. Staat buiten de pagina's, zodat een blad er maar één keer is. */
@Composable
fun KompasBladen(kern: Kern, model: KompasModel, k: KompasConcept, w: KompasTraining?) {
    val sluit = { model.blad = null }
    val blad = model.blad
    // Wie een oefening wisselt, vindt haar blad terug onder de bibliotheek.
    val oefening = (blad as? KompasBlad.Oefening)?.sleutel ?: (blad as? KompasBlad.Kiezen)?.vervangt
    w?.oefeningen?.firstOrNull { it.sleutel == oefening }?.let { x -> key(x.sleutel) {
        // Een eigen oefening, of een zonder naam: dan staat de naam er ook bij om aan te passen.
        val eigen = x.id.startsWith("custom:") || x.data["exercise_name"].tekst.isNullOrBlank()
        val focus = LocalFocusManager.current
        VakkenBlad(
            x.naam, x.data, (blad as? KompasBlad.Oefening)?.fout, listOfNotNull(
                if (eigen) listOf(KompasVak("exercise_name", t("Naam"))) else null,
                listOf(KompasVak("sets", t("Sets"), soort = KeyboardType.Number, max = 12), KompasVak("reps_target", t("Herhalingen"), max = 40)),
                listOf(KompasVak("weight_target_kg", t("Kg"), soort = KeyboardType.Decimal, max = 12), KompasVak("rpe_target", t("Hoe zwaar"), t("1 tot 10"), KeyboardType.Decimal, 12)),
                listOf(KompasVak("notes", t("Notitie"), max = 2000, regels = 2)),
            ), sluit, { veld, tekst -> model.zetOefening(x.sleutel, veld, tekst) }, { KompasBeeld(kern, x.id, 52.dp) },
        ) {
            // Eerst het toetsenbord dicht: anders springt het blad na het kiezen terug naar het veld waar je laatst typte.
            val andere = @Composable { Knop(t("Wissel oefening")) { focus.clearFocus(); model.blad = KompasBlad.Kiezen(x.sleutel) } }
            val weg = @Composable { Knop(t("Verwijderen"), rood = true) { sluit(); model.wisOefening(x.sleutel) } }
            if (krap()) { andere(); weg() } else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { Box(Modifier.weight(1f)) { andere() }; Box(Modifier.weight(1f)) { weg() } }
        }
    } }
    when (blad) {
        null, is KompasBlad.Oefening -> { }
        is KompasBlad.Weggaan -> VraagBlad(sluit, t("Stoppen zonder te bewaren?")) {
            Tekst(t("Wat je aan dit schema wijzigde, gaat verloren."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
            GeleKnop(t("Verder bouwen"), tik = sluit)
            Knop(t("Niet bewaren"), rood = true, tik = model::sluit)
        }
        is KompasBlad.Schema -> VakkenBlad(t("Naam wijzigen"), k.data, blad.fout, listOf(listOf(KompasVak("program_name", t("Naam")))), sluit, model::zetSchema)
        is KompasBlad.Training -> if (w != null) VakkenBlad(
            t("Naam en focus"), w.data, blad.fout, listOf(listOf(KompasVak("workout_name", t("Naam"))), listOf(KompasVak("workout_focus", t("Focus (optioneel)"), max = 1000))), sluit, model::zetTraining,
        )
        is KompasBlad.Kiezen -> (if (blad.vervangt == null) t("Oefening toevoegen") else t("Wissel oefening")).let { titel ->
            val terug = { model.blad = blad.vervangt?.let { KompasBlad.Oefening(it) } }
            Blad(terug, titel) { Bibliotheek(kern, model.catalogus, titel, terug) { model.kies(it, blad.vervangt) } }
        }
    }
}

/**
 * Een blad met vakken die meteen in het schema schrijven. "Klaar" sluit pas als alles klopt; ernaast tikken mag altijd.
 * `fout`: het vak waar de klant naartoe gebracht wordt omdat er nog iets ontbreekt.
 */
@Composable
private fun VakkenBlad(
    titel: String, data: JsonObject, fout: String?, rijen: List<List<KompasVak>>, sluit: () -> Unit, zet: (String, String) -> Unit, links: (@Composable () -> Unit)? = null, onder: (@Composable ColumnScope.() -> Unit)? = null,
) = Blad(sluit, titel, laag = true) {
    val vakken = rijen.flatten()
    val getypt = remember { mutableStateMapOf<String, String>().apply { vakken.forEach { put(it.veld, KompasRegels.toon(it.veld, data[it.veld])) } } }
    val fouten = remember { mutableStateMapOf<String, String>() }
    val focus = remember { vakken.associate { it.veld to FocusRequester() } }
    fun klopt(veld: String): Boolean {
        val melding = KompasRegels.vakFout(veld, KompasRegels.lees(veld, getypt[veld].orEmpty()))
        if (melding == null) fouten.remove(veld) else fouten[veld] = melding
        return melding == null
    }
    LaunchedEffect(fout) { if (fout != null) { klopt(fout); focus[fout]?.requestFocus() } }

    @Composable fun vak(v: KompasVak, modifier: Modifier) = Column(modifier, Arrangement.spacedBy(5.dp)) {
        val melding = fouten[v.veld]
        var erin by remember { mutableStateOf(false) }
        Tekst(v.label, 15.sp, Modifier.clearAndSetSemantics { }, regel = 20.sp)
        VoedingVeld(
            getypt[v.veld].orEmpty(), v.label, Modifier.focusRequester(focus.getValue(v.veld)).onFocusChanged { if (erin && !it.isFocused) klopt(v.veld); erin = it.isFocused }.semantics { if (melding != null) error(melding) },
            v.hint, v.soort, regels = v.regels,
        ) { nieuw -> val tekst = nieuw.take(v.max); getypt[v.veld] = tekst; zet(v.veld, tekst); if (v.veld in fouten) klopt(v.veld) }
        if (melding != null) Tekst(melding, 14.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Kleur.fout, regel = 19.sp)
    }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, bottom = 20.dp), Arrangement.spacedBy(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) { links?.invoke(); Tekst(titel, 20.sp, Modifier.weight(1f).semantics { heading() }, gewicht = FontWeight.Bold, regel = 26.sp) }
        val smal = krap()
        rijen.forEach { rij -> if (rij.size == 1 || smal) rij.forEach { vak(it, Modifier.fillMaxWidth()) } else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { rij.forEach { vak(it, Modifier.weight(1f)) } } }
        GeleKnop(t("Klaar")) { val eerste = vakken.filterNot { klopt(it.veld) }.firstOrNull(); if (eerste == null) sluit() else focus.getValue(eerste.veld).requestFocus() }
        onder?.invoke(this)
    }
}

// --- de oefenbibliotheek

private const val TREFFERS = 40

/** De oefeningen om uit te kiezen: zoeken, en filteren op spiergroep en materiaal. */
@Composable
private fun Bibliotheek(kern: Kern, catalogus: List<Oefening>, titel: String, sluit: () -> Unit, kies: (Oefening) -> Unit) {
    var vraag by rememberSaveable { mutableStateOf("") }
    var spier by rememberSaveable { mutableStateOf("") }
    var materiaal by rememberSaveable { mutableStateOf("") }
    /** Welk van de twee filters openstaat. */
    var filter by rememberSaveable { mutableStateOf("") }
    val lijst by produceState(catalogus, vraag, spier, materiaal) {
        value = withContext(Dispatchers.Default) { TrainingZoek.zoek(catalogus.filter { (spier.isEmpty() || it.spiergroep == spier) && (materiaal.isEmpty() || it.materiaal == materiaal) }, vraag) }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 18.dp, end = 18.dp, bottom = 28.dp)) {
        item("kop") { BladKop(sluit, titel) }
        item("zoek") {
            Column(Modifier.padding(top = 12.dp), Arrangement.spacedBy(12.dp)) {
                VoedingVeld(vraag, t("Zoek een oefening"), hint = t("Naam, spier of materiaal"), zoek = { }) { vraag = it.take(80) }
                val spieren = @Composable { m: Modifier -> Filter(t("Spiergroep"), spier, m) { filter = "spier" } }
                val soorten = @Composable { m: Modifier -> Filter(t("Materiaal"), materiaal, m) { filter = "materiaal" } }
                if (krap()) { spieren(Modifier); soorten(Modifier) } else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { spieren(Modifier.weight(1f)); soorten(Modifier.weight(1f)) }
                Tekst(if (lijst.size == 1) t("1 oefening") else t("{n} oefeningen", "n" to TrainingTekst.nl(lijst.size.toDouble())), 15.sp, kleur = Kleur.dim, regel = 20.sp)
            }
        }
        if (lijst.isEmpty()) item("niets") {
            Tekst(t("Geen oefening gevonden."), 16.sp, Modifier.padding(top = 10.dp), regel = 23.sp)
            PaginaLink(t("Alle oefeningen tonen")) { vraag = ""; spier = ""; materiaal = "" }
        }
        items(lijst.take(TREFFERS), { it.id }) { o -> val spieren = TrainingTekst.spieren(o); TrainRij(o.naam, spieren, label = listOfNotNull(t("{naam} toevoegen", "naam" to o.naam), spieren).joinToString(", "), links = { KompasBeeld(kern, o.id, 52.dp) }) { kies(o) } }
        if (lijst.size > TREFFERS) item("meer") { Tekst(t("Zoek op naam, spier of materiaal om de rest te vinden."), 15.sp, Modifier.padding(top = 14.dp), Kleur.dim, regel = 21.sp) }
    }
    if (filter.isNotEmpty()) {
        val opSpier = filter == "spier"
        val nu = if (opSpier) spier else materiaal
        fun zet(waarde: String) { if (opSpier) spier = waarde else materiaal = waarde; filter = "" }
        VraagBlad({ filter = "" }, if (opSpier) t("Spiergroep") else t("Materiaal")) {
            val keuzes = remember(opSpier) { catalogus.mapNotNull { o -> (if (opSpier) o.spiergroep else o.materiaal)?.ifEmpty { null } }.distinct().map { it to KompasRegels.keuzeNaam(it) }.sortedBy { it.second } }
            KompasRadio(t("Alle"), nu.isEmpty()) { zet("") }
            keuzes.forEach { (waarde, naam) -> KompasRadio(naam, waarde == nu) { zet(waarde) } }
        }
    }
}

@Composable
private fun Filter(label: String, waarde: String, modifier: Modifier, tik: () -> Unit) = Column(modifier, Arrangement.spacedBy(5.dp)) {
    val naam = if (waarde.isEmpty()) t("Alle") else KompasRegels.keuzeNaam(waarde); val vorm = RoundedCornerShape(12.dp)
    Tekst(label, 15.sp, Modifier.clearAndSetSemantics { }, regel = 20.sp)
    Row(
        Modifier.fillMaxWidth().clip(vorm).background(Kleur.veld).border(1.dp, if (waarde.isEmpty()) Kleur.lijn else Kleur.accent, vorm).clickable(role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(14.dp, 8.dp)
            .semantics(mergeDescendants = true) { contentDescription = t("{veld}: {waarde}", "veld" to label, "waarde" to naam) },
        Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
    ) { Tekst(naam, 16.sp, Modifier.weight(1f).clearAndSetSemantics { }, regel = 21.sp); KompasPijl() }
}

/** Het beeld van een oefening uit haar eigen video, met afgeronde hoeken. Is er geen, dan een halter in lijnen. */
@Composable
private fun KompasBeeld(kern: Kern, id: String, zijde: Dp = 58.dp) {
    val beeld by produceState(kern.oefenlijst.beeldNu(id), id) { value = kern.oefenlijst.beeldNu(id) ?: kern.oefenlijst.beeld(id) }
    val vorm = RoundedCornerShape(zijde * 0.21f); val nu = beeld
    if (nu != null) Image(nu, null, Modifier.size(zijde).clip(vorm).background(Color.White))
    else Box(Modifier.size(zijde).clip(vorm).background(TrainingKleur.vak).border(1.dp, TrainingKleur.vakRand, vorm), Alignment.Center) { Image(painterResource(R.drawable.menu_training), null, Modifier.fillMaxSize(0.42f), colorFilter = ColorFilter.tint(TrainingKleur.dimmer)) }
}
