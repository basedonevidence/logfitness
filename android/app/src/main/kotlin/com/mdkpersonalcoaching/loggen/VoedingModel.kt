// De stand van het tabblad Voeding. Zoals VoedingModel.swift: de dag komt van de server (log/voeding-dag), zonder
// verbinding van de kopie op het toestel; wat nog op verbinding wacht, komt erbij (gedempt, en meegeteld). Bewaren gaat
// via de wachtrij: zonder verbinding is een nieuwe registratie geen fout.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import java.util.UUID
import kotlin.math.abs
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Wat nog op verbinding wacht voor een dag, als rijen zoals de dag ze kent (voeding-offline-model.js): oudste eerst,
 * en weg zodra de server een rij met hetzelfde aanvraag-id heeft.
 */
fun wachtendeVoeding(items: List<WachtItem>, datum: String, bekend: List<JsonElement>): List<JsonElement> {
    val ids = bekend.mapNotNull { it["request_id"].tekst }.toSet()
    return items.filter { it.tabel == "nutrition_logs" && it.dag == datum && it.requestId !in ids }.map { item ->
        JsonObject(mapOf("request_id" to (item.rij["request_id"] ?: JsonNull), "log_date" to JsonPrimitive(item.dag), "data" to (item.rij["data"] ?: JsonObject(emptyMap())), "wacht" to JsonPrimitive(true)))
    }
}

/**
 * Waarin de klant zoekt: de vaste lijst (data/voedingsmiddelen.json), de eigen items van de coach (custom_foods) en de
 * recepten uit het kookboek. De twee laatste zijn een aanvulling: ze laden op de achtergrond, met een kopie op het
 * toestel, en houden het zoeken nooit tegen. Ook de maten ("1 stuk") komen hier binnen.
 */
class Voedingslijst(private val kern: Kern) {
    private val slot = Mutex()
    private val extraSlot = Mutex()
    private val matenSlot = Mutex()
    private var vast by mutableStateOf<List<Voedingsmiddel>?>(null)
    private var eigen by mutableStateOf<List<Voedingsmiddel>?>(null)
    private var recepten by mutableStateOf<List<Voedingsmiddel>?>(null)
    /** Voor wie de aanvullingen geladen zijn: de eigen items horen bij de coach van deze klant. */
    private var extraVoor: String? = null
    private var gelezenMaten: VoedingMaten? = null

    var maten by mutableStateOf(VoedingMaten()); private set
    /** Leeg zolang de vaste lijst er niet is. */
    val alles by derivedStateOf { vast?.let { it + eigen.orEmpty() + recepten.orEmpty() } }

    /** `null`: de lijst kon niet laden (geen verbinding en nog nooit geladen). */
    suspend fun haal(): List<Voedingsmiddel>? {
        slot.withLock {
            if (vast == null) withContext(Dispatchers.Default) {
                kern.statisch.haal("data/voedingsmiddelen.json")?.let { leesJson(it.readText()) }["items"].lijst.mapIndexedNotNull { i, j -> Voedingsmiddel.lees(j, "mdk-$i") }.ifEmpty { null }
            }?.let { vast = it; zetMaten() }
        }
        return alles
    }

    /** De maten: een klein bestand, dat samen met de dag laadt. Zo staat er niet eerst "120 g" en dan pas "1 stuk". */
    suspend fun laadMaten() = matenSlot.withLock {
        if (gelezenMaten == null) withContext(Dispatchers.Default) { kern.statisch.haal("data/voeding-maten.json")?.let { VoedingMaten.lees(leesJson(it.readText())) } }?.let { gelezenMaten = it; zetMaten() }
    }

