// De datablokken van een Kompas-lid (22/12/2026, werklijst nr. 26, zoals data-panel.js): "Mijn voeding-data" en "Mijn
// training-data" onder hun grafiek, en "Mijn dagboek-data" op een eigen pagina. Ze lezen wat de pagina erboven al haalde.
// Bij elk blok staan het AI-advies en de weg naar Jouw MDK'tje.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.viewmodel.compose.viewModel

/** Naar Schema bouwen, op Training. De schil geeft de weg; zonder weg staat "Eigen schema" er niet. */
val LocalNaarSchema = compositionLocalOf<(() -> Unit)?> { null }

/** Een blok met zijn naam, de weg naar het MDK'tje en het advies. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DataBlok(kern: Kern, titel: String, deel: String, weg: Weg, boven: Dp = 32.dp, inhoud: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().padding(top = boven)) {
    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Arrangement.spacedBy(8.dp)) {
        Tekst(titel, 19.sp, Modifier.align(Alignment.CenterVertically).padding(end = 14.dp).semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 25.sp)
        Box(Modifier.clip(CircleShape).border(1.dp, Vlak.knopRand, CircleShape).clickable(role = Role.Button) { weg.naar(Tab.CHAT) }.heightIn(min = 44.dp).padding(15.dp, 6.dp), Alignment.Center) { Tekst(t("Jouw MDK’tje"), 15.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 20.sp) }
    }
    AdviesRij(kern, deel, Modifier.padding(top = 10.dp))
    inhoud()
}

/** Een kaart, met haar naam als er een kop bij hoort. */
@Composable
private fun Vakje(kop: String? = null, inhoud: @Composable ColumnScope.() -> Unit) = VlakKaart(Modifier.padding(top = 10.dp), 12.dp, 14.dp) {
    if (kop != null) Tekst(kop, 16.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
    inhoud()
}
@Composable
private fun Klein(tekst: String, boven: Dp = 0.dp) = Tekst(tekst, 14.sp, Modifier.padding(top = boven), Vlak.dim, regel = 20.sp)

@Composable
private fun DataRij(naam: String, waarde: String, onder: String = "", roze: Boolean = false, laatste: Boolean = false) = Row(
    Modifier.fillMaxWidth().rijLijn(laatste).semantics(mergeDescendants = true) { }.padding(vertical = 9.dp), Arrangement.spacedBy(14.dp),
) {
    val rechts = TextStyle(Kleur.tekst, 15.sp, FontWeight.SemiBold, fontFamily = Letter.tekst, lineHeight = 21.sp, textAlign = TextAlign.End)
    Tekst(naam, 15.sp, Modifier.weight(1f), Vlak.dim, regel = 21.sp)
    Column(Modifier.weight(1.2f)) {
        BasicText(waarde, Modifier.fillMaxWidth(), rechts)
        if (onder.isNotEmpty()) BasicText(onder, Modifier.fillMaxWidth(), rechts.copy(if (roze) Kleur.fout else Vlak.dim, 13.sp, FontWeight.Normal, lineHeight = 18.sp))
    }
}

/** Een veld dat een lijst opent: een dag, een training of een oefening. */
@Composable
private fun <T> KiesVeld(vraag: String, opties: List<Pair<T, String>>, gekozen: T, modifier: Modifier = Modifier, leeg: String = "", kies: (T) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val tekst = opties.firstOrNull { it.first == gekozen }?.second ?: leeg; val rond = RoundedCornerShape(12.dp)
    Row(
        modifier.fillMaxWidth().clip(rond).background(Kleur.veld).border(1.dp, Kleur.lijn, rond).clickable(opties.isNotEmpty(), role = Role.DropdownList) { open = true }.semantics(mergeDescendants = true) { contentDescription = vraag; stateDescription = tekst }.heightIn(min = 48.dp).padding(14.dp, 8.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) { Tekst(tekst, 16.sp, Modifier.weight(1f), if (opties.isEmpty()) Vlak.dim else Kleur.tekst, regel = 21.5.sp); VlakPijl(Vlak.dim, omlaag = true) }
    if (open) VlakBlad({ open = false }, vraag) {
        Column(Modifier.selectableGroup()) {
            opties.forEachIndexed { i, (waarde, naam) ->
                Box(Modifier.fillMaxWidth().rijLijn(i == opties.lastIndex).selectable(waarde == gekozen, role = Role.RadioButton) { kies(waarde); open = false }.heightIn(min = 50.dp).padding(vertical = 8.dp), Alignment.CenterStart) {
                    Tekst(naam, 16.sp, kleur = if (waarde == gekozen) Kleur.accent else Kleur.tekst, gewicht = if (waarde == gekozen) FontWeight.SemiBold else FontWeight.Normal, regel = 21.5.sp)
                }
            }
        }
    }
}

/** De dag waarover het gaat; enkel dagen waarop er iets staat. */
@Composable
private fun DagKeuze(dagen: List<String>, dag: String, kies: (String) -> Unit) = Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
    Tekst(t("Dag"), 16.sp, kleur = Vlak.dim)
    KiesVeld(t("Kies een dag"), dagen.map { it to ProgressieDetail.dag(it) }, dag, Modifier.weight(1f), t("nog geen dagen"), kies)
}

// Voeding

@Composable
fun VoedingData(kern: Kern, model: ProgressieModel, weg: Weg) = DataBlok(kern, t("Mijn voeding-data"), "voeding", weg) {
    val rijen = model.voeding.waarde.orEmpty(); val data = model.doelRij.waarde
    val dagen = remember(rijen, model.vandaag) { val vanaf = Progressie.terug(model.vandaag, KompasData.DAGEN - 1); KompasData.dagen(rijen).filter { it >= vanaf } }
    var gekozen by rememberSaveable { mutableStateOf("") }
    val dag = gekozen.takeIf { it in dagen } ?: dagen.firstOrNull() ?: model.vandaag
    DagKeuze(dagen, dag) { gekozen = it }
    val vanDag = remember(rijen, dag) { rijen.filter { it["log_date"].tekst == dag } }
    Vakje {
        Klein(t("Dagtotaal en je doel"))
        ProgressieDetail.MACRO.forEach { m ->
            val waarde = KompasData.totaal(vanDag, m); val doel = ProgressieDetail.voedingsdoel(data, m); val eenheid = ProgressieDetail.eenheid(m); val n = Opmaak.getal(waarde)
            // Boven het doel is enkel bij de calorieën roze: meer eiwit of vezels is geen waarschuwing.
            if (doel == null) DataRij(ProgressieDetail.macro(m), "$n $eenheid", laatste = m == ProgressieDetail.MACRO.last())
            else DataRij(ProgressieDetail.macro(m), t("{n} van {doel}", "n" to n, "doel" to "${Opmaak.getal(doel)} $eenheid"), KompasData.tegenDoel(waarde, doel, eenheid), m == "kcal" && Progressie.rond(waarde - doel) > 0, m == ProgressieDetail.MACRO.last())
        }
    }
    val maaltijden = remember(vanDag) { KompasData.maaltijden(vanDag) }
    Vakje {
        if (maaltijden.isEmpty()) Klein(t("Nog niets gelogd voor deze dag.")) else Klein(t("Per maaltijd"))
        maaltijden.forEach { (naam, happen) ->
            Row(Modifier.fillMaxWidth().padding(top = 14.dp).semantics(mergeDescendants = true) { heading() }, Arrangement.spacedBy(12.dp)) {
                Tekst(naam, 16.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, regel = 21.5.sp); Tekst("${Opmaak.getal(happen.sumOf { it.kcal }, 0)} kcal", 15.sp, gewicht = FontWeight.SemiBold, regel = 21.5.sp)
            }
            happen.forEachIndexed { i, h -> DataRij(h.naam + h.gram?.let { ", ${Opmaak.getal(it)} g" }.orEmpty(), "${Opmaak.getal(h.kcal, 0)} kcal", laatste = i == happen.lastIndex) }
        }
    }
    // De doelen zelf zet een lid op Voeding; deze regel opent daar het blad ervoor.
    VoetLink(t("Voedingsdoelen aanpassen"), tik = LocalNaarDoelen.current)
}

// Training

@Composable
fun TrainingData(kern: Kern, model: ProgressieModel, weg: Weg) = DataBlok(kern, t("Mijn training-data"), "training", weg) {
    val rijen = model.trainingen.waarde?.rijen.orEmpty()
    // Veertig trainingen diep: genoeg geschiedenis voor de oefeningen.
    val sessies = remember(rijen) { rijen.take(KompasData.TRAININGEN).map(KompasData::sessie) }
    if (sessies.isEmpty()) Vakje { Klein(t("Nog geen trainingen gelogd. Rond er een af en ze verschijnt hier.")) } else PerTraining(sessies)
    PerOefening(sessies)
    LocalNaarSchema.current?.let { EigenSchema(kern, weg, it) }
}

/** Zelf een schema bouwen, of afwerken wat er nog in concept staat. */
@Composable
private fun EigenSchema(kern: Kern, weg: Weg, ga: () -> Unit) {
    val model = viewModel(key = "kompas-ingang-${kern.sessie.tokens?.userId}") { KompasIngangModel(kern) }
    LifecycleResumeEffect(model, weg.bovenaan) { if (weg.bovenaan) model.laad(); onPauseOrDispose { } }
    Kopje(t("Eigen schema"))
    if (model.concept) Tekst(t("Je hebt een schema dat nog niet af is. Open het, werk het af en zet het zelf actief."), 14.sp, Modifier.padding(2.dp, 6.dp, 2.dp), Vlak.dim, regel = 20.sp)
    Ruimte(10)
    Knop(if (model.concept) t("Werk je schema af") else t("Schema bouwen"), tik = ga)
}

private fun kilo(n: Double) = "${Opmaak.getal(n, 0)} kg"

/** Een staaf per keer. `toppen`: met een stippellijn erover, zodat je ziet hoe het loopt. */
@Composable
private fun DataStaven(punten: List<Punt>, omschrijving: String, toppen: Boolean = false) = GroteStaven(
    punten.mapIndexed { i, p -> Staaf(p.waarde, kilo(p.waarde), ProgressieDetail.kort(p.datum), nu = i == punten.lastIndex) }, omschrijving, ProgressieDetail.dag(punten.first().datum), Opmaak.datumInZin(punten.last().datum), toppen = toppen,
)

@Composable
private fun PerTraining(sessies: List<KompasData.Sessie>) {
    var gekozen by rememberSaveable { mutableStateOf("") }
    val keuzes = remember(sessies) { KompasData.trainingen(sessies) }
    val punten = remember(sessies, gekozen) { KompasData.volumes(if (gekozen.isEmpty()) sessies else sessies.filter { it.training == gekozen }) }
    Vakje(t("Totaal volume per training")) {
        if (keuzes.size > 1) KiesVeld(t("Kies een training"), listOf("" to t("Alle trainingen")) + keuzes, gekozen, Modifier.padding(top = 8.dp)) { gekozen = it }
        if (punten.size < 2) Klein(t("Nog maar één training hier. Na de volgende zie je hoe het loopt."), 10.dp)
        else if (punten.all { it.waarde <= 0 }) Klein(t("Bij deze trainingen staan er geen kilo’s."), 10.dp)
        else {
            val zin = t("Totaal volume per training van {van} tot {tot}", "van" to Opmaak.datumInZin(punten.first().datum), "tot" to Opmaak.datumInZin(punten.last().datum))
            DataStaven(punten, keuzes.firstOrNull { it.first == gekozen }?.let { "${it.second}: $zin" } ?: zin)
        }
    }
}

/** Eén oefening over de trainingen heen, met de keuze tussen de beste set en het volume. */
@Composable
private fun PerOefening(sessies: List<KompasData.Sessie>) = Vakje(t("Per oefening")) {
    val namen = remember(sessies) { KompasData.oefeningen(sessies) }
    var gekozen by rememberSaveable { mutableStateOf("") }; var volume by rememberSaveable { mutableStateOf(false) }
    if (namen.isEmpty()) { Klein(t("Nog geen gelogde oefeningen. Rond een training af en vergelijk hier."), 10.dp); return@Vakje }
    val naam = gekozen.takeIf { it in namen } ?: namen.first()
    KiesVeld(t("Kies een oefening"), namen.map { it to it }, naam, Modifier.padding(top = 8.dp)) { gekozen = it }
    ProgKeuzes(t("Weergave"), listOf(false to t("Beste set"), true to t("Totaal volume")), volume) { volume = it }
    val (maat, punten) = remember(sessies, naam, volume) { if (volume) KompasData.Maat.KG to KompasData.volumes(sessies, naam) else KompasData.besteSets(sessies, naam) }
    val vlak = if (volume) null else ProgressieDetail.waardeVlak(punten.map { it.waarde })
    if (punten.size < 2) { Klein(t("Je deed deze oefening nog maar één keer. Na de volgende keer zie je hier je lijn."), 10.dp); return@Vakje }
    val eerste = punten.first(); val laatste = punten.last(); val van = Opmaak.datumInZin(eerste.datum); val tot = Opmaak.datumInZin(laatste.datum)
    if (vlak != null) GroteLijn(
        vlak, t("Beste set van {naam}, van {van} tot {tot}", "naam" to naam, "van" to van, "tot" to tot), ProgressieDetail.dag(eerste.datum), tot,
        punten.map { Lees(KompasData.tekst(maat, it.waarde), ProgressieDetail.kort(it.datum)) }, waarden = KompasData.tekst(maat, eerste.waarde) to KompasData.tekst(maat, laatste.waarde), achter = Vlak.kaart,
    )
    else if (punten.all { it.waarde <= 0 }) Klein(t("Van deze oefening staan er geen kilo’s."), 10.dp)
    else { Klein(t("laatste keer {kg}", "kg" to kilo(laatste.waarde)), 10.dp); DataStaven(punten, t("Totaal volume van {naam}, van {van} tot {tot}", "naam" to naam, "van" to van, "tot" to tot), toppen = true) }
}

// Dagboek

@Composable
fun DagboekData(kern: Kern, model: ProgressieModel, weg: Weg) = DataBlok(kern, t("Mijn dagboek-data"), "dagboek", weg, 14.dp) {
    val rijen = remember(model.maten.waarde) { model.maten.waarde?.dagboek.orEmpty().filter { it["log_date"].tekst != null }.sortedByDescending { it["log_date"].tekst } }
    val dagen = remember(rijen) { KompasData.dagen(rijen) }
    var gekozen by rememberSaveable { mutableStateOf("") }
    val dag = gekozen.takeIf { it in dagen } ?: dagen.firstOrNull() ?: model.vandaag
    DagKeuze(dagen, dag) { gekozen = it }
    val rij = rijen.firstOrNull { it["log_date"].tekst == dag }; val velden = remember(rij) { KompasData.dagboek(rij["data"]) }
    Vakje {
        if (rij == null) Klein(t("Deze dag staat nog niet in je dagboek."))
        // Wie die dag enkel iets anders invulde (water, een eigen vraag), leest waar dat staat.
        else if (velden.isEmpty()) Klein(t("Van deze dag staat hier niets. Wat je invulde, vind je in je dagboek."))
        velden.forEachIndexed { i, (naam, waarde) -> DataRij(naam, waarde, laatste = i == velden.lastIndex) }
    }
}
