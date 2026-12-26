// De hoeveelheid van een voedingsmiddel kiezen of wijzigen (22/12/2026, nrs. 2 en 25). Het portieblad (iets nieuws
// toevoegen) en het wijzigblad (iets wat er al staat) rekenen hiermee en tonen dezelfde kiezer: − 1 stuk +.
//
// De rekenregels zijn die van web (assets/features/client/voeding-portie-model.js): een andere hoeveelheid vertrekt
// altijd van de waarden van voor het typen, nooit van wat er net uit een tussenstap kwam. Wie van 120 naar 150 gaat,
// typt onderweg 1 en 15; reken je telkens verder op de vorige uitkomst, dan is 0,4 g vet bij "1" al nul en blijft het nul.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Waar elke andere hoeveelheid van vertrekt: het item zoals het nu is, met zijn gewicht of zijn aantal porties. */
class VoedingBasis private constructor(
    val item: JsonObject, val soort: Soort,
    /** De naam zonder aantal ("Kip wrap (Medium)" bij "Kip wrap (Medium) × 1,5"). */
    val naam: String,
    /** Bij hoeveel gram (of porties) de waarden hieronder horen. */
    val hoeveel: Double, private val waarden: Map<String, Double>,
    /** De hoeveelheid waarmee het blad opent. */
    val start: Double,
    /** Iets nieuws uit de lijst: zijn gewone portie. `edited` zegt dan of de klant daarvan afweek. */
    private val gewoon: Double?, val eenheid: String,
) {
    enum class Soort { GRAM, PORTIE }

    /** Het lichtste gewicht: 1 gram, of minder als het product zelf lichter is (een capsule van een halve gram). */
    val gramMin get() = minOf(1.0, start)
    fun binnenGrenzen(n: Double) = if (soort == Soort.GRAM) n.coerceIn(gramMin, GRAM_MAX) else n.coerceIn(0.5, PORTIES_MAX)

    /**
     * Het item bij een andere hoeveelheid. Zelfde hoeveelheid als het vertrekpunt: exact dezelfde waarden terug, ook al
     * waren die ooit anders afgerond. Al de rest van het item (bron, zekerheid, code) blijft staan.
     */
    fun met(n: Double): JsonObject {
        val factor = n / hoeveel; val zelfde = abs(factor - 1) < 1e-9
        val uit = LinkedHashMap<String, JsonElement>(item)
        // Iets nieuws rekent eerst maal het gewicht en deelt dan, zoals web: een half rondt dan overal dezelfde kant op.
        for (veld in VELDEN) { val w = waarden[veld] ?: 0.0; uit[veld] = getalJson(if (gewoon != null) rondWaarde(w * n / hoeveel, veld) else if (zelfde) w else rondWaarde(w * factor, veld)) }
        if (soort == Soort.GRAM) uit["grams"] = getalJson(VoedingReken.rond1(n))
        // De naam die bewaard wordt, blijft Nederlands geschreven: ze verandert niet met de taal van het scherm.
        else uit["name"] = JsonPrimitive(if (n == 1.0) naam else "$naam × ${Getal.veld(VoedingReken.rond1(n))}".take(200))
        if (gewoon != null) uit["edited"] = JsonPrimitive(abs(n - gewoon) > 1e-9) else if (!zelfde) uit["edited"] = JsonPrimitive(true)
        return JsonObject(uit)
    }

    fun macro(n: Double) = Macro.van(met(n))

    companion object {
        val VELDEN = listOf("kcal", "eiwit", "vet", "kh", "vezels")
        const val GRAM_MAX = 2000.0
        const val PORTIES_MAX = 20.0

        private fun waarden(m: Macro) = mapOf("kcal" to m.kcal, "eiwit" to m.eiwit, "vet" to m.vet, "kh" to m.kh, "vezels" to m.vezels).mapValues { maxOf(0.0, it.value) }

        /** Een gelogd item. `eenheid` is "ml" bij een drank uit de lijst. */
        fun vanItem(j: JsonElement?, eenheid: String = "g"): VoedingBasis {
            val item = j as? JsonObject ?: JsonObject(emptyMap())
            val waarden = waarden(Macro.van(item)); val voluit = item["name"].tekst ?: "?"
            val gram = VoedingReken.getal(item["grams"])
            if (gram != null && gram > 0) return VoedingBasis(item, Soort.GRAM, voluit, gram, waarden, gram, null, eenheid)
            val (naam, porties) = portiesUitNaam(voluit)
            return VoedingBasis(item, Soort.PORTIE, naam, porties, waarden, porties, null, eenheid)
        }

        /** Een hele maaltijd van eerder: ze verandert als geheel, in porties. */
        fun geheel(naam: String, items: List<JsonElement>): VoedingBasis {
            val som = waarden(VoedingReken.som(items))
            return VoedingBasis(buildJsonObject { put("name", naam); som.forEach { (veld, w) -> put(veld, getalJson(w)) } }, Soort.PORTIE, naam, 1.0, som, 1.0, null, "g")
        }

        /** Een product uit de lijst (of een merkproduct): de exacte waarden per 100 gram. `start`: waarmee het blad opent. */
        fun vanProduct(p: Voedingsmiddel, start: Double? = null): VoedingBasis {
            val item = buildJsonObject {
                put("name", p.naam); put("grams", 100); for (veld in VELDEN) put(veld, 0)
                // Een merkproduct is door gebruikers van Open Food Facts ingevuld: minder zeker dan de eigen lijst.
                put("source", p.bron); put("confidence", if (p.isMerk) "medium" else "high"); put("edited", false); put("sourceId", p.bronId?.let(::JsonPrimitive) ?: JsonNull)
            }
            val gewoon = p.portieGram
            return VoedingBasis(item, Soort.GRAM, p.naam, 100.0, waarden(p.per100), minOf(GRAM_MAX, start ?: gewoon), gewoon, p.eenheid)
        }

        private val aantalInNaam = Regex("""\s*×\s*(\d+(?:[.,]\d+)?)\s*$""")
        /**
         * Iets zonder gewicht (een recept, een eigen maaltijd zonder gram) telt in porties. Het aantal staat in de naam,
         * "Kip wrap (Medium) × 1,5", zoals bij het toevoegen uit Mijn maaltijden: zo ziet ook de coach het.
         */
        fun portiesUitNaam(naam: String): Pair<String, Double> {
            val deel = aantalInNaam.find(naam) ?: return naam to 1.0
            val n = deel.groupValues[1].replace(',', '.').toDoubleOrNull()?.takeIf { it > 0 && it <= 1000 } ?: return naam to 1.0
            return naam.substring(0, deel.range.first) to n
        }

        /**
         * Een waarde na het omrekenen. Vanaf 10: kcal zonder decimaal en grammen op één decimaal, zoals overal in de app.
         * Daaronder blijft er meer van over: 0,2 g vet per 100 g is bij 5 g 0,01 g. Zou daar 0 bewaard worden, dan is het
         * bij een volgende wijziging voorgoed weg. Op het scherm wordt nog altijd gewoon afgerond.
         */
        fun rondWaarde(w: Double, veld: String): Double = when {
            !w.isFinite() || w <= 0 -> 0.0
            w >= 10 -> if (veld == "kcal") VoedingReken.rond(w) else VoedingReken.rond1(w)
            w >= 1 -> VoedingReken.rond1(w)
            else -> maxOf(0.001, VoedingReken.rond(w * 1000) / 1000)
        }
    }
}

