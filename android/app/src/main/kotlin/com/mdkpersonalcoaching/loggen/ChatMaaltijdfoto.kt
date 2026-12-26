// Een foto van je eten in Jouw MDK'tje (FotoModel.swift op de iPhone, photo-flow.js in de web-app): de foto gaat naar de
// eigen opslag van de klant (reserveren, versturen, laten nakijken), de AI herkent de producten, de klant kijkt de porties
// na, en pas dan komt de maaltijd in zijn dag met de foto erbij.
//   - Zonder toestemming voor foto's wordt er niets geüpload en niets verstuurd.
//   - Elke stap kan opnieuw zonder dat er iets dubbel komt: dezelfde aanvraagcode, en eerst kijken wat er al staat.
//   - Gooit de klant de foto weg voor ze bewaard is, dan gaat ze ook uit de opslag.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.util.UUID
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** Eén foto tegelijk: ze blijft klaarstaan tot de maaltijd bewaard is of de klant ze weggooit. */
class ChatMaaltijdfoto(private val kern: Kern) : ViewModel() {
    enum class Stap { RUST, UPLOADEN, HERKENNEN, BEWAREN, WISSEN }
    /** `basis`: de portie waar een ander gewicht van vertrekt. Zo verliest cijfer per cijfer typen niets door afronden. */
    class Product(val id: String, val item: JsonObject, val basis: JsonObject = item)
    private class Opslag(val id: String, val pad: String)

    private val sessie = kern.sessie
    private val wie = sessie.tokens?.userId.orEmpty()
    /** De kaart in het gesprek waar deze foto bij hoort. */
    private var plek: Kaartplek? = null
    var foto by mutableStateOf<ChatBijlage?>(null); private set
    var stap by mutableStateOf(Stap.RUST); private set
    var fout by mutableStateOf<String?>(null); private set
    var producten by mutableStateOf<List<Product>?>(null); private set
    var maaltijd by mutableStateOf(Maaltijd.nu())
    var onthoud by mutableStateOf(true)
    /** De maaltijd zoals ze bewaard wordt. Staat ze vast, dan gaat bij een nieuwe poging precies hetzelfde weg. */
    private var data by mutableStateOf<JsonObject?>(null)
    private var naam = ""
    private var zekerheid = "medium"
    private var aanvraag = UUID.randomUUID().toString()
    private var aiAanvraag: String? = null
    private var opslag: Opslag? = null
    private var rijId: JsonElement? = null

    val bezig get() = stap != Stap.RUST
    val vast get() = data != null
    val kcal get() = producten.orEmpty().sumOf { it.item["kcal"].getal ?: 0.0 }

    /** Het blad opent bij deze kaart. Geeft false als de foto er niet meer is. `voorkeur`: de maaltijd die de klant noemde. */
    fun begin(p: Kaartplek, beeld: ChatBijlage?, voorkeur: String?): Boolean {
        if (plek == p && foto != null) { if (producten == null && !bezig) verwerk(); return true }
        if (beeld == null || bezig) return false
        ruimOp(); leeg()
        plek = p; foto = beeld; maaltijd = Maaltijd.entries.firstOrNull { it.sleutel == voorkeur } ?: Maaltijd.nu()
        verwerk()
        return true
    }

    private fun leeg() {
        plek = null; foto = null; fout = null; producten = null; data = null; naam = ""; zekerheid = "medium"
        aanvraag = UUID.randomUUID().toString(); aiAanvraag = null; opslag = null; rijId = null
    }

    /** Een foto die nergens bij hoort, hoeft niet in de opslag te blijven. Lukt dat nu niet, dan ruimt de server ze later op. */
    private fun ruimOp() { val o = opslag?.takeIf { data == null } ?: return; kern.scope.launch { try { media("delete", "asset_id" to js(o.id)) } catch (_: AppFout) { } } }
    /** "Niet nu" op de kaart. */
    fun laatLos(p: Kaartplek) { if (plek == p && !bezig) { ruimOp(); leeg() } }

