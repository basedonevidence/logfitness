// De lijst die de klant nakijkt voor ze bij zijn dag komt (22/12/2026, nr. 31): wat AI herkende in een zin of op een foto,
// met de gram die hij kan bijstellen. "Beschrijf het", de foto en de chat tonen dezelfde lijst en rekenen met dezelfde
// regels (VoedingNakijkRegels in VoedingAIBlad.swift).
//
// Een ander gewicht vertrekt altijd van de waarden van voor het typen: wie van 120 naar 150 gaat, typt onderweg 1 en 15.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.UUID
import kotlin.math.abs
import kotlin.math.ceil
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Eén product in de lijst. `basis`: de waarden waar een ander gewicht van vertrekt; leeg zolang het gewicht niet wijzigde.
 * `toegevoegd`: door de klant zelf uit de voedingslijst gekozen, dus geen schatting.
 */
class NakijkProduct(val item: JsonObject, val basis: JsonObject? = null, val toegevoegd: Boolean = false, val id: String = UUID.randomUUID().toString())

object VoedingNakijkRegels {
    /** Zoveel producten kan een maaltijd dragen (meal-model.js). */
    const val HOOGSTENS = 30
    private const val MAX = 50_000.0
    private val bronnen = setOf("mdk", "off", "kookboek", "saved", "manual")
    private val zekerheden = setOf("high", "medium", "low", "user")

    fun label(veld: String) = when (veld) { "kcal" -> t("Kcal"); "eiwit" -> t("Eiwit"); "vet" -> t("Vet"); "kh" -> t("Koolhydraten"); "vezels" -> t("Vezels"); else -> t("Gewicht") }
    fun geldig(veld: String, n: Double) = if (veld == "grams") n > 0 && n <= MAX else n in 0.0..MAX

    /** Eén waarde wijzigen. Alleen het gewicht neemt de rest evenredig mee, en dan altijd vanaf `basis`. */
    fun zet(p: NakijkProduct, veld: String, n: Double): NakijkProduct {
        val nieuw = LinkedHashMap<String, JsonElement>(p.item)
        nieuw[veld] = getalJson(n); nieuw["edited"] = JsonPrimitive(true)
        // Wie een waarde zelf invult, weet het beter: een volgend gewicht vertrekt van wat er nu staat.
        if (veld != "grams") return NakijkProduct(JsonObject(nieuw), null, p.toegevoegd, p.id)
        val basis = p.basis ?: p.item; val toen = VoedingReken.getal(basis["grams"])
        if (toen != null && toen > 0) for (v in VoedingBasis.VELDEN) VoedingReken.getal(basis[v])?.let { nieuw[v] = if (abs(n - toen) < 1e-9) getalJson(it) else getalJson(VoedingReken.rond1(it * n / toen)) }
        return NakijkProduct(JsonObject(nieuw), basis, p.toegevoegd, p.id)
    }

    private fun naam(item: JsonObject) = item["name"].tekst.orEmpty().trim().also { if (it.isEmpty() || it.length > 200) throw AppFout(t("Geef elk product een naam van maximaal 200 tekens.")) }
    private val controleer get() = AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt."))

    /** Een product dat de klant zelf toevoegde houdt zijn eigen bron; een recept heeft geen gewicht. */
    private fun eigen(item: JsonObject): JsonObject = buildJsonObject {
        put("name", naam(item))
        item["grams"]?.let { VoedingReken.getal(it) }?.let { if (!geldig("grams", it)) throw controleer; put("grams", getalJson(it)) }
        for (veld in VoedingBasis.VELDEN) put(veld, getalJson((VoedingReken.getal(item[veld]) ?: 0.0).also { if (!geldig(veld, it)) throw controleer }))
        put("source", item["source"].tekst?.takeIf { it in bronnen } ?: "manual"); put("confidence", item["confidence"].tekst?.takeIf { it in zekerheden } ?: "user"); put("edited", item["edited"].waar == true)
        item["sourceId"].tekst?.let { put("sourceId", it.take(200)) }
    }

    /** Wat AI herkende: elke waarde moet er staan. */
    private fun herkend(item: JsonObject, zekerheid: String): JsonObject = buildJsonObject {
        put("name", naam(item)); put("source", "openai"); put("confidence", zekerheid.takeIf { it in zekerheden } ?: "medium"); put("edited", item["edited"].waar == true)
        for (veld in listOf("grams") + VoedingBasis.VELDEN) put(veld, getalJson(VoedingReken.getal(item[veld])?.takeIf { geldig(veld, it) } ?: throw controleer))
    }

