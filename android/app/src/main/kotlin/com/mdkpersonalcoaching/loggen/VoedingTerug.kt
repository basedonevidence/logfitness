// "Zet terug" bij voeding (22/12/2026, nrs. 2 en 10): na toevoegen ("Toegevoegd") en na verwijderen ("Banaan verwijderd")
// staat er zes seconden een balk waarmee de klant het ongedaan maakt. Hoogstens één tegelijk. Dezelfde regels als op web
// (assets/features/client/terugzetten.js).
//
// Een registratie kan op drie plaatsen staan op het moment dat de klant terugzet:
//   - op de server: dan gaat precies die rij weg;
//   - in de wachtrij op het toestel (geen verbinding): dan gaat ze daaruit en komt ze nooit bij de server;
//   - onderweg, of intussen verstuurd: de wachtrij laat ons pas binnen als het antwoord er is, en dan gaat de rij weg die
//     eruit kwam.
package com.mdkpersonalcoaching.loggen

import android.os.SystemClock
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Wat er net bijkwam: genoeg om precies die rij weer weg te halen. `id` is leeg zolang ze op verbinding wacht. */
class VoedingBij(val aanvraag: String, val dag: String, val id: JsonElement?)

/** Waar de rij staat waaruit een item verdween, of waarin er een wijzigde. */
sealed interface VoedingPlek {
    /** Het was het laatste item: de rij is weg. */
    data object Weg : VoedingPlek
    class Server(val id: JsonElement) : VoedingPlek
    /** In de wachtrij op dit toestel, onder dit aanvraag-id. */
    class Toestel(val aanvraag: String) : VoedingPlek
}

/** Wat er net verdween: genoeg om het precies terug te zetten. `data`: de rij zoals ze was, met al haar items. */
class VoedingWeg(val dag: String, val data: JsonObject, val item: JsonElement, val plaats: Int, val wachtte: Boolean, val plek: VoedingPlek) {
    /** Komt het item terug als een nieuwe registratie, dan altijd met dit aanvraag-id: opnieuw proberen maakt niets dubbel. */
    val aanvraag = UUID.randomUUID().toString()
}

/** De rijen van voeding: bewaren, wijzigen, weghalen en terugzetten. Geen scherm. */
class VoedingRijen(private val kern: Kern) {
    private val wie get() = kern.sessie.tokens?.userId?.ifEmpty { null } ?: throw AppFout(t("Log opnieuw in."), 401)
    private val gewijzigd get() = AppFout(t("Deze maaltijd is intussen gewijzigd. Probeer het opnieuw."), 409)

    /** De dag zoals ze nu op de server staat. */
    private suspend fun vers(dag: String) = Api(kern.sessie).get("log/voeding-dag", mapOf("datum" to dag))["rijen"].lijst
    private fun wachtend(aanvraag: String?) = kern.wachtrij.wachtend(TABEL).firstOrNull { it.requestId == aanvraag }
    /** De rij die de server maakte voor dit aanvraag-id, als de wachtrij ze verstuurde. */
    private fun bewijs(aanvraag: String?): JsonElement? = aanvraag?.let(kern.wachtrij::bewijs)?.let(::JsonPrimitive)

    /** Een nieuwe registratie. Zonder verbinding wacht ze op het toestel. */
    suspend fun bewaar(data: JsonObject, dag: String, aanvraag: String): VoedingBij =
        when (val uit = kern.wachtrij.bewaar(TABEL, buildJsonObject { put("user_id", wie); put("log_date", dag); put("request_id", aanvraag); put("data", data) })) {
            is Uitkomst.Bewaard -> VoedingBij(aanvraag, dag, uit.rij["id"])
            is Uitkomst.Wacht -> VoedingBij(aanvraag, dag, null)
        }

    private suspend fun pasAan(id: JsonElement, dag: String, data: JsonObject): VoedingPlek {
        kern.wachtrij.bewaar(TABEL, buildJsonObject { put("id", id); put("user_id", wie); put("log_date", dag); put("data", data) })
        return VoedingPlek.Server(id)
    }

    /** Staat de rij er al niet meer, dan is er niets te verwijderen: dat is geen fout. */
    private suspend fun wis(id: JsonElement, aanvraag: String?) {
        try { Api(kern.sessie).post("log/delete", buildJsonObject { put("table", TABEL); put("id", id); put("user_id", wie) }) }
        catch (f: AppFout) { if (f.code != "WRITE_UNCONFIRMED" && f.status != 404) throw f }
        kern.wachtrij.verwijderd(TABEL, aanvraag)
    }

    /**
     * Een andere versie van een registratie die nog wacht, op dezelfde plaats in de wachtrij. Vertrok ze net, dan past de
     * wachtrij de rij aan die de server ervan maakte.
     */
    private suspend fun vervang(item: WachtItem, data: JsonObject): VoedingPlek =
        when (val uit = kern.wachtrij.bewaar(TABEL, JsonObject(item.rij + ("data" to data)))) {
            is Uitkomst.Bewaard -> VoedingPlek.Server(uit.rij["id"] ?: throw gewijzigd)
            is Uitkomst.Wacht -> VoedingPlek.Toestel(item.requestId.orEmpty())
        }

