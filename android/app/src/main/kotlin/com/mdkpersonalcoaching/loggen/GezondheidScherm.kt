// Gezondheidsgegevens (vanaf Meer): Health Connect koppelen of uitzetten, zien wat de app leest en wat er de laatste
// keer binnenkwam. Zelfde pagina als GezondheidScherm.swift op iPhone.
//
// Aanzetten kan enkel na een ja op het blad met de uitleg (InstemBlad): wat we lezen, waarvoor, wie het ziet, waar het
// naartoe gaat en hoe je het weer uitzet. Dezelfde uitleg staat in GezondheidUitleg.kt, die Health Connect zelf opent.
//
// Drie gevallen krijgen een eigen kaart met één knop: Health Connect ontbreekt, de klant weigerde twee keer (daarna
// vraagt Android het niet meer), en alles staat aan maar er komt niets binnen.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.launch

/** De privacytekst zoals ze ook in Google Play staat, in de taal van de klant: altijd de echte, ook in een testbouw. */
private val privacytekst get() = "https://app.example.com/${if (Taal.engels) "privacy-en" else "privacy"}.html"
fun Context.openPrivacytekst() { runCatching { startActivity(Intent(Intent.ACTION_VIEW, privacytekst.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }

@Composable
fun GezondheidScherm(kern: Kern, terug: () -> Unit, naarDagboek: () -> Unit) {
    val koppeling = kern.gezondheid
    val context = LocalContext.current
    var vraag by rememberSaveable { mutableStateOf(false) }
    // Los van dit scherm: draait de klant zijn telefoon of gaat hij terug, dan telt zijn keuze toch.
    val venster = rememberLauncherForActivityResult(koppeling.bron.vraag) { kern.scope.launch { koppeling.naVraag() } }
    LifecycleResumeEffect(koppeling) { kern.scope.launch { koppeling.kijk() }; onPauseOrDispose { } }

    PaginaMetTerug(t("Gezondheidsgegevens"), t("Meer"), terug) {
        when {
            koppeling.stand == BronStand.TE_OUD -> KaartMetKnop(t("Dit werkt vanaf Android 9"), t("Vul je stappen, je slaap en je gewicht zelf in bij Dagboek."), t("Naar Dagboek"), naarDagboek)
            koppeling.stand == BronStand.KAN_NIET -> KaartMetKnop(t("Dit werkt hier niet"), t("Health Connect staat niet op dit toestel, of de app draait in een werkprofiel. Vul je stappen, je slaap en je gewicht zelf in bij Dagboek."), t("Naar Dagboek"), naarDagboek)
            koppeling.stand == BronStand.ONTBREEKT -> {
                Uitleg(t("Je stappen, slaap en gewicht komen vanzelf in je dagboek, uit Google Health, Samsung Health, Garmin, Oura of een andere app."))
                KaartMetKnop(t("Zet eerst Health Connect op je telefoon"), t("Dat is de app van Google waarmee gezondheidsapps hun cijfers delen. Ze ontbreekt nog, of ze is te oud. Haal ze in Google Play en kom terug naar dit scherm."), t("Open Google Play")) { context.openWinkelHealthConnect() }
            }
            koppeling.aan -> Aan(koppeling, context)
            else -> { Uit(koppeling, context) { vraag = true }; Foutregel(koppeling) }
        }
    }
    if (vraag) InstemBlad({ vraag = false }, context) { vraag = false; kern.scope.launch { if (koppeling.stemIn()) venster.launch(koppeling.bron.rechten) } }
}

@Composable
private fun ColumnScope.Uit(koppeling: GezondheidKoppeling, context: Context, koppel: () -> Unit) {
    Uitleg(t("Je stappen, slaap en gewicht komen vanzelf in je dagboek, uit Google Health, Samsung Health, Garmin, Oura of een andere app."))
    if (koppeling.geweigerd >= 2) {
        KaartMetKnop(t("Android vraagt het niet meer"), t("Je zei twee keer nee. Wil je toch koppelen, zet het dan zelf aan in Health Connect: kies daar MDK en zet aan wat je wil delen."), t("Open Health Connect")) { context.openHealthConnect() }
        return
    }
    Kaart {
        KaartTitel(t("Health Connect"))
        Uitleg(t("Dat is de plek op je telefoon waar gezondheidsapps hun cijfers delen. Je kiest zelf wat onze app ervan mag lezen."))
        GezondheidSoort.entries.forEach { Tekst(it.label, 16.sp) }
        if (koppeling.geweigerd == 1) Tekst(t("Je liet nog niets toe, dus de app leest niets. Tik opnieuw en kies wat je wil delen."), 15.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Kleur.accent, regel = 22.sp)
    }
    Ruimte(4)
    GeleKnop(t("Health Connect koppelen"), tik = koppel)
}

@Composable
private fun ColumnScope.Aan(koppeling: GezondheidKoppeling, context: Context) {
    var uitleg by rememberSaveable { mutableStateOf(false) }
    val mag = koppeling.mag
    Kaart {
        Row(Modifier.fillMaxWidth().toggleable(true, role = Role.Switch) { koppeling.zetUit() }.heightIn(min = 48.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
            Tekst(t("Health Connect"), 19.sp, Modifier.weight(1f), gewicht = FontWeight.Bold)
            Box(Modifier.size(52.dp, 30.dp).clip(CircleShape).background(Kleur.accent), Alignment.CenterStart) { Box(Modifier.offset(x = 25.dp).size(24.dp).clip(CircleShape).background(Kleur.bg)) }
        }
        Uitleg(t("De app leest telkens als je ze opent, hoogstens om het kwartier. Wat je zelf invult in je dagboek, blijft staan."))
    }
    when {
        mag != null && mag.isEmpty() -> KaartMetKnop(t("De app mag niets lezen"), t("In Health Connect staat alles uit voor MDK. Zet daar aan wat je wil delen, of zet de koppeling hierboven uit."), t("Open Health Connect")) { context.openHealthConnect() }
        koppeling.gelezen && koppeling.cijfers.isEmpty() -> NietsBinnen(context)
        else -> Kaart {
            KaartTitel(t("Laatst gelezen"))
            Column { GezondheidSoort.entries.forEach { CijferRij(it, koppeling.cijfers[it], mag == null || it in mag, koppeling.gelezen) } }
        }
    }
    if (koppeling.fout != null) Foutregel(koppeling) else laatstTekst(koppeling)?.let { Uitleg(it) }
    // Eén gele knop per scherm: staat er een kaart met een knop, dan is ophalen een gewone regel.
    val nogmaals = if (koppeling.bezig) t("Bezig…") else t("Nu ophalen")
    if (mag == null || mag.isNotEmpty()) {
        if (koppeling.gelezen && koppeling.cijfers.isEmpty()) PaginaLink(nogmaals, !koppeling.bezig, koppeling::nuOphalen)
        else { Ruimte(4); GeleKnop(nogmaals, !koppeling.bezig, tik = koppeling::nuOphalen); PaginaLink(t("Kiezen wat de app mag lezen")) { context.openHealthConnect() } }
    }
    PaginaLink(t("Wat er met je gegevens gebeurt")) { uitleg = true }
    if (uitleg) Blad({ uitleg = false }, t("Wat er met je gegevens gebeurt")) { BladInhoud({ uitleg = false }, t("Wat er met je gegevens gebeurt")) { GezondheidUitlegTekst(); PaginaLink(t("Lees de privacytekst")) { context.openPrivacytekst() } } }
}

/** "Laatst opgehaald: vandaag om 14:05. 3 waarden in je dagboek gezet." */
private fun laatstTekst(k: GezondheidKoppeling): String? {
    val laatst = k.laatst ?: return null
    val uit = k.uitkomst ?: GezondheidUitkomst()
    return listOfNotNull(
        t("Laatst opgehaald: {moment}.", "moment" to Opmaak.moment(laatst)),
        if (uit.bewaard > 0) meervoud(uit.bewaard, "{n} waarde in je dagboek gezet.", "{n} waarden in je dagboek gezet.") else null,
        if (uit.overgeslagen > 0) meervoud(uit.overgeslagen, "{n} waarde overgeslagen, want die vulde je zelf in.", "{n} waarden overgeslagen, want die vulde je zelf in.") else null,
        if (uit.bewaard + uit.overgeslagen == 0) t("Er was niets nieuws.") else null,
    ).joinToString(" ")
}

@Composable
private fun CijferRij(soort: GezondheidSoort, cijfer: GezondheidCijfer?, mag: Boolean, gelezen: Boolean) {
    val waarde: @Composable () -> Unit = {
        if (cijfer != null) { Tekst(cijfer.waarde, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.sp); Tekst(TrainingTekst.dag(cijfer.datum), 14.sp, kleur = Kleur.dim, regel = 19.sp) }
        else Tekst(if (!mag) t("Niet toegestaan") else if (gelezen) t("Geen gegevens") else "…", 15.sp, kleur = Kleur.dim, regel = 21.sp)
    }
    val rij = Modifier.fillMaxWidth().heightIn(min = 50.dp).semantics(mergeDescendants = true) { }
    // Met grote letters op een smal toestel past het niet naast elkaar.
    if (krap()) Column(rij.padding(vertical = 7.dp), Arrangement.spacedBy(1.dp)) { Tekst(soort.label, 16.sp, regel = 21.sp); waarde() }
    else Row(rij, Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Tekst(soort.label, 16.sp, Modifier.weight(1f), regel = 21.sp); Column(horizontalAlignment = Alignment.End) { waarde() } }
}

/** Wat er misging en wat je kan doen. */
@Composable
private fun Foutregel(koppeling: GezondheidKoppeling) = koppeling.fout?.let { Tekst(it, 15.5.sp, Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite; contentDescription = t("Fout: {tekst}", "tekst" to it) }, Kleur.fout, regel = 23.sp) }


/** Alles staat aan, maar er komt niets binnen: het delen moet eerst aan in de app van het horloge of de weegschaal. */
@Composable
private fun NietsBinnen(context: Context) = KaartMetKnop(t("Er komt nog niets binnen"), t("Er staan nog geen cijfers in Health Connect. Zet het delen aan in de app die je gebruikt:"), t("Open Health Connect"), { context.openHealthConnect() }) {
    listOf(
        "Google Health" to t("Tik linksboven op Verbindingen, dan op Partner-apps. Kies \"Je favoriete gezondheids-apps synchroniseren\" en tik op Instellen."),
        "Samsung Health" to t("Open de instellingen en tik op Health Connect."),
        "Garmin Connect" to t("Open de instellingen en zoek bij de verbonden apps naar Health Connect."),
        t("Een andere app") to t("Zoek in de instellingen naar Health Connect."),
    ).forEach { (app, stap) -> Column(verticalArrangement = Arrangement.spacedBy(2.dp)) { Tekst(app, 16.sp, gewicht = FontWeight.SemiBold); Uitleg(stap) } }
    Uitleg(t("Een horloge of ring geeft zijn cijfers pas door nadat het met zijn eigen app verbonden was."))
}

// --- instemmen

/** Vóór de koppeling: de uitleg, en pas na een ja gaat het verder. */
@Composable
private fun InstemBlad(sluit: () -> Unit, context: Context, ja: () -> Unit) = Blad(sluit, t("Health Connect koppelen")) {
    BladInhoud(sluit, t("Health Connect koppelen"), vast = {
        Column(horizontalAlignment = Alignment.CenterHorizontally) { GeleKnop(t("Ja, dat mag"), tik = ja); StilleKnop(t("Nu niet"), tik = sluit) }
    }) {
        GezondheidUitlegTekst()
        PaginaLink(t("Lees de privacytekst")) { context.openPrivacytekst() }
    }
}

/** De uitleg waar de klant ja op zegt. Wijzigt de inhoud, verhoog dan GezondheidKoppeling.INSTEMMING. */
@Composable
fun GezondheidUitlegTekst() = Column(Modifier.padding(top = 14.dp, bottom = 10.dp), Arrangement.spacedBy(16.dp)) {
    listOf(
        t("Wat de app leest") to listOf(t("Je stappen, slaap, gewicht, rusthartslag en hartslagvariatie (HRV), tot dertig dagen terug. De app schrijft niets terug.")),
        t("Waarvoor") to listOf(t("Ze komen vanzelf in je dagboek, zodat je ze niet moet overtypen. Je coach gebruikt ze om je te begeleiden. We gebruiken ze niet voor reclame.")),
        t("Wie ze ziet") to listOf(
            t("Jij en je coach. Daarvoor gaan ze naar de server van MDK Personal Coaching."),
            t("Zet je het MDK’tje aan, dan gaan je stappen, slaap en gewicht ook naar Anthropic, in de VS. Je rusthartslag en HRV niet."),
        ),
        t("Weer uitzetten") to listOf(t("Dat kan altijd, in de app bij Meer onder Gezondheidsgegevens. De app stopt dan meteen met lezen. Wat al in je dagboek staat, blijft staan tot je het zelf wist.")),
    ).forEach { (kop, zinnen) ->
        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Tekst(kop, 17.sp, Modifier.semantics { heading() }, gewicht = FontWeight.Bold)
            zinnen.forEach { Tekst(it, 16.sp, kleur = Color(0xFFD0D0D0), regel = 24.sp) }
        }
    }
}

// --- bouwstenen

@Composable
private fun Uitleg(tekst: String) = Tekst(tekst, 15.5.sp, kleur = Kleur.dim, regel = 23.sp)

@Composable
private fun Kaart(rand: Color = Kleur.lijn, inhoud: @Composable ColumnScope.() -> Unit) = Column(Modifier.padding(top = 8.dp).fillMaxWidth().kaart(rand, 16.dp).padding(18.dp, 16.dp), Arrangement.spacedBy(10.dp), content = inhoud)

@Composable
private fun KaartTitel(tekst: String) = Tekst(tekst, 19.sp, Modifier.semantics { heading() }, gewicht = FontWeight.Bold, regel = 25.sp)

/** Wat er scheelt in één zin, en de ene knop die helpt. */
@Composable
private fun KaartMetKnop(titel: String, tekst: String, knop: String, tik: () -> Unit, extra: @Composable ColumnScope.() -> Unit = { }) = Kaart(Kleur.accent.copy(alpha = 0.45f)) {
    KaartTitel(titel); Uitleg(tekst); extra(); Ruimte(2)
    GeleKnop(knop, tik = tik)
}

@Composable
private fun KaartMetKnop(titel: String, tekst: String, knop: String, tik: () -> Unit) = KaartMetKnop(titel, tekst, knop, tik) { }