    fun verwerk() {
        val jpeg = foto?.jpeg ?: return
        if (bezig) return
        stap = Stap.UPLOADEN; fout = null
        viewModelScope.launch {
            try {
                // Staat de AI-herkenning uit, dan gaat de foto nergens heen. Is de keuze niet te lezen, dan beslist de server.
                if (try { Toestemming.lees(sessie)[Toestemming.MAALTIJD] } catch (_: AppFout) { null } == false) throw AppFout(Toestemming.MAALTIJD_UIT, 403)
                val o = opslag ?: upload(jpeg).also { opslag = it }
                stap = Stap.HERKENNEN
                // Dezelfde code bij een nieuwe poging: de server geeft dan het eerdere antwoord.
                val code = aiAanvraag ?: UUID.randomUUID().toString().also { aiAanvraag = it }
                val uit = Api(sessie).post("ai/meal", buildJsonObject { put("request_id", code); put("asset_id", o.id); put("consent", true) }, 60)
                val lijst = uit["items"].lijst.filterIsInstance<JsonObject>()
                if (lijst.isEmpty() || lijst.any { i -> i["name"].tekst.isNullOrBlank() || (listOf("grams") + ChatRegels.waarden.keys).any { i[it].getal == null } }) throw AppFout(t("Er is geen eten herkend op de foto. Probeer opnieuw, of beschrijf wat je at."), 422)
                naam = uit["name"].tekst.orEmpty(); zekerheid = uit["confidence"].tekst ?: "medium"
                producten = lijst.map { Product(UUID.randomUUID().toString(), it) }
            } catch (f: AppFout) {
                if (f.code == "AI_RESTART" || f.status != null && f.status != 409) aiAanvraag = null
                fout = f.tekst
            } finally { stap = Stap.RUST }
        }
    }

    // De lijst aanpassen

    private fun wijzig(id: String, werk: (Product) -> Product) { fout = null; producten = producten?.map { if (it.id == id) werk(it) else it } }
    fun zet(id: String, veld: String, waarde: Double?) {
        if (waarde == null || waarde < (if (veld == "grams") 1.0 else 0.0) || waarde > 50_000) return
        wijzig(id) { p -> if (veld == "grams") Product(id, ChatRegels.wijzigItem(p.basis, veld, waarde), p.basis) else Product(id, ChatRegels.wijzigItem(p.item, veld, waarde)) }
    }
    fun zetNaam(id: String, naam: String) { val n = "name" to JsonPrimitive(naam.take(200)); wijzig(id) { p -> Product(id, p.item.met(n), p.basis.met(n)) } }
    fun haalWeg(id: String) { if (producten?.size == 1) fout = t("Hou minstens één product over, of gooi de foto weg.") else { producten = producten?.filter { it.id != id }; fout = null } }