/** Wat de klant toevoegt of wijzigt: één product, een hele maaltijd van eerder, of een uit Mijn maaltijden. */
class VoedingKeuze private constructor(
    /** De titel van het blad: de naam zonder de maat erin. */
    val naam: String, val basis: VoedingBasis, val maat: VoedingMaat?,
    /** De naam waaronder de maaltijd bewaard wordt; leeg voor één product. */
    val maaltijdNaam: String? = null,
    /** Een merkproduct: de bron hoort erbij (Open Food Facts). */
    val merk: Boolean = false, private val maak: (Double) -> List<JsonObject>,
) {
    fun items(hoeveel: Double) = maak(hoeveel)
    fun macro(hoeveel: Double) = VoedingReken.som(maak(hoeveel))

    companion object {
        /** Een zoekresultaat: het blad opent met de portie van vorige keer, of met de gewone portie. */
        fun product(p: Voedingsmiddel, maten: VoedingMaten, inGram: Boolean, vorige: JsonElement? = null): VoedingKeuze {
            val basis = VoedingBasis.vanProduct(p, maten.startGram(p, vorige, inGram)); val maat = maten.van(p)
            return VoedingKeuze(VoedingMaten.naamZonderMaat(p.naam, maat), basis, maat, merk = p.isMerk) { listOf(basis.met(it)) }
        }

        /** Iets wat al gelogd is. */
        fun item(j: JsonElement?, maten: VoedingMaten): VoedingKeuze {
            val basis = VoedingBasis.vanItem(j).let { VoedingBasis.vanItem(j, maten.eenheid(it.naam)) }
            val maat = if (basis.soort == VoedingBasis.Soort.GRAM) maten.gewone(basis.naam) else null
            return VoedingKeuze(VoedingMaten.naamZonderMaat(basis.naam, maat), basis, maat) { listOf(basis.met(it)) }
        }

        /** Iets uit "Vaak bij je lunch": meestal één product, soms een hele maaltijd waarin elk product meeschaalt. */
        fun eerder(rij: VoedingVaak.Rij, maten: VoedingMaten): VoedingKeuze {
            if (rij.items.size == 1) return item(rij.items[0], maten)
            val delen = rij.items.map { VoedingBasis.vanItem(it) }
            return VoedingKeuze(VoedingTaal.maaltijd(rij.naam), VoedingBasis.geheel(rij.naam, rij.items), null, rij.data["name"].tekst) { porties -> delen.map { it.met(it.hoeveel * porties) } }
        }

        /** Een maaltijd uit Mijn maaltijden, in porties. */
        fun bewaard(m: BewaardeMaaltijd) = VoedingKeuze(m.opScherm, VoedingBasis.geheel(m.naam, m.items), null, m.naam) { m.itemsVoorDag(it) }
    }
}