    /** Eén rij weghalen die net bijkwam, waar ze nu ook staat. */
    suspend fun haalWeg(een: VoedingBij) {
        var id = een.id ?: bewijs(een.aanvraag)
        if (id == null) {
            val item = wachtend(een.aanvraag)
            if (item != null) {
                // Loopt het versturen net, dan wacht dit op het antwoord. Kwam ze toch aan, dan is er een bewijs.
                kern.wachtrij.gooiWeg(item)
                id = bewijs(een.aanvraag) ?: return
            } else id = vers(een.dag).firstOrNull { it["request_id"].tekst == een.aanvraag }["id"] ?: return
        }
        wis(id, een.aanvraag)
    }

    /**
     * Eén item aanpassen (andere hoeveelheid) of weghalen (`nieuw` leeg). De rest van de rij blijft zoals ze is. `nu`: de
     * rijen van de dag zoals de app ze het laatst las. Staat op die plaats intussen iets anders, dan wordt er niets
     * overschreven. Geeft terug waar de rij daarna staat.
     */
    suspend fun wijzig(regel: VoedingRegel, nieuw: JsonObject?, nu: List<JsonElement>): VoedingPlek {
        fun met(data: JsonElement?): JsonObject {
            val items = data["items"].lijst.toMutableList()
            if (items.getOrNull(regel.index)?.let(::vingerafdruk) != vingerafdruk(regel.item)) throw gewijzigd
            if (nieuw == null) items.removeAt(regel.index) else items[regel.index] = nieuw
            return JsonObject((data as JsonObject) + ("items" to JsonArray(items)))
        }
        val aanvraag = regel.rij["request_id"].tekst
        var id = regel.rij["id"]; var rij: JsonElement? = nu.firstOrNull { id != null && it["id"].id == id.id }
        if (regel.wacht) {
            wachtend(aanvraag)?.let { item ->
                val data = met(item.rij["data"])
                if (data["items"].lijst.isNotEmpty()) return vervang(item, data)
                kern.wachtrij.gooiWeg(item)
                bewijs(aanvraag)?.let { wis(it, aanvraag) }
                return VoedingPlek.Weg
            }
            // Intussen verstuurd: het is een gewone rij van de dag geworden.
            rij = vers(regel.rij["log_date"].tekst.orEmpty()).firstOrNull { it["request_id"].tekst == aanvraag } ?: throw gewijzigd
            id = rij["id"]
        }
        if (id == null) throw gewijzigd
        val data = met((rij ?: regel.rij)["data"])
        if (data["items"].lijst.isNotEmpty()) return pasAan(id, regel.dag, data)
        wis(id, aanvraag); return VoedingPlek.Weg
    }

    /** Eén item weghalen. Geeft terug wat nodig is om het terug te zetten. */
    suspend fun verwijder(regel: VoedingRegel, nu: List<JsonElement>) = VoedingWeg(regel.dag, regel.rij["data"] as JsonObject, regel.item, regel.index, regel.wacht, wijzig(regel, null, nu))

    /** Wat net verdween weer terugzetten, op zijn oude plaats. Wat er intussen aan de rij wijzigde, blijft staan. */
    suspend fun zetTerug(weg: VoedingWeg) {
        fun met(data: JsonElement?): JsonObject {
            val items = data["items"].lijst.toMutableList(); items.add(minOf(weg.plaats, items.size), weg.item)
            return JsonObject((data as JsonObject) + ("items" to JsonArray(items)))
        }
        val plek = weg.plek
        if (plek is VoedingPlek.Toestel) wachtend(plek.aanvraag)?.let { vervang(it, met(it.rij["data"])); return }
        if (plek !is VoedingPlek.Weg) {
            val rij = vers(weg.dag).firstOrNull { if (plek is VoedingPlek.Server) it["id"].id == plek.id.id else it["request_id"].tekst == (plek as VoedingPlek.Toestel).aanvraag }
            // Kwam een vorige poging toch aan (het antwoord ging verloren), dan staat het er al weer: niet nog eens.
            if (rij != null && vingerafdruk(rij["data"]["items"] ?: JsonNull) == vingerafdruk(weg.data["items"] ?: JsonNull)) return
            rij["id"]?.let { pasAan(it, weg.dag, met(rij["data"])); return }
        }
        // De rij bestaat niet meer: het item komt terug als een nieuwe registratie. Ze hoeft niet nog eens in Mijn maaltijden,
        // en een foto komt niet mee terug: die hoorde bij de rij van toen. Een naam hoort bij het geheel: stond er nog meer in
        // die maaltijd, dan komt het product er los van terug. Wat nog wachtte, had de server nooit: dat komt terug zoals het was.
        val alleen = weg.data["items"].lijst.size == 1
        val rest = if (weg.wachtte && alleen) weg.data else JsonObject((if (alleen) weg.data else weg.data - "name") - "asset_id" - "photoPath" + ("photoUrl" to JsonNull) + ("remember" to JsonPrimitive(false)))
        bewaar(JsonObject(rest + ("items" to JsonArray(listOf(weg.item)))), weg.dag, weg.aanvraag)
    }

