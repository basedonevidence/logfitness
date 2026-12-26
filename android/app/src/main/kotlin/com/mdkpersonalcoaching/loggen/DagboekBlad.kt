// De bladen van het Dagboek (nr. 15): één vraag per blad, van onderaan, en "Wat wil je bijhouden?". Een blad bewaart zelf
// niets, het zegt aan de kaart welk veld welke waarde krijgt. Een tik telt meteen; tekst en cijfers tellen na 0,8 seconde
// stilte, bij het verlaten van het vak en bij het sluiten. Er is dus nergens een knop Versturen. Zelfde gedrag en teksten
// als assets/features/client/dagboek-blad.js van de web-app.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** De vraag van een rij. `vorig`: het vorige gewicht, of null als het niet gekend is of niet getoond mag worden. */
@Composable
fun DagVraagBlad(vraag: DagVraag, kaart: DagKaart, vorig: Weging?, bewaar: (Map<String, String?>) -> Unit, naarChat: (() -> Unit)?, sluit: () -> Unit) {
    val dag = remember { mutableStateMapOf<String, String>().apply { putAll(kaart.dag) } }
    val vakken = remember { vraag.velden.filter { it.soort != VeldSoort.SCHAAL && it.soort != VeldSoort.KEUZE }.associateWith { veld -> vakVan(veld, dag[veld.veld].orEmpty()) { bewaar(mapOf(veld.veld to it)) } } }
    val eerste = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    var straks by remember { mutableStateOf<Job?>(null) }
    /** Bij welke aanslag we al zeiden dat er iets niet klopt. Wie daarna nog eens naast het blad tikt, mag weg. */
    var gezegd by remember { mutableStateOf(-1) }

    fun probeer(dring: Boolean) {
        val keer = vakken.values.sumOf { it.keer }
        if (vakken.values.map { it.bewaarNu() }.all { it } || !dring && gezegd == keer) { straks?.cancel(); sluit() } else gezegd = keer
    }
    fun kies(veld: DagVeld, waarde: String?) {
        if (waarde == null) dag -= veld.veld else dag[veld.veld] = waarde
        bewaar(mapOf(veld.veld to waarde))
        straks?.cancel()
        // Eén vraag met één tik: het antwoord blijft nog even staan en dan sluit het blad.
        if (vraag.velden.size == 1 && waarde != null) straks = scope.launch { delay(Vlak.TOON_KEUZE); sluit() }
    }

    VlakBlad({ probeer(false) }, vraag.titel, { VlakKnop(t("Klaar")) { probeer(true) } }) {
        // Het toetsenbord gaat meteen open: overtypen is dan genoeg.
        LaunchedEffect(Unit) { if (vakken.isNotEmpty() && vraag.velden.first() in vakken) { withFrameNanos { }; eerste.requestFocus() } }
        if (vraag.uitleg.isNotEmpty()) Tekst(t(vraag.uitleg), 16.sp, Modifier.padding(bottom = 12.dp), Vlak.dim, regel = 23.sp)
        vraag.velden.filter { it.geldt(dag) }.forEachIndexed { plek, veld ->
            Column(Modifier.fillMaxWidth().padding(top = if (plek == 0) 0.dp else 20.dp)) {
                if (veld.kop.isNotEmpty()) Tekst(t(veld.kop), 16.sp, Modifier.padding(bottom = 8.dp).semantics { heading() }, Vlak.zacht, FontWeight.SemiBold, regel = 21.sp)
                if (veld.uitleg.isNotEmpty()) Tekst(t(veld.uitleg), 16.sp, Modifier.padding(bottom = 12.dp), Vlak.dim, regel = 23.sp)
                val vak = vakken[veld]
                if (vak == null) Antwoorden(vraag, veld, dag[veld.veld]) { kies(veld, it) }
                else { BewaartVanzelf(vak); Vak(vak, kaart, vorig, if (plek == 0) eerste else remember { FocusRequester() }, naarChat) { probeer(true) } }
            }
        }
    }
}

/** Een vak met wat er nu staat, zoals de klant het zou typen: "81,3", of 7 en 10. */
private fun vakVan(veld: DagVeld, nu: String, bewaar: (String?) -> Unit): TypVak = when (veld.soort) {
    VeldSoort.SLAAP -> DagInvoer.slaap(nu).let { m -> TypVak(veld, m?.let { "${it / 60}" }.orEmpty(), m?.let { (it % 60).toString().padStart(2, '0') }.orEmpty(), bewaar) }
    VeldSoort.GETAL, VeldSoort.GEHEEL -> TypVak(veld, DagInvoer.getal(nu)?.let(Getal::veld).orEmpty(), bewaar = bewaar)
    else -> TypVak(veld, nu, bewaar = bewaar)
}