/**
 * De kiezer uit de schets: − 1 stuk +, met het gewicht eronder en "Liever in gram". `maat`: de maat bij dit product, als
 * er een is. `inGram` en `kies`: wat de klant liever heeft (PortieKeuze).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HoeveelheidKiezer(basis: VoedingBasis, maat: VoedingMaat?, hoeveel: Double, inGram: Boolean, kies: (Boolean) -> Unit, zet: (Double) -> Unit) = Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
    // De klant wisselde in dit blad zelf; tot dan toont een gewicht dat niet op een halve maat uitkomt zich in gram.
    var gewisseld by remember(basis) { mutableStateOf(false) }
    val porties = basis.soort == VoedingBasis.Soort.PORTIE
    val inMaat = !porties && maat != null && !inGram && (gewisseld || maat.halven(basis.start) != null)

    /** "1½" als het gewicht op een halve maat uitkomt, anders het echte aantal ("1,2 stuk"): nooit stil afronden. */
    fun tekst(n: Double) = when {
        porties -> VoedingMaten.portiesTekst(n)
        inMaat -> maat.tekst(maat.halven(n) ?: maxOf(0.1, VoedingReken.rond1(maat.aantal(n))))
        else -> VoedingMaten.gramTekst(n, basis.eenheid)
    }
    fun volgende(richting: Int) = when {
        porties -> basis.binnenGrenzen(VoedingMaat.volgendeHalve(hoeveel, richting))
        // Voorbij de grens blijft de hoeveelheid staan (de knop gaat uit), in plaats van op een scheve maat te landen.
        inMaat -> maat.gram(VoedingMaat.volgendeHalve(maat.aantal(hoeveel), richting)).takeIf { it in basis.gramMin..VoedingBasis.GRAM_MAX } ?: hoeveel
        else -> VoedingMaat.volgendGewicht(hoeveel, richting)
    }

    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
        StapKnop(false, t("Minder"), volgende(-1), hoeveel, zet)
        Box(Modifier.weight(1f, false).widthIn(min = 122.dp), Alignment.Center) {
            if (porties || inMaat) Tekst(
                tekst(hoeveel), 30.sp, Modifier.semantics { contentDescription = t("Hoeveelheid: {aantal}", "aantal" to tekst(hoeveel)); liveRegion = LiveRegionMode.Polite },
                gewicht = FontWeight.Bold, midden = true, regel = 36.sp, regels = 2,
            ) else GramVeld(hoeveel, basis.eenheid) { zet(basis.binnenGrenzen(it)) }
        }
        StapKnop(true, t("Meer"), volgende(1), hoeveel, zet)
    }
    if (!porties && maat != null) FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), itemVerticalAlignment = Alignment.CenterVertically) {
        if (inMaat) {
            Tekst(VoedingMaten.gramTekst(hoeveel, basis.eenheid), 16.sp, kleur = Kleur.dim)
            PaginaLink(if (basis.eenheid == "ml") t("Liever in milliliter") else t("Liever in gram")) { gewisseld = false; kies(true) }
        } else PaginaLink(t("Liever in {maat}", "maat" to maat.meervoud)) { gewisseld = true; kies(false) }
    }
}

