// De stand van het tabblad Training. De waarden staan in mutableStateOf en niet in een stroom: een invoerveld moet
// elke letter meteen terugzien, anders verspringt de cursor.
package com.mdkpersonalcoaching.loggen

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.text.Collator
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/**
 * Wat de hele app deelt. `planner` verstuurt de wachtrij als de app dicht is (alleen in de echte app); `bron` is waar de
 * gezondheidsgegevens vandaan komen (Health Connect, of niets in een test).
 */
class Kern(val sessie: Sessie, val geheugen: Geheugen, val statisch: Statisch, val kopie: Kopie, planner: Planner? = null, bron: GezondheidBron = GeenBron) {
    val oefenlijst = Oefenlijst(this)
    val voedingslijst = Voedingslijst(this)
    val wachtrij = Wachtrij(sessie, kopie.map.resolveSibling("wachtrij"), planner)
    /** Heeft het toestel internet (Verbinding in Verzenden.kt)? In de tests altijd. */
    val online = MutableStateFlow(true)
    /** De klant tikte op "Je hebt weer verbinding. Tik om te verversen.": een scherm leest opnieuw. */
    val ververs = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    /** Per training op het toestel: het scherm dat het laatst openging (TrainingModel). */
    val laatsteScherm = HashMap<String, Any>()
    /** Voor wat blijft lopen als een scherm verdwijnt: versturen, uitloggen. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val gezondheid = GezondheidKoppeling(this, bron)

    /** Versturen wat wacht, los van elk scherm. */
    fun verstuur() { scope.launch { sessie.start(); wachtrij.verstuur() } }

    /** Bij het openen van de app en bij terugkeer naar voren. */
    fun geopend() { verstuur(); scope.launch { sessie.start(); gezondheid.geopend() } }

    /** De programma's van de klant, nieuwste versie eerst; zonder verbinding de laatst geladen. */
    suspend fun programmas(wie: String) = kopie.met(wie, "programmas") {
        JsonArray(Rest(sessie).lees("programs", mapOf("select" to "id,data,created_at", "user_id" to "eq.$wie", "order" to "created_at.desc,id.desc", "limit" to "500")))
    }

    /** Uitloggen: ook de wachtrij gaat weg, zoals in de web-app. Meer vraagt eerst of dat mag als er iets wacht. */
    suspend fun meldAf() = withContext(NonCancellable) { gezondheid.stop(); sessie.meldAf(); wachtrij.wis() }
}

/**
 * De oefenlijst van de web-app plus de eigen oefeningen van de coach, met wat erbij hoort: schrijfwijzen en wat op elkaar
 * lijkt (OefeningExtra), de eigen video's met hun tekst, en de kleine beelden. Wat niet laadt, probeert de app de volgende
 * keer opnieuw.
 */
class Oefenlijst(private val kern: Kern) {
    private val slot = Mutex()
    private var lijst: Map<String, Oefening>? = null
    private var extra: OefeningExtra? = null
    private var boek: Oefenboek? = null
    private var gesorteerd: List<Oefening>? = null
    private var films: JsonElement? = null
    private var engels: JsonElement? = null
    private val beelden = LruCache<String, ImageBitmap>(200)

    private suspend fun json(pad: String) = withContext(Dispatchers.Default) { kern.statisch.haal(pad)?.let { leesJson(it.readText()) } }

    suspend fun haal(): Map<String, Oefening> = lijst ?: boek().lijst

    suspend fun boek(): Oefenboek = slot.withLock {
        boek ?: coroutineScope {
            // Komt dit bestand niet snel, dan gaat de training zonder open.
            val bij = async { extra ?: withTimeoutOrNull(4_000) { json("data/oefening-extra.json") }?.let(OefeningExtra::lees)?.also { extra = it } }
            val alles = lijst ?: laadLijst()
            Oefenboek(alles, bij.await() ?: OefeningExtra()).also { if (lijst != null && extra != null) boek = it }
        }
    }

