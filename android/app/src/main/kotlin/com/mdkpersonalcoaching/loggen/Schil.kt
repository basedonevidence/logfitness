// De schil: bovenaan de merkbalk, onderaan het menu met vijf tabbladen, zoals de web-app en de iPhone-app.
// De pagina's zonder eigen tabblad (dagboek, metingen, Jouw MDK'tje) openen vanaf het beginscherm of Progressie; wat
// achter een rij van Meer zit, staat in MeerScherm.kt. Waar de klant is en hoe hij terugkomt, staat in Navigatie.kt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch

/** De vijf tabbladen met hun lijnicoon, en de pagina's die geen eigen tabblad hebben. `web` is dezelfde pagina in de web-app. */
enum class Tab(val label: String, val web: String, val inMenu: Boolean = true, val icoon: Int = 0) {
    VANDAAG("Vandaag", "app/index.html", icoon = R.drawable.menu_vandaag), TRAINING("Training", "app/programma.html", icoon = R.drawable.menu_training),
    VOEDING("Voeding", "app/voeding.html", icoon = R.drawable.menu_voeding), PROGRESSIE("Progressie", "app/progressie.html", icoon = R.drawable.menu_progressie),
    MEER("Meer", "app/meer.html", icoon = R.drawable.menu_meer),
    DAGBOEK("Dagboek", "app/daglog.html", false), CHAT("Jouw MDK’tje", "app/vraag.html", false),
    METINGEN("Metingen", "app/metingen.html", false),
}

