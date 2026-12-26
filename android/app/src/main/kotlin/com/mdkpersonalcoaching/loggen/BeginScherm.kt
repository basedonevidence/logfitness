// Het beginscherm: je hoofddoel groot (de coach kiest het per klant), daaronder hoogstens drie kleine doelen van de
// dag of de week, en de vier tegels: Training, Dagboek, Voeding en Jouw MDK'tje, elk met één gewone regel over vandaag.
// Een training die bezig is, staat op de tegel Training en gaat verder waar je was (nr. 4, OpenTraining.kt).
// Zelfde ontwerp als BeginScherm.swift.
package com.mdkpersonalcoaching.loggen

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Hoe groot de tekeningen op de tegels staan, in dp en met hun lege rand erbij: zo groot als op de webpagina als er plaats is
 * (Max, 24/12/2026), en nooit kleiner dan daar op een klein toestel.
 */
private const val GROOTSTE = 78f
private const val KLEINSTE = 52f

/** `kaart`: hoe hoog de kaart met het hoofddoel vorige keer was (dp). */
@Composable
fun BeginScherm(
    voornaam: String, stand: BeginStand, kaart: Float, onthoud: (Float) -> Unit, ga: (Tab) -> Unit, verder: (OpenTraining) -> Unit, opnieuw: () -> Unit, boven: @Composable () -> Unit = {},
) = BoxWithConstraints(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    val dichtheid = LocalDensity.current
    fun kant(dp: Float) = with(dichtheid) { (dp * fontScale.coerceAtLeast(1f)).coerceAtMost(96f).dp.roundToPx() }
    // Staan de tegels onder elkaar, dan schuift de pagina toch: dan staan de tekeningen altijd op hun grootst.
    val maten = kant(if (krap()) GROOTSTE else KLEINSTE)..kant(GROOTSTE)
    val beeld = remember { mutableIntStateOf(0) }
    val welkom = if (voornaam.isEmpty()) t("Welkom terug") else t("Welkom {naam}", "naam" to voornaam)
    OpEenScherm(Modifier.verticalScroll(rememberScrollState()).heightIn(min = maxHeight).widthIn(max = 560.dp).fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 10.dp), beeld, maten) {
        Column(Modifier, Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
            Kop(welkom.uppercase(), 46.sp, Modifier.padding(top = 8.dp, bottom = 4.dp).semantics { heading(); text = AnnotatedString(welkom) }, midden = true)
            // Wat nog op verbinding wacht, bovenaan (today.js): "1 registratie wacht op verbinding."
            boven()
            KopieRegel(stand.standVan)
            if (stand.fout != null && stand.doelen == null) PaginaFout(stand.fout, stand.bezig, opnieuw)
            else HoofddoelKaart(stand, kaart, Modifier.onSizeChanged { if (stand.doelen != null) onthoud(it.height / dichtheid.density) }) { ga(Tab.PROGRESSIE) }
        }
        val dag = stand.dag
        val tegels = listOf<@Composable (Modifier) -> Unit>(
            { m ->
                val open = stand.open
                BeginTegel(t("Training"), open?.naam ?: dag.trainingTekst, R.drawable.tegel_workouts, beeld::intValue, m, open?.regel, open == null && dag.getraind) { if (open != null) verder(open) else ga(Tab.TRAINING) }
            },
            { m -> BeginTegel(t("Dagboek"), dag.dagboekTekst, R.drawable.tegel_dagboek, beeld::intValue, m, klaar = dag.ingevuld) { ga(Tab.DAGBOEK) } },
            { m -> BeginTegel(t("Voeding"), dag.voedingTekst, R.drawable.tegel_voeding, beeld::intValue, m) { ga(Tab.VOEDING) } },
            { m -> BeginTegel(t("Jouw MDK’tje"), t("Stel je vraag"), R.drawable.mdktje, beeld::intValue, m) { ga(Tab.CHAT) } },
        )
        // Twee aan twee; bij heel grote letters onder elkaar, zodat elke regel leesbaar blijft.
        if (krap()) tegels.forEach { it(Modifier.fillMaxWidth()) }
        else tegels.chunked(2).forEach { twee -> Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), Arrangement.spacedBy(8.dp)) { twee.forEach { it(Modifier.weight(1f).fillMaxHeight()) } } }
    }
}