    private suspend fun laadLijst(): Map<String, Oefening> = withContext(Dispatchers.Default) {
        val vast = json("data/exercises.json")["exercises"].lijst.mapNotNull(Oefening::lees)
        // Lukt het lezen van de eigen oefeningen niet, dan volstaat de vaste lijst.
        val eigen = try { Rest(kern.sessie).lees("custom_exercises", mapOf("select" to "id,data", "limit" to "1000")) } catch (_: AppFout) { null }
        (vast + eigen.orEmpty().mapNotNull { Oefening.lees(it["data"]) }).associateBy { it.id }.also { if (vast.isNotEmpty() && eigen != null) lijst = it }
    }

    /**
     * Om uit te kiezen (wisselen, toevoegen): per spiergroep, dan op naam. Alleen de oefeningen met een eigen video, en
     * voorlopig ook die van de bron "workout-guide" (186, zoals Burpee en Split Squat) tot daar video's van zijn: zelfde
     * regel als teKiezen in assets/features/oefening-met-video.js (keuze van Maxime, 16/12/2026). Een oefening zonder
     * video die de coach in een schema zette, blijft gewoon in dat schema staan. `null`: de lijst kon niet laden.
     */
    suspend fun kiesbaar(): List<Oefening>? {
        gesorteerd?.let { return it }
        val alles = haal()
        val index = films() ?: return null
        return withContext(Dispatchers.Default) {
            val naam = Collator.getInstance(Locale.forLanguageTag("nl"))
            alles.values.filter { OefenVideo.naam(index, it.id) != null || it.bron == "workout-guide" }.ifEmpty { return@withContext null }.sortedWith(compareBy<Oefening> { it.spiergroep.orEmpty() }.then { a, b -> naam.compare(a.naam, b.naam) }).also { gesorteerd = it }
        }
    }

    private suspend fun films(): JsonElement? = films ?: json("data/exercise-video/index.json")?.also { films = it }

    /** De video van een oefening met haar tekst. Staat de app in het Engels, dan de Engelse tekst waar die bestaat. */
    suspend fun video(oefening: String): OefenVideo? {
        val index = films(); val naam = OefenVideo.naam(index, oefening) ?: return null
        if (Taal.engels && engels == null) engels = json("data/exercise-video/tekst-en.json")
        val video = index["videos"][naam]
        return OefenVideo(naam, video["uitleg"].waar == true, video["uitleg"].waar == true && video["hoog"].waar == true, video["van"].tekst == oefening, (if (Taal.engels) engels["videos"][naam] else null) ?: video["tekst"])
    }

    /** Het figuur dat een oefening zonder eigen video voordoet. Laadt het niet: niets, en een volgende keer opnieuw. */
    suspend fun figuur(o: Oefening): OefenFiguur? = OefenFiguur.pad(o.tekening)?.let { pad -> withContext(Dispatchers.Default) { OefenFiguur.lees(json(pad)) } }

    /** Het kleine beeld uit de eigen video, meteen uit het geheugen als het er al is. */
    fun beeldNu(oefening: String): ImageBitmap? = OefenVideo.naam(films, oefening)?.let(beelden::get)

    /** Hetzelfde beeld, van het toestel of van de server. Zonder video, of als het niet laadt: niets. */
    suspend fun beeld(oefening: String): ImageBitmap? {
        val naam = OefenVideo.naam(films(), oefening) ?: return null
        beelden[naam]?.let { return it }
        return withContext(Dispatchers.Default) {
            // Een beeld verandert bijna nooit: de kopie mag een maand oud zijn.
            kern.statisch.haal("data/oefening-beeld/$naam.jpg", vers = 30L * 24 * 3600_000)?.let { BitmapFactory.decodeFile(it.path, BitmapFactory.Options().apply { inPreferredConfig = android.graphics.Bitmap.Config.RGB_565 })?.asImageBitmap() }
        }?.also { beelden.put(naam, it) }
    }
}