/** De ronde − en +, 56 groot. Aan de grens gaat de knop uit; een − maakt nooit méér (minder dan een halve maat blijft staan). */
@Composable
private fun StapKnop(plus: Boolean, naam: String, volgend: Double, nu: Double, zet: (Double) -> Unit) {
    val kan = if (plus) volgend > nu + 1e-9 else volgend < nu - 1e-9
    Box(
        Modifier.size(56.dp).alpha(if (kan) 1f else 0.35f).clip(CircleShape).border(1.dp, VoedingKleur.knopRand, CircleShape).clickable(kan, role = Role.Button) { zet(volgend) }.semantics { contentDescription = naam },
        Alignment.Center,
    ) { PlusTeken(plus, 18f) }
}

/** Het teken + of − in het geel, met een lijn die past bij de maat. */
@Composable
fun PlusTeken(plus: Boolean, maat: Float) = Canvas(Modifier.size(maat.dp)) {
    val d = 2.dp.toPx(); val m = size.width / 2
    drawLine(Kleur.accent, Offset(d / 2, m), Offset(size.width - d / 2, m), d, StrokeCap.Round)
    if (plus) drawLine(Kleur.accent, Offset(m, d / 2), Offset(m, size.height - d / 2), d, StrokeCap.Round)
}

/** Het gewicht in het groot, dat de klant ook kan intypen. Zolang hij erin staat, toont het wat hij typt. */
@Composable
private fun GramVeld(waarde: Double, eenheid: String, zet: (Double) -> Unit) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    var tekst by remember { mutableStateOf(TextFieldValue(Getal.veld(waarde))) }
    // Van buitenaf gewijzigd (− of +), of de klant is klaar met typen: de echte waarde.
    LaunchedEffect(waarde, actief) { if (Getal.lees(tekst.text) != waarde && !(actief && tekst.text.isEmpty())) tekst = Getal.veld(waarde).let { TextFieldValue(it, TextRange(it.length)) } }
    // Een tik op het getal kiest het helemaal: wie een ander gewicht wil, typt het gewoon.
    LaunchedEffect(actief) { if (actief) tekst = tekst.copy(selection = TextRange(0, tekst.text.length)) }
    val lijn = if (actief) Kleur.accent else VoedingKleur.knopRand
    // Het veld is zo breed als het getal, met plaats voor de cursor.
    val stijl = TextStyle(Kleur.tekst, 30.sp, FontWeight.Bold, fontFamily = Letter.tekst, textAlign = TextAlign.End); val meter = rememberTextMeasurer()
    val breed = with(LocalDensity.current) { (meter.measure(tekst.text, stijl, softWrap = false, maxLines = 1).size.width + 1).toDp() + 3.dp }
    Row(Modifier.drawBehind { drawLine(lijn, Offset(0f, size.height), Offset(size.width, size.height), 1.dp.toPx()) }, Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
        BasicTextField(
            tekst, { nieuw ->
                val schoon = nieuw.text.filter { it.isDigit() || it in ",." }.take(6)
                val anders = schoon != tekst.text
                tekst = if (schoon == nieuw.text) nieuw else TextFieldValue(schoon, TextRange(schoon.length))
                if (anders) Getal.lees(schoon)?.takeIf { it > 0 }?.let(zet)
            },
            Modifier.width(maxOf(44.dp, breed)).heightIn(min = 48.dp).typVeeg(tekst.text.isNotEmpty()).semantics { contentDescription = if (eenheid == "ml") t("Hoeveelheid in milliliter") else t("Gewicht in gram") },
            textStyle = stijl, singleLine = true, cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
            decorationBox = { veld -> Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), Alignment.CenterEnd) { veld() } },
        )
        Tekst(if (eenheid == "ml") "ml" else "g", 20.sp, Modifier.clearAndSetSemantics { }, Kleur.dim, FontWeight.SemiBold)
    }
}