/** Naar Voeding, met het blad van je doelen open ("Voedingsdoelen aanpassen"), waar in de app die regel ook staat. */
val LocalNaarDoelen = compositionLocalOf<() -> Unit> { { } }

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Schil(kern: Kern) {
    val sessie = kern.sessie
    var nav by rememberSaveable(stateSaver = Navigatie.saver) { mutableStateOf(Navigatie()) }
    var chatKeer by rememberSaveable { mutableStateOf(0) }
    var doelen by rememberSaveable { mutableStateOf(false) }
    var dag by rememberSaveable { mutableStateOf(Opmaak.vandaag()) }
    val voornaam by sessie.voornaam.collectAsStateWithLifecycle()
    // Per gebruiker een eigen model: na uitloggen blijven er geen cijfers van de vorige klant staan.
    val model = viewModel(key = sessie.tokens?.userId) { BeginModel(kern) }
    val stand by model.stand.collectAsStateWithLifecycle()
    // Een nieuwe dag sinds de app laatst in beeld was: terug naar het begin, zodat geen training van gisteren
    // ongemerkt op de verkeerde dag bewaard wordt.
    LifecycleResumeEffect(Unit) {
        val nu = Opmaak.vandaag()
        if (nu != dag) { dag = nu; nav = Navigatie(); doelen = false }
        onPauseOrDispose { }
    }
    LifecycleResumeEffect(nav.tab) { if (nav.tab == Tab.VANDAAG) model.laad(); onPauseOrDispose { } }
    // De wachtrij van wie aangemeld is; verstuurde ze iets, dan tonen de kaart en de tegels het.
    LaunchedEffect(sessie.tokens?.userId) { kern.wachtrij.koppel() }
    LaunchedEffect(model) { kern.wachtrij.verstuurd.collect { model.laad() } }
    // De taal hoort bij het account (nr. 34). Na een wissel lezen de schermen opnieuw: ook de server schrijft in die taal.
    val context = LocalContext.current
    val getoond = remember { arrayOf(Taal.code) }
    LaunchedEffect(sessie.tokens?.userId) { volgAccountTaal(context, Rest(sessie)) }
    LaunchedEffect(Taal.code) {
        if (getoond[0] != Taal.code) { getoond[0] = Taal.code; model.laad(); kern.ververs.tryEmit(Unit) }
        VoedingTaal.laad(kern.statisch)
    }

    val toetsen = WindowInsets.isImeVisible
    // Een pagina zonder tabblad begint altijd vooraan, en de chat met een nieuw gesprek.
    val naar = { t: Tab -> nav = if (t.inMenu) nav.ga(t) else nav.naar(Pagina(t, if (t == Tab.CHAT) listOf("${++chatKeer}") else emptyList())) }
    // Gaat er een pagina weg, dan licht het tabblad eronder meteen op.
    var landt by remember(nav.plek) { mutableStateOf(false) }

    BladenPlek { Column(Modifier.fillMaxSize().background(Kleur.bg).systemBarsPadding().imePadding()) {
        MerkBalk(sessie.http.isLokaal && !BuildConfig.BEELD, { Taal.kies(context, it); kern.scope.launch { volgAccountTaal(context, Rest(sessie)) } }) { nav = nav.naar(Pagina(Tab.VANDAAG)) }
        VerbindingBalk(kern) { model.laad(); kern.verstuur(); kern.ververs.tryEmit(Unit) }
        CompositionLocalProvider(LocalNaarDoelen provides { nav = nav.naar(Pagina(Tab.VOEDING)); doelen = true }, LocalNaarSchema provides { nav = nav.naar(Pagina(Tab.TRAINING, KOMPAS_PAD)) }) {
            TerugVegen(nav.plek, nav.vorige, nav.open, { nav = nav.terug() }, Modifier.weight(1f), landt = { landt = it }, sleutel = Pagina::sleutel) { hier ->
                val pad = hier.pad.firstOrNull().orEmpty()
                val zet = { nieuw: List<String> -> nav = nav.zet(Pagina.van(hier.tab, nieuw)) }
                val vandaag = { nav = nav.ga(Tab.VANDAAG) }
                when {
                    // "Mijn training-data" en "Mijn voeding-data" liggen bovenop het tabblad waar ze openden.
                    pad == CIJFERS -> ProgressieTab(kern, hier.pad[1], { zet(listOf(CIJFERS, it)) }, naar, terug = hier.tab.label)
                    hier.tab == Tab.VANDAAG -> BeginScherm(voornaam, stand, model.kaart, model::onthoud, naar, { nav = nav.naar(Pagina(Tab.TRAINING, it.pad)) }, model::laad) { WachtrijMelding(kern) }
                    hier.pad == KOMPAS_PAD -> KompasTab(kern, { zet(listOfNotNull(it)) }) { naar(Tab.CHAT) }
                    hier.tab == Tab.TRAINING -> TrainingTab(kern, hier.pad, zet, { naar(Tab.DAGBOEK) }, vandaag)
                    hier.tab == Tab.VOEDING -> VoedingTab(kern, pad, { zet(listOf(it)) }, { zet(VOEDING_CIJFERS) }, doelen, { doelen = it }, vandaag)
                    hier.tab == Tab.PROGRESSIE -> ProgressieTab(kern, pad, { zet(listOf(it)) }, naar)
                    hier.tab == Tab.DAGBOEK -> DagboekTab(kern, pad, { zet(listOf(it)) }, { naar(Tab.CHAT) }, vandaag)
                    hier.tab == Tab.METINGEN -> MetingPaginas(kern, pad.ifEmpty { METING }, { if (it.isEmpty()) nav = nav.terug() else zet(listOf(it)) }) { t(if (hier.ouder != null) "Meting" else (nav.herkomst(Tab.METINGEN) ?: Tab.VANDAAG).label) }
                    hier.tab == Tab.CHAT -> ChatTab(kern, pad, { nav = nav.naar(Pagina(Tab.TRAINING, it)) }, naar) { nav = nav.naar(Pagina(Tab.MEER, listOf(MeerPad.PRIVACY))) }
                    else -> MeerTab(kern, pad, { zet(listOf(it)) }, naar)
                }
            }
        }
        // Tik je op het tabblad waar je al bent, dan ga je terug naar zijn eerste pagina.
        // Met het toetsenbord open is die plaats voor het veld waarin je typt.
        if (!toetsen) MenuBalk((if (landt) nav.terug() else nav).menu) { nav = nav.tik(it) }
    } }
}

