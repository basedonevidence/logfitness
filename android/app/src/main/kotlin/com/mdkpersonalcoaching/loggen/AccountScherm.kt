// "Account en gegevens" (nr. 22 en 31), zoals AccountScherm.swift: je wachtwoord, je gegevens downloaden, de twee
// toestemmingen met de geschiedenis van alle keuzes, en je account verwijderen. De tekst van een toestemming wordt mee
// bewaard als bewijs van wat de klant las: ze is letterlijk die van de web-app (Toestemming.kt).
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** De twee routes van de server voor het account (`/api/v2/account/export` en `/verwijder`), met de zinnen van de web-app. */
object AccountDienst {
    /** Dit woord typt de klant over; de server weigert zonder. */
    const val WOORD = "VERWIJDER"
    fun klopt(getypt: String) = getypt.trim().uppercase() == WOORD

    suspend fun gegevens(sessie: Sessie): JsonElement = roep(sessie, "export", buildJsonObject { })
    suspend fun verwijder(sessie: Sessie) { roep(sessie, "verwijder", buildJsonObject { put("bevestig", WOORD) }) }

    private suspend fun roep(sessie: Sessie, actie: String, body: JsonObject): JsonElement = try { Api(sessie).post("account/$actie", body, 30) } catch (fout: AppFout) {
        throw when {
            fout.status == null -> AppFout(t("Dit lukte nu niet. Kijk je verbinding na en probeer opnieuw."))
            // De server geeft zelf een zin mee; zonder zin van de server geldt de algemene.
            fout.code == null && fout.status != 401 -> AppFout(t("Dit lukte nu niet. Probeer later opnieuw."), fout.status)
            else -> fout
        }
    }
}

/** Het bestand met alles wat over de klant bewaard is. */
class GegevensBestand(val naam: String, val inhoud: String)

class AccountModel(private val kern: Kern) : ViewModel() {
    private val sessie = kern.sessie
    /** Alle keuzes van de klant, de recentste eerst. Leeg: nog niet geladen. */
    var rijen by mutableStateOf<List<JsonElement>?>(null); private set
    var laadFout by mutableStateOf<String?>(null); private set
    var keuzes by mutableStateOf(emptyMap<String, String>()); private set
    var bewaren by mutableStateOf(false); private set
    /** We weten niet of de vorige keuze bewaard is: eerst opnieuw laden, dan pas weer bewaren. */
    var wachtOpControle by mutableStateOf(false); private set
    var bericht by mutableStateOf<String?>(null); private set
    var berichtFout by mutableStateOf<String?>(null); private set

    var downloaden by mutableStateOf(false); private set
    /** Klaar om te bewaren: het scherm vraagt waar. */
    var bestand by mutableStateOf<GegevensBestand?>(null); private set
    var downloadBericht by mutableStateOf<String?>(null)
    var downloadFout by mutableStateOf<String?>(null); private set
    var verwijderen by mutableStateOf(false); private set
    var wegFout by mutableStateOf<String?>(null); private set

    fun laad() {
        laadFout = null
        viewModelScope.launch {
            try {
                neem(Toestemming.rijen(sessie)); wachtOpControle = false; berichtFout = null
            } catch (f: AppFout) { laadFout = f.tekst }
        }
    }

    private fun neem(nieuw: List<JsonElement>) {
        rijen = nieuw
        keuzes = Toestemming.accountStand(nieuw).mapNotNull { (key, k) -> k.waarde?.let { key to it } }.toMap()
    }

    fun kies(key: String, waarde: String) { keuzes = keuzes + (key to waarde) }

