// De gegevens van Progressie. Het hoofdscherm heeft enkel het antwoord van de server nodig (contract C4); de detailpagina's
// lezen erbij wat ze zelf tonen. Elke bron wordt één keer gehaald en dan onthouden, zodat een tik op een kaart meteen opent.
// Zonder verbinding toont elke pagina de laatste stand die op het toestel staat. Wat onder de vier kaarten staat, komt erna:
// elk deel apart, en gerekend en getekend naast het scherm.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.PathParser
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** De lichaamstekening uit data/spierkaart/<man|vrouw>.json (MuscleMap, MIT): per spier een vlak. */
class Spierkaart(val voor: Kant, val achter: Kant) {
    class Kant(val vak: Rect, val omtrek: Path, val spieren: List<Pair<String, Path>>)
    companion object {
        fun lees(j: JsonElement?): Spierkaart? = runCatching {
            fun pad(d: String) = PathParser().parsePathString(d).toPath()
            fun kant(k: JsonElement?): Kant {
                val (x, y, b, h) = k["vb"].lijst.map { it.getal!!.toFloat() }
                return Kant(Rect(x, y, x + b, y + h), pad(k["omtrek"].tekst!!), (k["spieren"] as JsonObject).toSortedMap().map { it.key to pad(it.value.tekst!!) })
            }
            Spierkaart(kant(j["kanten"]["voor"]), kant(j["kanten"]["achter"]))
        }.getOrNull()
    }
}

/** Alle rijen van de klant die aan `vraag` voldoen, 500 per keer. */
suspend fun Rest.alles(tabel: String, wie: String, vraag: Map<String, String>): JsonArray {
    val uit = mutableListOf<JsonElement>()
    while (true) {
        val pagina = lees(tabel, vraag + mapOf("user_id" to "eq.$wie", "limit" to "500", "offset" to "${uit.size}"))
        uit += pagina
        if (pagina.size < 500) return JsonArray(uit)
    }
}

// --- wat de server zegt; zijn teksten staan letterlijk op het scherm

class Inname(val stof: String, val gemiddeld: Double, val doel: Double?)
/** Eén kaart op het hoofdscherm: een getal, een korte zin en een kleine lijn of staven. */
class ProgKaart(j: JsonElement) {
    /** Bij Voeding: hoeveel je gemiddeld per dag eet van elke stof, naast je doel als dat er is. Een oudere kopie heeft dit niet. */
    val inname = j["inname"].lijst.mapNotNull { rij -> Inname(rij["stof"].tekst ?: return@mapNotNull null, rij["gemiddeld"].getal ?: return@mapNotNull null, rij["doel"].getal) }
    val getal = j["getal"].tekst.orEmpty(); val zin = j["zin"].tekst.orEmpty()
    val staven = j["grafiek"]["vorm"].tekst == "staaf"; val punten = j["grafiek"]["punten"].lijst.mapNotNull { it.getal }; val doel = j["grafiek"]["doel"].getal
}

class ProgOverzicht(j: JsonElement?) {
    /** Er valt nog niets te tonen: dan staat er één kaart die zegt wat er komt. */
    val nieuw = j["nieuw"].waar == true
    val coachDatum = j["coach"]["datum"].tekst; val coachRegel = j["coach"]["regel"].tekst.orEmpty()
    private val kaarten = j["kaarten"]
    val gewicht = kaarten["gewicht"]?.let(::ProgKaart); val kracht = kaarten["kracht"]?.let(::ProgKaart); val training = kaarten["training"]?.let(::ProgKaart); val voeding = kaarten["voeding"]?.let(::ProgKaart)
    val gewichtVerborgen = j["gewicht_verborgen"].waar == true
}

class GewichtStand(j: JsonElement?) {
    /** Leeg: er is nog geen enkele weging. */
    val getal = j["getal"].tekst.orEmpty(); val zin = j["zin"].tekst.orEmpty()
    val punten = ProgressieDetail.wegingen(j["punten"]); val doel = j["doel"].getal; val aantal = j["aantal"].getal?.toInt() ?: 0
}