    /** `gelogd` zodra de maaltijd zelf bewaard is, `klaar` als ook de foto erbij staat en het blad dicht mag. */
    fun bewaar(gelogd: (JsonObject) -> Unit, klaar: () -> Unit) {
        val o = opslag ?: return
        if (bezig) return
        val rij = data ?: try { bouw(o) } catch (f: AppFout) { fout = f.tekst; return }
        data = rij; stap = Stap.BEWAREN; fout = null
        viewModelScope.launch {
            try {
                if (rijId == null) {
                    // Eerst kijken: na een verloren antwoord kan de maaltijd er al staan.
                    val staat = zoek(o, rij)
                    if (staat != null) rijId = staat else {
                        val uit = kern.wachtrij.bewaar("nutrition_logs", buildJsonObject { put("user_id", wie); put("log_date", rij["datum"].tekst); put("request_id", aanvraag); put("data", rij) })
                        if (uit is Uitkomst.Wacht) {
                            // Geen verbinding: de maaltijd wacht op het toestel. De foto komt erbij zodra ze verstuurd is.
                            kern.scope.launch { kern.wachtrij.verstuurd.first(); try { zoek(o, rij)?.let { koppel(o, it) } } catch (_: AppFout) { } }
                            leeg(); gelogd(rij); klaar(); return@launch
                        }
                        rijId = (uit as Uitkomst.Bewaard).rij["id"] ?: throw AppFout(t("Opslaan werd niet bevestigd."))
                    }
                    gelogd(rij)
                }
                koppel(o, rijId!!)
                leeg(); klaar()
            } catch (f: AppFout) {
                fout = if (rijId != null) t("Je maaltijd staat in je dag, maar de foto is er nog niet bij. {fout}", "fout" to f.tekst)
                else t("Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", "fout" to f.tekst)
                // Weigert de server de maaltijd zelf, dan mag de klant de lijst weer aanpassen.
                if (rijId == null && f.status in listOf(400, 413, 422)) data = null
            } finally { stap = Stap.RUST }
        }
    }

    fun gooiWeg(klaar: () -> Unit) {
        if (bezig || vast) return
        stap = Stap.WISSEN; fout = null
        viewModelScope.launch {
            try { opslag?.let { media("delete", "asset_id" to js(it.id)) }; leeg(); klaar() }
            catch (f: AppFout) { fout = t("De foto is nog niet weg. {fout}", "fout" to f.tekst) } finally { stap = Stap.RUST }
        }
    }

    private fun bouw(o: Opslag): JsonObject {
        // De klant heeft elke portie op het scherm gehad: ze tellen als nagekeken, zoals op de iPhone en web.
        val rij = ChatRegels.maaltijdRij(Opmaak.vandaag(), maaltijd, naam, producten.orEmpty().map { it.item.met("edited" to JsonPrimitive(true)) }, onthoud, zekerheid)
        return JsonObject(rij - "photoUrl" - "bron").met("asset_id" to js(o.id), "photoPath" to js(o.pad))
    }
    private suspend fun zoek(o: Opslag, rij: JsonObject): JsonElement? =
        Rest(sessie).lees("nutrition_logs", mapOf("user_id" to "eq.$wie", "log_date" to "eq.${rij["datum"].tekst}", "select" to "id,data")).firstOrNull { it["data"]["asset_id"].tekst == o.id }["id"]
    private suspend fun koppel(o: Opslag, rij: JsonElement) { media("attach", "asset_id" to js(o.id), "nutrition_log_id" to rij) }

    // De server

    private suspend fun media(actie: String, vararg velden: Pair<String, JsonElement>): JsonElement = try { Api(sessie).post("media/$actie", JsonObject(mapOf(*velden)), 45) } catch (f: AppFout) {
        throw if (f.status == null) AppFout(t("Er kwam geen antwoord. Controleer je verbinding en probeer opnieuw.")) else if (f.code == null && f.status != 401) AppFout(t("Er ging iets mis met de foto. Probeer het opnieuw."), f.status) else f
    }

    /** Een plaats reserveren, de foto versturen, en de server laten nakijken of ze klopt. */
    private suspend fun upload(jpeg: ByteArray): Opslag {
        val plaats = media("reserve", "request_id" to js(aanvraag), "content_type" to js("image/jpeg"), "byte_size" to JsonPrimitive(jpeg.size))
        val id = plaats["id"].tekst; val pad = plaats["path"].tekst
        // De foto mag enkel naar de map van de klant zelf.
        if (id == null || pad == null || plaats["owner_id"].tekst != wie || !pad.startsWith("$wie/") || ".." in pad) throw AppFout(t("Er ging iets mis met de foto. Probeer het opnieuw."), 502)
        val o = Opslag(id, pad)
        if (plaats["state"].tekst in KLAAR) return o
        // Na een verloren antwoord kan het bestand er al staan; de controle hierna beslist.
        if (plaats["state"].tekst == "reserved") try { stuur(jpeg, pad) } catch (_: AppFout) { }
        val af = media("complete", "asset_id" to js(id), "request_id" to js(aanvraag))
        if (af["state"].tekst !in KLAAR) throw AppFout(t("Je foto wordt nog verwerkt. Probeer het zo opnieuw."))
        return o
    }

