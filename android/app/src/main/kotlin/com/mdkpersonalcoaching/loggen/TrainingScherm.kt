// Het tabblad Training (schetsen van 22/12/2026, blokjes van 23/12/2026):
//   - de eerste pagina: met één programma zie je meteen je volgende training, met meer programma's kies je er eerst een;
//   - één programma: je volgende training met Start, en daaronder een blokje per andere training;
//   - de training zelf. Een oefening openen toont het blad om sets te loggen (OefenBlad.kt); wat je invult blijft op het
//     toestel staan tot je afrondt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

/**
 * `pad` is leeg (de eerste pagina), het id van een programma, of dat plus het id van een training. Een derde stuk is de
 * dag waarop die training begon (OpenTraining.pad); zonder is het vandaag. De weg terug staat in Navigatie.kt.
 */
@Composable
fun TrainingTab(kern: Kern, pad: List<String>, ga: (List<String>) -> Unit, naarDagboek: () -> Unit, naarVandaag: () -> Unit) {
    val wie = kern.sessie.tokens?.userId.orEmpty()
    val model = viewModel(key = "workouts-$wie") { WorkoutsModel(kern) }
    val via = pad.takeWhile { it == ALLE }; val ids = pad.drop(via.size)
    val programma = model.programmas.firstOrNull { it.id == ids.getOrNull(0) }
    val workout = programma?.workouts?.firstOrNull { it.id == ids.getOrNull(1) }
    // In een training zelf valt er hier niets te verversen: die leest haar eigen sets.
    LifecycleResumeEffect(model) { if (workout == null) model.laad(); onPauseOrDispose { } }
    val ouder = Pagina(Tab.TRAINING, pad).ouder?.pad.orEmpty()
    val terug = { ga(ouder) }
    val terugNaar = if (ouder.isEmpty()) t("Training") else if (ouder == listOf(ALLE)) t("Alle programma’s") else programma?.naam.orEmpty()
    when {
        workout != null -> {
            val vandaag = rememberSaveable(workout.id) { Opmaak.vandaag() }
            val datum = ids.getOrNull(2) ?: vandaag
            WorkoutScherm(viewModel(key = "training-$wie-${programma.id}-${workout.id}-$datum") { TrainingModel(kern, workout, datum) }, terugNaar, terug) { ga(emptyList()); naarVandaag() }
        }
        programma != null -> PaginaMetTerug(programma.naam, terugNaar, terug) { Keuze(programma, model.logs) { ga(via + listOf(programma.id, it.id)) } }
        via.isNotEmpty() && model.programmas.isNotEmpty() -> PaginaMetTerug(t("Alle programma’s"), t("Training"), terug) { ProgrammaLijst(model.programmas) { ga(via + it.id) } }
        else -> {
            val enige = model.programmas.singleOrNull()
            PaginaMetTerug(t("Training"), null, naarVandaag, onder = enige?.naam) {
                KopieRegel(model.standVan)
                when {
                    !model.geladen -> Tekst(t("Je programma’s laden…"), 16.sp, kleur = Kleur.dim)
                    model.programmas.isEmpty() -> {
                        val fout = model.fout
                        if (fout != null) PaginaFout(t("Je programma laadt niet. {reden}", "reden" to fout), model.bezig, model::laad)
                        else KompasIngang(kern, ga) { LeegKaart(t("Je coach zet je programma hier klaar."), t("Vul intussen je dagboek in"), naarDagboek) }
                    }
                    else -> {
                        // De programma's staan er nog van vorige keer, maar opnieuw lezen lukte niet.
                        FoutRegel(model.fout)
                        if (enige == null) ProgrammaLijst(model.programmas) { ga(listOf(it.id)) }
                        else {
                            // Met één programma staan zijn trainingen hier al: met haar dag erbij gaat de weg terug ook naar hier.
                            Keuze(enige, model.logs) { ga(listOf(enige.id, it.id, Opmaak.vandaag())) }
                            PaginaLink(t("Alle programma’s")) { ga(listOf(ALLE)) }
                        }
                        KompasIngang(kern, ga)
                    }
                }
            }
        }
    }
}