    /** De aanvullingen. Wat niet lukt, probeert de volgende keer opnieuw. */
    suspend fun laadExtra() = extraSlot.withLock {
        laadMaten()
        val wie = kern.sessie.tokens?.userId ?: return@withLock
        if (extraVoor != wie) { extraVoor = wie; eigen = null; recepten = null }
        if (eigen == null) eigen = try {
            kern.kopie.met(wie, "voeding-eigen") { JsonArray(Rest(kern.sessie).lees("custom_foods", mapOf("select" to "id,data,updated_at", "order" to "id.asc", "limit" to "1000"))) }
                .waarde.lijst.mapIndexedNotNull { i, rij -> Voedingsmiddel.lees(JsonObject((rij["data"] as? JsonObject ?: return@mapIndexedNotNull null) - "source"), "eigen-${rij["id"].id ?: i}") }
        } catch (_: AppFout) { null }
        if (recepten == null) recepten = try {
            kern.kopie.met(wie, "voeding-recepten") { Api(kern.sessie).get("kookboek/recepten") }.waarde["recepten"].lijst.mapNotNull(VoedingRecept::lees).distinctBy { it.id }.map(Voedingsmiddel::van)
        } catch (_: AppFout) { null }
    }

    /** Een drank staat in milliliter: dat weet alleen de vaste lijst. */
    private fun zetMaten() { maten = (gelezenMaten ?: VoedingMaten()).metMl(vast.orEmpty().filter { it.eenheid == "ml" }.mapTo(HashSet()) { it.naam }) }
}

class Melding(val tekst: String, val soort: Soort) { enum class Soort { INFO, OK, FOUT } }

class VoedingModel(private val kern: Kern) : ViewModel() {
    private val wie get() = kern.sessie.tokens?.userId.orEmpty()

