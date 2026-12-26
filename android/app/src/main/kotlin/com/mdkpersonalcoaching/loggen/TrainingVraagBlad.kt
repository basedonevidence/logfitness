// Het blad bij het afronden als er een set is met een vak te weinig (nr. 1): één set per keer, met één groot veld. Een set
// verdwijnt nooit stil en de app vult zelf nooit 0 in: de klant vult aan, of kiest zelf "Set weglaten". Wat hij typt,
// staat meteen in de training: wie het blad wegtrekt, verliest niets.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Staat er niets te vragen, dan toont dit niets. Is alles aangevuld of weggelaten, dan rondt de training af. */
@Composable
fun TrainingVraagBlad(model: TrainingModel) {
    val halve = model.vraag
    if (halve.isEmpty()) return
    Blad({ model.vraag = emptyList() }, t("Training afronden"), laag = true) { Vraag(model, halve) }
}

@Composable
private fun Vraag(model: TrainingModel, halve: List<HalveSet>) = BoxWithConstraints {
    var nu by remember(halve) { mutableIntStateOf(0) }
    var fout by remember(halve) { mutableStateOf<String?>(null) }
    val half = halve.getOrNull(nu) ?: return@BoxWithConstraints
    val slot = model.slots.firstOrNull { it.sleutel == half.sleutel }; val set = slot?.let { model.sets(it).getOrNull(half.i) }
    if (slot == null || set == null) return@BoxWithConstraints
    val laatste = nu == halve.lastIndex
    val eenheid = when (half.mist) { Vak.REPS -> t("herhalingen"); Vak.MIN -> t("minuten"); else -> t("kg") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(nu) { focus.requestFocus() }

    fun verder() { fout = null; if (laatste) { model.vraag = emptyList(); model.rondAf() } else nu++ }
    fun bewaar() { if (half.mist.lees(set[half.mist]) == null) fout = half.mist.uitleg else verder() }
    val ruim = maxHeight >= 470.dp
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        // Is er weinig plaats (het toetsenbord op een kleine telefoon), dan gaat het vak voor op het figuurtje.
        if (ruim) Image(painterResource(R.drawable.mdktje_puf), null, Modifier.padding(top = 4.dp, bottom = 10.dp).size(108.dp))
        // Regels van ongeveer gelijke lengte: zo valt er geen los woord op een regel alleen.
        val stijl = TextStyle(fontFamily = Letter.tekst, textAlign = TextAlign.Center, lineBreak = LineBreak.Heading)
        BasicText(TrainingTekst.vraagTitel(half), Modifier.semantics { heading() }, stijl.copy(Kleur.tekst, 25.sp, FontWeight.Bold, lineHeight = 31.sp))
        BasicText(samen(TrainingTekst.vraagRegel(half, set, slot.oefening.naam, model.eigenGewicht(slot))), Modifier.padding(start = 6.dp, end = 6.dp, top = 8.dp), stijl.copy(Kleur.dim, 16.sp, lineHeight = 23.sp))
        BasicTextField(
            set[half.mist], { fout = null; model.zetSet(slot, half.i, set.met(half.mist, Getal.typ(it, half.mist.heel))) },
            Modifier.padding(top = 20.dp).fillMaxWidth().typVeeg(set[half.mist].isNotEmpty()).focusRequester(focus).semantics { contentDescription = "${TrainingTekst.vraagTitel(half)}, $eenheid" }, singleLine = true,
            textStyle = TextStyle(Kleur.tekst, 28.sp, FontWeight.Bold, fontFamily = Letter.tekst, textAlign = TextAlign.End), cursorBrush = SolidColor(Kleur.accent),
            keyboardOptions = KeyboardOptions(keyboardType = if (half.mist.heel) KeyboardType.Number else KeyboardType.Decimal, imeAction = ImeAction.Done), keyboardActions = KeyboardActions { bewaar() },
            decorationBox = { veld ->
                Row(Modifier.fillMaxWidth().kaart(Kleur.accent).heightIn(min = 72.dp).padding(horizontal = 14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                    Box(Modifier.weight(1f), propagateMinConstraints = true) { veld() }
                    Tekst(eenheid, 19.sp, Modifier.weight(1f).clearAndSetSemantics { }, Kleur.dim, FontWeight.Medium, regel = 25.sp)
                }
            },
        )
        FoutRegel(fout, Modifier.padding(top = 12.dp))
        Ruimte(14)
        GeleKnop(if (!laatste) t("Bewaren") else if (model.bewaard) t("Wijzigingen bewaren") else t("Bewaren en afronden")) { bewaar() }
        Ruimte(4)
        StilleKnop(t("Set weglaten")) { model.laatWeg(half); verder() }
    }
}