    /** De items zoals ze bewaard worden, nagekeken. */
    fun items(producten: List<NakijkProduct>, zekerheid: String): List<JsonObject> {
        if (producten.isEmpty()) throw AppFout(t("Er is geen ingrediënt om toe te voegen."))
        return producten.map { if (it.toegevoegd) eigen(it.item) else herkend(it.item, zekerheid) }
    }

    fun schatting(producten: List<NakijkProduct>) = when (val n = producten.count { !it.toegevoegd && it.item["edited"].waar != true }) {
        0 -> t("Je hebt alle porties zelf gecontroleerd.")
        1 -> t("Eén portie is een schatting. Controleer ze en pas aan waar nodig.")
        else -> t("{n} porties zijn schattingen. Controleer ze en pas aan waar nodig.", "n" to n)
    }

    fun herkendTekst(n: Int) = meervoud(n, "{n} product herkend", "{n} producten herkend")
}

/** De lijst op het scherm. `gewijzigd` loopt na elke wijziging: zo bewaart de foto haar concept op het toestel. */
class VoedingNakijk(val naam: String, producten: List<NakijkProduct>, val note: String = "", val zekerheid: String = "medium", onthoud: Boolean = true, private val gewijzigd: () -> Unit = {}) {
    var producten by mutableStateOf(producten); private set
    var onthoud by mutableStateOf(onthoud); private set
    /** Wat er net bijkwam: die kaart licht even op. */
    var nieuw by mutableStateOf<String?>(null)
    var fout by mutableStateOf<String?>(null)
    /** De aanvraagcode waaronder deze lijst in de dag komt: een tweede poging maakt dezelfde rij, een nieuwe lijst een nieuwe. */
    val code = UUID.randomUUID().toString()
    val kcal get() = producten.sumOf { VoedingReken.getal(it.item["kcal"]) ?: 0.0 }
    val vol get() = producten.size >= VoedingNakijkRegels.HOOGSTENS

    private fun werk(lijst: List<NakijkProduct>) { producten = lijst; fout = null; gewijzigd() }
    /** Een leeg of onaf vak verandert niets: wat er stond, blijft gelden. */
    fun zet(id: String, veld: String, waarde: Double?) { if (waarde != null && VoedingNakijkRegels.geldig(veld, waarde)) werk(producten.map { if (it.id == id) VoedingNakijkRegels.zet(it, veld, waarde) else it }) }
    fun zetNaam(id: String, naam: String) = werk(producten.map { if (it.id == id) NakijkProduct(JsonObject(it.item + ("name" to JsonPrimitive(naam.take(200)))), it.basis, it.toegevoegd, id) else it })
    /** `laatste`: wat er staat als de klant ook het laatste product weghaalt. */
    fun haalWeg(id: String, laatste: String) { if (producten.size == 1) fout = laatste else werk(producten.filter { it.id != id }) }
    fun voegBij(item: JsonObject) { if (!vol) NakijkProduct(item, null, true).let { werk(producten + it); nieuw = it.id } }
    fun zetOnthoud(aan: Boolean) { onthoud = aan; gewijzigd() }

    fun items() = VoedingNakijkRegels.items(producten, zekerheid)

    /** De registratie zoals de web-app ze maakt voor een beschreven maaltijd (bron "tekst"). */
    fun rij(datum: String, maaltijd: Maaltijd): JsonObject {
        val schoon = items(); val titel = naam.trim().ifEmpty { schoon[0]["name"].tekst.orEmpty() }
        if (titel.length > 200) throw AppFout(t("Geef je maaltijd een naam van maximaal 200 tekens."))
        return JsonObject(VoedingVaak.rij(schoon, datum, maaltijd, titel, onthoud) + ("bron" to JsonPrimitive("tekst")))
    }
}

/**
 * De lijst met alles eronder: de schatting, de maaltijd, "Bewaar in Mijn maaltijden" en de knop. `uitleg`: de regel onder
 * de producten. `voegToe`: "Ingrediënt toevoegen", waar het blad een zoekscherm heeft.
 */
