// Meer (werklijst van 22/12/2026, nr. 22): één korte rij per onderwerp, in drie kaarten, zoals MeerScherm.swift. Achter
// elke rij zit een eigen pagina: HulpScherm.kt, MeerOverJou.kt (geslacht, geboortejaar, beroep), MeerMagZien.kt (de
// schakelaars voor de AI-functies), GezondheidScherm.kt, AccountScherm.kt en MeerPrivacy.kt. Dagboek en Metingen staan hier niet meer: het
// ene staat op het beginscherm, het andere bij Progressie.
//
// Een rij erbij: een naam in `MeerPad`, een regel in `rijen` en de pagina in `MeerTab`.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray

/** De pagina's achter de rijen. De waarde staat in `meerPad` van de schil; leeg is Meer zelf. */
object MeerPad {
    const val COACH = "coach"
    const val HULP = "hulp"
    const val OVER_JOU = "over-jou"
    const val GEZONDHEID = "gezondheid"
    const val MDKTJE = "mdktje"
    const val ACCOUNT = "account"
    const val WACHTWOORD = "wachtwoord"
    const val PRIVACY = "privacy"
}

private class MeerRij(val titel: String, val onder: String, val pad: String)

/** Alle rijen, per kaart en in de volgorde van het scherm. */
private fun rijen(kern: Kern, model: MeerModel): List<List<MeerRij>> = listOf(
    listOf(
        MeerRij(t("Van je coach"), model.coachTekst, MeerPad.COACH),
        MeerRij(t("Hulp"), t("Hoe werkt het, of iets werkt niet"), MeerPad.HULP),
    ),
    listOf(
        MeerRij(t("Over jou"), model.kenmerken.regel, MeerPad.OVER_JOU),
        MeerRij(t("Gezondheidsgegevens"), if (kern.gezondheid.aan) t("Gekoppeld met Health Connect") else t("Stappen, slaap en gewicht uit Health Connect"), MeerPad.GEZONDHEID),
        MeerRij(t("Wat het MDK’tje mag zien"), t("Je logboek en je foto’s"), MeerPad.MDKTJE),
    ),
    listOf(
        MeerRij(t("Account en gegevens"), t("Wachtwoord, downloaden, verwijderen"), MeerPad.ACCOUNT),
        MeerRij(t("Privacy"), t("Wat we bewaren en hoe lang"), MeerPad.PRIVACY),
    ),
)

/** Het tabblad Meer: Meer zelf, of de pagina die `pad` zegt. */
@Composable
fun MeerTab(kern: Kern, pad: String, ga: (String) -> Unit, naar: (Tab) -> Unit) {
    val terug = { ga(if (pad == MeerPad.WACHTWOORD) MeerPad.ACCOUNT else "") }
    when (pad) {
        MeerPad.COACH -> ProgressieTab(kern, "feedback", { terug() }, naar, Tab.MEER.label)
        MeerPad.HULP -> HulpScherm(kern, terug)
        MeerPad.OVER_JOU -> OverJouScherm(kern, terug)
        MeerPad.GEZONDHEID -> GezondheidScherm(kern, terug) { naar(Tab.DAGBOEK) }
        MeerPad.MDKTJE -> MagZienScherm(kern, terug)
        MeerPad.ACCOUNT -> AccountScherm(kern, terug) { ga(MeerPad.WACHTWOORD) }
        MeerPad.WACHTWOORD -> WachtwoordScherm(kern, terug)
        MeerPad.PRIVACY -> PrivacyScherm(kern, terug)
        else -> MeerScherm(kern, ga)
    }
}

/** Enkel voor de regels onder "Van je coach" en "Over jou". Lukt het lezen niet, dan blijft de gewone regel staan. */
class MeerModel(private val kern: Kern) : ViewModel() {
    /** De dag van het laatste bericht van de coach. Leeg: nog geen berichten; null: niet geladen. */
    private var bericht by mutableStateOf<String?>(null)
    var kenmerken by mutableStateOf(Kenmerken()); private set

    val coachTekst: String
        get() {
            val dag = bericht ?: return t("Berichten van je coach")
            if (dag.isEmpty()) return t("Nog geen berichten")
            return when (val datum = Opmaak.datumInZin(dag)) {
                t("vandaag") -> t("Laatste bericht vandaag")
                t("gisteren") -> t("Laatste bericht gisteren")
                else -> t("Laatste bericht op {datum}", "datum" to datum)
            }
        }

    fun laad() {
        val wie = kern.sessie.tokens?.userId ?: return
        viewModelScope.launch {
            try {
                bericht = kern.kopie.met(wie, "meer-feedback") {
                    JsonArray(Rest(kern.sessie).lees("feedback", mapOf("select" to "log_date", "user_id" to "eq.$wie", "status" to "eq.published", "order" to "log_date.desc", "limit" to "1")))
                }.waarde.lijst.firstOrNull()["log_date"].tekst.orEmpty()
            } catch (_: AppFout) { }
        }
        viewModelScope.launch { try { kenmerken = Kenmerken.lees(kern.sessie) } catch (_: AppFout) { } }
    }
}