    private suspend fun stuur(jpeg: ByteArray, pad: String) {
        val config = sessie.http.config()
        val adres = config.supabaseUrl.toHttpUrl().newBuilder().addPathSegments("storage/v1/object/nutrition-photos/$pad").build()
        val vraag = Request.Builder().url(adres).header("apikey", config.sleutel).header("Authorization", "Bearer ${sessie.geldigToken()}").header("Cache-Control", "max-age=0").header("x-upsert", "false")
        sessie.http.doe(vraag.post(jpeg.toRequestBody("image/jpeg".toMediaType())).build(), 60)
    }

    private companion object { val KLAAR = setOf("ready", "attached") }
}

/** Het blad: de foto, wat er gebeurt, en de porties die de klant nakijkt. `weg`: hij gooide de foto weg. */
@Composable
fun ChatMaaltijdfotoBlad(model: ChatMaaltijdfoto, sluit: () -> Unit, gelogd: (JsonObject) -> Unit, weg: () -> Unit) {
    val producten = model.producten
    BladInhoud(
        sluit, if (producten != null) t("Klopt dit?") else if (model.bezig) t("Even geduld") else t("Foto van je eten"),
        producten?.let { meervoud(it.size, "{n} product herkend", "{n} producten herkend") },
    ) {
        Ruimte(14)
        model.foto?.let { Image(it.beeld, t("Je foto"), Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF1A1A1A)), contentScale = ContentScale.Fit); Ruimte(16) }
        FoutRegel(model.fout, Modifier.padding(bottom = 14.dp))
        val bezig = when (model.stap) {
            ChatMaaltijdfoto.Stap.UPLOADEN -> t("Je foto wordt verstuurd…"); ChatMaaltijdfoto.Stap.HERKENNEN -> t("Je foto wordt bekeken…"); ChatMaaltijdfoto.Stap.WISSEN -> t("Je foto wordt verwijderd…")
            else -> null
        }
        if (bezig != null) Row(Modifier.padding(bottom = 16.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Draaier(); Tekst(bezig, 16.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Kleur.dim, regel = 22.sp) }
        if (producten == null) { if (!model.bezig) GeleKnop(t("Opnieuw proberen"), tik = model::verwerk) }
        // Het bewaren is begonnen: enkel nog afmaken, met precies dezelfde maaltijd.
        else if (model.vast) GeleKnop(if (model.bezig) t("Bezig…") else t("Opnieuw proberen"), !model.bezig) { model.bewaar(gelogd, sluit) }
        else if (model.stap != ChatMaaltijdfoto.Stap.WISSEN) Nakijken(model, producten) { model.bewaar(gelogd, sluit) }
        if (!model.bezig && !model.vast) Weggooien { model.gooiWeg(weg) }
    }
}

@Composable
private fun ColumnScope.Nakijken(model: ChatMaaltijdfoto, producten: List<ChatMaaltijdfoto.Product>, bewaar: () -> Unit) {
    producten.forEach { p -> key(p.id) { ProductKaart(model, p) } }
    Tekst(t("Dit zijn schattingen. Kijk de porties na en pas aan waar nodig."), 15.sp, Modifier.padding(top = 4.dp, bottom = 18.dp), Kleur.dim, regel = 21.sp)
    Tekst(t("Maaltijd"), 15.sp, Modifier.padding(bottom = 8.dp), Kleur.dim)
    Pillen(Maaltijd.entries.map { it to t(it.label) }, model.maaltijd, t("Maaltijd")) { model.maaltijd = it }
    Ruimte(6)
    Vinkje(t("Bewaar in Mijn maaltijden"), model.onthoud) { model.onthoud = it }
    Ruimte(10)
    GeleKnop(t("Toevoegen aan dag, {kcal} kcal", "kcal" to Opmaak.getal(model.kcal, 0)), tik = bewaar)
}