class WorkoutsModel(private val kern: Kern) : ViewModel() {
    var programmas by mutableStateOf<List<Programma>>(emptyList()); private set
    /** Wanneer de klant welke training deed, nieuwste eerst: daaruit volgt welke de volgende is. */
    var logs by mutableStateOf<List<TrainingLog>>(emptyList()); private set
    var geladen by mutableStateOf(false); private set
    var bezig by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null); private set
    var standVan by mutableStateOf<Long?>(null); private set
    private var taak: Job? = null

    init {
        viewModelScope.launch { kern.ververs.collect { laad() } }
        viewModelScope.launch { kern.wachtrij.verstuurd.collect { if ("workout_logs" in it) laad() } }
        // De oefenlijst alvast op het toestel, voor de training die volgt.
        viewModelScope.launch { kern.oefenlijst.boek() }
    }

    fun laad() {
        taak?.cancel()
        taak = viewModelScope.launch {
            val wie = kern.sessie.tokens?.userId ?: return@launch
            bezig = true
            try {
                val gelogd = async { haalLogs(wie) }
                val uit = kern.programmas(wie)
                // Samen tonen: anders verspringt de volgende training terwijl de klant ernaar kijkt.
                gelogd.await()?.let { logs = it }
                programmas = Programma.lijst(uit.waarde.lijst); standVan = uit.standVan; fout = null
            } catch (f: AppFout) {
                if (f.status != 401) fout = f.tekst
            } finally { bezig = false }
            geladen = true
        }
    }

    /** Alleen de dag, het programma en de training: licht genoeg om ze allemaal te lezen. Wat nog wacht op verbinding, telt mee. */
    private suspend fun haalLogs(wie: String): List<TrainingLog>? {
        val server = try {
            kern.kopie.met(wie, "training-laatste") {
                JsonArray(Rest(kern.sessie).lees("workout_logs", mapOf("select" to "id,log_date,program_id:data->>program_id,workout_id:data->>workout_id", "user_id" to "eq.$wie", "order" to "log_date.desc,id.desc", "limit" to "1000")))
            }.waarde.lijst
        } catch (_: AppFout) { null }
        val wacht = kern.wachtrij.items.value.filter { it.tabel == "workout_logs" }.map { it.rij }
        return if (server == null && wacht.isEmpty()) null else TrainingRegels.logs(server.orEmpty(), wacht)
    }
}