    private companion object { const val TABEL = "nutrition_logs" }
}

// --- de balk

/** Wat er in de balk staat. Een nieuwe vervangt de vorige: er staat er hoogstens één. */
class VoedingTerug(private val scope: CoroutineScope) {
    class Bericht(val tekst: String, val terug: (suspend () -> Unit)?) { val sinds = SystemClock.uptimeMillis() }

    var bericht by mutableStateOf<Bericht?>(null); private set
    var bezig by mutableStateOf(false); private set

    /** `terug`: wat "Zet terug" doet. Zonder is het een korte bevestiging. */
    fun toon(tekst: String, terug: (suspend () -> Unit)? = null) { bericht = Bericht(tekst, terug) }
    fun weg() { bericht = null }
    fun weg(van: Bericht) { if (bericht === van && !bezig) bericht = null }

    fun zetTerug() {
        val deze = bericht ?: return
        val actie = deze.terug ?: return
        if (bezig) return
        bezig = true
        scope.launch {
            try {
                actie()
                if (bericht === deze) bericht = Bericht(t("Teruggezet"), null)
            } catch (f: AppFout) {
                // De knop blijft staan: opnieuw proberen maakt niets dubbel.
                if (bericht === deze) bericht = Bericht(if (Wachtrij.geenVerbinding(f)) t("Geen verbinding. Probeer het zo opnieuw.") else t("Terugzetten lukt niet. Probeer het opnieuw."), actie)
            } finally { bezig = false }
        }
    }

    companion object {
        const val MET_KNOP = 6000L
        const val KORT = 2600L
    }
}

/**
 * De balk zelf: licht, onderaan, met "Zet terug" rechts. Met de knop blijft hij zes seconden staan (langer voor wie dat in
 * de toegankelijkheid van zijn toestel zo koos), zonder is het een korte bevestiging. Loopt het terugzetten nog, dan
 * blijft hij staan tot het antwoord er is.
 */
@Composable
fun VoedingTerugBalk(terug: VoedingTerug, modifier: Modifier = Modifier) {
    val nu = terug.bericht; val toegankelijk = LocalAccessibilityManager.current
    LaunchedEffect(nu, terug.bezig) {
        if (nu == null || terug.bezig) return@LaunchedEffect
        val basis = if (nu.terug != null) VoedingTerug.MET_KNOP else maxOf(VoedingTerug.KORT, nu.tekst.length * 1000L / 16)
        val lang = toegankelijk?.calculateRecommendedTimeoutMillis(basis, containsIcons = false, containsText = true, containsControls = nu.terug != null) ?: basis
        // De tijd loopt door als de balk van het blad naar de pagina eronder verhuist.
        delay(lang - (SystemClock.uptimeMillis() - nu.sinds))
        terug.weg(nu)
    }
    // Tijdens het verdwijnen staat de laatste tekst er nog.
    val laatste = remember { mutableStateOf(nu) }; if (nu != null) laatste.value = nu
    val stil = voedingStil()
    AnimatedVisibility(
        nu != null, modifier.fillMaxWidth(), enter = if (stil) EnterTransition.None else slideInVertically(tween(200)) { it / 2 } + fadeIn(tween(200)),
        exit = if (stil) ExitTransition.None else slideOutVertically(tween(160)) { it / 2 } + fadeOut(tween(160)),
    ) {
        val b = laatste.value ?: return@AnimatedVisibility
        Row(
            Modifier.padding(horizontal = 16.dp, vertical = 10.dp).fillMaxWidth().shadow(12.dp, RoundedCornerShape(14.dp)).clip(RoundedCornerShape(14.dp)).background(Color(0xFFECECEC)).heightIn(min = 54.dp).padding(start = 16.dp, end = 6.dp),
            Arrangement.spacedBy(6.dp), Alignment.CenterVertically,
        ) {
            Tekst(b.tekst, 16.sp, Modifier.weight(1f).padding(vertical = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }, Color(0xFF161616), regel = 21.sp)
            if (b.terug != null) Box(
                Modifier.alpha(if (terug.bezig) 0.5f else 1f).clip(RoundedCornerShape(10.dp)).clickable(!terug.bezig, role = Role.Button, onClick = terug::zetTerug).heightIn(min = 48.dp).widthIn(min = 48.dp).padding(horizontal = 10.dp),
                Alignment.Center,
            ) { Tekst(t("Zet terug"), 16.sp, kleur = Color(0xFF5A4700), gewicht = FontWeight.Bold, regels = 1) }
        }
    }
}
