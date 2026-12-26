// Mag AI meekijken met wat de klant at? De vraag komt bij het eerste gebruik van een foto of van "Beschrijf het", in het
// blad zelf (22/12/2026, nr. 12). Zonder ja gaat er niets weg. De versie van de toestemming blijft: wie al koos, kiest niet
// opnieuw. "Niet nu" bewaart niets; de volgende keer komt de vraag terug. Zie VoedingToestemming.swift.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

/** Wat echt internet nodig heeft, zegt dat in één zin; al de rest zegt wat er misging. */
fun AppFout.alleenMetInternet(): String = if (Wachtrij.geenVerbinding(this)) t("Dit kan alleen met internet. Kijk je verbinding na en probeer opnieuw.") else tekst

/** De toestemming voor voeding (onderwerp "ai_maaltijd"). Ze wordt telkens opnieuw gelezen: de klant kan ze bij Meer intrekken. */
class VoedingMagAI(private val kern: Kern) {
    /** Is de keuze niet te lezen, dan gooit dit een fout en gaat er niets weg. */
    suspend fun lees(): Boolean = Toestemming.lees(kern.sessie)[Toestemming.MAALTIJD] == true
    suspend fun zegJa() { Toestemming.bewaar(kern.sessie, Toestemming.MAALTIJD, true, Toestemming.VOLLEDIG) }
}

/** De vraag zelf, met de volledige uitleg achter "Lees meer". `foto`: gaat het om een foto of om een zin? */
@Composable
fun VoedingToestemmingVraag(mag: VoedingMagAI, foto: Boolean, nietNu: () -> Unit, ja: () -> Unit) = Column(Modifier.fillMaxWidth()) {
    val scope = rememberCoroutineScope()
    var meer by rememberSaveable { mutableStateOf(false) }
    var bezig by remember { mutableStateOf(false) }
    var fout by remember { mutableStateOf<String?>(null) }
    val kort = Toestemming.korteVraag
    Tekst(
        if (!kort) t(Toestemming.VOLLEDIG)
        else if (foto) t("Mag AI je foto bekijken? Je krijgt dan een voorstel van wat erop staat, en je kijkt het zelf na. Je foto gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.")
        else t("Mag AI je beschrijving lezen? Je krijgt dan een voorstel met porties, en je kijkt het zelf na. Je tekst gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer."),
        17.sp, regel = 24.sp,
    )
    if (kort) PaginaLink(if (meer) t("Minder tonen") else t("Lees meer")) { meer = !meer } else Ruimte(10)
    if (meer || !kort) {
        if (kort) VoedingUitleg(t(Toestemming.VOLLEDIG), Modifier.padding(bottom = 10.dp))
        VoedingUitleg(t("Dit zet je aan: {tekst}.", "tekst" to t(Toestemming.onderwerpen.getValue(Toestemming.MAALTIJD))), Modifier.padding(bottom = 6.dp))
    }
    MeldingRegel(fout, Modifier.padding(top = 6.dp, bottom = 6.dp))
    Ruimte(10)
    GeleKnop(if (bezig) t("Bezig…") else t("Aanzetten"), !bezig) {
        bezig = true; fout = null
        scope.launch {
            try { mag.zegJa(); ja() } catch (_: AppFout) { fout = t("Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.") } finally { bezig = false }
        }
    }
    StilleKnop(t("Niet nu"), !bezig, nietNu)
}