/**
 * Alles boven de tegels, en dan de rijen met tegels. Wat er op het scherm overblijft, gaat eerst naar de tekeningen: hun kant (`beeld`,
 * in pixels) is zo groot als `maten` toelaat zonder dat de pagina moet schuiven. Is er dan nog plaats, dan worden de rijen hoger, tot
 * 184. De rij met de meeste tekst krijgt haar deel eerst.
 */
@Composable
private fun OpEenScherm(modifier: Modifier, beeld: MutableIntState, maten: IntRange, inhoud: @Composable () -> Unit) = Layout(inhoud, modifier) { stukken, ruimte ->
    val tussen = 8.dp.roundToPx(); val breed = Constraints.fixedWidth(ruimte.maxWidth)
    val boven = stukken.first().measure(breed); val rijen = stukken.drop(1)
    var vrij = ruimte.minHeight - boven.height - tussen * rijen.size
    val tekst = rijen.map { it.maxIntrinsicHeight(ruimte.maxWidth) - beeld.intValue } // wat een rij nodig heeft zonder haar tekeningen
    beeld.intValue = (vrij - tekst.sum()).floorDiv(rijen.size).coerceIn(maten)
    val hoog = IntArray(rijen.size)
    tekst.indices.sortedByDescending { tekst[it] }.forEachIndexed { k, i ->
        hoog[i] = maxOf(tekst[i] + beeld.intValue, minOf(vrij / (rijen.size - k), 184.dp.roundToPx())); vrij -= hoog[i]
    }
    val gemeten = rijen.mapIndexed { i, rij -> rij.measure(breed.copy(minHeight = hoog[i])) }
    layout(ruimte.maxWidth, maxOf(ruimte.minHeight, boven.height + gemeten.sumOf { tussen + it.height })) {
        boven.placeRelative(0, 0); var y = boven.height + tussen; gemeten.forEach { it.placeRelative(0, y); y += it.height + tussen }
    }
}

/** Een vierkant met deze kant in pixels, pas gelezen bij het meten: zo staat de tekening meteen in de maat die `OpEenScherm` net koos. */
private fun Modifier.vierkant(kant: () -> Int) = layout { stuk, _ -> val k = kant(); val vlak = stuk.measure(Constraints.fixed(k, k)); layout(k, k) { vlak.place(0, 0) } }

/** Een lijnicoon (of het MDK'tje) van `kant` pixels, de naam, en één gewone regel over vandaag. `bezig`: een gele regel eronder. */
@Composable
private fun BeginTegel(titel: String, onder: String, @DrawableRes beeld: Int, kant: () -> Int, modifier: Modifier, bezig: String? = null, klaar: Boolean = false, tik: () -> Unit) = Box(
    modifier.kaart().clickable(onClick = tik).clearAndSetSemantics {
        contentDescription = listOfNotNull(titel, onder, bezig).filter { it.isNotEmpty() }.joinToString(", "); role = Role.Button; onClick { tik(); true }
    }
) {
    Column(Modifier.align(Alignment.Center).fillMaxWidth().padding(6.dp, 8.dp), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
        Image(painterResource(beeld), null, Modifier.vierkant(kant))
        Tekst(titel, 18.sp, gewicht = FontWeight.SemiBold, midden = true)
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(1.dp), Alignment.CenterHorizontally) {
            Tekst(onder.ifEmpty { " " }, 14.5.sp, kleur = Color(0xFFC4C4C4), regel = 19.sp, midden = true, regels = 3)
            if (bezig != null) Tekst(samen(bezig), 14.5.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regel = 19.sp, midden = true)
        }
    }
    if (klaar) Canvas(Modifier.align(Alignment.TopEnd).padding(11.dp).size(26.dp)) { drawCircle(Kleur.accent); vink(Kleur.opGeel, 2.4f) }
}