/** Per programma een blokje met een gele rand (Max, 23/12/2026: een lijst met enkel tekst was saai). */
@Composable
private fun ProgrammaLijst(programmas: List<Programma>, kies: (Programma) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
    programmas.forEach { p ->
        val aantal = meervoud(p.workouts.size, "1 training", "{n} trainingen")
        TrainBlokje("${p.naam}, $aantal", Kleur.accent, 18.dp, { kies(p) }) {
            Column(Modifier.fillMaxWidth().padding(20.dp), Arrangement.spacedBy(8.dp)) {
                Tekst(aantal.uppercase(Taal.locale), 13.sp, kleur = Kleur.accent, gewicht = FontWeight.Bold, ruimte = 1.8.sp, regel = 18.sp)
                WoordKop(p.naam, 32.sp, Modifier.lucht(32.sp), regels = 4, glans = WIT)
            }
        }
    }
}

/** Je volgende training met één knop, en daaronder de andere van dit programma met de dag waarop je ze laatst deed. */
@Composable
private fun Keuze(programma: Programma, logs: List<TrainingLog>, kies: (Workout) -> Unit) {
    val volgende = TrainingRegels.volgende(programma, logs)
    if (volgende == null) { Tekst(t("Je coach zet je trainingen hier klaar."), 16.sp, kleur = Kleur.dim, regel = 23.sp); return }
    Column(Modifier.padding(top = 8.dp).fillMaxWidth().kaart(TrainingKleur.volgende).padding(18.dp), Arrangement.spacedBy(2.dp)) {
        Tekst(t("Je volgende training"), 14.sp, kleur = Kleur.dim, regel = 19.sp)
        WoordKop(volgende.naam, 34.sp, Modifier.padding(top = 2.dp, bottom = 4.dp).lucht(34.sp), regels = 4, glans = WIT)
        volgende.focus?.let { Tekst(it, 16.sp, regel = 22.sp) }
        Tekst(samen(TrainingTekst.omvang(volgende)), 16.sp, Modifier.padding(bottom = 12.dp), Kleur.dim, regel = 22.sp)
        GeleKnop(t("Start"), naam = t("Start {training}", "training" to volgende.naam)) { kies(volgende) }
    }
    val andere = programma.workouts - volgende
    if (andere.isEmpty()) return
    Tekst(t("Liever een andere?"), 16.sp, Modifier.padding(top = 16.dp, bottom = 2.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 22.sp)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        andere.forEach { training ->
            val regel = TrainingTekst.laatst(training, logs)
            TrainBlokje(listOfNotNull(training.naam, regel).joinToString(", "), Kleur.kaartRand, 16.dp, { kies(training) }) {
                Row(Modifier.fillMaxWidth().padding(18.dp, 15.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), Arrangement.spacedBy(5.dp)) {
                        WoordKop(training.naam, 26.sp, Modifier.lucht(26.sp), regels = 4, glans = WIT)
                        if (!regel.isNullOrEmpty()) Tekst(samen(regel), 15.sp, kleur = Kleur.dim, regel = 20.sp)
                    }
                    TrainPijl()
                }
            }
        }
    }
}

private val WIT = SolidColor(Kleur.tekst)

// --- de training zelf

