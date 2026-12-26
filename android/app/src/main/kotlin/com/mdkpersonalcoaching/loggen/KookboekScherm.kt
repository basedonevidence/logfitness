// De kaart "Makkelijk doelgericht koken" op Voeding, en de weg naar het kookboek (22/12/2026, nr. 31), zoals op web en
// iPhone. De kaart blijft exact het origineel, ook haar kleine letters: dat is een beslissing van Max. Het kookboek is een
// andere app: de server geeft een eenmalig inlogadres (kookboek/handoff) en de browser opent het. Lukt dat niet, dan
// blijft de gewone weg open: het inlogscherm van het kookboek.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonObject
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** Het geel van het kookboek: iets warmer dan dat van de app. */
private val KOOKGEEL = Color(0xFFFFCE2E)
private val KOOKZWART = Color(0xFF141414)

@Composable
fun KookboekKaart(tik: () -> Unit) {
    val naam = t("Makkelijk doelgericht koken"); val vorm = RoundedCornerShape(14.dp)
    Row(
        Modifier.fillMaxWidth().clip(vorm).background(KOOKZWART)
            .drawBehind { drawRect(Brush.radialGradient(listOf(KOOKGEEL.copy(alpha = 0.18f), KOOKGEEL.copy(alpha = 0f)), Offset(size.width, 0f), 110.dp.toPx())) }
            .border(1.dp, KOOKGEEL.copy(alpha = 0.28f), vorm).clickable(role = Role.Button, onClick = tik)
            .clearAndSetSemantics { contentDescription = "$naam. ${t("Kookboek")}"; role = Role.Button; onClick { tik(); true } }
            .heightIn(min = 76.dp).padding(start = 18.dp, end = 16.dp, top = 13.dp, bottom = 13.dp),
        Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
            Tekst("MDK", 14.sp, Modifier.rotate(-3f), KOOKGEEL, ruimte = 0.5.sp, regel = 15.sp, familie = Letter.kop)
            Tekst(naam.uppercase(Taal.locale), 26.sp, regel = 25.sp, familie = Letter.kop)
        }
        Row(Modifier.clip(CircleShape).background(KOOKGEEL).padding(start = 13.dp, end = 14.dp, top = 9.dp, bottom = 9.dp), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
            Tekst(t("Kookboek").uppercase(Taal.locale), 11.sp, kleur = KOOKZWART, gewicht = FontWeight.Bold, ruimte = 1.5.sp, regels = 1)
            Canvas(Modifier.size(11.dp, 10.dp)) {
                val m = size.height / 2; val d = 1.7.dp.toPx()
                drawLine(KOOKZWART, Offset(d / 2, m), Offset(size.width - d / 2, m), d, StrokeCap.Round)
                drawLine(KOOKZWART, Offset(size.width - m, d / 2), Offset(size.width - d / 2, m), d, StrokeCap.Round); drawLine(KOOKZWART, Offset(size.width - m, size.height - d / 2), Offset(size.width - d / 2, m), d, StrokeCap.Round)
            }
        }
    }
}

object KookboekWeg {
    const val ADRES = "https://kookboek.meerdankrachttraining.com"

    /** Wat de klant leest: bezig, open, of waarom het niet lukte. */
    sealed interface Stand {
        data object Bezig : Stand
        data object Open : Stand
        class Mislukt(val titel: String, val uitleg: String) : Stand
    }

    /** Het adres dat de server teruggeeft, mag alleen open als het een echt inlogadres is over https (of een lokale testserver). */
    fun geldig(adres: String?): String? {
        val url = adres?.toHttpUrlOrNull() ?: return null
        if (!url.isHttps && url.host !in setOf("localhost", "127.0.0.1", "::1")) return null
        return adres.takeIf { url.queryParameter("op") == "handoff" && !url.queryParameter("token_hash").isNullOrEmpty() }
    }

