// Het inlogscherm, zoals app/login.html en InlogScherm.swift: donker, gecentreerd, een groot woord in de smalle
// letter en een stil sterrenveld erachter. Een code per mail is de gewone weg, een wachtwoord de tweede.
// Het zegt voor wie de app is en wat je kan doen als er geen mail komt (nr. 12), zonder te verklappen of een adres
// bekend is en zonder link.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.random.Random

/** Eerst het adres, en een stap dieper de code of het wachtwoord: terug gaat altijd naar het adres. */
private enum class InlogStap { ADRES, CODE, WACHTWOORD }

/**
 * Demo-accounts (zoals dat voor de beoordelaar van Google) eindigen op dit domein en kunnen geen mail ontvangen.
 * "Doorgaan" opent daar meteen het wachtwoord in plaats van te wachten op een code. Zelfde regel als InlogScherm.swift.
 */
private const val DEMO_DOMEIN = "@mdk.example.test"

/** Wat er onder de knoppen staat, en of er iets bezig is. */
private class Actie(private val scope: CoroutineScope) {
    var bezig by mutableStateOf(false); private set
    var melding by mutableStateOf<String?>(null); private set
    var isFout by mutableStateOf(false); private set

    fun toon(tekst: String?, fout: Boolean = false) { melding = tekst; isFout = fout }
    fun doe(werk: suspend () -> Unit) {
        if (bezig) return
        bezig = true
        scope.launch {
            try { werk() } catch (fout: AppFout) { toon(fout.tekst, fout = true) } finally { bezig = false }
        }
    }
}

