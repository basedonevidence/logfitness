// Eten toevoegen: het eerste scherm van het blad (schets van 22/12/2026, kolom 1). Bovenaan zoeken, dan vier knoppen, dan
// "Zelfde als gisteren" en "Vaak bij je lunch". Een plusje voegt meteen toe met de portie van vorige keer; een tik op de
// naam opent het portieblad. Onder de zoekresultaten staan de merkproducten en een maaltijd die de klant zelf invoert.
package com.mdkpersonalcoaching.loggen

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** `ingredient`: de klant zoekt iets voor de lijst die hij nakijkt, niet voor zijn dag. */
@Composable
fun VoedingEtenBlad(flow: VoedingFlow, model: VoedingModel, ingredient: Boolean) {
    val focus = LocalFocusManager.current; val veld = remember { FocusRequester() }
    val term = flow.vraag.trim(); val zoekt = term.length >= 2
    val lijst = model.lijst
    val treffers = remember(term, lijst) { if (zoekt && lijst != null) VoedingZoek.zoek(lijst, term) else emptyList() }
    // Zonder de lijst valt er niet te zoeken: opnieuw vragen zodra de klant begint te typen.
    var lijstFout by remember { mutableStateOf(false) }
    LaunchedEffect(zoekt, lijst == null) { if (zoekt && lijst == null) lijstFout = !model.laadLijst() }
    // Wie een ingrediënt zoekt, wil meteen typen.
    MeteenTypen(veld, ingredient)

    val titel = when { ingredient -> t("Ingrediënt toevoegen"); flow.opbouw != null -> t("Maaltijd samenstellen"); else -> flow.maaltijd.label }
    VoedingVenster(flow::kruis, titel) {
        VoedingZoekVeld(flow.vraag, t("Zoek een product"), t("Voedingsmiddel of recept zoeken"), Modifier.padding(top = 10.dp).focusRequester(veld), zoek = {
            val eerste = treffers.firstOrNull()
            if (eerste != null) { focus.clearFocus(); flow.kiesProduct(eerste) } else if (zoekt && lijst != null && flow.merkVoor(term) == null) { focus.clearFocus(); flow.zoekMerk(term) }
        }) { flow.vraag = it }
        MeldingRegel(flow.foutHier(), Modifier.padding(top = 12.dp))
        when {
            zoekt -> {
                Column(Modifier.padding(top = 6.dp)) {
                    treffers.forEachIndexed { i, p ->
                        val a = flow.aanbod(p); val stand = flow.plusjes[p.id]
                        VoedingRij(a.naam, a.onder, i > 0, stand?.klaar == false, stand?.klaar == true, { flow.plusProduct(a) }) { focus.clearFocus(); flow.kiesProduct(p) }
                    }
                }
                if (lijst == null) Column(Modifier.padding(top = 8.dp), Arrangement.spacedBy(12.dp)) {
                    if (lijstFout) { MeldingRegel(t("De voedingslijst kon niet laden. Probeer opnieuw.")); VoedingKnop(t("Opnieuw proberen"), Modifier.fillMaxWidth()) { lijstFout = false; model.taak { lijstFout = !model.laadLijst() } } }
                    else VoedingUitleg(t("Laden…"))
                } else if (treffers.isEmpty() && flow.merkVoor(term) == null) VoedingUitleg(t("Niets gevonden."), Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite })
                Merkproducten(flow, term, focus::clearFocus)
                if (flow.los) Box(Modifier.padding(top = 10.dp)) { PaginaLink(t("Zelf een maaltijd invoeren")) { focus.clearFocus(); flow.naar(VoedingFlow.Stap.EIGEN) } }
            }
            flow.los -> { AndereWegen(flow, model); Eerder(flow, model) }
            else -> VoedingKnop(t("Streepjescode"), Modifier.padding(top = 12.dp).fillMaxWidth()) { flow.naar(VoedingFlow.Stap.STREEPJESCODE) }
        }
        val o = flow.opbouw
        if (o != null && !ingredient) { Ruimte(18); Opbouwkaart(flow, model, o) }
        // Zo dekt de balk met "Zet terug" de laatste rij nooit af.
        Ruimte(64)
    }
}