@Composable
private fun WorkoutScherm(model: TrainingModel, terugNaar: String, terug: () -> Unit, naarVandaag: () -> Unit) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var kiesExtra by rememberSaveable { mutableStateOf(false) }

    val begonnen = if (model.datum == Opmaak.vandaag()) null else t("Begonnen op {dag}", "dag" to Opmaak.datumInZin(model.datum))
    PaginaMetTerug(
        model.workout.naam, terugNaar, terug, { if (model.geladen) Knoppen(model) { model.fout = null; open = it.sleutel } },
        onder = listOfNotNull(TrainingTekst.ondertitel(model.workout), begonnen).joinToString("\n"),
    ) {
        KopieRegel(model.standVan)
        if (!model.geladen) { Tekst(t("Training laden…"), 16.sp, kleur = Kleur.dim); return@PaginaMetTerug }
        if (model.slots.isEmpty()) Tekst(t("Er staan nog geen oefeningen in deze training."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
        Column { model.slots.forEach { slot -> OefenRij(model, slot) { model.fout = null; open = slot.sleutel } } }
        // Een oefening uit de oefenlijst erbij, tijdens of op het einde van de training. Na het bewaren niet meer.
        if (!model.afgerond) TrainLink(t("+ Oefening toevoegen")) { kiesExtra = true }
    }

    open?.takeIf { sleutel -> model.slots.any { it.sleutel == sleutel } }?.let { sleutel ->
        Blad({ open = null }, t("Oefening loggen")) { OefenBlad(model, sleutel, { open = it.sleutel }, { open = null; model.afronden() }) { open = null } }
    }
    // De gekozen oefening komt onderaan de training; het blad om sets te loggen gaat meteen open.
    if (kiesExtra) Blad({ kiesExtra = false }, t("Oefening toevoegen")) { OefeningKiezer(model, null, { kiesExtra = false }) { kiesExtra = false; open = model.voegToe(it) } }
    TrainingVraagBlad(model)
    // Wie het blad na de training sluit, gaat naar het beginscherm (zoals in de web-app).
    model.klaar?.let { rij -> val dicht = { model.klaar = null; naarVandaag() }; Blad(dicht, t("Training afgerond")) { KlaarBlad(model, rij, dicht) } }
}

/** Eén oefening in de training: haar beeld, de naam, het doel in één zin, en hoeveel sets er al staan. */
@Composable
private fun OefenRij(model: TrainingModel, slot: Slot, tik: () -> Unit) {
    val gedaan = model.ingevuld(slot); val gevraagd = model.gevraagd(slot)
    val regels = if (slot.extra) listOf(t("Zelf toegevoegd")) else listOfNotNull(TrainingTekst.doelzin(slot).ifEmpty { null }, slot.origineelNaam?.let { t("In plaats van {naam}", "naam" to it) })
    // Is er weinig plaats, dan staat "1 van 3" onder het doel in plaats van ernaast.
    val klaar = model.isKlaar(slot); val smal = krap()
    val stand: (@Composable () -> Unit)? = if (klaar || !model.isBegonnen(slot)) null else ({ Tekst(t("{klaar} van {totaal}", "klaar" to gedaan, "totaal" to gevraagd), 15.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 20.sp) })
    TrainRij(
        slot.oefening.naam, regels.joinToString("\n"), 78.dp, (listOf(slot.oefening.naam) + regels + t("{klaar} van {totaal} sets gedaan", "klaar" to gedaan, "totaal" to gevraagd)).joinToString(", "),
        links = { OefenBeeldje(model, slot.oefening) }, onder = stand.takeIf { smal }, rechts = if (klaar) ({ Vink() }) else stand.takeIf { !smal }, tik,
    )
}

@Composable
private fun Vink() = Box(Modifier.size(24.dp).clip(CircleShape).background(Kleur.accent), Alignment.Center) {
    Canvas(Modifier.size(11.dp, 8.dp)) {
        val d = 2.dp.toPx()
        drawLine(Kleur.opGeel, Offset(d / 2, size.height * 0.55f), Offset(size.width * 0.37f, size.height - d / 2), d, StrokeCap.Round)
        drawLine(Kleur.opGeel, Offset(size.width * 0.37f, size.height - d / 2), Offset(size.width - d / 2, d / 2), d, StrokeCap.Round)
    }
}

/** Onderaan de training: wat er te melden is, waar je verdergaat, en "Training afronden" zodra er iets staat. */
@Composable
private fun Knoppen(model: TrainingModel, open: (Slot) -> Unit) = Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 10.dp), Arrangement.spacedBy(8.dp)) {
    val wachtend by model.wachtrij.collectAsStateWithLifecycle()
    val bewaard = model.bewaard && !model.heeftWijzigingen
    // Wie terugkomt bij een training die nog op verbinding wacht, ziet dat staan.
    val melding = model.melding ?: if (model.wacht(wachtend)) Wachtrij.wachtTekst("workout_logs") else if (bewaard) t("Deze training is bewaard.") else null
    (model.fout ?: melding)?.let {
        val fout = model.fout != null
        Tekst(
            it, 15.sp, Modifier.fillMaxWidth().kaart(rond = 12.dp).padding(14.dp, 11.dp).semantics { liveRegion = LiveRegionMode.Polite; if (fout) contentDescription = t("Fout: {tekst}", "tekst" to it) },
            if (fout) Kleur.fout else Kleur.tekst, regel = 21.sp,
        )
    }
    val verder = model.verderMet
    when {
        model.bezig -> GeleKnop(t("Bezig…"), false) { }
        bewaard -> Knop(t("Nog een sessie registreren"), tik = model::nieuweSessie)
        model.bewaard -> GeleKnop(t("Wijzigingen bewaren"), tik = model::afronden)
        !model.begonnen -> if (verder != null) GeleKnop(t("Begin met {naam}", "naam" to verder.oefening.naam)) { open(verder) }
        verder == null -> GeleKnop(t("Training afronden"), tik = model::afronden)
        else -> {
            GeleKnop(t("Verder met {naam}", "naam" to verder.oefening.naam)) { open(verder) }
            // Is er weinig plaats, dan is afronden een stille knop: zo blijft er iets over van de lijst.
            if (krap()) StilleKnop(t("Training afronden"), tik = model::afronden) else Knop(t("Training afronden"), tik = model::afronden)
        }
    }
}