@Composable
fun InlogScherm(sessie: Sessie) {
    val scope = rememberCoroutineScope()
    val actie = remember { Actie(scope) }
    var stap by rememberSaveable { mutableStateOf(InlogStap.ADRES) }
    var email by rememberSaveable { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var wachtwoord by remember { mutableStateOf("") }
    val adres = email.trim()
    fun naar(nieuw: InlogStap) { code = ""; wachtwoord = ""; actie.toon(null); stap = nieuw }

    fun vraagCode() {
        if (adres.endsWith(DEMO_DOMEIN, ignoreCase = true)) return naar(InlogStap.WACHTWOORD)
        // Voor elk adres precies hetzelfde scherm, zonder melding: zo verklapt het niet of het bekend is.
        actie.doe { sessie.vraagCode(adres); naar(InlogStap.CODE) }
    }
    // Hetzelfde e-mailveld als voor de code: eerst het adres, dan de keuze tussen code en wachtwoord.
    fun naarWachtwoord() = if (Sessie.isAdres(adres)) naar(InlogStap.WACHTWOORD) else actie.toon(t("Typ eerst je e-mailadres, bijvoorbeeld jouw@email.be."), fout = true)
    fun bevestigCode() = actie.doe { sessie.bevestigCode(adres, code) }
    fun metWachtwoord() = actie.doe { try { sessie.meldAan(adres, wachtwoord) } catch (fout: AppFout) { wachtwoord = ""; throw fout } }

    TerugVegen(stap, InlogStap.ADRES.takeIf { stap != it }, listOf(InlogStap.ADRES), { if (!actie.bezig) naar(InlogStap.ADRES) }, glijdt = !actie.bezig) { hier -> InlogPagina(sessie) {
        when (hier) {
            InlogStap.ADRES -> {
                // Bij de code en het wachtwoord staat er al wat je moet doen: daar is deze uitleg niet meer nodig.
                Tekst(
                    metVet(t("Vul je e-mailadres in. Je krijgt een <strong>code</strong> per mail, een wachtwoord heb je niet nodig.")),
                    16.sp, Modifier.padding(bottom = 28.dp), Kleur.dim, regel = 25.sp, midden = true,
                )
                Veld(t("E-mailadres"), email, { email = it }, !actie.bezig, KeyboardType.Email, ::vraagCode, ContentType.Username, hint = t("jouw@email.be"))
                GeleKnop(if (actie.bezig) t("Bezig…") else t("Doorgaan"), !actie.bezig, tik = ::vraagCode)
                Melding(actie)
                Ruimte(6)
                StilleKnop(t("Inloggen met wachtwoord"), !actie.bezig, ::naarWachtwoord)
                // Voor wie de app in de Play Store vond en nog geen klant is.
                Klein(t("Nog geen klant? De app hoort bij de begeleiding van MDK Personal Coaching en bij het Kompas."), Modifier.padding(top = 14.dp))
            }
            InlogStap.CODE -> {
                Klein(metVet(t("Is <strong>{adres}</strong> bekend bij MDK, dan krijg je nu een code per mail.", "adres" to adres)), Modifier.padding(bottom = 18.dp))
                // 6 tot 8 cijfers, dus niet vanzelf versturen bij 6.
                Veld(t("Code uit je mail"), code, { code = it.filter(Char::isDigit).take(8) }, !actie.bezig, KeyboardType.NumberPassword, ::bevestigCode, ContentType.SmsOtpCode, hint = "••••••", code = true, focus = true)
                GeleKnop(if (actie.bezig) t("Bezig…") else t("Inloggen"), !actie.bezig, tik = ::bevestigCode)
                Melding(actie)
                // Wie geen mail krijgt, leest hier wat hij kan doen. Of het adres bekend is, zegt de app niet.
                Klein(t("Geen mail na een minuut? Kijk bij ongewenste mail, of laat het je coach weten."), Modifier.padding(top = 14.dp))
                Ruimte(6)
                StilleKnop(t("Ander e-mailadres"), !actie.bezig) { naar(InlogStap.ADRES) }
                StilleKnop(t("Inloggen met wachtwoord"), !actie.bezig, ::naarWachtwoord)
            }
            InlogStap.WACHTWOORD -> {
                Klein(metVet(t("Inloggen als <strong>{adres}</strong>", "adres" to adres)), Modifier.padding(bottom = 18.dp))
                Veld(t("Wachtwoord"), wachtwoord, { wachtwoord = it.take(Sessie.WACHTWOORD_MAX) }, !actie.bezig, KeyboardType.Password, ::metWachtwoord, ContentType.Password, geheim = true, focus = true)
                GeleKnop(if (actie.bezig) t("Bezig…") else t("Inloggen"), !actie.bezig, tik = ::metWachtwoord)
                Melding(actie)
                Ruimte(6)
                StilleKnop(t("Inloggen met een code"), !actie.bezig) { naar(InlogStap.ADRES) }
            }
        }
    } }
}

/** Verplicht na een tijdelijk wachtwoord: geen knop om over te slaan, wel "Uitloggen / ander account". */
@Composable
fun KiesWachtwoordScherm(sessie: Sessie) {
    val scope = rememberCoroutineScope()
    val actie = remember { Actie(scope) }
    var nieuw by remember { mutableStateOf("") }
    var herhaal by remember { mutableStateOf("") }
    fun bewaar() = actie.doe { sessie.kiesWachtwoord(nieuw, herhaal) }

    InlogPagina(sessie) {
        Tekst(t("Kies nu je eigen wachtwoord. Je tijdelijke wachtwoord werkt daarna niet meer."), 16.sp, Modifier.padding(bottom = 30.dp), Kleur.dim, regel = 25.sp, midden = true)
        Veld(t("Nieuw wachtwoord"), nieuw, { nieuw = it.take(Sessie.WACHTWOORD_MAX) }, !actie.bezig, KeyboardType.Password, null, ContentType.NewPassword, geheim = true)
        Veld(t("Herhaal je wachtwoord"), herhaal, { herhaal = it.take(Sessie.WACHTWOORD_MAX) }, !actie.bezig, KeyboardType.Password, ::bewaar, ContentType.NewPassword, geheim = true)
        GeleKnop(if (actie.bezig) t("Bezig…") else t("Wachtwoord bewaren"), !actie.bezig, tik = ::bewaar)
        Melding(actie)
        Ruimte(6)
        StilleKnop(t("Uitloggen / ander account"), !actie.bezig) { actie.doe { sessie.meldAf() } }
    }
}

// --- vorm

@Composable
private fun InlogPagina(sessie: Sessie, inhoud: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize().background(Kleur.bg)) {
        Sterren()
        BoxWithConstraints(Modifier.fillMaxSize().systemBarsPadding().imePadding(), Alignment.TopCenter) {
            Column(
                Modifier.verticalScroll(rememberScrollState()).heightIn(min = maxHeight).widthIn(max = 420.dp).fillMaxWidth().padding(20.dp, 40.dp),
                Arrangement.Center, Alignment.CenterHorizontally,
            ) {
                Image(painterResource(R.drawable.logo), "MDK Personal Coaching", Modifier.height(46.dp))
                Tekst("MEER DAN KRACHTTRAINING", 13.sp, Modifier.padding(top = 14.dp, bottom = 30.dp), Kleur.dim, FontWeight.SemiBold, ruimte = 2.6.sp, regel = 19.sp, midden = true)
                Kop(t("Welkom").uppercase(), 64.sp, Modifier.padding(bottom = 18.dp).semantics { heading() }, midden = true)
                inhoud()
                // Enkel op de testserver van deze Mac: zo verwar je een testversie nooit met de echte app.
                if (sessie.http.isLokaal && !BuildConfig.BEELD) Tekst("Test", 13.sp, Modifier.padding(top = 14.dp), Color(0xFFB39C63), FontWeight.Medium)
            }
            val context = LocalContext.current
            TaalKnoppen(Modifier.align(Alignment.TopEnd).padding(top = 5.dp, end = 10.dp)) { Taal.kies(context, it) }
        }
    }
}

/** Een gewone regel uitleg in het midden. */
@Composable
private fun Klein(tekst: AnnotatedString, modifier: Modifier = Modifier) = Tekst(tekst, 14.5.sp, modifier, Kleur.dim, regel = 21.sp, midden = true)
@Composable
private fun Klein(tekst: String, modifier: Modifier = Modifier) = Klein(AnnotatedString(tekst), modifier)