    fun bewaar() {
        val nu = rijen ?: return
        if (bewaren || wachtOpControle) return
        bericht = null; berichtFout = null
        val id = UUID.randomUUID().toString(); val gekozen = keuzes
        val data = try { Toestemming.accountKeuze(gekozen, Toestemming.accountStand(nu), id) } catch (f: AppFout) { berichtFout = f.tekst; return }
        bewaren = true
        viewModelScope.launch {
            try {
                neem(listOf(Toestemming.bewaar(sessie, data)) + nu); bericht = t("Je keuzes zijn bewaard.")
            } catch (_: AppFout) {
                // Een verloren antwoord is geen bewijs dat het mislukte: eerst de regels opnieuw lezen.
                try {
                    neem(Toestemming.rijen(sessie))
                    if (rijen.orEmpty().any { it["data"]["client_event_id"].tekst == id }) bericht = t("Je keuzes zijn bewaard.")
                    else { keuzes = gekozen; berichtFout = t("Je keuzes zijn niet bewaard. Kijk ze na en probeer opnieuw.") }
                } catch (_: AppFout) {
                    berichtFout = t("We weten niet of je keuzes bewaard zijn. Kijk je verbinding na en laad ze opnieuw."); wachtOpControle = true
                }
            } finally { bewaren = false }
        }
    }

    fun download() {
        if (downloaden) return
        downloaden = true; downloadFout = null; downloadBericht = null
        viewModelScope.launch {
            try {
                val data = AccountDienst.gegevens(sessie)
                val dag = (data["gemaakt"].tekst ?: Opmaak.vandaag()).take(10)
                bestand = GegevensBestand("mdk-gegevens-$dag.json", LEESBAAR.encodeToString(JsonElement.serializer(), data))
            } catch (f: AppFout) { downloadFout = f.tekst } finally { downloaden = false }
        }
    }

    /** De klant koos een plaats (`uri`), of niet. De inhoud blijft daarna nergens in de app staan. */
    fun schrijf(context: Context, uri: Uri?) {
        val nu = bestand ?: return
        bestand = null
        if (uri == null) return
        kern.scope.launch {
            val gelukt = withContext(Dispatchers.IO) {
                try { context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(nu.inhoud.toByteArray()) } != null } catch (_: IOException) { false } catch (_: SecurityException) { false }
            }
            if (gelukt) downloadBericht = t("Je gegevens zijn bewaard op je toestel.") else downloadFout = t("Bewaren op je toestel is niet gelukt. Probeer het opnieuw of kies een andere map.")
        }
    }

    /** Verwijdert het account met alles wat erbij hoort. Bestaat het niet meer, dan gaat ook alles op het toestel weg. */
    fun verwijder(getypt: String) {
        if (verwijderen || !AccountDienst.klopt(getypt)) return
        verwijderen = true; wegFout = null
        // Loopt door als het scherm verdwijnt: anders blijft de aanmelding van een account dat weg is, op het toestel staan.
        kern.scope.launch {
            try { AccountDienst.verwijder(sessie); kern.meldAf() } catch (f: AppFout) { wegFout = f.tekst } finally { verwijderen = false }
        }
    }
    fun vergeetWegFout() { wegFout = null }

    private companion object { val LEESBAAR = Json { prettyPrint = true } }
}

@Composable
fun AccountScherm(kern: Kern, terug: () -> Unit, wachtwoord: () -> Unit) = MeerPagina(t("Account en gegevens"), t("Meer"), terug, 46) {
    val model = viewModel(key = "account-${kern.sessie.tokens?.userId}") { AccountModel(kern) }
    LaunchedEffect(model) { model.laad() }
    val context = LocalContext.current
    val plaats = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { model.schrijf(context.applicationContext, it) }
    LaunchedEffect(model.bestand) { model.bestand?.let { if (runCatching { plaats.launch(it.naam) }.isFailure) model.schrijf(context, null) } }

    Tekst(kern.sessie.tokens?.email.orEmpty(), 15.sp, Modifier.padding(bottom = 16.dp), Kleur.dim, regel = 21.sp)
    MeerRijen(
        listOf(
            Triple(t("Wachtwoord"), t("Instellen of wijzigen"), wachtwoord),
            Triple(t("Mijn gegevens downloaden"), if (model.downloaden) t("Bezig…") else t("Alles wat over jou bewaard is, in één bestand"), model::download),
        ),
        bezig = if (model.downloaden) 1 else null,
    )
    FoutRegel(model.downloadFout, Modifier.padding(top = 12.dp))
    MeerMelding(model.downloadBericht, Modifier.padding(top = 12.dp)) { model.downloadBericht = it }

    Kop(t("Je toestemming").uppercase(), 32.sp, Modifier.padding(top = 30.dp, bottom = 10.dp).semantics { heading() })
    val rijen = model.rijen
    if (rijen == null) model.laadFout?.let { PaginaFout(it, opnieuw = model::laad) } ?: MeerLaden()
    else { Toestemmingen(model, rijen); Geschiedenis(rijen) }
    Weg(model)
}