// --- wat ook andere pagina's gebruiken

/**
 * Een pagina met bovenaan de weg terug en een grote titel, met `onder` als stille regel eronder. `terug` leeg: de eerste
 * pagina van een tabblad, daar brengt het menu je overal.
 */
@Composable
fun PaginaMetTerug(titel: String, terug: String?, naarTerug: () -> Unit, onderaan: (@Composable () -> Unit)? = null, onder: String? = null, rol: ScrollState? = null, inhoud: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    Column(Modifier.widthIn(max = 640.dp).fillMaxSize()) {
        // Een nieuwe pagina begint bovenaan. Met een eigen `rol` beslist de pagina dat zelf.
        androidx.compose.runtime.key(rol ?: titel) {
            Column(Modifier.weight(1f).verticalScroll(rol ?: rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = if (terug == null) 18.dp else 4.dp, bottom = 28.dp), Arrangement.spacedBy(8.dp)) {
                Column {
                    if (terug != null) TerugKnop(terug, naarTerug)
                    WoordKop(titel.uppercase(), 52.sp, if (terug != null) Modifier.lucht(52.sp) else Modifier)
                    if (!onder.isNullOrEmpty()) Tekst(samen(onder), 16.sp, kleur = Kleur.dim, regel = 22.sp)
                }
                inhoud()
            }
        }
        onderaan?.invoke()
    }
}

/** Zonder verbinding: van wanneer is wat hier staat. */
@Composable
fun KopieRegel(standVan: Long?) {
    if (standVan == null) return
    Tekst(t("Geen verbinding. Je ziet de stand van {wanneer}.", "wanneer" to Opmaak.moment(standVan)), 14.sp, Modifier.fillMaxWidth().kaart(rond = 12.dp).padding(14.dp, 10.dp), Kleur.dim, regel = 20.sp)
}