    /** Altijd met een uitweg: straks opnieuw, of zelf een code aanvragen in het kookboek. */
    fun melding(code: String?): Stand.Mislukt {
        val uitweg = t("Probeer het straks opnieuw. Logde je al eerder in het kookboek in, dan kun je daar ook een inlogcode aanvragen met het e-mailadres van je account.")
        return when (code) {
            "KOOKBOEK_NOT_CONFIGURED" -> Stand.Mislukt(t("Het kookboek staat klaar, de doorlogin nog niet."), uitweg)
            "AUTH_REQUIRED" -> Stand.Mislukt(t("Je sessie is verlopen."), t("Log opnieuw in en probeer het dan nog eens."))
            "RATE_LIMITED" -> Stand.Mislukt(t("Even wachten."), t("Je probeerde het net al een paar keer. Wacht een paar minuten en probeer dan opnieuw."))
            "OFFLINE" -> Stand.Mislukt(t("Geen verbinding."), t("Controleer je internetverbinding en probeer opnieuw."))
            else -> Stand.Mislukt(t("Automatisch inloggen lukte niet."), uitweg)
        }
    }

    /** Vraagt het inlogadres, en geeft de stand met het adres om te openen. */
    suspend fun vraag(sessie: Sessie): Pair<Stand, String?> = try {
        geldig(Api(sessie).post("kookboek/handoff", JsonObject(emptyMap()), 15)["url"].tekst)?.let { Stand.Open to it } ?: (melding(null) to null)
    } catch (f: AppFout) { melding(when (f.status) { null -> "OFFLINE"; 401 -> "AUTH_REQUIRED"; else -> f.code }) to null }

    fun open(context: Context, adres: String) = runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(adres))) }.isSuccess
}

@Composable
fun KookboekScherm(kern: Kern, naarVandaag: () -> Unit) {
    val context = LocalContext.current
    var stand by remember { mutableStateOf<KookboekWeg.Stand>(KookboekWeg.Stand.Bezig) }
    // Wijzigt de lettergrootte, dan opent het kookboek niet nog eens vanzelf.
    var beurt by rememberSaveable { mutableIntStateOf(1) }; var gedaan by rememberSaveable { mutableIntStateOf(0) }
    LaunchedEffect(beurt) {
        if (gedaan == beurt) { stand = KookboekWeg.Stand.Open; return@LaunchedEffect }
        stand = KookboekWeg.Stand.Bezig
        val (nieuw, adres) = KookboekWeg.vraag(kern.sessie)
        stand = if (adres != null && !KookboekWeg.open(context, adres)) KookboekWeg.Stand.Mislukt(t("Je browser gaat niet open."), t("Zet op je telefoon een browser aan en probeer opnieuw.")) else nieuw
        if (stand is KookboekWeg.Stand.Open) gedaan = beurt
    }
    val nu = stand
    val titel = when (nu) { KookboekWeg.Stand.Bezig -> t("Je kookboek gaat open."); KookboekWeg.Stand.Open -> t("Je bent ingelogd."); is KookboekWeg.Stand.Mislukt -> nu.titel }
    Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 28.dp)) {
            Tekst(t("Kookboek"), 15.sp, kleur = Kleur.dim, gewicht = FontWeight.Medium, regel = 20.sp)
            Kop(titel.uppercase(Taal.locale), 52.sp, Modifier.padding(top = 6.dp).semantics { heading(); contentDescription = titel; liveRegion = LiveRegionMode.Polite }, regels = 4)
            Ruimte(18)
            when (nu) {
                KookboekWeg.Stand.Bezig -> Row(Modifier, Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { VoedingDraaier(); Tekst(t("Even geduld, we loggen je in."), 16.sp, kleur = Kleur.dim, regel = 22.sp) }
                KookboekWeg.Stand.Open -> {
                    Tekst(t("Het kookboek opent nu."), 16.sp, kleur = Kleur.dim, regel = 22.sp)
                    Ruimte(26); GeleKnop(t("Kookboek opnieuw openen")) { beurt++ }
                    Ruimte(8); StilleKnop(t("Terug naar vandaag"), tik = naarVandaag)
                }
                is KookboekWeg.Stand.Mislukt -> {
                    Tekst(nu.uitleg, 16.sp, kleur = Kleur.dim, regel = 23.sp)
                    Ruimte(26); GeleKnop(t("Open het kookboek")) { KookboekWeg.open(context, "${KookboekWeg.ADRES}/login.html") }
                    Ruimte(8); StilleKnop(t("Terug naar vandaag"), tik = naarVandaag)
                }
            }
        }
    }
}
