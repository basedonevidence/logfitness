// Jouw MDK'tje: het gesprek, zoals vraag.js in de web-app en ChatModel.swift op de iPhone.
//   - De server stelt het antwoord op; de app stuurt alleen het gesprek mee (hoogstens twaalf berichten).
//   - De klant zet het MDK'tje zelf aan: een vraag in gewone taal in de chat (ChatToestemming.kt). Een foto heeft haar
//     eigen toestemming. Zonder ja gaat er niets naar de AI-dienst; de server dwingt dat ook zelf af.
//   - Elke keer dat de chat opent, begint een nieuw gesprek met één bericht van het MDK'tje (ChatOpening.kt). Elk gesprek
//     met een vraag wordt bij de klant bewaard (mdktje_gesprekken) en staat onder Gesprekken.
//   - Een voorstel wijzigt pas iets als de klant op Toepassen tikt, langs dezelfde weg als wanneer hij het zelf aanpast.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.io.InputStream
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Welke kaart: in welk bericht, en de hoeveelste. */
data class Kaartplek(val bericht: String, val nummer: Int)

class ChatModel(private val kern: Kern) : ViewModel() {
    enum class Stand { LADEN, FOUT, TOESTEMMING, KLAAR }
    private val sessie = kern.sessie
    private val wie = sessie.tokens?.userId.orEmpty()
    private val rest = Rest(sessie)