@Composable
private fun Toestemmingen(model: AccountModel, rijen: List<JsonElement>) = Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
    val stand = Toestemming.accountStand(rijen)
    Toestemming.account.forEach { o ->
        Column(Modifier.fillMaxWidth().kaart().padding(16.dp, 16.dp, 16.dp, 14.dp).semantics { contentDescription = t(o.titel) }, Arrangement.spacedBy(8.dp)) {
            Tekst(t(o.titel), 18.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 24.sp)
            Tekst(t(o.tekst), 15.sp, kleur = Color(0xFFD6D6D6), regel = 22.sp)
            Column(Modifier.selectableGroup()) {
                listOf("ja" to t("Ik geef toestemming"), "nee" to t("Geen toestemming")).forEach { (waarde, tekst) -> Bolletje(tekst, model.keuzes[o.key] == waarde) { model.kies(o.key, waarde) } }
            }
            val k = stand.getValue(o.key)
            Tekst(listOfNotNull(k.label, k.rij?.let { Toestemming.stempel(it["created_at"].tekst) }).joinToString(", "), 14.sp, kleur = Kleur.dim, regel = 20.sp)
        }
    }
    GeleKnop(if (model.wachtOpControle) t("Laad eerst opnieuw") else if (model.bewaren) t("Bezig…") else t("Mijn keuzes bewaren"), !model.bewaren && !model.wachtOpControle, tik = model::bewaar)
    FoutRegel(model.berichtFout)
    if (model.wachtOpControle) Knop(t("Opnieuw laden"), tik = model::laad)
    model.bericht?.let { Tekst(it, 16.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Color(0xFFB5DABA), regel = 22.sp) }
}