/** `groep`: "vooruit", "gelijk" of "minder"; leeg als er te weinig is om te vergelijken. */
class KrachtRij(j: JsonElement) { val id = j["id"].id.orEmpty(); val naam = j["naam"].tekst.orEmpty(); val groep = j["groep"].tekst.orEmpty(); val tekst = j["tekst"].tekst.orEmpty() }
class KrachtStand(j: JsonElement?) {
    val beoordeeld = j["oefeningen"].lijst.map(::KrachtRij); val rest = j["te_weinig"].lijst.map(::KrachtRij); val alle = beoordeeld + rest
    val aantal = j["aantal"].getal?.toInt() ?: alle.size; val records = j["records"].getal?.toInt() ?: 0; val trainingen = j["trainingen"].getal?.toInt() ?: 0
}

// --- wat de app zelf uitrekent uit wat de klant bewaarde

/** Alle trainingen, nieuwste eerst, met het verloop per oefening. */
class Trainingen(val rijen: List<JsonElement>, vandaag: String) { val per = Progressie.perOefening(rijen); val oefeningen = Progressie.overzicht(per, vandaag) }
/** Alles wat de klant ooit mat, ook in het Dagboek. */
class Maten(metingen: List<JsonElement>, val dagboek: List<JsonElement>, vandaag: String) {
    val gewicht = Progressie.reeks("gewicht", metingen, dagboek, vandaag); val vet = Progressie.reeks("vet", metingen, dagboek, vandaag); val spier = Progressie.reeks("spier", metingen, dagboek, vandaag)
    val taille = Progressie.reeks("taille", metingen, dagboek, vandaag)
}
/** Het lichaam op de spierkaart: "man" of "vrouw", met de tekening. */
class Figuur(val wie: String, val kaart: Spierkaart)
/** Alles voor de figuur met je spieren. */
class SpierBron(val trainingen: Trainingen, val catalogus: Map<String, Oefening>, val figuur: Figuur)

/** Iets wat één keer gelezen en dan onthouden wordt. Wat er al was, blijft staan tot er iets nieuws is. */
class Bron<T : Any>(private val scope: CoroutineScope, private val vers: Long, private val haal: suspend () -> Pair<T, Long?>) {
    var waarde by mutableStateOf<T?>(null); private set
    var fout by mutableStateOf<String?>(null); private set
    /** Van wanneer de kopie op het toestel is; null als het antwoord van de server komt. */
    var standVan by mutableStateOf<Long?>(null); private set
    var bezig by mutableStateOf(false); private set
    /** Er is een antwoord, of het is niet gelukt. */
    val klaar get() = waarde != null || fout != null && !bezig
    private var taak: Job? = null
    private var opnieuw = false
    private var op = 0L

    /** Haalt het enkel als het er nog niet is, van een kopie kwam of ouder is dan `vers` (in milliseconden). */
    fun vraag() { if (taak?.isActive != true && (waarde == null || standVan != null || System.currentTimeMillis() - op > vers)) laad() }

    /** Loopt er al een ronde, dan volgt er nog een: wat net bewaard is, hoort erbij. */
    fun laad() {
        if (taak?.isActive == true) { opnieuw = true; return }
        taak = scope.launch {
            bezig = true
            try {
                do {
                    opnieuw = false
                    try { val (nieuw, van) = haal(); waarde = nieuw; standVan = van; fout = null; op = System.currentTimeMillis() } catch (f: AppFout) { if (f.status != 401) fout = f.tekst }
                } while (opnieuw)
            } finally { bezig = false }
        }
    }
    /** Enkel wat al eens gevraagd is: de rest komt vanzelf als een pagina het nodig heeft. */
    fun ververs() { if (taak != null) laad() }
    fun verouder() { op = 0 }
    /** Wat er is of zo binnenkomt; null als het niet lukt. */
    suspend fun wacht(): T? { if (waarde == null) { if (taak?.isActive != true) laad(); taak?.join() }; return waarde }
    fun zet(nieuw: T) { waarde = nieuw }
}

class ProgressieModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val rest = Rest(kern.sessie)
    private val voorkeuren = Voorkeuren(kern)
    private val kompas = KompasLid(kern)
    private val lichaamBron = LichaamBron(kern)
    /** De dag van het toestel. Na middernacht hoort alles opnieuw. */
    var vandaag by mutableStateOf(Opmaak.vandaag()); private set
    /** Een Kompas-lid zet zijn doelen zelf en ziet zijn data per dag. */
    var lid by mutableStateOf(kompas.nu); private set
    /** Een keuze van dit toestel gaat voor tot de server ze kent. */
    private var keuze by mutableStateOf(voorkeuren.nu(Voorkeuren.GEWICHT_VERBORGEN).waar.takeIf { voorkeuren.eigen(Voorkeuren.GEWICHT_VERBORGEN) })
    private var keuzes = 0
    /** De klant wil de kaart Gewicht niet op het hoofdscherm. */
    val verborgen get() = keuze ?: (overzicht.waarde?.gewichtVerborgen == true)
    // Welke periode of welk lichaam de klant koos, blijft zo zolang de app open is. 0 is alles wat hij ooit bijhield.
    var gewichtDagen by mutableStateOf(90); var voedingDagen by mutableStateOf(90)
    private var spierKeuze by mutableStateOf<Int?>(null)
    /** Trainde je deze week nog niet, dan staat de figuur meteen op 30 dagen: een grijze figuur zegt niets. */
    var spierDagen: Int
        get() = spierKeuze ?: trainingen.waarde?.rijen?.let { r -> if (r.isEmpty() || r.any { Progressie.datumVan(it) >= Progressie.terug(vandaag, 6) }) 7 else 30 } ?: 7
        set(dagen) { spierKeuze = dagen }

    /** De rijen zijn groot en veranderen enkel als er iets gelogd wordt: die blijven vijf minuten goed. Wat de server zelf uitrekent, een halve. */
    private fun <T : Any> bron(minuten: Double = 5.0, haal: suspend () -> Pair<T, Long?>) = Bron(viewModelScope, (minuten * 60_000).toLong(), haal)
    /** Een antwoord van de server in de taal van de klant, met een kopie op het toestel. "progressie" heette de kopie van versie 1.0, met een andere vorm. */
    private suspend fun stand(pad: String) = kern.kopie.met(wie, (if (pad == "log/progressie") "progressie-kaarten" else pad.substringAfter('/')) + if (Taal.engels) "-en" else "") { Api(kern.sessie).get(pad, mapOf("vandaag" to vandaag, "taal" to Taal.code)) }
    private fun tot(dagen: Int? = null) = if (dagen == null) mapOf("log_date" to "lte.$vandaag") else mapOf("and" to "(log_date.gte.${Progressie.terug(vandaag, dagen - 1)},log_date.lte.$vandaag)")
    private suspend fun rijen(tabel: String, kopie: String, velden: String, dagen: Int? = null) =
        kern.kopie.met(wie, kopie) { rest.alles(tabel, wie, tot(dagen) + mapOf("select" to velden, "order" to "log_date.desc,id.desc")) }

    val overzicht = bron(0.5) {
        // Wachtte er geen eigen keuze meer toen we het vroegen, dan kent de server ze. Koos de klant intussen opnieuw, dan geldt dat.
        val bekend = !voorkeuren.eigen(Voorkeuren.GEWICHT_VERBORGEN); val toen = keuzes; val r = stand("log/progressie")
        if (bekend && toen == keuzes && r.standVan == null) keuze = null
        ProgOverzicht(r.waarde) to r.standVan
    }
    val gewicht = bron(0.5) { stand("log/progressie-gewicht").let { GewichtStand(it.waarde) to it.standVan } }
    val kracht = bron(0.5) { stand("log/progressie-kracht").let { KrachtStand(it.waarde) to it.standVan } }
    val trainingen = bron {
        val r = rijen("workout_logs", "progressie-trainingen", "id,log_date,data")
        withContext(Dispatchers.Default) { Trainingen(r.waarde.lijst, vandaag) } to r.standVan
    }
    val maten = bron {
        val metingen = lichaamBron.metingen(); val dagboek = lichaamBron.dagboek()
        withContext(Dispatchers.Default) { Maten(metingen.waarde.lijst, dagboek.waarde.lijst, vandaag) } to listOfNotNull(metingen.standVan, dagboek.standVan).minOrNull()
    }
    val voeding = bron { rijen("nutrition_logs", "progressie-voeding", "id,log_date,data", 90).let { it.waarde.lijst to it.standVan } }
    /** Alles wat je ooit logde. Dat is veel, dus enkel als je erom vraagt. */
    val voedingHeel = bron { rijen("nutrition_logs", "progressie-voeding-heel", "id,log_date,data").let { it.waarde.lijst to it.standVan } }
    /** Enkel voor de naam van het programma bij een training. */
    val programmas = bron { kern.kopie.met(wie, "progressie-programmas") { rest.alles("programs", wie, mapOf("select" to "id,data", "order" to "id.desc")) }.let { it.waarde.lijst to it.standVan } }
    /** De laatste rij met doelen, ook die voor de voeding; JsonNull als er geen is. */
    val doelRij = bron { kern.kopie.met(wie, "progressie-doelrij") { doelRij() ?: JsonNull }.let { it.waarde to it.standVan } }
    val doelen = bron { kern.kopie.met(wie, "progressie-doelen") { Api(kern.sessie).get("log/doelen", mapOf("vandaag" to vandaag)) }.let { it.waarde["doelen"].lijst.mapNotNull(Doel::lees) to it.standVan } }
    /** Wat je coach schreef, nieuwste eerst. */
    val coach = bron {
        kern.kopie.met(wie, "progressie-coach") { JsonArray(rest.lees("feedback", mapOf("select" to "id,log_date,status,data", "user_id" to "eq.$wie", "status" to "eq.published", "order" to "log_date.desc,id.desc", "limit" to "1000"))) }
            .let { r -> r.waarde.lijst.filter { it["status"].tekst == "published" } to r.standVan }
    }
    val catalogus = bron { kern.oefenlijst.haal().ifEmpty { throw AppFout(geenSpieren()) } to null }
    // Koos de klant een ander lichaam terwijl we het nog aan het vragen waren, dan geldt zijn keuze.
    val figuur = bron { val w = leesLichaam().let { if (kern.geheugen.lees("lichaam-wacht") != null) hier() ?: it else it }; Figuur(w, leesKaart(w) ?: throw AppFout(geenSpieren())) to null }
    private fun geenSpieren() = t("De spieren laden lukt even niet. Controleer je verbinding en probeer opnieuw.")
    private val alle = listOf(overzicht, gewicht, kracht, trainingen, maten, voeding, voedingHeel, programmas, doelRij, doelen, coach)
    private var opgewarmd = false
    private var ledenOp = 0L
    private var stuurt: Job? = null

    init {
        // Wat net van dit toestel vertrok, hoort in de cijfers.
        viewModelScope.launch {
            kern.wachtrij.verstuurd.collect { tabellen ->
                val mee = mutableSetOf<Bron<*>>()
                if ("body_metrics" in tabellen || "daily_logs" in tabellen) mee += listOf(gewicht, maten)
                if ("workout_logs" in tabellen) mee += listOf(kracht, trainingen)
                if ("nutrition_logs" in tabellen) mee += listOf(voeding, voedingHeel)
                if (mee.isNotEmpty()) (mee + overzicht + doelen).forEach { it.ververs() }
            }
        }
        viewModelScope.launch { kern.ververs.collect { alle.forEach { it.ververs() } } }
    }

    /** Het tabblad gaat open of komt weer naar voren. */
    fun open() {
        Opmaak.vandaag().let { if (it != vandaag) { vandaag = it; alle.forEach { bron -> bron.verouder() } } }
        // Elke pagina die opengaat, komt hier langs: of je lid bent, verandert niet om de minuut.
        if (System.currentTimeMillis() - ledenOp > 30_000) { ledenOp = System.currentTimeMillis(); viewModelScope.launch { lid = kompas.ververs() } }
        // Een keuze die nog niet bij het account raakte en niet net onderweg is, gaat nu alsnog mee.
        if (stuurt?.isActive != true && voorkeuren.eigen(Voorkeuren.GEWICHT_VERBORGEN)) stuurt = viewModelScope.launch { voorkeuren.ververs(Voorkeuren.GEWICHT_VERBORGEN) }
    }

    /** Het hoofdscherm staat er: haal de rest op de achtergrond, één voor één. Zo opent elke kaart meteen, ook later zonder verbinding. */
    fun warmOp() {
        if (opgewarmd) return
        opgewarmd = true
        viewModelScope.launch {
            // Komt er iets van een kopie, dan is er geen verbinding: de rest zou ook stranden.
            for (bron in listOf(kracht, gewicht, trainingen, maten, doelRij, catalogus, figuur, voeding, programmas)) { if (overzicht.standVan != null) { opgewarmd = false; return@launch }; bron.wacht(); if (bron.standVan != null) { opgewarmd = false; return@launch } }
        }
    }

    // --- wat onder de vier kaarten staat. Het zijn extra's: lukt er een niet, dan blijft dat deel weg.

    /** Waar de klant in de kalender op het hoofdscherm gebleven is, en wat er per dag gelogd is. */
    var kalender by mutableStateOf(KalStand(vandaag))
    var kalenderDagen by mutableStateOf<Map<String, KalDag>>(emptyMap()); private set
    /** De voeding van voor de laatste 90 dagen is ook gelezen: pas dan mag de kalender zeggen dat er toen niets gelogd werd. */
    var voedingBekend by mutableStateOf(false); private set
    /** Er is geweten wat er per dag gelogd is. */
    var kalenderBekend by mutableStateOf(false); private set
    /** De kalender hoeft nergens meer op te wachten: het is geweten, of het lukte niet. */
    val kalenderKlaar get() = kalenderBekend || listOf(trainingen, maten, voeding).any { it.waarde == null && it.klaar }
    /** Waarop je kunt zoeken: de programma's waarmee je trainde, en dan je oefeningen, telkens het laatst gedane eerst. */
    var zoekbaar by mutableStateOf<List<Zoekbaar>>(emptyList()); private set
    /** Je lijnen van begin tot nu. Leeg: te weinig punten. */
    var langGewicht by mutableStateOf<List<PLang>>(emptyList()); private set
    var langTraining by mutableStateOf(LangTraining(emptyList(), emptyList())); private set
    /** Alles voor je spieren; null zolang er iets van ontbreekt. */
    val spieren: SpierBron? by derivedStateOf { val r = trainingen.waarde; val c = catalogus.waarde; val f = figuur.waarde; if (r == null || c == null || f == null) null else SpierBron(r, c, f) }
    /** Je deelkaarten met een kleine tekening van elk. Leeg: er valt niets te delen; null: nog niet geweten. */
    var deelKaarten by mutableStateOf<List<KleineKaart>?>(null); private set
    private var volgt = false

    /** De kaarten staan er: vraag nu wat eronder hoort. Verandert er iets, dan rekenen de delen zichzelf opnieuw uit. */
    fun vraagOnder(context: Context) {
        listOf(trainingen, maten, voeding, programmas, catalogus, figuur).forEach { it.vraag() }
        if (volgt) return
        volgt = true
        volg({
            val r = trainingen.waarde?.rijen; val m = maten.waarde?.dagboek; val heel = voedingHeel.waarde; val v = heel ?: voeding.waarde
            if (r == null || m == null || v == null) null else Triple(vandaag, heel != null, listOf(r, v, m))
        }, { (dag, heel, l) -> Triple(dag, heel, KalenderRekenen.perDag(l[0], l[1], l[2], dag)) }) { (dag, heel, dagen) -> kalenderDagen = dagen; voedingBekend = heel; kalender = kalender.ververs(dagen, dag); kalenderBekend = true }
        volg({ trainingen.waarde?.let { Triple(it, programmas.waarde.orEmpty(), vandaag) } }, { (r, p, dag) -> KalenderRekenen.programmas(r.rijen, p, dag) + r.oefeningen.map { Zoekbaar(false, it.sleutel, it.naam, it.laatste) } }) { zoekbaar = it }
        volg({ maten.waarde?.let { it.gewicht to vandaag } }, { (reeks, dag) -> Progressie.langGewicht(reeks, dag) }) { langGewicht = it }
        volg({ trainingen.waarde?.let { it.rijen to vandaag } }, { (rijen, dag) -> Progressie.langTraining(rijen, dag) }) { langTraining = it }
        // De spierenkaart heeft de oefenlijst en de tekening nodig. Lukt dat niet, dan staan de twee andere er gewoon.
        val tekening = DeelTekening(context.applicationContext)
        volg({ trainingen.waarde?.takeIf { catalogus.klaar && figuur.klaar }?.let { Triple(it, vandaag, catalogus.waarde.orEmpty() to figuur.waarde?.kaart) } }, { (r, dag, bij) ->
            DeelSoort.entries.mapNotNull { soort -> runCatching { DeelKaart.maak(soort, r.rijen, dag, bij.first, bij.second)?.let { KleineKaart(it, tekening.teken(it, 0.5f).asImageBitmap()) } }.getOrNull() }
        }) { deelKaarten = it }
    }
    private fun <B : Any, U : Any> volg(bron: () -> B?, maak: (B) -> U, zet: (U) -> Unit) = viewModelScope.launch {
        snapshotFlow(bron).filterNotNull().collectLatest { b -> withContext(Dispatchers.Default) { runCatching { maak(b) }.getOrNull() }?.let(zet) }
    }

    /** De kaart Gewicht van het hoofdscherm halen, of terugzetten. */
    fun verberg(aan: Boolean) { keuze = aan; keuzes++; stuurt = viewModelScope.launch { voorkeuren.zet(Voorkeuren.GEWICHT_VERBORGEN, JsonPrimitive(aan)).join(); overzicht.laad() } }

    // --- je doelen

    private suspend fun doelRij() = rest.lees("targets", mapOf("select" to "id,valid_from,data", "user_id" to "eq.$wie", "valid_from" to "lte.${Opmaak.vandaag()}", "order" to "valid_from.desc,id.desc", "limit" to "1")).firstOrNull()["data"]

    /** De doelen zoals ze nu in de velden horen te staan. */
    suspend fun doelInvoer(): Map<String, String> {
        val data = doelRij()
        return DoelenRegels.velden.associate { it.sleutel to Getal.veld(data[it.sleutel].getal) } + ("doel_oefening" to data["doel_oefening"].tekst.orEmpty())
    }

    /** Een nieuwe versie van de doelen; alles wat geen doel is (voedingsdoelen, velden van de coach) gaat ongewijzigd mee. */
    suspend fun bewaarDoelen(invoer: Map<String, String>) {
        val nieuw = DoelenRegels.controleer(invoer)
        val data = (doelRij() as? JsonObject).orEmpty().toMutableMap()
        data -= "authored_by"
        nieuw.forEach { (veld, w) ->
            // Een leeg doel dat er nooit was, komt er ook nu niet in.
            if (w != null || veld in data) data[veld] = when (w) { is Double -> getalJson(w); is String -> JsonPrimitive(w); else -> JsonNull }
        }
        try { rest.voegToe("targets", buildJsonObject { put("user_id", wie); put("valid_from", Opmaak.vandaag()); put("data", JsonObject(data)) }) }
        catch (f: AppFout) {
            if (Wachtrij.geenVerbinding(f) || f.status == 401) throw f
            throw AppFout(if (f.status == 403 || f.code.orEmpty().contains("KOMPAS")) t("Je doelen zelf instellen kan alleen als Kompas-lid. Vraag het anders aan je coach.") else t("Doelen opslaan is mislukt. Probeer opnieuw."), f.status)
        }
        // De doelen staan ook als lijn op de andere pagina's.
        listOf(doelen, doelRij, overzicht, gewicht).forEach { it.laad() }
    }

    // --- welk lichaam de figuur toont (lichaam-model.js): de eigen keuze bij het account, anders "Over jou", anders een
    // keuze op dit toestel, anders man

    private fun geldig(w: String?) = w?.takeIf { it == "man" || it == "vrouw" }
    private fun hier() = geldig(kern.geheugen.lees("lichaam"))

    private suspend fun leesKaart(welke: String) = kern.statisch.haal("data/spierkaart/$welke.json")?.let { withContext(Dispatchers.Default) { Spierkaart.lees(leesJson(it.readText())) } }

    private suspend fun leesLichaam(): String {
        // Een keuze die nog niet bij het account raakte: ze geldt, en gaat nu alsnog mee.
        if (kern.geheugen.lees("lichaam-wacht") != null) hier()?.let { stuurLichaam(it); return it }
        try { geldig(rest.gebruiker()["user_metadata"]["lichaam"].tekst)?.let { kern.geheugen.schrijf("lichaam", it); return it } } catch (_: AppFout) { hier()?.let { return it } }
        try { geldig(rest.lees("klant_kenmerken", mapOf("select" to "geslacht", "user_id" to "eq.$wie", "limit" to "1")).firstOrNull()["geslacht"].tekst)?.let { return it } } catch (_: AppFout) { }
        return hier() ?: "man"
    }
    private fun stuurLichaam(w: String) { kern.scope.launch { try { rest.zetVoorkeur("lichaam", w); if (hier() == w) kern.geheugen.wis("lichaam-wacht") } catch (_: AppFout) { } } }
    fun kiesLichaam(w: String) { viewModelScope.launch { leesKaart(w)?.let { figuur.zet(Figuur(w, it)); kern.geheugen.schrijf("lichaam", w); kern.geheugen.schrijf("lichaam-wacht", "ja"); stuurLichaam(w) } } }
}