@Composable
fun VoedingNakijkLijst(
    lijst: VoedingNakijk, uitleg: String, laatste: String, maaltijd: Maaltijd, kies: (Maaltijd) -> Unit, bezig: Boolean, knop: String = t("Toevoegen aan dag"),
    voegToe: (() -> Unit)? = null, klaar: () -> Unit,
) = Column(Modifier.fillMaxWidth()) {
    lijst.producten.forEach { p -> key(p.id) { NakijkKaart(lijst, p, laatste, !bezig) } }
    if (voegToe != null && !lijst.vol) VoedingKnop(t("Ingrediënt toevoegen"), Modifier.fillMaxWidth().padding(top = 2.dp), !bezig, tik = voegToe)
    VoedingUitleg(uitleg, Modifier.padding(top = 12.dp, bottom = 16.dp))
    VoedingLabel(t("Maaltijd"), Modifier.padding(bottom = 8.dp))
    Pillen(Maaltijd.entries.map { it to it.label }, maaltijd, t("Maaltijd"), kies)
    Ruimte(6)
    Vinkje(t("Bewaar in Mijn maaltijden"), lijst.onthoud, lijst::zetOnthoud)
    Ruimte(8)
    // Vlak boven de knop: wie net op de knop tikte, kijkt daar.
    lijst.fout?.let { MeldingRegel(it, Modifier.padding(bottom = 12.dp)) }
    GeleKnop(if (bezig) t("Bezig…") else knop, !bezig, tik = klaar)
    VoedingUitleg(t("Samen {kcal} kcal", "kcal" to VoedingTekst.heel(lijst.kcal)), Modifier.fillMaxWidth().padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }, midden = true)
}

private val rond14 = RoundedCornerShape(14.dp)

@Composable
private fun NakijkKaart(lijst: VoedingNakijk, p: NakijkProduct, laatste: String, kanWeg: Boolean) {
    val naam = p.item["name"].tekst.orEmpty(); val gram = VoedingReken.getal(p.item["grams"])?.takeIf { it > 0 }
    val nieuw = lijst.nieuw == p.id
    if (nieuw) LaunchedEffect(Unit) { delay(1600); if (lijst.nieuw == p.id) lijst.nieuw = null }
    var open by rememberSaveable(p.id) { mutableStateOf(false) }
    // De schuif wordt langer voor een zwaardere portie, maar krimpt niet terwijl de klant hem versleept.
    val hoogste = remember(p.id) { doubleArrayOf(1000.0) }
    if (gram != null && gram > hoogste[0]) hoogste[0] = ceil(gram)
    Column(
        Modifier.padding(bottom = 10.dp).fillMaxWidth().clip(rond14).background(if (nieuw) Kleur.accent.copy(alpha = 0.08f) else Color(0xFF111111)).border(1.dp, if (nieuw) Kleur.accent.copy(alpha = 0.6f) else Color(0xFF333333), rond14)
            .padding(start = 14.dp, top = 6.dp, end = 8.dp, bottom = 6.dp),
    ) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Tekst(naam, 16.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, regel = 21.sp)
            Tekst(VoedingTekst.kcal(VoedingReken.getal(p.item["kcal"]) ?: 0.0), 15.sp, kleur = Kleur.accent, gewicht = FontWeight.SemiBold, regels = 1)
            VoedingWegKnop(t("Verwijder {naam}", "naam" to naam), kanWeg) { lijst.haalWeg(p.id, laatste) }
        }
        VoedingUitleg(VoedingTekst.macros(Macro.van(p.item)), Modifier.padding(end = 6.dp))
        if (gram != null) Row(Modifier.padding(top = 4.dp, end = 6.dp).fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
            Schuif(gram, 1.0, hoogste[0], 1.0, t("Portie {naam}", "naam" to naam), Modifier.weight(1f)) { lijst.zet(p.id, "grams", it) }
            GetalVeld(gram, t("Gram {naam}", "naam" to naam), decimaal = true) { lijst.zet(p.id, "grams", it) }
            Tekst("g", 15.sp, kleur = Kleur.dim)
        }
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.heightIn(min = 44.dp).semantics(mergeDescendants = true) { stateDescription = if (open) t("open") else t("dicht") },
            Arrangement.spacedBy(8.dp), Alignment.CenterVertically,
        ) { Pijl(open); Tekst(t("Voedingswaarden aanpassen"), 15.sp, kleur = Kleur.dim) }
        if (open) Column(Modifier.padding(end = 6.dp, bottom = 8.dp), Arrangement.spacedBy(10.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { VoedingLabel(t("Naam")); VoedingVeld(naam, t("Naam van {naam}", "naam" to naam)) { lijst.zetNaam(p.id, it) } }
            VoedingBasis.VELDEN.chunked(2).forEach { rij ->
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
                    for (veld in rij) Column(Modifier.weight(1f), Arrangement.spacedBy(6.dp)) {
                        val label = VoedingNakijkRegels.label(veld)
                        VoedingLabel(label); GetalVeld(VoedingReken.getal(p.item[veld]), "$label, $naam", 130.dp, true) { lijst.zet(p.id, veld, it) }
                    }
                    if (rij.size == 1) Box(Modifier.weight(1f))
                }
            }
        }
    }
}