/** `vrij`: de hoogte (dp) die de kaart inneemt zolang ze laadt. */
@Composable
private fun HoofddoelKaart(stand: BeginStand, vrij: Float, modifier: Modifier, tik: () -> Unit) {
    val doel = stand.doelen?.hoofddoel
    val smal = krap()
    val laadt = doel == null && !stand.geladen
    // De kcal van de tegel Voeding telt ook hier: anders staan er twee verschillende getallen op één scherm.
    val klein = stand.doelen?.klein.orEmpty().map { if (it.soort == "voeding" && stand.dag.kcal != null) it.copy(huidig = stand.dag.kcal) else it }
    Column(
        modifier.fillMaxWidth().heightIn(min = if (laadt) vrij.dp else 0.dp).kaart(Kleur.accent.copy(alpha = 0.45f))
            .background(Brush.linearGradient(0f to Kleur.accent.copy(alpha = 0.12f), 0.5f to Color.Transparent))
            .clickable(onClickLabel = t("Opent je progressie"), role = Role.Button, onClick = tik).padding(16.dp)
    ) {
        val kop = t("Jouw hoofddoel")
        Row(Modifier.padding(bottom = 8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Tekst(kop.uppercase(), 13.sp, Modifier.semantics { text = AnnotatedString(kop) }, Kleur.accent, FontWeight.SemiBold, ruimte = 1.6.sp)
            Canvas(Modifier.size(7.dp, 11.dp)) {
                drawPath(Path().apply { moveTo(0f, 0f); lineTo(size.width, size.height / 2); lineTo(0f, size.height) }, Kleur.accent, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
        when {
            doel != null -> BeginHoofddoel(doel, smal)
            laadt -> Box(Modifier.fillMaxWidth().height((vrij - 64).coerceAtLeast(64f).dp), Alignment.Center) { Draaier() }
            else -> Tekst(t("Nog geen hoofddoel ingesteld. Bekijk je progressie."), 15.sp, Modifier.padding(vertical = 6.dp), Kleur.dim, regel = 21.sp)
        }
        if (klein.isNotEmpty()) {
            Box(Modifier.padding(vertical = 12.dp).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
            if (smal) Column(verticalArrangement = Arrangement.spacedBy(14.dp)) { klein.forEach { BeginKleinDoel(it, Modifier.fillMaxWidth()) } }
            else Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), Arrangement.spacedBy(12.dp)) { klein.forEach { BeginKleinDoel(it, Modifier.weight(1f).fillMaxHeight()) } }
        }
    }
}

private val CIJFER = 74.sp

@Composable
private fun BeginHoofddoel(doel: Doel, smal: Boolean) {
    val letters = LocalDensity.current.fontScale.coerceAtLeast(1f)
    val links: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            // Het cijfer krimpt tot 55 % als het niet past. Bij grote letters mag het verder: zo blijft het altijd heel.
            // Op de iPhone houdt de letter zelf plaats vrij boven het cijfer, hier niet: vandaar de 12.
            if (doel.huidig != null) Kop(Opmaak.waarde(doel.huidig, doel.eenheid), CIJFER, Modifier.padding(top = 12.dp), kleinste = CIJFER * (0.55f / letters))
            Tekst(samen(BeginTekst.wat(doel)), if (doel.huidig == null) 16.sp else 14.sp, kleur = if (doel.huidig == null) Kleur.tekst else Kleur.dim, regel = if (doel.huidig == null) 22.sp else 19.sp)
        }
    }
    val rechts: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Tekst(buildAnnotatedString {
                withStyle(SpanStyle(Kleur.dim)) { append(t("Doel").uppercase() + " ") }
                append(Opmaak.waarde(doel.doel, doel.eenheid))
            }, 21.sp, gewicht = FontWeight.SemiBold, regels = 1, kleinste = 13.sp)
            BeginTekst.teGaan(doel).let { if (it.isNotEmpty()) Tekst(samen(it), 15.sp, kleur = Kleur.dim, regel = 20.sp) }
            doel.deel?.let { Balk(it, Color(0xFFD0D0D0), 5.dp, Modifier.padding(top = 3.dp).widthIn(max = 140.dp)) }
        }
    }
    if (smal) Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) { links(); rechts() }
    // Het cijfer krijgt zijn volle maat zolang er ernaast genoeg plaats blijft voor het doel.
    else Layout({ links(); rechts() }, Modifier.fillMaxWidth()) { (cijfer, doelen), ruimte ->
        val gat = 18.dp.roundToPx(); val vrij = ruimte.maxWidth - gat
        val l = cijfer.measure(Constraints(maxWidth = (vrij - (118 * letters).dp.roundToPx()).coerceAtLeast(vrij / 2)))
        val r = doelen.measure(Constraints(maxWidth = vrij - l.width))
        val hoog = maxOf(l.height, r.height)
        layout(ruimte.maxWidth, hoog) { l.placeRelative(0, (hoog - l.height) / 2); r.placeRelative(l.width + gat, (hoog - r.height) / 2) }
    }
}