/**
 * Het logo met "PERSONAL COACHING" en rechts NL en EN, zoals bovenaan elke pagina van de web-app. De twee woorden horen bij het logo: ze
 * houden hun vaste maat, en een schermlezer hoort de naam van de knop.
 */
@Composable
private fun MerkBalk(lokaal: Boolean, kiesTaal: (String) -> Unit, tik: () -> Unit) = Box(
    Modifier.fillMaxWidth().height(58.dp).drawBehind { drawRect(Color(0xFF252119), Offset(0f, size.height - 1.dp.toPx()), Size(size.width, 1.dp.toPx())) }.padding(horizontal = 20.dp)
) {
    val vast = with(LocalDensity.current) { listOf(8.dp.toSp(), 1.6.dp.toSp(), 11.dp.toSp(), 13.dp.toSp()) }
    // Enkel op de testserver van deze Mac: zo verwar je een testversie nooit met de echte app.
    if (lokaal) Tekst("Test", vast[3], Modifier.align(Alignment.CenterStart), Color(0xFFB39C63), FontWeight.Medium)
    val naam = t("MDK Personal Coaching, naar Vandaag")
    Row(
        Modifier.align(Alignment.Center).clickable(role = Role.Button, onClick = tik).padding(8.dp, 4.dp).semantics(mergeDescendants = true) { contentDescription = naam },
        Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
    ) {
        val wit = ColorMatrix().apply { setToSaturation(0f); for (rij in 0..2) this[rij, 4] = 64f }
        Image(painterResource(R.drawable.logo_balk), null, Modifier.height(40.dp), colorFilter = ColorFilter.colorMatrix(wit))
        Tekst("PERSONAL\nCOACHING", vast[0], Modifier.clearAndSetSemantics { }, Kleur.stil, FontWeight.SemiBold, ruimte = vast[1], regel = vast[2])
    }
    TaalKnoppen(Modifier.align(Alignment.CenterEnd).offset(x = 10.dp), kiesTaal)
}

/**
 * Het menu onderaan: vijf tabbladen met een lijnicoon, het actieve in het geel. Een pagina zonder eigen tabblad (de
 * chat, het dagboek) hoort bij het tabblad waar ze openging. De namen groeien een stuk mee met de letterinstelling, zolang de vijf naast
 * elkaar passen; op een smal toestel blijven ze op hun gewone maat staan.
 */
@Composable
private fun MenuBalk(tab: Tab, ga: (Tab) -> Unit) = BoxWithConstraints(
    Modifier.fillMaxWidth().background(Color(0xFF121212)).drawBehind { drawRect(Color(0xFF272727), size = Size(size.width, 1.dp.toPx())) }.padding(start = 6.dp, end = 6.dp, top = 6.dp, bottom = 2.dp)
) {
    val letters = LocalDensity.current
    val groei = letters.fontScale.coerceAtMost((maxWidth / 5 / 66.dp).coerceIn(1f, 1.3f))
    val maat = with(letters) { (13 * groei).dp.toSp() }
    Row(Modifier.fillMaxWidth()) {
        Tab.entries.filter(Tab::inMenu).forEach { dit ->
            val actief = dit == tab
            val kleur = if (actief) Kleur.accent else Kleur.stil
            Column(
                Modifier.weight(1f).background(if (actief) Kleur.accent.copy(alpha = 0.06f) else Color.Transparent, RoundedCornerShape(12.dp))
                    .selectable(actief, role = Role.Tab) { ga(dit) }.heightIn(min = 58.dp),
                Arrangement.spacedBy(4.dp, Alignment.CenterVertically), Alignment.CenterHorizontally,
            ) {
                Image(painterResource(dit.icoon), null, Modifier.size(24.dp), colorFilter = ColorFilter.tint(kleur))
                Tekst(t(dit.label), maat, Modifier.wrapContentWidth(unbounded = true), kleur, FontWeight.Medium, regels = 1)
            }
        }
    }
}