class TrainingModel(private val kern: Kern, val workout: Workout, val datum: String) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val sleutel = Concept.sleutel(wie, workout, datum)
    private val dit = Any().also { kern.laatsteScherm[sleutel] = it }

    var concept by mutableStateOf(Concept.lees(kern.geheugen.lees(sleutel)) ?: Concept()); private set
    var slots by mutableStateOf<List<Slot>>(emptyList()); private set
    var boek by mutableStateOf(Oefenboek()); private set
    var historie by mutableStateOf<List<JsonElement>>(emptyList()); private set
    var historieFout by mutableStateOf<String?>(null); private set
    var standVan by mutableStateOf<Long?>(null); private set
    var geladen by mutableStateOf(false); private set
    var bezig by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null)
    var melding by mutableStateOf<String?>(null); private set
    /** De sets waar het blad bij het afronden naar vraagt, zoals ze waren toen het openging. Leeg: er is niets te vragen. */
    var vraag by mutableStateOf<List<HalveSet>>(emptyList())
    /** De net afgeronde training, voor het blad erna. Kwam er iets bij terwijl ze bewaard werd, dan volgt dat blad pas als ook dat bewaard is. */
    var klaar by mutableStateOf<JsonElement?>(null)
    private fun toonBlad(rij: JsonElement) { if (concept.bladVolgt && !heeftWijzigingen) { zet(concept.copy(bladVolgt = false)); klaar = rij } }

    init {
        viewModelScope.launch { laad() }
        viewModelScope.launch { kern.ververs.collect { if (geladen) { leesHistorie(); vulBoekAan() } } }
        // De wachtrij verstuurde een training: was het deze, dan is ze nu afgerond en bewaart dezelfde knop voortaan de
        // wijzigingen in die rij.
        viewModelScope.launch { kern.wachtrij.verstuurd.collect { if ("workout_logs" in it) herken() } }
    }

    val wachtrij get() = kern.wachtrij.items
    /** Deze training staat nog op het toestel en wacht op verbinding, zoals ze nu is. Terwijl er bewaard wordt, is dat nog niet geweten. */
    fun wacht(items: List<WachtItem>) = !bezig && !afgerond && items.any { it.plaats == "workout_logs|${concept.aanvraag}" && isDit(TrainingRegels.vinger(it.rij["data"]["sets"].lijst)) }

    val afgerond get() = concept.afgerondId != null
    /** Bewaard: op de server, of zonder verbinding in de wachtrij van dit toestel. */
    val bewaard get() = afgerond || concept.ingediend != null
    val aantalSets get() = slots.sumOf(::ingevuld)
    /** Er staat iets in deze training: dan kan je ze afronden. */
    val begonnen get() = slots.any(::isBegonnen)
    /** De sets waar nog een vak van ontbreekt. */
    val halve get() = TrainingRegels.halve(slots, concept)
    /** Staan precies deze sets op het toestel? Een set met een vak te weinig is ook een wijziging. */
    private fun isDit(vinger: String?) = halve.isEmpty() && try { TrainingRegels.zelfdeSets(TrainingRegels.bouw(slots, concept), vinger) } catch (_: AppFout) { false }
    /** Staan er sets op het toestel die nog niet in de bewaarde training zitten? */
    val heeftWijzigingen: Boolean get() = if (afgerond) !isDit(concept.opgeslagen) else concept.ingediend?.let { (concept.gewijzigd ?: 0) > it } == true
    /**
     * Waar je verdergaat: de oefening waar je het laatst iets bij invulde, als die nog niet af is; anders de eerstvolgende
     * die niet af is. Is alles af, dan is er geen.
     */
    val verderMet: Slot? get() {
        val vanaf = slots.indexOfLast(::isBegonnen).coerceAtLeast(0)
        return (slots.drop(vanaf) + slots.take(vanaf)).firstOrNull { !isKlaar(it) }
    }
    /** De oefening na deze, in de volgorde van de training; bij de laatste geen. */
    fun na(slot: Slot): Slot? = slots.getOrNull(slots.indexOfFirst { it.sleutel == slot.sleutel } + 1)

    fun sets(slot: Slot) = concept.sets[slot.sleutel].orEmpty()
    fun isBegonnen(slot: Slot) = sets(slot).any(SetInvoer::begonnen)
    fun ingevuld(slot: Slot) = sets(slot).count { it.ingevuld(slot.cardio) }
    fun isKlaar(slot: Slot) = sets(slot).let { it.isNotEmpty() && it.size >= slot.sets && ingevuld(slot) == it.size }
    /** Hoeveel sets er bij deze oefening horen: die van het schema, en wat de klant er zelf bij zette. */
    fun gevraagd(slot: Slot) = maxOf(slot.sets, sets(slot).size)

    fun historiek(slot: Slot) = TrainingRegels.historiek(historie, slot, concept.afgerondId)
    /** "Vorige keer" per oefening, één keer gezocht: de historie kan duizend trainingen lang zijn en elk vak vraagt ernaar. */
    private class Gezocht(val historie: List<JsonElement>, val zonder: String?) { val per = HashMap<Slot, Sessieregel?>() }
    private var gezocht = Gezocht(emptyList(), null)
    fun vorige(slot: Slot): Sessieregel? {
        if (gezocht.historie !== historie || gezocht.zonder != concept.afgerondId) gezocht = Gezocht(historie, concept.afgerondId)
        if (slot !in gezocht.per) gezocht.per[slot] = historiek(slot).firstOrNull()
        return gezocht.per[slot]
    }
    fun hint(slot: Slot, i: Int) = TrainingRegels.hint(slot, vorige(slot), i)
    fun eigenGewicht(slot: Slot) = boek.eigenGewicht(slot.oefening.id)

    /**
     * Elke wijziging staat meteen op het toestel. Alleen wat de klant zelf invult, telt als wijziging (`gewijzigd`); een
     * melding die er nog stond ("Training opgeslagen: 3 sets."), klopt dan niet meer en gaat weg.
     */
    private fun zet(nieuw: Concept) {
        if (nieuw == concept) return
        // Ging dit scherm dicht terwijl het bewaarde, dan krijgt het zijn antwoord nog. Staat de training intussen op een nieuw scherm
        // open, dan gaat voor wat de klant daar doet.
        if (!viewModelScope.isActive && kern.laatsteScherm[sleutel] !== dit) return
        if (nieuw.zelfdeInvoer(concept)) concept = nieuw
        else { concept = nieuw.copy(gewijzigd = System.currentTimeMillis()); melding = null; fout = null }
        kern.geheugen.schrijf(sleutel, concept.alsJson())
    }

    private suspend fun laad() = coroutineScope {
        val b = async { kern.oefenlijst.boek() }
        // De lijst om uit te kiezen alvast klaarzetten, voor wie straks geen verbinding heeft.
        launch { kern.oefenlijst.kiesbaar() }
        leesHistorie()
        boek = b.await()
        bouwSlots()
        geladen = true
    }

    /** De historie; zonder verbinding de laatst geladen. `request_id` om een training te herkennen die al aankwam. */
    private suspend fun leesHistorie() {
        try {
            val uit = kern.kopie.met(wie, "training-historie") {
                JsonArray(Rest(kern.sessie).lees("workout_logs", mapOf("select" to "id,log_date,data,request_id", "user_id" to "eq.$wie", "log_date" to "lte.$datum", "order" to "log_date.desc,id.desc", "limit" to "1000")))
            }
            // De kopie kan van een andere dag zijn: alleen wat tot vandaag gelogd is.
            historie = uit.waarde.lijst.filter { it["log_date"].tekst.orEmpty() <= datum }
            standVan = uit.standVan; historieFout = null
            // Kwam de vorige poging toch aan terwijl de verbinding wegviel, of verstuurde de wachtrij ze, dan is deze
            // training al afgerond.
            if (!afgerond) historie.firstOrNull { it["request_id"].tekst == concept.aanvraag }?.let { rij ->
                val sets = rij["data"]["sets"].lijst
                // Staat er iets anders dan wat er het laatst vertrok, dan kan deze historie van ervoor zijn: wat er bewaard is, blijft onbekend.
                val klopt = concept.opgeslagen == null || TrainingRegels.zelfdeSets(sets, concept.opgeslagen)
                zet(concept.copy(afgerondId = rij["id"].id, opgeslagen = if (klopt) TrainingRegels.vinger(sets) else TrainingRegels.ONBEKEND))
                if (melding == Wachtrij.wachtTekst("workout_logs")) melding = null
            }
        } catch (f: AppFout) {
            historieFout = t("Je vorige trainingen laden niet. {reden}", "reden" to f.tekst)
        }
    }

    private suspend fun herken() { if (!afgerond && geladen) leesHistorie() }

    private fun bouwSlots() {
        // Wijzigde de coach het schema intussen, dan staat eerst alles weer bij zijn oefening.
        val nu = TrainingRegels.volg(workout, concept, boek)
        slots = TrainingRegels.slots(workout, boek, nu)
        // Velden starten leeg: de vorige sessie (of het doel) staat als grijze voorbeeldwaarde in het vak.
        zet(nu.copy(sets = slots.filter { it.sleutel !in nu.sets }.associate { it.sleutel to List(it.sets) { SetInvoer() } } + nu.sets))
    }

    /** Laadde de oefenlijst eerst niet volledig en nu wel, dan krijgen de oefeningen hun naam, uitleg en beeld alsnog. */
    private suspend fun vulBoekAan() {
        val nu = kern.oefenlijst.boek()
        if (geladen && nu !== boek) { boek = nu; bouwSlots() }
    }

    private fun wijzigSets(slot: Slot, werk: (List<SetInvoer>) -> List<SetInvoer>) = zet(concept.copy(sets = concept.sets + (slot.sleutel to werk(sets(slot)))))

    fun zetSet(slot: Slot, i: Int, set: SetInvoer) = wijzigSets(slot) { l -> l.mapIndexed { n, s -> if (n == i) set else s } }
    /** Eén tik op het nummer van een set neemt de voorbeeldwaarden over voor wat nog leeg is. */
    fun neemHintOver(slot: Slot, i: Int) = wijzigSets(slot) { l -> l.mapIndexed { n, s -> if (n == i) TrainingRegels.neemOver(s, hint(slot, i)) else s } }
    fun voegSetToe(slot: Slot) = wijzigSets(slot) { if (it.size < 50) it + SetInvoer() else it }
    /** Alleen wat de klant boven het schema zelf toevoegde, mag hij ook weer weghalen. */
    fun haalSetWeg(slot: Slot, i: Int) = wijzigSets(slot) { l -> if (i >= slot.sets) l.filterIndexed { n, _ -> n != i } else l }
    /** "Set weglaten" bij het afronden: de rij wordt weer leeg en telt niet mee. */
    fun laatWeg(half: HalveSet) { slots.firstOrNull { it.sleutel == half.sleutel }?.let { zetSet(it, half.i, SetInvoer()) } }
    fun zetNotitie(slot: Slot, tekst: String) = zet(concept.copy(notities = concept.notities + (slot.sleutel to tekst.take(1900))))

    private fun zelfde(slot: Slot) = TrainingRegels.zelfde(sets(slot), vorige(slot), slot.cardio)
    /** Valt er nog iets in te vullen met "Zelfde invullen"? */
    fun kanZelfde(slot: Slot) = zelfde(slot) != sets(slot)
    fun vulZelfdeIn(slot: Slot) = wijzigSets(slot) { zelfde(slot) }

    /** Geeft de sleutel van de (al bestaande) extra oefening terug. */
    fun voegToe(o: Oefening): String {
        if (concept.extra.none { it.id == o.id }) { zet(concept.copy(extra = concept.extra + Extra(o.id, o.naam, o.cardio))); bouwSlots() }
        return "x-${o.id}"
    }

    fun verwijderExtra(slot: Slot) {
        if (!slot.extra) return
        zet(concept.copy(extra = concept.extra.filter { it.id != slot.oefening.id }, sets = concept.sets - slot.sleutel, notities = concept.notities - slot.sleutel))
        bouwSlots()
    }

    /** Wisselen voor vandaag: de sets en de notitie blijven bij de plaats in het schema staan. `null` zet terug. */
    fun wissel(slot: Slot, naar: Oefening?) {
        val schema = TrainingRegels.uitSchema(TrainingRegels.oefeningen(workout, concept).getOrNull(slot.sleutel.toIntOrNull() ?: return) ?: return, boek).oefening
        val wissels = if (naar == null || naar.id == schema.id) concept.wissels - slot.sleutel
        else concept.wissels + (slot.sleutel to Wissel(naar.id, naar.naam, naar.cardio, schema.id, schema.naam))
        zet(concept.copy(wissels = wissels))
        bouwSlots()
    }

    /** Een tweede sessie van dezelfde training op dezelfde dag. */
    fun nieuweSessie() { zet(Concept()); melding = null; fout = null; bouwSlots() }

    /** Afronden. Ontbreekt er iets aan een set, dan vraagt de app dat eerst (TrainingVraagBlad): een set verdwijnt nooit stil. */
    fun afronden() {
        fout = null
        val halve = halve
        if (halve.isEmpty()) rondAf() else vraag = halve
    }

    /** De training bewaren. Na het afronden bewaart dezelfde actie de wijzigingen in dezelfde rij. */
    fun rondAf() {
        if (bezig) return
        melding = null
        val sets = try { TrainingRegels.bouw(slots, concept) } catch (f: AppFout) { fout = f.tekst; return }
        // Het vangnet voor wie niet via `afronden` komt: zonder antwoord gaat er niets naar het logboek.
        halve.firstOrNull()?.let { half -> fout = "${slots.first { it.sleutel == half.sleutel }.oefening.naam}. ${TrainingTekst.vraagTitel(half)}."; return }
        if (sets.isEmpty()) { fout = t("Vul eerst minstens één set in."); return }
        bezig = true; fout = null
        val eerder = concept.afgerondId
        val rij = buildJsonObject {
            put("user_id", wie); put("log_date", datum)
            putJsonObject("data") { put("datum", datum); put("program_id", workout.programmaId); put("workout_id", workout.id); put("workout_name", workout.naam); put("sets", JsonArray(sets)) }
            if (eerder == null) put("request_id", concept.aanvraag) else eerder.toLongOrNull()?.let { put("id", it) } ?: put("id", eerder)
        }
        // Vertrok er al een andere versie, dan heeft de server die misschien, ook al kwam er geen antwoord: dat moet de wachtrij weten.
        val gewijzigd = concept.opgeslagen?.let { !TrainingRegels.zelfdeSets(sets, it) } == true
        // Pas het antwoord zegt wat er bewaard is. Is dit de enige versie die ooit vertrok, dan kan ook de historie later nog bevestigen
        // dat ze aankwam (`leesHistorie`). Anders niet: een oudere kan er nog overheen gaan.
        val vinger = TrainingRegels.vinger(sets)
        zet(concept.copy(opgeslagen = if (eerder != null || gewijzigd || kern.wachtrij.kent(concept.aanvraag)) TrainingRegels.ONBEKEND else vinger, bladVolgt = eerder == null || concept.bladVolgt))
        val vertrokken = System.currentTimeMillis()
        viewModelScope.launch {
            try {
                val bewaard = when (val uit = kern.wachtrij.bewaar("workout_logs", rij, gewijzigd)) {
                    is Uitkomst.Bewaard -> uit.rij
                    is Uitkomst.Wacht -> {
                        // Geen verbinding: geen fout. De training staat in de wachtrij (met hetzelfde aanvraag-id) en gaat
                        // vanzelf mee. Tot dan kan de klant nog sets bijwerken; opnieuw afronden vervangt wat wacht. Het
                        // blad toont wat de app zelf weet, zonder records. Kwam er iets bij terwijl het bewaren bleef hangen, dan zit
                        // dat er niet in: daarom telt het moment waarop ze vertrok.
                        zet(concept.copy(ingediend = vertrokken, opgeslagen = vinger))
                        if (!heeftWijzigingen) melding = Wachtrij.wachtTekst("workout_logs")
                        toonBlad(uit.item.rij)
                        return@launch
                    }
                }
                val id = bewaard["id"].id ?: throw AppFout(t("Opslaan werd niet bevestigd. Probeer opnieuw."), 502)
                zet(concept.copy(afgerondId = id, opgeslagen = vinger))
                // Staat de klant intussen op het beginscherm, dan ziet hij daar meteen dat het gelukt is.
                kern.wachtrij.meldVerstuurd("workout_logs")
                historie = listOf(bewaard) + historie.filter { it["id"].id != id }
                melding = if (eerder == null) meervoud(sets.size, "Training opgeslagen: 1 set.", "Training opgeslagen: {n} sets.") else meervoud(sets.size, "Training bijgewerkt: 1 set.", "Training bijgewerkt: {n} sets.")
                toonBlad(bewaard)
            } catch (f: AppFout) {
                // Zonder verbinding is er niets kwijt: de sets staan op het toestel en het aanvraag-id blijft hetzelfde.
                fout = if (f.status == null) t("Geen verbinding. Je training staat veilig op dit toestel. Tik opnieuw op de knop zodra je verbinding hebt.") else t("Opslaan is niet gelukt. {reden}", "reden" to f.tekst)
            } finally { bezig = false }
        }
    }

    /** Sets, volume en nieuwe records van een training, uitgerekend door de server. Lukt het niet, dan niets. */
    suspend fun cijfers(id: String): JsonElement? = try { Api(kern.sessie).get("log/training", mapOf("id" to id)) } catch (_: AppFout) { null }
    suspend fun video(oefening: String) = kern.oefenlijst.video(oefening)
    suspend fun film(pad: String) = kern.statisch.haal(pad)
    suspend fun figuur(o: Oefening) = kern.oefenlijst.figuur(o)
    suspend fun beeld(oefening: String) = kern.oefenlijst.beeld(oefening)
    fun beeldNu(oefening: String) = kern.oefenlijst.beeldNu(oefening)
    suspend fun kiesbaar() = kern.oefenlijst.kiesbaar()?.also { vulBoekAan() }
    fun adres(pad: String) = kern.sessie.http.basis.newBuilder().addPathSegments(pad).build().toString()
}
