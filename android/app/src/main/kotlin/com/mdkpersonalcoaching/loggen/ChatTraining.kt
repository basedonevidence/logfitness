// Jouw MDK'tje: een training volgen in de chat. Eerst de training kiezen, dan één oefening per keer. Wat de klant invult,
// staat in hetzelfde model als het tabblad Training: hij kan op elk moment naar die pagina en terug. Afronden gaat langs
// dezelfde weg, vraagt ook hier naar een set met een vak te weinig (TrainingVraagBlad), en toont hetzelfde blad.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

private fun kgTekst(kg: Double) = "${Opmaak.getal(Math.rint(kg), 0)} kg"

@Composable
fun TrainingKaart(kern: Kern, model: ChatModel, plek: Kaartplek, actie: JsonObject, naarTraining: (List<String>) -> Unit, klaar: (TrainingModel, JsonElement) -> Unit) {
    val stand = actie["stand"].tekst
    val wie = kern.sessie.tokens?.userId.orEmpty()
    val loopt = stand == "kies" || stand == "bezig" && actie["datum"].tekst == Opmaak.vandaag()
    var rijen by remember { mutableStateOf<List<JsonElement>?>(null) }
    var mislukt by remember { mutableStateOf(false) }
    LaunchedEffect(loopt, mislukt) { if (loopt && rijen == null && !mislukt) try { rijen = kern.programmas(wie).waarde.lijst } catch (_: AppFout) { mislukt = true } }
    KaartVak(loopt) {
        val nu = rijen
        when {
            stand == "klaar" -> { val r = actie["resultaat"]; KaartKop(t("Training gelogd")); KaartTekst("${r["naam"].tekst.orEmpty()} · ${meervoud(r["sets"].getal?.toInt() ?: 0, "{n} set", "{n} sets")} · ${t("{volume} volume", "volume" to kgTekst(r["volume"].getal ?: 0.0))}") }
            stand == "gesloten" -> { KaartKop(t("Training")); KaartTekst(t("Niet gestart.")) }
            !loopt -> { KaartKop(t("Training")); KaartTekst(t("Deze training is in dit gesprek niet afgerond.")) }
            mislukt -> { KaartTekst(t("Je schema’s laden niet. Controleer je verbinding.")); RandKnop(t("Opnieuw proberen")) { mislukt = false } }
            nu == null -> KaartTekst(t("Laden…"))
            stand == "kies" -> Kiezen(model, plek, ChatRegels.workouts(nu, actie["workout"].tekst)) { naarTraining(emptyList()) }
            else -> {
                val keuze = ChatRegels.workouts(nu, null).firstOrNull { it.programma.id == actie["programId"].tekst && it.workout.id == actie["workoutId"].tekst }
                if (keuze == null) { KaartKop(t("Training")); KaartTekst(t("Deze training staat niet meer in je schema.")) }
                else {
                    val dag = actie["datum"].tekst!!
                    // Dezelfde sleutel als op het tabblad Training: het is één en dezelfde training.
                    val training = viewModel(key = "training-$wie-${keuze.programma.id}-${keuze.workout.id}-$dag") { TrainingModel(kern, keuze.workout, dag) }
                    LaunchedEffect(training.klaar) { training.klaar?.let { model.trainingKlaar(plek, it, keuze.workout.naam); klaar(training, it) } }
                    Oefening(training, keuze.workout.naam, actie["idx"].getal?.toInt() ?: 0, { model.werkBij(plek, "idx" to JsonPrimitive(it)) }) { naarTraining(listOf(keuze.programma.id, keuze.workout.id, dag)) }
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.Kiezen(model: ChatModel, plek: Kaartplek, workouts: List<ChatRegels.Keuze>, naar: () -> Unit) {
    if (workouts.isEmpty()) { KaartKop(t("Training")); KaartTekst(t("Je hebt nog geen actief schema. Je coach zet er een voor je klaar.")); KaartLink(t("Naar Training"), naar); return }
    KaartKop(t("Welke training doe je?"))
    val meer = workouts.distinctBy { it.programma.id }.size > 1
    workouts.forEach { k ->
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).border(1.dp, Kleur.lijn, RoundedCornerShape(10.dp)).clickable(role = Role.Button) {
                model.werkBij(plek, "stand" to js("bezig"), "programId" to js(k.programma.id), "workoutId" to js(k.workout.id), "datum" to js(Opmaak.vandaag()), "idx" to JsonPrimitive(0))
            }.heightIn(min = 54.dp).padding(14.dp, 9.dp), Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
        ) {
            Tekst(k.workout.naam, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.sp); Tekst((if (meer) "${k.programma.naam} · " else "") + meervoud(k.workout.oefeningen.size, "{n} oefening", "{n} oefeningen"), 14.sp, kleur = Kleur.dim, regel = 19.sp)
        }
    }
    RandKnop(t("Niet nu")) { model.werkBij(plek, "stand" to js("gesloten")) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.Oefening(training: TrainingModel, naam: String, idx: Int, naar: (Int) -> Unit, open: () -> Unit) {
    val slots = training.slots.filter { !it.extra }
    if (!training.geladen) return KaartTekst(t("Laden…"))
    // Staat er nog iets op het toestel dat niet bewaard is, dan kan de klant het hier gewoon bewaren.
    if (training.afgerond && !training.heeftWijzigingen && training.klaar == null) { KaartKop(naam); KaartTekst(t("Deze training is vandaag al afgerond.")); KaartLink(t("Open de training"), open); return }
    if (slots.isEmpty()) { KaartKop(t("Training")); KaartTekst(t("Deze training staat niet meer in je schema.")); return }
    val i = idx.coerceIn(slots.indices); val slot = slots[i]; val laatste = i == slots.lastIndex
    val vorige = training.vorige(slot); val sets = training.sets(slot)

    KaartKop(t("{workout} · oefening {n} van {totaal}", "workout" to naam, "n" to i + 1, "totaal" to slots.size))
    Tekst(slot.oefening.naam, 17.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
    TrainingTekst.doelzin(slot).ifEmpty { null }?.let { KaartTekst(t("Doel: {doel}", "doel" to it)) }
    slot.uitleg?.ifEmpty { null }?.let { KaartTekst(it) }
    KaartTekst(vorige?.let { t("Vorige keer: {sets}", "sets" to it.sets.joinToString(" / ", transform = TrainingTekst::set)) } ?: t("Nog geen registratie"))
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        // De letters groeien mee met die van het toestel, zolang een getal in zijn vak past.
        val echt = LocalDensity.current; val vakBreed = (maxWidth - 118.dp) / 2
        CompositionLocalProvider(LocalDensity provides Density(echt.density, echt.fontScale.coerceAtMost((vakBreed - 12.dp) / 50.dp).coerceAtLeast(1f))) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                sets.forEachIndexed { n, invoer ->
                    val hint = training.hint(slot, n); val mist = invoer.mist(slot.cardio)
                    // Of de klant in een vak van deze set typt.
                    var typt by remember { mutableStateOf(false) }
                    Row(Modifier.fillMaxWidth().onFocusChanged { typt = it.hasFocus }, Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
                        Tekst(if (slot.cardio) t("Reeks {n}", "n" to n + 1) else t("Set {n}", "n" to n + 1), 14.sp, Modifier.widthIn(min = 44.dp), Kleur.dim, regel = 19.sp)
                        // Dezelfde vakken als op het oefenblad: het cijfer van vorige keer in het grijs, en geel om waar je in typt of wat ontbreekt.
                        @Composable fun vak(vak: Vak, label: String) = SetVak(invoer[vak], hint[vak], mist == vak, typt, vak.heel, "$label, set ${n + 1}", Modifier.weight(1f)) { training.zetSet(slot, n, invoer.met(vak, it)) }
                        @Composable fun eenheid(tekst: String) = Tekst(tekst, 14.sp, kleur = Kleur.dim, regel = 19.sp)
                        if (slot.cardio) { vak(Vak.MIN, t("Minuten")); eenheid("min"); vak(Vak.KM, t("Kilometers")); eenheid("km") }
                        else { vak(Vak.KG, t("Gewicht")); eenheid("kg ×"); vak(Vak.REPS, t("Herhalingen")) }
                    }
                }
            }
        }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        // Wat nog leeg is, krijgt de waarde van vorige keer.
        if (vorige != null && !slot.cardio) KaartLink(t("Zelfde als vorige keer")) { training.vulZelfdeIn(slot) }
        KaartLink(if (slot.cardio) t("Reeks erbij") else t("Set erbij")) { if (sets.size < 12) training.voegSetToe(slot) }
    }
    val volume = training.slots.filter { !it.cardio }.sumOf { s -> training.sets(s).sumOf { (Getal.lees(it.kg) ?: 0.0) * (Getal.lees(it.reps) ?: 0.0) } }
    if (volume > 0) Tekst(t("Volume tot nu: {volume}", "volume" to kgTekst(volume)), 15.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Kleur.accent, regel = 21.sp)
    FoutRegel(training.fout)
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), Arrangement.spacedBy(8.dp)) {
        if (i > 0) RandKnop(t("Vorige")) { naar(i - 1) }
        KleineKnop(if (training.bezig) t("Bezig…") else if (laatste) t("Training afronden") else t("Volgende oefening"), !training.bezig, Modifier.weight(1f)) { if (laatste) training.afronden() else naar(i + 1) }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        if (!laatste) KaartLink(t("Nu al afronden")) { training.afronden() }
        KaartLink(t("Wisselen of de uitvoering bekijken"), open)
    }
    TrainingVraagBlad(training)
}