/** Onder de knop. Met het toetsenbord open schuift ze zelf in beeld. */
@Composable
private fun Melding(actie: Actie) {
    val tekst = actie.melding?.takeIf { !LocalOnder.current } ?: return
    val inBeeld = remember { BringIntoViewRequester() }
    LaunchedEffect(tekst) { inBeeld.bringIntoView() }
    Tekst(tekst, 15.sp, Modifier.padding(top = 14.dp).bringIntoViewRequester(inBeeld).semantics { liveRegion = LiveRegionMode.Polite; if (actie.isFout) contentDescription = t("Fout: {tekst}", "tekst" to tekst) }, if (actie.isFout) Kleur.fout else Kleur.dim, regel = 22.sp, midden = true)
}

@Composable
private fun Veld(
    label: String, waarde: String, wijzig: (String) -> Unit, aan: Boolean, soort: KeyboardType, verstuur: (() -> Unit)?, vul: ContentType,
    hint: String = "", geheim: Boolean = false, code: Boolean = false, focus: Boolean = false,
) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    val vraag = remember { FocusRequester() }
    MeteenTypen(vraag, focus)
    val vorm = RoundedCornerShape(14.dp)
    Tekst(label, 15.sp, Modifier.padding(bottom = 8.dp), Kleur.dim, FontWeight.SemiBold)
    val letter = if (code) codeLetter() else TextStyle(Kleur.tekst, 17.sp, fontFamily = Letter.tekst, textAlign = TextAlign.Center)
    BasicTextField(
        waarde, wijzig,
        Modifier.fillMaxWidth().padding(bottom = 12.dp).typVeeg(waarde.isNotEmpty()).focusRequester(vraag).semantics { contentDescription = label; contentType = vul },
        enabled = aan, singleLine = true, textStyle = letter, cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
        visualTransformation = if (geheim) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = soort, imeAction = if (verstuur == null) ImeAction.Next else ImeAction.Go),
        keyboardActions = KeyboardActions(onGo = { verstuur?.invoke() }),
        decorationBox = { veld ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = 58.dp).clip(vorm).background(Kleur.veld).border(if (actief) 2.dp else 1.dp, if (actief) Kleur.accent else Kleur.lijn, vorm).padding(22.dp, 12.dp),
                Alignment.Center, propagateMinConstraints = false,
            ) {
                if (waarde.isEmpty()) Tekst(hint, letter.fontSize, kleur = Color(0xFF858585), ruimte = letter.letterSpacing, midden = true, regels = 1)
                Box(Modifier.fillMaxWidth(), propagateMinConstraints = true) { veld() }
            }
        },
    )
}

/** De cijfers van de code staan ruim uit elkaar, en krimpen tot alle acht in het vak passen: op een smal toestel met grote letters viel het eerste cijfer anders weg. */
@Composable
private fun codeLetter(): TextStyle = with(LocalDensity.current) {
    // Wat er overblijft voor één cijfer: het scherm (hoogstens 420 breed) min de rand van de pagina, de rand van het vak en de streep waar je typt.
    val plaats = (LocalConfiguration.current.screenWidthDp.dp.coerceAtMost(420.dp) - 92.dp) / 8
    val maat = minOf(28.sp.toDp(), plaats / 0.72f)
    TextStyle(Kleur.tekst, maat.toSp(), FontWeight.SemiBold, fontFamily = Letter.tekst, letterSpacing = minOf(10.sp.toDp(), plaats - maat * 0.64f).toSp(), textAlign = TextAlign.Center)
}

/** Twee zachte lichtvlekken en een stil sterrenveld. Vaste plaatsen: het ziet er bij elke start hetzelfde uit. */
@Composable
private fun Sterren() = Canvas(Modifier.fillMaxSize()) {
    val straalVlek = maxOf(size.width, size.height) * 0.5f
    drawRect(Brush.radialGradient(listOf(Kleur.accent.copy(alpha = 0.07f), Color.Transparent), Offset(size.width * 0.2f, 0f), straalVlek))
    drawRect(Brush.radialGradient(listOf(Kleur.accent.copy(alpha = 0.05f), Color.Transparent), Offset(size.width * 0.8f, size.height), straalVlek))
    val worp = Random(20261214)
    repeat(70) {
        val plek = Offset(worp.nextFloat() * size.width, worp.nextFloat() * size.height)
        val straal = (0.6f + worp.nextFloat() * 1.6f) * density
        val helder = 0.15f + worp.nextFloat() * 0.5f
        val warm = worp.nextFloat() > 0.6f
        if (straal > 1.7f * density) drawCircle((if (warm) Kleur.accent else Color.White).copy(alpha = helder * 0.12f), straal * 3, plek)
        drawCircle((if (warm) Color(0xFFF3E7A0) else Color.White).copy(alpha = helder), straal, plek)
    }
}