/** Het icoontje voor de waarde, eronder waar je naartoe gaat, en een balkje. Het woord staat er niet bij (Max, 23/12/2026); een schermlezer hoort het wel. */
@Composable
private fun BeginKleinDoel(doel: KleinDoel, modifier: Modifier) = Column(modifier.clearAndSetSemantics { contentDescription = BeginTekst.zin(doel) }, Arrangement.spacedBy(3.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        val beeld = when (doel.soort) { "voeding" -> R.drawable.menu_voeding; "workouts" -> R.drawable.menu_training; "stappen" -> R.drawable.stappen; "checkin" -> R.drawable.tegel_dagboek; else -> null }
        if (beeld != null) Image(painterResource(beeld), null, Modifier.size(20.dp), colorFilter = ColorFilter.tint(DOF))
        else Canvas(Modifier.size(20.dp)) { drawCircle(DOF, size.minDimension / 2 - 0.8.dp.toPx(), style = Stroke(1.6.dp.toPx())); vink(DOF, 1.6f) }
        // "Nog niets" past op het smalste toestel niet op één regel.
        val twee = doel.huidig == null && LocalConfiguration.current.screenWidthDp / LocalDensity.current.fontScale < 350
        Tekst(BeginTekst.stand(doel), if (twee) 14.sp else 17.sp, gewicht = FontWeight.Bold, regels = if (twee) 2 else 1, kleinste = 13.sp)
    }
    Tekst(BeginTekst.achter(doel), 13.5.sp, kleur = Kleur.dim, regel = 18.sp)
    // De balkjes staan op één lijn, ook als maar één van de drie zinnen erboven twee regels nodig heeft.
    Spacer(Modifier.weight(1f))
    // Zonder doel is er niets om een balk tegen af te meten.
    if (doel.doel != null) Balk(doel.deel, Kleur.accent, 4.dp)
}

private val DOF = Color(0xFFC4C4C4)

@Composable
private fun Balk(deel: Double, kleur: Color, hoogte: Dp, modifier: Modifier = Modifier) = Canvas(modifier.fillMaxWidth().height(hoogte).clip(CircleShape)) {
    val rond = CornerRadius(size.height / 2)
    drawRoundRect(Color.White.copy(alpha = 0.12f), cornerRadius = rond)
    if (deel > 0) drawRoundRect(kleur, size = Size((size.width * deel.toFloat().coerceAtMost(1f)).coerceAtLeast(size.height), size.height), cornerRadius = rond)
}

private fun DrawScope.vink(kleur: Color, dikte: Float) = drawPath(
    Path().apply { moveTo(size.width * 0.3f, size.height * 0.52f); lineTo(size.width * 0.44f, size.height * 0.66f); lineTo(size.width * 0.7f, size.height * 0.36f) },
    kleur, style = Stroke(dikte.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
)