@Composable
private fun Vak(vak: TypVak, kaart: DagKaart, vorig: Weging?, focus: FocusRequester, naarChat: (() -> Unit)?, klaar: () -> Unit) {
    val veld = vak.veld; val nu = kaart.dag[veld.veld]?.trim().orEmpty()
    when (veld.soort) {
        VeldSoort.SLAAP -> Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
            GrootVak(vak.tekst, t("Slaap"), t("uur"), "7", Modifier.weight(1f), true, vak.fout.isNotEmpty(), 4, focus, true, bijFocus = { vak.focus(it) }) { vak.typ(it) }
            GrootVak(vak.min, t("Slaap"), t("min"), "10", Modifier.weight(1f), true, vak.fout.isNotEmpty(), 2, klaar = klaar, bijFocus = { vak.focus(it, true) }) { vak.typ(it, true) }
        }
        VeldSoort.GETAL, VeldSoort.GEHEEL -> GrootVak(
            vak.tekst, t(veld.label), if (veld.eenheid.isEmpty()) "" else t(veld.eenheid), t(veld.voorbeeld), Modifier.fillMaxWidth(), veld.soort == VeldSoort.GEHEEL, vak.fout.isNotEmpty(),
            focus = focus, klaar = klaar, bijFocus = { vak.focus(it) },
        ) { vak.typ(it) }
        else -> TekstVak(vak.tekst, t(veld.label), if (veld.voorbeeld.isEmpty()) "" else t(veld.voorbeeld), veld.lang, focus, klaar, { vak.focus(it) }) { vak.typ(it) }
    }
    if (veld.veld == "gewicht" && vorig != null) Bij(t("Vorige keer, {datum}: {kg} kg", "datum" to Datum.inZin(vorig.datum, kaart.vandaag), "kg" to Opmaak.getal(vorig.kg, 2)))
    // Vrije tekst van vroeger past niet in een vak voor een getal: dan staat ze eronder.
    if (nu.isNotEmpty() && (veld.soort == VeldSoort.SLAAP && DagInvoer.slaap(nu) == null || (veld.soort == VeldSoort.GETAL || veld.soort == VeldSoort.GEHEEL) && DagInvoer.getal(nu) == null)) Bij(t("Nu staat er: {tekst}", "tekst" to nu))
    VlakFout(vak.fout)
    if (veld.soort == VeldSoort.SLAAP && naarChat != null) VlakLink(t("Staat het in een app? Stuur een schermafbeelding naar je MDK’tje."), Modifier.padding(top = 6.dp), Vlak.zacht, pijl = true, tik = naarChat)
}

@Composable
private fun Bij(tekst: String) = Tekst(tekst, 14.sp, Modifier.padding(top = 8.dp), Vlak.dim, regel = 20.sp)

/** Een schaal van 1 tot 10 in twee rijen van vijf, of vaste antwoorden onder elkaar. Nog eens tikken haalt het antwoord weg. */
@Composable
private fun Antwoorden(vraag: DagVraag, veld: DagVeld, nu: String?, kies: (String?) -> Unit) {
    if (veld.soort == VeldSoort.SCHAAL) {
        val gekozen = DagInvoer.getal(nu)?.let(Math::round)?.toInt()
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
            for (rij in 0..1) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                for (n in rij * 5 + 1..rij * 5 + 5) Antwoord("$n", n == gekozen, Modifier.weight(1f), t("{naam}: {n} van 10", "naam" to vraag.rijNaam, "n" to n), midden = true) { kies(if (n == gekozen) null else "$n") }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), Arrangement.SpaceBetween) {
            Tekst("1 = ${t(veld.laag)}", 14.sp, kleur = Vlak.dim); Tekst("10 = ${t(veld.hoog)}", 14.sp, kleur = Vlak.dim)
        }
        if (gekozen == null && !nu.isNullOrBlank()) Bij(t("Nu staat er: {tekst}", "tekst" to nu.trim()))
        return
    }
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
        veld.keuzes.forEach { keuze -> Antwoord(DagTekst.keuze(keuze), keuze == nu?.trim(), Modifier.fillMaxWidth()) { kies(if (keuze == nu?.trim()) null else keuze) } }
    }
    if (!nu.isNullOrBlank() && nu.trim() !in veld.keuzes) Bij(t("Nu staat er: {tekst}", "tekst" to nu.trim()))
}

/** "Wat wil je bijhouden?". Elke tik zet een vraag op de kaart of haalt ze eraf; wat de coach vraagt, blijft staan. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BijhoudBlad(model: DagboekModel, sluit: () -> Unit) {
    var vanCoach by remember { mutableStateOf(false) }
    VlakBlad(sluit, t("Wat wil je bijhouden?"), {
        Column {
            if (vanCoach) Tekst(t("Je coach vraagt dit. Het blijft op je kaart staan."), 16.sp, Modifier.padding(bottom = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }, Vlak.dim, regel = 22.sp)
            VlakKnop(t("Klaar"), tik = sluit)
        }
    }) {
        DagVragen.perGroep(model.kaart.geslacht).forEachIndexed { plek, (groep, vragen) ->
            Tekst(t(groep), 16.sp, Modifier.padding(top = if (plek == 0) 2.dp else 16.dp, bottom = 8.dp).semantics { heading() }, Vlak.zacht, FontWeight.SemiBold, regel = 21.sp)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                vragen.forEach { vraag -> VlakChip(t(vraag.naam), model.vraagAan(vraag.id)) { vanCoach = model.vanCoach(vraag.id); if (!vanCoach) model.wissel(vraag.id) } }
            }
        }
    }
}