/** De vier knoppen onder het zoekveld. */
@Composable
private fun AndereWegen(flow: VoedingFlow, model: VoedingModel) = VoedingRaster(Modifier.padding(top = 10.dp).semantics { contentDescription = t("Andere manieren om toe te voegen") }) {
    VoedingKnop(t("Beschrijf het")) { flow.naar(VoedingFlow.Stap.TEKST) }
    // Een foto van daarnet die nog niet bewaard is, gaat hier verder.
    val wacht = model.foto.heeftFoto
    VoedingKnop(if (wacht) t("Foto (1)") else t("Foto"), label = if (wacht) t("Foto (1), onafgewerkte foto") else null) { model.foto.tik(model.datum, flow.maaltijd) }
    VoedingKnop(t("Streepjescode")) { flow.naar(VoedingFlow.Stap.STREEPJESCODE) }
    VoedingKnop(t("Mijn maaltijden")) { flow.naar(VoedingFlow.Stap.MAALTIJDEN) }
}

/** "Zelfde als gisteren" en "Vaak bij je lunch". */
@Composable
private fun Eerder(flow: VoedingFlow, model: VoedingModel) {
    val eten = flow.eten ?: return; val maten = model.maten; val inGram = model.portie.inGram
    eten.gisteren?.let { g ->
        VoedingTussenkop(when { model.isVandaag -> t("Zelfde als gisteren"); model.datum == VoedingTekst.morgen() -> t("Zelfde als vandaag"); else -> t("Zelfde als de dag ervoor") }, Modifier.padding(top = 18.dp, bottom = 8.dp))
        val naam = if (Taal.engels) g.opsomming else g.titel.ifEmpty { g.opsomming }; val kcal = VoedingTekst.kcal(g.kcal); val stand = flow.plusjes["gisteren"]
        Row(Modifier.fillMaxWidth().kaart(Color(0xFF333333), 14.dp).padding(start = 14.dp, end = 9.dp, top = 9.dp, bottom = 9.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Column(Modifier.weight(1f), Arrangement.spacedBy(1.dp)) {
                Tekst(naam, 16.sp, gewicht = FontWeight.Medium, regel = 21.sp, regels = 3)
                Tekst(kcal, 14.5.sp, kleur = Kleur.dim, regel = 19.sp)
            }
            VoedingPlus(t("{naam} toevoegen, {onder}", "naam" to naam, "onder" to kcal), stand?.klaar == false, stand?.klaar == true) { flow.plusGisteren(g) }
        }
    }
    // Eerst wat hij bij deze maaltijd at; vulde hij daar nog weinig in, dan ook wat hij de rest van de dag vaak neemt.
    val groepen = eten.vaak.withIndex().partition { !it.value.andere }
    listOf(t("Vaak bij je {maaltijd}", "maaltijd" to flow.maaltijd.inZin) to groepen.first, t("Vaak gegeten") to groepen.second).forEach { (kop, rijen) ->
        if (rijen.isEmpty()) return@forEach
        VoedingTussenkop(kop, Modifier.padding(top = 18.dp, bottom = 2.dp))
        rijen.forEachIndexed { i, (plaats, rij) ->
            val naam = if (rij.naam.isEmpty()) VoedingNamen.opsomming(rij.items) else if (rij.items.size > 1) VoedingTaal.maaltijd(rij.naam) else maten.kort(rij.naam)
            val onder = when { rij.onder.isNotEmpty() && eten.inGram == inGram -> rij.onder; rij.items.size == 1 -> maten.onder(rij.items[0], inGram); else -> VoedingTekst.kcal(rij.kcal) }
            val stand = flow.plusjes["vaak-$plaats"]
            VoedingRij(naam, onder, i > 0, stand?.klaar == false, stand?.klaar == true, { flow.plusVaak(plaats, rij) }) { flow.kiesVaak(rij) }
        }
    }
    if (eten.isLeeg) VoedingUitleg(t("Zoek hierboven wat je at. Wat je vaak eet, staat hier de volgende keer klaar."), Modifier.padding(top = 18.dp))
}

/** Merkproducten uit Open Food Facts, via de eigen server: pas na een tik, nooit tijdens het typen. */
@Composable
private fun Merkproducten(flow: VoedingFlow, term: String, klaarMetTypen: () -> Unit) = Column(Modifier.padding(top = 14.dp), Arrangement.spacedBy(12.dp)) {
    @Composable fun Opnieuw(tekst: String) { MeldingRegel(tekst); VoedingKnop(t("Opnieuw proberen"), Modifier.fillMaxWidth()) { flow.zoekMerk(term) } }
    val stand = flow.merkVoor(term)
    if (stand == null) { VoedingKnop(t("Zoek “{zoek}” bij merkproducten", "zoek" to term), Modifier.fillMaxWidth()) { klaarMetTypen(); flow.zoekMerk(term) }; return@Column }
    VoedingTussenkop(t("Merkproducten"))
    when (stand) {
        VoedingFlow.Merk.Bezig -> Row(Modifier, Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { VoedingDraaier(); VoedingUitleg(t("Merkproducten zoeken…")) }
        is VoedingFlow.Merk.Fout -> Opnieuw(stand.tekst)
        is VoedingFlow.Merk.Klaar -> when {
            stand.items.isNotEmpty() -> {
                Column {
                    stand.items.forEachIndexed { i, p ->
                        val a = flow.aanbod(p); val plus = flow.plusjes[p.id]
                        VoedingRij(a.naam, a.onder, i > 0, plus?.klaar == false, plus?.klaar == true, { flow.plusProduct(a) }) { klaarMetTypen(); flow.kiesProduct(p) }
                    }
                }
                Tekst(t("Uit Open Food Facts (ODbL), ingevuld door gebruikers. Kijk de waarden na op het etiket."), 13.sp, kleur = Kleur.dim, regel = 18.sp)
            }
            stand.status == "busy" || stand.status == "down" -> Opnieuw(StreepjescodeStand.MERK_NIET)
            else -> {
                VoedingUitleg(t("Geen merkproduct gevonden voor “{zoek}”. Probeer de streepjescode, of vul het etiket zelf in.", "zoek" to term), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                VoedingKnop(t("Streepjescode"), Modifier.fillMaxWidth()) { klaarMetTypen(); flow.naar(VoedingFlow.Stap.STREEPJESCODE) }
            }
        }
    }
}

/** Wat de klant al bij elkaar zette voor één maaltijd. */
@Composable
private fun Opbouwkaart(flow: VoedingFlow, model: VoedingModel, o: VoedingFlow.Opbouw) = Column(
    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).border(1.dp, Kleur.accent.copy(alpha = 0.6f), RoundedCornerShape(16.dp)).padding(16.dp), Arrangement.spacedBy(10.dp),
) {
    val bezig = flow.bewaart(o)
    VoedingTussenkop(meervoud(o.items.size, "Maaltijd in opbouw: {n} product, {kcal} kcal", "Maaltijd in opbouw: {n} producten, {kcal} kcal", "kcal" to VoedingTekst.heel(o.kcal)))
    Column {
        o.items.forEachIndexed { i, item ->
            val naam = model.maten.vanItem(item["name"].tekst.orEmpty())
            Row(Modifier.fillMaxWidth().lijnBoven(i > 0).heightIn(min = 52.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
                    Tekst(naam, 16.sp, gewicht = FontWeight.Medium, regel = 21.sp)
                    Tekst(model.maten.onder(item, model.portie.inGram), 14.5.sp, kleur = Kleur.dim, regel = 19.sp)
                }
                VoedingWegKnop(t("Verwijder {naam}", "naam" to naam), !bezig) { flow.haalUitOpbouw(i) }
            }
        }
    }
    VoedingLabel(t("Naam van je maaltijd"))
    VoedingVeld(o.naam, t("Naam van je maaltijd"), hint = t("Bv. {voorbeeld}", "voorbeeld" to t("ontbijtbowl"))) { flow.noemOpbouw(it) }
    Vinkje(t("Bewaar ook in Mijn maaltijden"), o.bewaren) { flow.bewarenOpbouw(it) }
    GeleKnop(if (bezig) t("Bezig…") else t("Maaltijd toevoegen aan dag"), !bezig) { flow.voegOpbouwToe() }
    StilleKnop(t("Maaltijd annuleren"), !bezig) { flow.stopOpbouw() }
}

/** Het kruisje achter een regel. */
@Composable
fun VoedingWegKnop(naam: String, aan: Boolean = true, tik: () -> Unit) = Box(
    Modifier.size(44.dp).clip(CircleShape).clickable(aan, role = Role.Button, onClick = tik).semantics { contentDescription = naam }, Alignment.Center,
) { Kruis(Kleur.dim, 12f) }