/** Een keuze met een rondje ervoor, waarvan er één kan gelden. */
@Composable
private fun Bolletje(tekst: String, gekozen: Boolean, kies: () -> Unit) = Row(
    Modifier.fillMaxWidth().selectable(gekozen, role = Role.RadioButton, onClick = kies).heightIn(min = 48.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Canvas(Modifier.size(22.dp)) {
        drawCircle(if (gekozen) Kleur.accent else Color(0xFF8D8D8D), size.width / 2 - 1.dp.toPx(), style = Stroke(2.dp.toPx()))
        if (gekozen) drawCircle(Kleur.accent, 6.dp.toPx())
    }
    Tekst(tekst, 16.sp, Modifier.weight(1f), regel = 22.sp)
}

/** Alle keuzes, ook die voor de AI-functies. Achter een tik: je hebt ze zelden nodig. */
@Composable
private fun Geschiedenis(rijen: List<JsonElement>) = Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
    var open by rememberSaveable { mutableStateOf(false) }
    var aantal by rememberSaveable { mutableStateOf(STAP) }
    Uitklap(t("Je eerdere keuzes"), open) { open = !open }
    if (!open) return@Column
    if (rijen.isEmpty()) Tekst(t("Nog geen keuzes gemaakt."), 15.sp, Modifier.padding(vertical = 8.dp), Kleur.dim)
    rijen.take(aantal).forEach { rij ->
        Box(Modifier.fillMaxWidth().height(1.dp).background(Kleur.lijn))
        Column(Modifier.fillMaxWidth().padding(vertical = 16.dp), Arrangement.spacedBy(6.dp)) {
            val data = rij["data"]
            Tekst(Toestemming.stempel(rij["created_at"].tekst), 16.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
            if (data["type"].tekst == "ai-toestemming") Toestemming.onderwerpen.forEach { (key, titel) ->
                val waarde = data[key].tekst
                if (waarde == "ja" || waarde == "nee") Regel(data["scope_text"][key].tekst ?: titel, if (waarde == "ja") t("Aan") else t("Uit"))
            } else {
                Toestemming.account.forEach { o ->
                    Regel(t(o.titel), when (data[o.key].tekst) { "ja" -> t("Toegestaan"); "nee" -> if (Toestemming.isIngetrokken(rij, o.key)) t("Ingetrokken") else t("Niet toegestaan"); else -> t("Geen keuze") })
                }
                var tekst by rememberSaveable(rij["id"].id) { mutableStateOf(false) }
                Uitklap(t("De tekst die je toen las"), tekst, 15) { tekst = !tekst }
                if (tekst) {
                    Toestemming.account.forEach { o ->
                        Tekst(t(o.titel), 15.sp, gewicht = FontWeight.SemiBold, regel = 21.sp)
                        Tekst(data["scope_text"][o.key].tekst ?: t("Bij deze keuze is de tekst niet mee bewaard."), 15.sp, Modifier.padding(bottom = 4.dp), regel = 22.sp)
                    }
                    Tekst(t("Versie {versie}", "versie" to (data["versie"].tekst ?: t("onbekend"))) + (data["context"].tekst?.let { ". $it" } ?: ""), 14.sp, kleur = Kleur.dim, regel = 20.sp)
                }
            }
        }
    }
    if (aantal < rijen.size) Knop(t("Toon meer")) { aantal += STAP }
}
private const val STAP = 20

@Composable
private fun Regel(titel: String, waarde: String) = Tekst(metVet("$titel: <strong>$waarde</strong>"), 15.sp, kleur = Color(0xFFD6D6D6), regel = 22.sp)

/** Een regel met een pijltje die iets openklapt. */
@Composable
private fun Uitklap(titel: String, open: Boolean, maat: Int = 17, tik: () -> Unit) = Row(
    Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = tik).semantics(mergeDescendants = true) { stateDescription = if (open) t("Open") else t("Dicht") }.heightIn(min = 48.dp),
    Arrangement.spacedBy(10.dp), Alignment.CenterVertically,
) {
    Tekst(titel, maat.sp, Modifier.weight(1f, fill = false), gewicht = FontWeight.SemiBold, regel = (maat + 6).sp)
    MeerPijl(open)
}

/** Je account verwijderen: eerst wat er gebeurt en het woord overtypen, dan pas de knop. */
@Composable
private fun Weg(model: AccountModel) = Column(Modifier.fillMaxWidth().padding(top = 28.dp), Arrangement.spacedBy(12.dp)) {
    var stap by rememberSaveable { mutableStateOf(false) }
    var woord by rememberSaveable { mutableStateOf("") }
    val toetsen = LocalFocusManager.current
    if (!stap) { Knop(t("Account verwijderen"), rood = true) { stap = true; model.vergeetWegFout() }; return@Column }
    val focus = remember { FocusRequester() }
    MeteenTypen(focus)
    Tekst(t("Account verwijderen"), 18.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 24.sp)
    Tekst(t("Je account gaat weg, met al je gegevens en foto’s. Dat kan je niet terugdraaien. Typ VERWIJDER om door te gaan."), 15.sp, kleur = Color(0xFFD6D6D6), regel = 22.sp)
    AccountVeld(woord, t("Typ VERWIJDER"), Modifier.focusRequester(focus), hoofdletters = true, aan = !model.verwijderen) { woord = it.take(20) }
    Knop(if (model.verwijderen) t("Bezig…") else t("Definitief verwijderen"), AccountDienst.klopt(woord) && !model.verwijderen, rood = true) { toetsen.clearFocus(); model.verwijder(woord) }
    Knop(t("Annuleren"), !model.verwijderen) { stap = false; woord = ""; model.vergeetWegFout() }
    FoutRegel(model.wegFout)
}

