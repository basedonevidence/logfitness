// Het hele blad om eten toe te voegen: welk scherm er staat (VoedingFlow.kt), met de balk "Toegevoegd · Zet terug" erin.
// Ook de kleinere schermen: kiezen uit Mijn maaltijden, en het etiket zelf overtypen.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

/** `beheer`: naar de pagina Mijn maaltijden. */
@Composable
fun VoedingFlowBlad(flow: VoedingFlow, model: VoedingModel, beheer: () -> Unit) {
    if (!flow.open) return
    Blad(flow::kruis, if (flow.opbouw != null) t("Maaltijd samenstellen") else t("Toevoegen aan {maaltijd}", "maaltijd" to flow.maaltijd.inZin)) {
        Box(Modifier.fillMaxSize()) {
            TerugVegen(flow.trede, flow.vorige, flow.tredes, flow::terug, glijdt = !flow.bezig, kleur = VoedingKleur.blad) { trede ->
                CompositionLocalProvider(LocalStapTerug provides flow.terugNaam(trede)?.let { StapTerug(it, flow::terug) }) {
                    val b = flow.beschrijving
                    when (trede.stap) {
                        VoedingFlow.Stap.ETEN -> VoedingEtenBlad(flow, model, ingredient = trede.nummer > 0)
                        VoedingFlow.Stap.PORTIE -> VoedingPortieBlad(flow, model)
                        VoedingFlow.Stap.RECEPT -> VoedingReceptBlad(flow)
                        VoedingFlow.Stap.EIGEN -> EigenMaaltijd(flow)
                        VoedingFlow.Stap.STREEPJESCODE -> StreepjescodeInhoud(flow.code, flow::kruis, { flow.naar(VoedingFlow.Stap.SCANNER) }, if (flow.los) ({ flow.naar(VoedingFlow.Stap.EIGEN) }) else null)
                        VoedingFlow.Stap.SCANNER -> StreepjescodeScanner(flow.code) { flow.naar(VoedingFlow.Stap.STREEPJESCODE) }
                        VoedingFlow.Stap.MAALTIJDEN -> BewaardKiezen(flow, model, beheer)
                        VoedingFlow.Stap.FOTO -> FotoBlad(model.foto) { model.foto.sluit(); flow.sluit() }
                        VoedingFlow.Stap.TEKST -> VoedingBeschrijfBlad(b, flow::kruis)
                        VoedingFlow.Stap.KLOPT -> VoedingKloptBlad(b, flow.maaltijd, { flow.maaltijd = it }, flow.bewaart(b.nakijk), flow::kruis, { flow.naar(VoedingFlow.Stap.TEKST) }, flow::zoekVoorLijst, flow::bewaarLijst)
                    }
                }
            }
            VoedingTerugBalk(model.terug, Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** Kiezen uit Mijn maaltijden: het plusje neemt één portie, een tik op de naam laat er meer kiezen. */
@Composable
private fun BewaardKiezen(flow: VoedingFlow, model: VoedingModel, beheer: () -> Unit) {
    var zoek by rememberSaveable { mutableStateOf("") }
    val lijst = model.maaltijden; val fout = model.maaltijdenFout
    LaunchedEffect(Unit) { model.laadMaaltijden() }
    VoedingVenster(flow::kruis, t("Mijn maaltijden")) {
        Ruimte(10)
        when {
            lijst == null && fout != null -> { MeldingRegel(fout); Ruimte(12); VoedingKnop(t("Opnieuw proberen"), Modifier.fillMaxWidth()) { model.taak { model.laadMaaltijden() } } }
            lijst == null -> VoedingUitleg(t("Je maaltijden laden…"))
            lijst.isEmpty() -> VoedingUitleg(t("Nog geen maaltijden bewaard."))
            else -> {
                if (lijst.size >= ZOEKEN_VANAF) VoedingZoekVeld(zoek, t("Zoek in je maaltijden"), t("Zoek in je maaltijden"), Modifier.padding(bottom = 6.dp)) { zoek = it }
                val zichtbaar = if (lijst.size >= ZOEKEN_VANAF) lijst.filter { it.past(zoek) } else lijst
                if (zichtbaar.isEmpty()) VoedingUitleg(t("Geen maaltijd gevonden."), Modifier.padding(top = 10.dp))
                Column {
                    zichtbaar.forEachIndexed { i, m ->
                        val stand = flow.plusjes["bewaard-${m.id}"]
                        VoedingRij(m.opScherm, VoedingTekst.kcal(m.totalen(1.0).kcal), i > 0, stand?.klaar == false, stand?.klaar == true, { flow.plusBewaard(m) }) { flow.kiesBewaard(m) }
                    }
                }
                Ruimte(8)
                PaginaLink(t("Maaltijden beheren of delen")) { flow.sluit(); beheer() }
            }
        }
        Ruimte(if (lijst.isNullOrEmpty()) 12 else 0)
        PaginaLink(t("Zelf een maaltijd invoeren")) { flow.naar(VoedingFlow.Stap.EIGEN) }
        Ruimte(64)
    }
}

/** Wat er misging, enkel op het scherm waar het gebeurde: niet op het scherm eronder dat tijdens een veeg al te zien is. */
@Composable
fun VoedingFlow.foutHier() = if (LocalOnder.current) null else fout

/** Onder dit aantal staat alles toch al op één scherm. */
const val ZOEKEN_VANAF = 6

/** Het etiket overtypen, of een gerecht waarvan de klant de cijfers kent. */
@Composable
private fun EigenMaaltijd(flow: VoedingFlow) {
    val e = flow.eigen.nu; val bezig = flow.bewaart(flow.eigen)
    fun zet(nieuw: Etiket.() -> Etiket) { flow.fout = null; flow.eigen.nu = flow.eigen.nu.nieuw() }
    val veld = remember { FocusRequester() }
    MeteenTypen(veld, e == Etiket())

    fun bewaar(loggen: Boolean) {
        if (e.naam.isBlank()) { flow.fout = t("Geef je maaltijd een naam."); return }
        fun getal(tekst: String) = Getal.lees(tekst)?.takeIf { it in 0.0..50_000.0 }
        val w = listOf(e.portie, e.kcal, e.eiwit, e.kh, e.vet).map(::getal)
        // Staan er geen vezels op het etiket, dan is dat 0; een fout getal niet.
        val v = if (e.vezels.isBlank()) 0.0 else getal(e.vezels)
        if (w.any { it == null } || v == null) { flow.fout = t("Vul portie, kcal, eiwit, koolhydraten en vet in met een getal van 0 of meer."); return }
        if (w[0] == 0.0) { flow.fout = t("De portie moet groter zijn dan 0 gram."); return }
        flow.bewaarEigen(e.naam.trim().take(200), w[0]!!, Macro(w[1]!!, w[2]!!, w[4]!!, w[3]!!, v), loggen)
    }

    @Composable fun Vak(label: String, voorbeeld: String, waarde: String, wijzig: Etiket.(String) -> Etiket) = Column {
        VoedingLabel(label, Modifier.padding(bottom = 6.dp))
        VoedingVeld(waarde, label, hint = t("bv. {getal}", "getal" to voorbeeld), soort = KeyboardType.Decimal) { nieuw -> zet { wijzig(nieuw.filter { it.isDigit() || it in ",." }.take(8)) } }
    }
    VoedingVenster(flow::kruis, t("Eigen maaltijd")) {
        VoedingLabel(t("Naam"), Modifier.padding(top = 12.dp, bottom = 6.dp))
        VoedingVeld(e.naam, t("Naam"), Modifier.focusRequester(veld), hint = t("Bv. {voorbeeld}", "voorbeeld" to t("mama's lasagne"))) { zet { copy(naam = it.take(200)) } }
        VoedingUitleg(t("Vul in wat voor één portie geldt. Staat het op de verpakking per 100 gram, neem dan 100 als portie. Staan er geen vezels op, laat het veld leeg; we rekenen dan met 0."), Modifier.padding(top = 14.dp, bottom = 14.dp))
        VoedingRaster(gat = 12.dp) {
            Vak(t("Portie (g)"), "350", e.portie) { copy(portie = it) }
            Vak(t("Kcal"), "520", e.kcal) { copy(kcal = it) }
            Vak(t("Eiwit (g)"), VoedingTekst.komma(32.5), e.eiwit) { copy(eiwit = it) }
            Vak(t("Koolhydraten (g)"), "45", e.kh) { copy(kh = it) }
            Vak(t("Vet (g)"), "18", e.vet) { copy(vet = it) }
            Vak(t("Vezels (g)"), "6", e.vezels) { copy(vezels = it) }
        }
        MeldingRegel(flow.foutHier(), Modifier.padding(top = 14.dp))
        Ruimte(18)
        GeleKnop(if (bezig) t("Bewaren…") else t("Bewaren en loggen"), !bezig) { bewaar(true) }
        Ruimte(8)
        VoedingKnop(t("Alleen bewaren in Mijn maaltijden"), Modifier.fillMaxWidth(), !bezig) { bewaar(false) }
    }
}