    var datum by mutableStateOf(Opmaak.vandaag()); private set
    var dag by mutableStateOf<VoedingDag?>(null); private set
    var laden by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null); private set
    var melding by mutableStateOf<Melding?>(null); private set
    /** Zonder verbinding: van wanneer de dag op het scherm is. Leeg = vers van de server. */
    var standVan by mutableStateOf<Long?>(null); private set
    /** De maaltijd die er net iets bij kreeg: ze licht even op. */
    var netToegevoegd by mutableStateOf<Maaltijd?>(null)
    /** "Toegevoegd" en "Banaan verwijderd", met "Zet terug": hoort bij het blad en bij de pagina eronder. */
    val terug = VoedingTerug(viewModelScope)
    /** "Liever in gram". */
    val portie = PortieKeuze(kern)
    val maten get() = kern.voedingslijst.maten
    val lijst get() = kern.voedingslijst.alles
    private val rijen = VoedingRijen(kern)
    private val kompas = KompasLid(kern)
    /** Een Kompas-lid heeft bij Progressie zijn cijfers per dag. */
    var lid by mutableStateOf(kompas.nu); private set
    /** Het blad om eten toe te voegen. */
    val flow = VoedingFlow(this, kern, viewModelScope)
    /** Een maaltijd loggen met een foto. */
    val foto = FotoModel(kern, viewModelScope) { dag, klaar, nog ->
        if (klaar) { if (nog) flow.sluit(); terug.toon(t("Maaltijd en foto zijn opgeslagen.")) }
        if (dag == datum) netToegevoegd = fotoMaaltijd()
        verandert(setOf(dag)); laad()
    }
    private fun fotoMaaltijd(): Maaltijd = foto.maaltijd
    /** Het blad om iets te wijzigen wat er al staat. */
    var bewerking by mutableStateOf<VoedingBewerking?>(null)
    /**
     * Bewaren mislukte met een foutmelding: dezelfde inhoud opnieuw proberen gebruikt dezelfde aanvraag-id's, zodat ze
     * nooit twee keer in de dag staat. Per reeks: "Zelfde als gisteren" bewaart er soms meer dan een.
     */
    private val mislukt = HashMap<String, List<String>>()
    /** Wat de server deze keer al gaf aan "Zelfde als gisteren" en "Vaak bij je lunch", en wat er nog onderweg is. */
    private val vaak = HashMap<String, VoedingVaak>()
    private val onderweg = HashMap<String, Deferred<VoedingVaak?>>()
    private var meldTaak: Job? = null
    private var laatsteVandaag = Opmaak.vandaag()
    /** De laatste keer dat de dag gevraagd werd: een ouder antwoord dat later binnenkomt, telt niet meer. */
    private var beurt = 0

    init {
        viewModelScope.launch {
            laad()
            haalAlvast()
            kern.voedingslijst.haal(); kern.voedingslijst.laadExtra()
        }
        viewModelScope.launch { kern.voedingslijst.laadMaten() }
        viewModelScope.launch { portie.laad() }
        // De wachtrij verstuurde voeding, of de klant tikte op "Je hebt weer verbinding": de dag opnieuw lezen.
        viewModelScope.launch { kern.wachtrij.verstuurd.collect { if ("nutrition_logs" in it) { laad(); foto.naVersturen() } } }
        viewModelScope.launch { kern.ververs.collect { laad() } }
    }

    val wachtrij get() = kern.wachtrij.items
    /** Waar de web-app staat: een gedeelde maaltijd opent daar. */
    val webAdres get() = kern.sessie.http.basis.toString()
    val isVandaag get() = datum == Opmaak.vandaag()
    /** Verleden vrij (inhalen), toekomst tot en met morgen (vooruit plannen), zoals de web-app. */
    val kanVerder get() = datum < VoedingTekst.morgen()
    /** De dag op het scherm hoort bij de gekozen datum (bij een dagwissel blijft de vorige even gedimd staan). */
    val dagKlopt get() = dag?.datum == datum

    /** De dag zoals het scherm ze toont: met wat nog wacht erbij, meegeteld. */
    fun weergave(wachtend: List<WachtItem>): VoedingDag? = dag?.let { d -> if (d.datum == datum) d.met(wachtendeVoeding(wachtend, datum, d.rijen)) else d }

    fun regels(rijen: List<JsonElement>, m: Maaltijd) = rijen.flatMap { rij -> VoedingReken.items(rij).indices.map { VoedingRegel(rij, it) } }.filter { it.maaltijd == m }

    fun meld(tekst: String?, soort: Melding.Soort = Melding.Soort.INFO) {
        meldTaak?.cancel()
        melding = tekst?.ifEmpty { null }?.let { Melding(it, soort) }
        // Een melding dat iets gelukt is, verdwijnt vanzelf.
        if (soort == Melding.Soort.OK && melding != null) meldTaak = viewModelScope.launch { delay(2600); melding = null }
    }

    /** Een actie die doorloopt als het blad dat ze start, sluit. */
    fun taak(werk: suspend () -> Unit) { viewModelScope.launch { werk() } }

    suspend fun laad() {
        val gevraagd = datum; val deze = ++beurt
        if (wie.isEmpty()) return
        laden = true
        try {
            val uit = kern.kopie.met(wie, "voeding-$gevraagd") { Api(kern.sessie).get("log/voeding-dag", mapOf("datum" to gevraagd)) }
            val nieuw = VoedingDag.lees(uit.waarde, gevraagd) ?: throw AppFout(MISLUKT, 502)
            if (deze == beurt) { dag = nieuw; standVan = uit.standVan; fout = null }
        } catch (f: AppFout) {
            if (f.status == 401 || deze != beurt) return
            // Nooit een lege dag met 0 kcal, alsof de klant niets at. De maaltijden met hun plus blijven wel staan: ook
            // zonder verbinding kan hij toevoegen, en wat al wacht staat er meteen bij.
            if (!dagKlopt) standVan = null
            fout = when {
                dagKlopt -> t("Verversen lukt niet. Je ziet de laatst bekende gegevens.")
                Wachtrij.geenVerbinding(f) -> t("Geen verbinding, en deze dag staat nog niet op dit toestel. Toevoegen kan wel: het wordt verstuurd zodra je weer verbinding hebt.")
                else -> MISLUKT
            }
        } finally { if (deze == beurt) laden = false }
    }

    fun volgLid() { viewModelScope.launch { lid = kompas.ververs() } }

    /** De doelenrij die vandaag geldt. Wat geen voedingsdoel is, gaat bij het bewaren ongewijzigd mee. */
    suspend fun doelenRij(): JsonElement? = Rest(kern.sessie).lees("targets", mapOf("select" to "id,valid_from,data", "user_id" to "eq.$wie", "valid_from" to "lte.${Opmaak.vandaag()}", "order" to "valid_from.desc,id.desc", "limit" to "1")).firstOrNull()["data"]

    /** Een Kompas-lid past zijn voedingsdoelen aan (VoedingDoelen.kt). */
    suspend fun bewaarDoelen(invoer: Map<String, String>) {
        val data = VoedingDoelRegels.nieuw(doelenRij(), invoer)
        try { Rest(kern.sessie).voegToe("targets", buildJsonObject { put("user_id", wie); put("valid_from", Opmaak.vandaag()); put("data", data) }) }
        catch (f: AppFout) { throw if (Wachtrij.geenVerbinding(f) || f.status == 401 || f.status == 403) f else AppFout(t("Je doelen bewaren lukte niet. Probeer het opnieuw."), f.status) }
        laad(); meld(t("Je doelen staan erin. Je coach ziet ze ook."), Melding.Soort.OK)
    }

    /** De app bleef open over middernacht: wie op "Vandaag" stond, staat nu op de nieuwe dag. */
    fun volgDag() {
        val nu = Opmaak.vandaag()
        if (nu == laatsteVandaag) return
        val stondOpVandaag = datum == laatsteVandaag
        laatsteVandaag = nu
        if (stondOpVandaag) gaNaar(nu)
    }

    fun verzet(dagen: Long) = gaNaar(LocalDate.parse(datum).plusDays(dagen).toString())

    fun gaNaar(nieuw: String) {
        if (nieuw > VoedingTekst.morgen() || nieuw == datum) return
        datum = nieuw; fout = null; meld(null)
        viewModelScope.launch { laad() }
    }

    // --- toevoegen, wijzigen, verwijderen

    /** De data van een registratie op de gekozen dag. */
    fun rij(items: List<JsonObject>, maaltijd: Maaltijd, naam: String? = null, bewaarOok: Boolean = false) = VoedingVaak.rij(items, datum, maaltijd, naam?.trim(), bewaarOok)

    /** Rijen bewaren en de dag één keer verversen. Geeft terug wat er bijkwam, ook als er onderweg een mislukte. */
    suspend fun voegToe(data: List<JsonObject>): Pair<List<VoedingBij>, AppFout?> {
        val bij = mutableListOf<VoedingBij>(); var fout: AppFout? = null
        // Mislukt er een, dan houdt de hele reeks haar aanvraag-id's. Wie daarna opnieuw op de plus tikt, krijgt wat al
        // bewaard was geen tweede keer: de server herkent het.
        val inhoud = "$datum|${vingerafdruk(JsonArray(data))}"; val aanvragen = mislukt[inhoud] ?: data.map { UUID.randomUUID().toString() }
        for ((een, aanvraag) in data.zip(aanvragen)) try { bij += rijen.bewaar(een, een["datum"].tekst ?: datum, aanvraag) } catch (f: AppFout) { fout = f; break }
        if (fout == null) mislukt -= inhoud else mislukt[inhoud] = aanvragen
        if (bij.isNotEmpty() && bij[0].dag == datum) netToegevoegd = VoedingReken.maaltijd(buildJsonObject { put("data", data[0]) })
        verandert(bij.mapTo(HashSet()) { it.dag })
        laad()
        return bij to fout
    }

    /** Wat er net bijkwam weer weghalen, de laatste eerst. Wat niet lukte, blijft over voor een nieuwe poging. */
    private suspend fun haalWeg(bij: MutableList<VoedingBij>) {
        var fout: AppFout? = null
        for (een in bij.reversed()) try { rijen.haalWeg(een); bij -= een; verandert(setOf(een.dag)) } catch (f: AppFout) { if (fout == null) fout = f }
        laad()
        fout?.let { throw it }
    }

    /** "Toegevoegd", met "Zet terug". */
    fun meldToegevoegd(bij: List<VoedingBij>, tekst: String = t("Toegevoegd")) {
        val nog = bij.toMutableList()
        terug.toon(tekst, if (nog.isEmpty()) null else ({ haalWeg(nog) }))
    }

    /** Bij de dag zetten, met de balk erbij. Geeft terug of alles erbij kwam. */
    suspend fun zetErbij(data: List<JsonObject>): Boolean {
        val (bij, fout) = voegToe(data)
        meldToegevoegd(bij, when { fout == null -> t("Toegevoegd"); bij.isEmpty() -> t("Toevoegen lukt niet: {fout}", "fout" to fout.tekst); else -> t("Niet alles is toegevoegd. Probeer het opnieuw.") })
        return fout == null
    }

    /** De hoeveelheid van iets wat er al staat. */
    suspend fun wijzig(regel: VoedingRegel, nieuw: JsonObject) {
        try { rijen.wijzig(regel, nieuw, dag?.rijen.orEmpty()) } catch (f: AppFout) { if (f.status == 409) laad(); throw f }
        netToegevoegd = regel.maaltijd; verandert(setOf(regel.dag))
        laad()
    }

    fun bewerk(regel: VoedingRegel) { bewerking = VoedingBewerking(regel) { maten } }
    /** "Bewaren" op het wijzigblad. Veranderde er niets, dan gaat het gewoon dicht. */
    fun bewaarBewerking() {
        val b = bewerking ?: return
        if (b.bezig) return
        if (abs(b.hoeveel - b.keuze.basis.start) < 1e-9) { bewerking = null; return }
        b.bezig = true; b.fout = null
        taak {
            try { wijzig(b.regel, b.keuze.items(b.hoeveel).first()); if (bewerking === b) bewerking = null }
            catch (f: AppFout) {
                val fout = if (Wachtrij.geenVerbinding(f)) t("Geen verbinding. Wijzigen kan zodra je weer verbinding hebt.") else t("Opslaan mislukt: {fout}", "fout" to f.tekst)
                if (bewerking === b) b.fout = fout else terug.toon(fout)
            }
            finally { b.bezig = false }
        }
    }

    /** Meteen weg, met "Banaan verwijderd" en "Zet terug". Het scherm wacht niet op de server; lukt het niet, dan staat het er weer. */
    suspend fun verwijder(regel: VoedingRegel) {
        val toen = dag
        if (toen != null && !regel.wacht) {
            beurt++; laden = false
            dag = toen.metRijen(toen.rijen.mapNotNull { rij ->
                if (vingerafdruk(rij) != vingerafdruk(regel.rij)) return@mapNotNull rij
                val rest = VoedingReken.items(rij).filterIndexed { i, _ -> i != regel.index }
                if (rest.isEmpty()) null else JsonObject((rij as JsonObject) + ("data" to JsonObject((rij["data"] as JsonObject) + ("items" to JsonArray(rest)))))
            })
        }
        try {
            val weg = rijen.verwijder(regel, toen?.rijen.orEmpty())
            // Een maaltijd met foto die nog wachtte: de foto en de lijst staan er nog ("Foto (1)"), dus terugzetten hoeft niet.
            val fotoBlijft = weg.plek is VoedingPlek.Weg && regel.wacht && foto.losVan(regel.foto)
            verandert(setOf(regel.dag)); laad()
            terug.toon(t("{naam} verwijderd", "naam" to maten.vanItem(regel.naam)), if (fotoBlijft) null else ({ rijen.zetTerug(weg); verandert(setOf(regel.dag)); laad() }))
        } catch (f: AppFout) {
            if (dag?.datum == toen?.datum) dag = toen
            if (f.status == 409) laad()
            terug.toon(if (Wachtrij.geenVerbinding(f)) t("Geen verbinding. Verwijderen kan zodra je weer verbinding hebt.") else t("Verwijderen mislukt: {fout}", "fout" to f.tekst))
        }
    }

    /** Een maaltijd met foto: de registratie en de foto gaan samen weg (media/delete-meal). Dat kan niet terug. */
    suspend fun verwijderMetFoto(regel: VoedingRegel) {
        try {
            val uit = Api(kern.sessie).post("media/delete-meal", buildJsonObject { put("asset_id", regel.foto); put("nutrition_log_id", regel.rij["id"] ?: JsonNull) }, 45)
            if (uit["state"].tekst != "deleted") throw AppFout(t("Verwijderen van deze maaltijd en foto is nog niet bevestigd. Probeer dezelfde verwijdering opnieuw."))
            kern.wachtrij.verwijderd("nutrition_logs", regel.rij["request_id"].tekst)
            verandert(setOf(regel.dag)); laad()
            terug.toon(t("Maaltijd en foto verwijderd."))
        } catch (f: AppFout) { meld(t("Verwijderen niet bevestigd: {fout}. Probeer dezelfde maaltijd en foto opnieuw te verwijderen.", "fout" to f.tekst.trimEnd('.')), Melding.Soort.FOUT) }
    }

    // --- wat de klant vaak eet

    private fun vraagVaak(dag: String, m: Maaltijd): Deferred<VoedingVaak?> {
        val plaats = "$dag|${m.sleutel}"
        onderweg[plaats]?.let { return it }
        return viewModelScope.async(start = CoroutineStart.LAZY) {
            try {
                val inGram = portie.inGram
                val uit = JsonObject((Api(kern.sessie).get("log/eten-vaak", mapOf("datum" to dag, "maaltijd" to m.sleutel, "vandaag" to Opmaak.vandaag(), "taal" to Taal.code)) as? JsonObject ?: return@async null) + ("in_gram" to JsonPrimitive(inGram)))
                kern.kopie.bewaar(wie, vaakKopie(m), uit)
                VoedingVaak.lees(uit).also { vaak[plaats] = it }
            } catch (_: AppFout) { null } finally { onderweg -= plaats }
        }.also { onderweg[plaats] = it; it.start() }
    }

    private fun vaakKopie(m: Maaltijd) = "voeding-vaak-${m.sleutel}-${Taal.code}"
    /** Alvast vragen voor de maaltijd van dit uur, zodat het blad straks meteen vol staat. */
    private fun haalAlvast() { if (wie.isNotEmpty()) vraagVaak(datum, Maaltijd.nu()) }
    /** Er wijzigde iets op deze dagen: "Zelfde als gisteren" van de dag erna klopt niet meer. */
    private fun verandert(dagen: Set<String>) { for (d in dagen) { val erna = LocalDate.parse(d).plusDays(1).toString(); vaak.keys.removeAll { it.startsWith("$erna|") } } }

    /**
     * "Zelfde als gisteren" en "Vaak bij je lunch". Wat de server deze keer al gaf, staat er meteen; anders wacht het blad
     * kort op hem en toont het daarna wat er op het toestel staat. Staan daar enkel producten van andere maaltijden, dan
     * wacht het eerst wat langer: de server weet het beter. Komt het antwoord later, dan is het voor de volgende keer,
     * tenzij er nog niets stond: een lijst mag niet verspringen terwijl de klant erop tikt.
     */
    suspend fun eten(m: Maaltijd, toon: (VoedingVaak) -> Unit) {
        val dag = datum; val bekend = vaak["$dag|${m.sleutel}"]; val vraag = vraagVaak(dag, m)
        if (bekend != null) { toon(bekend); return }
        withTimeoutOrNull(WACHT_OP_VAAK) { vraag.await() }?.let { toon(it); return }
        val toestel = vaakVanToestel(dag, m)
        if (!toestel.isLeeg && !toestel.isVanDezeMaaltijd) withTimeoutOrNull(WACHT_LANGER) { vraag.await() }?.let { toon(it); return }
        toon(toestel)
        if (toestel.isLeeg) vraag.await()?.let(toon)
    }

    /** Het laatste antwoord op dit toestel, anders de dagen die er staan. "Gisteren" alleen als het echt de dag ervoor is. */
    private suspend fun vaakVanToestel(dag: String, m: Maaltijd): VoedingVaak {
        val kopie = kern.kopie.lees(wie, vaakKopie(m))?.let { VoedingVaak.lees(it.waarde) }; val dagen = dagenOpToestel(); val ervoor = LocalDate.parse(dag).minusDays(1).toString()
        return VoedingVaak(kopie?.gisteren?.takeIf { it.datum == ervoor } ?: VoedingVaak.gisterenVanToestel(dagen, ervoor, m), kopie?.vaak?.ifEmpty { null } ?: VoedingVaak.vaakVanToestel(dagen, m), kopie?.inGram)
    }

    /** De dagen van de laatste week die op dit toestel staan, nieuwste eerst; de dag op het scherm telt mee zoals ze nu is. */
    suspend fun dagenOpToestel(): List<VoedingVaak.Dag> {
        val nu = LocalDate.parse(Opmaak.vandaag()); val scherm = weergave(wachtrij.value)
        return (0L..7L).mapNotNull { terug ->
            val d = nu.minusDays(terug).toString()
            if (scherm?.datum == d) return@mapNotNull VoedingVaak.Dag(d, scherm.rijen)
            val gelezen = kern.kopie.lees(wie, "voeding-$d")?.waarde["rijen"].lijst; val alle = gelezen + wachtendeVoeding(wachtrij.value, d, gelezen)
            if (alle.isEmpty()) null else VoedingVaak.Dag(d, alle)
        }
    }

    // --- Mijn maaltijden

    var maaltijden by mutableStateOf<List<BewaardeMaaltijd>?>(null); private set
    var maaltijdenFout by mutableStateOf<String?>(null); private set

    suspend fun laadMaaltijden() {
        if (wie.isEmpty()) return
        try {
            val uit = kern.kopie.met(wie, "maaltijden") {
                JsonArray(Rest(kern.sessie).lees("personal_meals", mapOf("select" to "id,data,created_at", "user_id" to "eq.$wie", "order" to "created_at.desc,id.asc", "limit" to "1000")))
            }
            maaltijden = uit.waarde.lijst.mapNotNull(BewaardeMaaltijd::lees); maaltijdenFout = null
        } catch (f: AppFout) {
            if (maaltijden == null) maaltijdenFout = if (f.status == null || f.status == 401) f.tekst else t("Je maaltijden laden lukt niet. Probeer het opnieuw.")
        }
    }

    /** Een maaltijd bewaren in Mijn maaltijden (rpc save_personal_meal), in de vorm die de databank verwacht. */
    suspend fun bewaarMaaltijd(naam: String?, items: List<JsonElement>) {
        val data = BewaardeMaaltijd.normaal(naam, items)
        try { Rest(kern.sessie).roep("save_personal_meal", buildJsonObject { put("p_data", data) }) }
        catch (f: AppFout) { throw if (f.status == null || f.status == 401) f else AppFout(t("Je maaltijd bewaren lukt niet. Probeer het opnieuw.")) }
        laadMaaltijden()
    }

    suspend fun verwijderMaaltijd(m: BewaardeMaaltijd) {
        Rest(kern.sessie).verwijder("personal_meals", mapOf("id" to "eq.${m.id}", "user_id" to "eq.$wie"))
        maaltijden = maaltijden?.filter { it.id != m.id }
    }

    /** De lijst waarin gezocht wordt, opnieuw proberen als ze er nog niet is. */
    suspend fun laadLijst(): Boolean { val er = kern.voedingslijst.haal() != null; taak { kern.voedingslijst.laadExtra() }; return er }

    /** Merkproducten: Open Food Facts via de eigen server, pas na een tik (nooit tijdens het typen). */
    suspend fun zoekMerk(term: String): Pair<List<Voedingsmiddel>, String?> {
        val uit = Api(kern.sessie).get("food/search", mapOf("q" to term.take(80)))
        return uit["items"].lijst.mapIndexedNotNull { i, j -> Voedingsmiddel.lees(j, "off-$i") } to uit["status"].tekst
    }

    /** Het product bij een streepjescode, met de stand van de server ("ok", "not_found", "incomplete", "busy", "down"). */
    suspend fun zoekCode(code: String): Pair<Voedingsmiddel?, String?> {
        val uit = Api(kern.sessie).get("food/product", mapOf("code" to code))
        return uit["item"]?.let { Voedingsmiddel.lees(it, "off-$code") } to uit["status"].tekst
    }

    private companion object {
        const val WACHT_OP_VAAK = 400L
        const val WACHT_LANGER = 2_100L
        val MISLUKT get() = t("Dag laden mislukt. Controleer je verbinding en probeer opnieuw.")
    }
}