@Composable
private fun MeerScherm(kern: Kern, ga: (String) -> Unit) = Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    val model = viewModel(key = "meer-${kern.sessie.tokens?.userId}") { MeerModel(kern) }
    // Ook terug van een van de pagina's: wat daar gewijzigd is, staat meteen in de regel eronder.
    LifecycleResumeEffect(model) { model.laad(); onPauseOrDispose { } }
    val wachtend by kern.wachtrij.items.collectAsStateWithLifecycle()
    var vraag by rememberSaveable { mutableStateOf(false) }
    var bezig by remember { mutableStateOf(false) }
    // Uitloggen loopt door als dit scherm intussen verdwijnt (meldAf is niet af te breken).
    val uitloggen = { vraag = false; bezig = true; kern.scope.launch { kern.meldAf() }; Unit }
    Column(Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 28.dp), Arrangement.spacedBy(12.dp)) {
        Kop(t("Meer").uppercase(), 52.sp, Modifier.semantics { heading() })
        // Wat nog op verbinding wacht, bovenaan. Verdwijnt als er niets wacht.
        WachtrijLijst(kern)
        rijen(kern, model).forEach { kaart -> MeerRijen(kaart.map { rij -> Triple(rij.titel, rij.onder) { ga(rij.pad) } }) }
        Column(
            Modifier.fillMaxWidth().alpha(if (bezig) 0.5f else 1f).clip(RoundedCornerShape(14.dp)).clickable(!bezig, role = Role.Button) { if (wachtend.isNotEmpty()) vraag = true else uitloggen() }
                .heightIn(min = 60.dp).padding(8.dp).semantics(mergeDescendants = true) { },
            Arrangement.spacedBy(2.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
        ) {
            Tekst(if (bezig) t("Bezig…") else t("Uitloggen"), 16.sp, kleur = Kleur.stil, gewicht = FontWeight.Medium, midden = true, regel = 21.sp)
            Tekst(kern.sessie.tokens?.email.orEmpty(), 14.sp, kleur = Kleur.dim, midden = true, regel = 19.sp)
        }
    }
    if (vraag) UitlogVraag({ vraag = false }, uitloggen)
}

// --- de bouwstenen van Meer en van de pagina's erachter

/** Een pagina achter een rij van Meer: de weg terug, de titel en de inhoud, die scrolt. */
@Composable
fun MeerPagina(titel: String, naarTerug: String, terug: () -> Unit, maat: Int = 52, inhoud: @Composable ColumnScope.() -> Unit) = Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    Column(Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 32.dp)) {
        TerugKnop(naarTerug, terug)
        Kop(titel.uppercase(), maat.sp, Modifier.padding(bottom = 14.dp).lucht(maat.sp).semantics { heading() }, regels = 2)
        inhoud()
    }
}

/** Een kaart met rijen onder elkaar: een titel, één korte regel en een pijltje. */
@Composable
fun MeerRijen(rijen: List<Triple<String, String, () -> Unit>>, bezig: Int? = null) = Column(Modifier.fillMaxWidth().kaart()) {
    rijen.forEachIndexed { i, (titel, onder, tik) ->
        if (i > 0) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Kleur.kaartRand))
        Row(
            Modifier.fillMaxWidth().alpha(if (bezig == i) 0.6f else 1f).clickable(bezig != i, role = Role.Button, onClick = tik).heightIn(min = 66.dp).padding(16.dp, 12.dp).semantics(mergeDescendants = true) { },
            Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
                Tekst(if (krap()) titel.replace("sgegevens", "s\u00ADgegevens") else titel, 17.sp, gewicht = FontWeight.SemiBold, regel = 23.sp, breek = true)
                Tekst(onder, 14.5.sp, kleur = Kleur.dim, regel = 20.sp)
            }
            MeerPijl()
        }
    }
}

/** ">" achter een rij. `open` niet leeg: een rij die openklapt, met het pijltje naar beneden of naar boven. */
@Composable
fun MeerPijl(open: Boolean? = null) = Canvas(Modifier.size(if (open == null) 8.dp else 14.dp, if (open == null) 14.dp else 8.dp)) {
    val d = 1.8.dp.toPx(); val r = d / 2; val b = size.width; val h = size.height
    val punten = when (open) {
        null -> listOf(Offset(r, r), Offset(b - r, h / 2), Offset(r, h - r))
        false -> listOf(Offset(r, r), Offset(b / 2, h - r), Offset(b - r, r))
        true -> listOf(Offset(r, h - r), Offset(b / 2, r), Offset(b - r, h - r))
    }
    for (i in 0..1) drawLine(Color(0xFF8D8D8D), punten[i], punten[i + 1], d, StrokeCap.Round)
}

/** Een korte melding die na vier tellen weer weg is ("Bewaard."). `zet(null)` haalt ze weg. */
@Composable
fun MeerMelding(tekst: String?, modifier: Modifier = Modifier, zet: (String?) -> Unit) {
    LaunchedEffect(tekst) { if (tekst != null) { delay(4000); zet(null) } }
    if (tekst != null) Tekst(tekst, 16.sp, modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite; contentDescription = tekst }, Color(0xFFB5DABA), regel = 22.sp)
}