// --- wachtwoord instellen of wijzigen

@Composable
fun WachtwoordScherm(kern: Kern, terug: () -> Unit) = MeerPagina(t("Wachtwoord"), t("Account en gegevens"), terug) {
    var nieuw by remember { mutableStateOf("") }
    var herhaal by remember { mutableStateOf("") }
    var bezig by remember { mutableStateOf(false) }
    var fout by remember { mutableStateOf<String?>(null) }
    var bewaard by remember { mutableStateOf(false) }
    val toetsen = LocalFocusManager.current
    fun bewaar() {
        if (bezig) return
        bezig = true; fout = null; bewaard = false
        kern.scope.launch {
            try { kern.sessie.kiesWachtwoord(nieuw, herhaal); nieuw = ""; herhaal = ""; toetsen.clearFocus(); bewaard = true } catch (f: AppFout) { fout = f.tekst } finally { bezig = false }
        }
    }
    Tekst(t("Kies een wachtwoord, dan kan je ook zonder mailcode inloggen."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
    MeerVeldNaam(t("Nieuw wachtwoord"))
    AccountVeld(nieuw, t("Nieuw wachtwoord"), geheim = true, aan = !bezig) { nieuw = it.take(Sessie.WACHTWOORD_MAX) }
    MeerVeldNaam(t("Herhaal je wachtwoord"))
    AccountVeld(herhaal, t("Herhaal je wachtwoord"), geheim = true, aan = !bezig, klaar = ::bewaar) { herhaal = it.take(Sessie.WACHTWOORD_MAX) }
    FoutRegel(fout, Modifier.padding(top = 14.dp))
    Box(Modifier.padding(top = 20.dp)) { GeleKnop(if (bezig) t("Bezig…") else t("Wachtwoord bewaren"), !bezig, tik = ::bewaar) }
    if (bewaard) Tekst(t("Je wachtwoord is bewaard."), 16.sp, Modifier.padding(top = 14.dp).semantics { liveRegion = LiveRegionMode.Polite }, Color(0xFFB5DABA), regel = 22.sp)
}

/** Een veld voor een wachtwoord (`geheim`) of voor het woord dat je moet overtypen. Er wordt niets voorgesteld of verbeterd. */
@Composable
private fun AccountVeld(waarde: String, label: String, modifier: Modifier = Modifier, geheim: Boolean = false, hoofdletters: Boolean = false, aan: Boolean = true, klaar: (() -> Unit)? = null, wijzig: (String) -> Unit) {
    val bron = remember { MutableInteractionSource() }
    val actief by bron.collectIsFocusedAsState()
    val vorm = RoundedCornerShape(13.dp)
    BasicTextField(
        waarde, wijzig, modifier.fillMaxWidth().typVeeg(waarde.isNotEmpty()).semantics { contentDescription = label; if (geheim) contentType = ContentType.NewPassword }, enabled = aan, singleLine = true,
        textStyle = TextStyle(Kleur.tekst, 17.sp, fontFamily = Letter.tekst), cursorBrush = SolidColor(Kleur.accent), interactionSource = bron,
        visualTransformation = if (geheim) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            capitalization = if (hoofdletters) KeyboardCapitalization.Characters else KeyboardCapitalization.None, autoCorrectEnabled = false,
            keyboardType = if (geheim) KeyboardType.Password else KeyboardType.Text, imeAction = if (geheim && klaar == null) ImeAction.Next else ImeAction.Done,
        ),
        keyboardActions = KeyboardActions(onDone = { klaar?.invoke() ?: defaultKeyboardAction(ImeAction.Done) }),
        decorationBox = { veld ->
            Box(Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(vorm).background(Kleur.veld).border(if (actief) 2.dp else 1.dp, if (actief) Kleur.accent else Kleur.lijn, vorm).padding(14.dp, 10.dp), Alignment.CenterStart) { veld() }
        },
    )
}