/** Wat er nog niet bewaard is, mag weg. Dat vraagt een tweede tik. */
@Composable
private fun Weggooien(gooiWeg: () -> Unit) {
    var zeker by remember { mutableStateOf(false) }
    Ruimte(6)
    if (!zeker) return StilleKnop(t("Foto weggooien")) { zeker = true }
    Tekst(t("De foto en de herkende porties gaan weg. Er staat nog niets in je dag."), 15.sp, Modifier.padding(top = 8.dp, bottom = 12.dp), regel = 21.sp)
    Knop(t("Ja, foto weggooien"), rood = true, tik = gooiWeg)
    StilleKnop(t("Behouden")) { zeker = false }
}

@Composable
private fun ProductKaart(model: ChatMaaltijdfoto, p: ChatMaaltijdfoto.Product) = Column(Modifier.padding(bottom = 12.dp).fillMaxWidth().kaart().padding(16.dp, 12.dp)) {
    val naam = p.item["name"].tekst.orEmpty(); val gram = p.item["grams"].getal ?: 1.0
    var open by remember { mutableStateOf(false) }
    fun w(veld: String) = Opmaak.getal(p.item[veld].getal ?: 0.0)
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            Tekst(naam, 17.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
            Tekst(t("{n} kcal", "n" to Opmaak.getal(p.item["kcal"].getal ?: 0.0, 0)), 15.sp, kleur = Kleur.accent, gewicht = FontWeight.Medium)
        }
        val weg = t("Haal {naam} weg", "naam" to naam)
        Box(Modifier.size(48.dp).clip(RoundedCornerShape(10.dp)).clickable(role = Role.Button) { model.haalWeg(p.id) }.semantics { contentDescription = weg }, Alignment.Center) { Kruis(Kleur.dim, 12f) }
    }
    Tekst(samen(t("{eiwit} g eiwit, {vet} g vet, {kh} g koolhydraten", "eiwit" to w("eiwit"), "vet" to w("vet"), "kh" to w("kh"))), 15.sp, Modifier.padding(top = 4.dp), Kleur.dim, regel = 21.sp)
    Row(Modifier.padding(top = 8.dp).fillMaxWidth(), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Schuif(gram, 1.0, maxOf(500.0, Math.ceil(gram)), 1.0, t("Portie {naam}", "naam" to naam), Modifier.weight(1f)) { model.zet(p.id, "grams", it) }
        GetalVeld(gram, t("Gram {naam}", "naam" to naam), decimaal = true) { model.zet(p.id, "grams", it) }
        Tekst("g", 16.sp, kleur = Kleur.dim)
    }
    val stand = if (open) t("Open") else t("Dicht")
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { open = !open }.heightIn(min = 48.dp).semantics(mergeDescendants = true) { stateDescription = stand }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        Pijl(open); Tekst(t("Voedingswaarden aanpassen"), 15.sp, Modifier.weight(1f), Kleur.dim, regel = 20.sp)
    }
    if (!open) return@Column
    Tekst(t("Naam"), 15.sp, Modifier.padding(bottom = 6.dp), Kleur.dim); VoedingVeld(naam, t("Naam")) { model.zetNaam(p.id, it) }
    ChatRegels.waarden.forEach { (veld, label) ->
        Row(Modifier.padding(top = 10.dp).fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Tekst(t(label), 16.sp, Modifier.weight(1f), regel = 21.sp); GetalVeld(p.item[veld].getal, "${t(label)} $naam", 110.dp, true) { model.zet(p.id, veld, it) }
        }
    }
}