    var stand by mutableStateOf(Stand.LADEN); private set
    var berichten by mutableStateOf<List<Bericht>>(emptyList()); private set
    var vraag by mutableStateOf("")
    var bezig by mutableStateOf(false); private set
    /** Enkel bij het oude welkom: het MDK'tje denkt even na, zonder dat er een vraag onderweg is. */
    var welkomBezig by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null); private set
    var over by mutableStateOf<Int?>(null); private set
    var beschikbaar by mutableStateOf(true); private set
    /** De eerdere gesprekken, of niets als die niet te lezen zijn: dan werkt de chat zonder. */
    var gesprekken by mutableStateOf<List<Gesprek>?>(null); private set
    /**
     * Het gesprek dat openstaat, met zijn id zodra het bewaard is. Elk gesprek heeft zijn eigen plek: wie een nieuw gesprek
     * begint terwijl het vorige nog bewaard wordt, houdt ze allebei.
     */
    private class Plek(id: String? = null) { var id by mutableStateOf(id) }
    private var plek by mutableStateOf(Plek())
    val gesprekId get() = plek.id
    var paneelOpen by mutableStateOf(false)
    var kaartBezig by mutableStateOf<Kaartplek?>(null); private set
    var kaartFout by mutableStateOf<Map<Kaartplek, String>>(emptyMap()); private set
    /** Telt op bij iets dat gelukt is: het figuurtje springt even. */
    var gebaar by mutableIntStateOf(0); private set
    /** Voeding klaargezet in een antwoord: het blad met de porties opent meteen. */
    var opent by mutableStateOf<Kaartplek?>(null)
    /** Kan de server foto's bekijken? Anders is er geen knop voor. */
    var fotoKan by mutableStateOf(false); private set
    /** Mag de AI foto's bekijken? Leeg: niet kunnen lezen, dan beslist de server. */
    private var fotoMag: Boolean? = null
    /** De klant wil voor het eerst een foto meesturen: het kader met de vraag staat open. */
    var fotoVraag by mutableStateOf(false); private set
    /** De foto die klaarstaat om mee te sturen. */
    var bijlage by mutableStateOf<ChatBijlage?>(null)
    /** Het bericht waarmee het MDK'tje dit gesprek begon; het gaat één keer mee, met de eerste vraag. */
    private var opening: String? = null
    private var magVoorstel = false
    private val bewaren = Mutex()

    val gevraagd get() = berichten.any { it.vanMij }

    init { start() }

    fun start() {
        stand = Stand.LADEN; fout = null
        viewModelScope.launch {
            try {
                // Alles tegelijk, zodat het bericht van het MDK'tje er meteen staat.
                val zinnen = coroutineScope {
                    val zinnen = async { ChatOpening.haal(sessie) }
                    val keuzes = async { try { Toestemming.lees(sessie) } catch (_: AppFout) { null } }
                    val lijst = async { laadGesprekken() }
                    val s = Api(sessie).get("vraag/status")
                    over = s["rest"].getal?.toInt(); beschikbaar = s["beschikbaar"].waar == true; magVoorstel = s["voorstellen"].waar == true
                    fotoKan = beschikbaar && s["foto"].waar == true; fotoMag = keuzes.await()?.let { it[Toestemming.MAALTIJD] ?: false }
                    lijst.await()
                    if (beschikbaar && s["toestemming"].waar == false) stand = Stand.TOESTEMMING
                    zinnen.await()
                }
                if (stand == Stand.TOESTEMMING) return@launch
                stand = Stand.KLAAR
                if (!beschikbaar) fout = t("Jouw MDK’tje staat nog niet aan. Stel je vraag voorlopig aan je coach.") else begin(zinnen)
            } catch (f: AppFout) { if (f.status != 401) { fout = f.tekst; stand = Stand.FOUT } }
        }
    }

    /** Een leeg gesprek begint met één bericht van het MDK'tje. Gaf de server er geen, dan zoals voorheen. */
    private suspend fun begin(zinnen: List<ChatOpening>) {
        if (berichten.isNotEmpty()) return
        val zin = ChatOpening.kies(zinnen, ChatOpening.getoond(kern.geheugen, wie)) ?: return begroet()
        berichten = listOf(Bericht("assistant", zin.tekst)); opening = zin.tekst
        ChatOpening.onthoud(kern.geheugen, wie, zin.soort)
        kern.geheugen.schrijf(welkomMerk, "ja")
    }

    /** Zonder opening: één keer per klant op dit toestel stelt het MDK'tje zich voor. Wie al gesprekken heeft, kent het al. */
    private suspend fun begroet() {
        if (kern.geheugen.lees(welkomMerk) != null) return
        if (gesprekken.isNullOrEmpty()) {
            bezig = true; welkomBezig = true; delay(900); bezig = false; welkomBezig = false
            if (berichten.isNotEmpty()) return
            berichten = listOf(Bericht("assistant", ChatRegels.welkom(sessie.voornaam.value, magVoorstel)))
        }
        kern.geheugen.schrijf(welkomMerk, "ja")
    }
    private val welkomMerk = "mdktje-welkom-$wie"

    /** De klant zet het MDK'tje aan. Bewaard wordt de volledige uitleg, niet de korte vraag. */
    fun zetAan() {
        if (bezig) return
        bezig = true; fout = null
        viewModelScope.launch {
            try { Toestemming.bewaar(sessie, Toestemming.VRAAG, true, Toestemming.VOLLEDIG); bezig = false; start() } catch (f: AppFout) { fout = f.tekst; bezig = false }
        }
    }

    fun typ(tekst: String) { vraag = tekst.take(ChatRegels.VRAAG_TEKENS); if (beschikbaar) fout = null }

    fun stuur() {
        val foto = bijlage
        // Met een foto erbij hoeft er geen vraag te staan: dan is de foto de vraag.
        val tekst = ChatRegels.schoon(vraag).ifEmpty { if (foto != null) ChatRegels.FOTO_TEKST else "" }
        if (bezig || !beschikbaar || over == 0) return
        if (tekst.isEmpty()) { fout = t("Typ eerst je vraag."); return }
        // Het bericht van het MDK'tje gaat enkel met de eerste vraag mee, zodat een antwoord als "ja" begrepen wordt.
        val eerste = opening?.takeIf { !gevraagd }
        val mijn = Bericht("user", tekst, foto?.let { JsonPrimitive(true) }, bijlage = foto)
        berichten = berichten + mijn
        val getypt = vraag
        vraag = ""; bijlage = null; bezig = true; fout = null; paneelOpen = false
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("messages", ChatRegels.knip(berichten))
                    if (foto != null) put("foto", withContext(Dispatchers.Default) { foto.dataUrl })
                    if (eerste != null) put("opening", eerste.take(ChatOpening.MAX_TEKENS))
                }
                val uit = Api(sessie).post("vraag/chat", body, 60)
                uit["rest"].getal?.let { over = it.toInt() }
                // Wat de server op de foto zag, blijft bij de vraag staan: zo weet de assistent het ook in het vervolg.
                if (foto != null) ChatRegels.fotoInfo(uit["foto"])?.let { info -> wijzig(mijn.id) { it.copy(foto = info) } }
                val antwoord = Bericht(
                    "assistant", uit["antwoord"].tekst.orEmpty() + if (uit["afgekapt"].waar == true) "\n\n${ChatRegels.ingekort}" else "",
                    voorstellen = ChatRegels.voorstellen(uit["voorstellen"]), acties = ChatRegels.acties(uit["acties"]),
                )
                berichten = berichten + antwoord
                gebaar++
                antwoord.acties.indexOfFirst { it["soort"].tekst == "voeding" }.takeIf { it >= 0 }?.let { opent = Kaartplek(antwoord.id, it) }
                bewaar()
            } catch (f: AppFout) {
                // Niets kwijt: de vraag gaat terug in het invoerveld en de foto staat weer klaar.
                berichten = berichten.filter { it.id != mijn.id }
                if (vraag.isEmpty()) vraag = getypt
                if (bijlage == null) bijlage = foto
                when {
                    f.code == "VRAAG_TOESTEMMING" -> stand = Stand.TOESTEMMING
                    // De server houdt een foto tegen zonder toestemming: dan komt de vraag, geen foutmelding.
                    f.status == 403 && f.code == "VRAAG_FOTO_UIT" -> { fotoMag = false; fotoVraag = true }
                    else -> fout = f.tekst
                }
            } finally { bezig = false }
        }
    }

    /** Een nieuw gesprek begint weer met een bericht van het MDK'tje, met de stand van nu. */
    fun nieuw() {
        leeg(); paneelOpen = false
        viewModelScope.launch {
            val zinnen = ChatOpening.haal(sessie)
            // Intussen al iets gevraagd of een ander gesprek geopend: dan komt er niets meer bij.
            if (berichten.isEmpty() && gesprekId == null && !bezig) begin(zinnen)
        }
    }
    private fun leeg() { berichten = emptyList(); plek = Plek(); opening = null; fout = null; kaartFout = emptyMap() }

    /** De lijst met gesprekken openen of sluiten. */
    fun wisselPaneel() { paneelOpen = !paneelOpen; fout = null }

    // Een foto

    /** Mag de foto weg naar de AI-dienst? Zo niet, dan komt eerst de vraag; `verder` opent de keuze. */
    fun fotoErbij(verder: () -> Unit) { if (bezig) return; fout = null; if (fotoMag == false) fotoVraag = true else verder() }
    fun fotoNietNu() { fotoVraag = false; fout = null }

    /** De klant laat de AI zijn foto's bekijken. Stond er nog geen foto klaar, dan volgt meteen de keuze. */
    fun zetFotoAan(verder: () -> Unit) {
        if (bezig) return
        bezig = true; fout = null
        viewModelScope.launch {
            try {
                Toestemming.bewaar(sessie, Toestemming.MAALTIJD, true, Toestemming.VOLLEDIG)
                fotoMag = true; fotoVraag = false
                if (bijlage == null) verder()
            } catch (f: AppFout) { fout = f.tekst } finally { bezig = false }
        }
    }

    /** Een foto uit de fotokiezer of van de camera: rechtzetten, verkleinen en klaarzetten bij de vraag. */
    fun kies(open: () -> InputStream?, klaar: () -> Unit = {}) {
        fout = null
        viewModelScope.launch {
            try { bijlage = withContext(Dispatchers.Default) { try { ChatBeeld.maak(open) } finally { klaar() } } } catch (f: AppFout) { fout = f.tekst }
        }
    }
    fun meldFout(tekst: String) { fout = tekst }

    /** De foto die de klant stuurde vlak voor dit antwoord. Ze staat er enkel zolang de chat open is. */
    fun fotoBij(p: Kaartplek): ChatBijlage? = berichten.getOrNull(berichten.indexOfFirst { it.id == p.bericht } - 1)?.takeIf { it.vanMij }?.bijlage

    // Bewaarde gesprekken

    private suspend fun laadGesprekken() {
        gesprekken = try {
            rest.lees("mdktje_gesprekken", mapOf("select" to "id,titel,updated_at", "order" to "updated_at.desc", "limit" to "50"))
                .mapNotNull { r -> r["id"].id?.let { Gesprek(it, r["titel"].tekst.orEmpty(), r["updated_at"].tekst.orEmpty()) } }
        } catch (_: AppFout) { null }
    }

    /** Na elkaar, zodat er nooit twee keer een nieuw gesprek in de databank komt. Lukt het niet, dan gaat het gesprek gewoon door. */
    private fun bewaar() {
        val titel = ChatRegels.titel(berichten).ifEmpty { return }; val dit = plek
        val rij = buildJsonObject { put("titel", titel); put("berichten", JsonArray(berichten.takeLast(40).map(Bericht::alsJson))) }
        kern.scope.launch { bewaren.withLock {
            if (gesprekken == null) return@withLock
            val van = dit.id
            // Bestaat het gesprek niet meer (op een ander toestel verwijderd), dan komt het er als nieuw gesprek bij.
            val aangepast = van != null && try { rest.pasAan("mdktje_gesprekken", mapOf("id" to "eq.$van"), rij); true } catch (f: AppFout) { if (f.status != 502) return@withLock; false }
            val id = if (aangepast) van else try { rest.voegToe("mdktje_gesprekken", rij)["id"].id } catch (_: AppFout) { null } ?: return@withLock
            dit.id = id
            gesprekken = listOf(Gesprek(id, titel, Instant.now().toString())) + gesprekken.orEmpty().filter { it.id != id }
        } }
    }

    fun open(id: String) {
        if (id == gesprekId) { paneelOpen = false; return }
        viewModelScope.launch {
            try {
                val inhoud = rest.lees("mdktje_gesprekken", mapOf("select" to "id,titel,berichten,updated_at", "id" to "eq.$id", "limit" to "1")).firstOrNull()["berichten"].lijst.mapNotNull(Bericht::lees).takeLast(40)
                if (inhoud.isEmpty()) { gesprekken = gesprekken?.filter { it.id != id }; fout = t("Dit gesprek bestaat niet meer."); return@launch }
                leeg(); berichten = inhoud; plek = Plek(id); paneelOpen = false
            } catch (_: AppFout) { fout = t("Dit gesprek laadt niet. Probeer het zo opnieuw.") }
        }
    }

    fun verwijder(id: String) {
        viewModelScope.launch {
            try {
                rest.verwijder("mdktje_gesprekken", mapOf("id" to "eq.$id"))
                gesprekken = gesprekken?.filter { it.id != id }
                if (id == gesprekId) { nieuw(); paneelOpen = true }
                fout = null
            } catch (_: AppFout) { fout = t("Verwijderen is niet gelukt. Probeer het zo opnieuw.") }
        }
    }

    // Kaarten

    private fun wijzig(bericht: String, werk: (Bericht) -> Bericht) { berichten = berichten.map { if (it.id == bericht) werk(it) else it } }
    private fun zetVoorstel(p: Kaartplek, v: JsonObject) = wijzig(p.bericht) { b -> b.copy(voorstellen = b.voorstellen.mapIndexed { i, oud -> if (i == p.nummer) v else oud }) }
    fun actie(p: Kaartplek) = berichten.firstOrNull { it.id == p.bericht }?.acties?.getOrNull(p.nummer)

    /** Een actie bijwerken zonder het gesprek te bewaren: voor elk cijfer dat de klant op een kaart typt. */
    fun zetActie(p: Kaartplek, vararg nieuw: Pair<String, JsonElement>) = wijzig(p.bericht) { b -> b.copy(acties = b.acties.mapIndexed { i, a -> if (i == p.nummer) a.met(*nieuw) else a }) }
    /** Een actie bijwerken (stand, gekozen training, ...) en het gesprek bewaren. */
    fun werkBij(p: Kaartplek, vararg nieuw: Pair<String, JsonElement>) { zetActie(p, *nieuw); bewaar() }

    fun weiger(p: Kaartplek) {
        val v = berichten.firstOrNull { it.id == p.bericht }?.voorstellen?.getOrNull(p.nummer) ?: return
        zetVoorstel(p, JsonObject(v - "programma").met("stand" to js("geweigerd"))); bewaar()
    }

    /** Eerst nakijken of de doelen of het schema nog zijn zoals toen het voorstel gemaakt werd. */
    fun pasToe(p: Kaartplek) {
        var v = berichten.firstOrNull { it.id == p.bericht }?.voorstellen?.getOrNull(p.nummer) ?: return
        if (kaartBezig != null) return
        kaartBezig = p; kaartFout = kaartFout - p
        viewModelScope.launch {
            try {
                val vandaag = Opmaak.vandaag()
                val geldig: Boolean
                if (v["soort"].tekst == "doelen") {
                    val nu = rest.lees("targets", mapOf("select" to "id,valid_from,data", "user_id" to "eq.$wie", "valid_from" to "lte.$vandaag", "order" to "valid_from.desc,id.desc", "limit" to "1")).firstOrNull()["data"]
                    geldig = ChatRegels.doelenOngewijzigd(v, nu)
                    if (geldig) rest.voegToe("targets", buildJsonObject { put("user_id", wie); put("valid_from", vandaag); put("data", ChatRegels.nieuweDoelen(v, nu)) })
                } else {
                    val laatste = rest.lees("programs", mapOf("select" to "id,data", "user_id" to "eq.$wie", "order" to "id.desc", "limit" to "1000")).firstOrNull { it["data"]["program_id"].id == v["programma_id"].tekst }
                    geldig = laatste != null && laatste["id"].id == v["basis_id"].id
                    if (geldig) {
                        // Dezelfde code bij een nieuwe poging, zodat een verloren antwoord geen tweede versie oplevert.
                        if (v["request_id"].tekst == null) { v = v.met("request_id" to js(UUID.randomUUID().toString())); zetVoorstel(p, v) }
                        val programma = (v["programma"] as JsonObject).met("request_id" to v.getValue("request_id"), "source" to js("kompas"))
                        try { rest.voegToe("programs", buildJsonObject { put("user_id", wie); put("data", programma) }) } catch (f: AppFout) { if (f.status != 409) throw f }
                    }
                }
                zetVoorstel(p, JsonObject(v - "programma").met("stand" to js(if (geldig) "toegepast" else "verouderd")))
                if (geldig) { gebaar++; kern.ververs.tryEmit(Unit) }
                bewaar()
            } catch (f: AppFout) {
                kaartFout = kaartFout + (p to if (f.status == null) f.tekst else t("Toepassen is niet gelukt. Probeer opnieuw."))
            } finally { kaartBezig = null }
        }
    }

    fun voedingGelogd(p: Kaartplek, data: JsonObject) {
        fun som(veld: String) = JsonPrimitive(Math.round(data["items"].lijst.sumOf { it[veld].getal ?: 0.0 }))
        werkBij(p, "stand" to js("gelogd"), "resultaat" to JsonObject(mapOf("naam" to js(data["name"].tekst.orEmpty().take(200)), "maaltijd" to js(data["maaltijd"].tekst.orEmpty()), "kcal" to som("kcal"), "eiwit" to som("eiwit"))))
        gebaar++; kern.ververs.tryEmit(Unit)
    }

    /** Iets anders is bewaard (een schermafbeelding): het figuurtje springt, en de andere schermen lezen opnieuw. */
    fun gelukt() { gebaar++; kern.ververs.tryEmit(Unit) }

    fun trainingKlaar(p: Kaartplek, rij: JsonElement, naam: String) {
        val sets = rij["data"]["sets"].lijst
        werkBij(p, "stand" to js("klaar"), "resultaat" to JsonObject(mapOf("naam" to js(rij["data"]["workout_name"].tekst ?: naam), "sets" to JsonPrimitive(sets.size), "volume" to getalJson(Progressie.volume(rij)))))
        gebaar++
    }

    /** "log eten" of "sport": hetzelfde als wanneer de klant het vraagt, zonder dat er een vraag naar de assistent gaat. */
    fun snel(training: Boolean) {
        if (bezig) return
        val actie = buildJsonObject { if (training) { put("soort", "training"); put("stand", "kies") } else { put("soort", "voeding"); put("tekst", ""); put("stand", "open") } }
        val antwoord = Bericht("assistant", if (training) ChatRegels.zinTraining else ChatRegels.zinVoeding, acties = listOf(actie))
        berichten = berichten + Bericht("user", if (training) t("Ik ga nu trainen") else t("Ik wil eten loggen")) + antwoord
        fout = null
        if (!training) opent = Kaartplek(antwoord.id, 0)
        bewaar()
    }
}
