// De meting (nr. 21): eerst enkel je gewicht. De rest van de weegschaal en je taille zitten elk achter een tik, en alles mag
// leeg blijven, ook je gewicht. Hier staan de regels en de stand van de pagina; het tekenen staat in MetingenScherm.kt.
// Bewaard wordt wat het altijd was: één rij per dag in `body_metrics`. Velden in die rij die de app niet kent (de huidplooien
// van je coach, een import) blijven staan. Zelfde velden, grenzen en teksten als metingen-model.js van de web-app.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.time.OffsetDateTime
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Wat er voor een dag bewaard is. `op`: wanneer het laatst veranderde. `wacht`: het staat enkel nog op dit toestel; `fout`: de server weigerde het. */
class MetingDag(val datum: String, val data: JsonObject, val op: String? = null, val wacht: Boolean = false, val fout: String? = null)

/** Een waarde van een vroegere dag. */
data class VorigeKeer(val datum: String, val waarde: Double)

/** Een regel in "Alle metingen". `uitDagboek`: die dag staat het gewicht enkel in het Dagboek, dus daar pas je het aan. */
class MetingRij(val datum: String, val kg: Double?, val verschil: Double?, val rest: String, val wacht: Boolean, val uitDagboek: Boolean)

object MetingRegels {
    /**
     * Eén veld, met de grenzen van de server. `kort`: de naam in een zin. `op`: het woord dat op de weegschaal zelf staat, als dat
     * een ander is. `oud`: onder welke namen dezelfde waarde in oudere rijen staat. `fout`: wat je moet typen.
     */
    class Veld(
        val sleutel: String, val min: Double, val max: Double, val naam: String, val eenheid: String, val voorbeeld: String, val fout: String,
        val kort: String = naam, val op: String = "", val oud: List<String> = emptyList(),
    )

    val gewicht = Veld("weight", 20.0, 400.0, "Gewicht", "kg", "bv. 76,5", "Typ je gewicht in kg, bijvoorbeeld 81,3.", oud = listOf("weight_kg", "gewicht_kg", "gewicht", "tanitaGewicht"))
    val taille = Veld("waist_cm", 30.0, 250.0, "Taille", "cm", "bv. 88", "Typ je taille in cm, bijvoorbeeld 88.")
    val weegschaal = listOf(
        Veld("fat_pct", 1.0, 75.0, "Vetpercentage", "%", "bv. 18,5", "Typ je vetpercentage, bijvoorbeeld 18,5.", "Vet", oud = listOf("fat_percentage", "vet_pct", "tanitaVet")),
        Veld("muscle", 5.0, 150.0, "Spiermassa", "kg", "bv. 38,2", "Typ je spiermassa in kg, bijvoorbeeld 38,2.", oud = listOf("muscle_kg", "spiermassa_kg", "tanitaSpier")),
        Veld("water_pct", 10.0, 90.0, "Lichaamswater", "%", "bv. 55", "Typ je lichaamswater in procent, bijvoorbeeld 55.", "Water", oud = listOf("tanitaWater")),
        Veld("visceral", 0.0, 60.0, "Vet rond je organen", "", "bv. 6", "Typ het cijfer van je weegschaal, bijvoorbeeld 6.", op = "Op je weegschaal: visceraal vet", oud = listOf("tanitaVisceraal")),
        Veld("bmr", 300.0, 10_000.0, "Verbruik in rust", "kcal", "bv. 1750", "Typ het aantal kcal van je weegschaal, bijvoorbeeld 1750.", op = "Op je weegschaal: BMR"),
        Veld("metabolic_age", 5.0, 120.0, "Leeftijd volgens je weegschaal", "jaar", "bv. 35", "Typ de leeftijd van je weegschaal, bijvoorbeeld 35."),
        Veld("bone_mass", 0.5, 10.0, "Botmassa", "kg", "bv. 3,1", "Typ je botmassa in kg, bijvoorbeeld 3,1."),
    )
    val velden = listOf(gewicht, taille) + weegschaal

    /** Wat er in een rij staat, onder de naam van nu of een van vroeger. */
    fun waarde(data: JsonElement?, veld: Veld): Double? = (listOf(veld.sleutel) + veld.oud).firstNotNullOfOrNull { data[it].getal }
    fun heeft(data: JsonElement?) = velden.any { waarde(data, it) != null }

    /** Zoals je het zelf zou typen: "81,3", zonder punt tussen de duizendtallen. */
    fun inVak(n: Double?): String = Getal.veld(n?.let { Math.round(it * 100) / 100.0 })
    fun toon(n: Double, veld: Veld): String = Opmaak.getal(n, 2) + when (veld.eenheid) { "" -> ""; "%" -> Opmaak.procent; else -> " " + t(veld.eenheid) }

    /** "Vet 18,5%, spiermassa 38,2 kg": wat er al staat, op één regel. */
    fun zin(data: JsonElement?, van: List<Veld> = weegschaal): String =
        van.mapNotNull { veld -> waarde(data, veld)?.let { "${t(veld.kort)} ${toon(it, veld)}".lowercase() } }.joinToString(", ").replaceFirstChar(Char::uppercase)

    sealed interface Uit {
        class Rij(val data: JsonObject) : Uit
        /** Per veld wat er moet staan. */
        class Fout(val velden: Map<String, String>) : Uit
        /** Er blijft niets over om te bewaren. */
        data object Leeg : Uit
    }

    /** De rij van een dag: wat er al stond, met wat je typte erin. Een leeg vak wist het veld; wat je niet aanraakte, blijft staan. */
    fun met(bestaand: JsonElement?, getypt: Map<String, String>, dag: String): Uit {
        val data = (bestaand as? JsonObject).orEmpty().toMutableMap(); val fouten = mutableMapOf<String, String>()
        for (veld in velden) {
            val tekst = getypt[veld.sleutel] ?: continue
            val n = DagInvoer.getal(tekst)
            if (tekst.isNotBlank() && (n == null || n < veld.min || n > veld.max)) { fouten[veld.sleutel] = t(veld.fout); continue }
            // Zonder de namen van vroeger: er mag nooit nog een tweede, oudere waarde naast staan.
            data -= (veld.oud + veld.sleutel).toSet()
            if (tekst.isNotBlank()) data[veld.sleutel] = getalJson(n!!)
        }
        if (fouten.isNotEmpty()) return Uit.Fout(fouten)
        if (!heeft(JsonObject(data))) return Uit.Leeg
        data["type"] = JsonPrimitive("tanita"); data["datum"] = JsonPrimitive(dag)
        return Uit.Rij(JsonObject(data))
    }

    /** De rijen van de server met wat nog op verbinding wacht eroverheen, één per dag, nieuwste eerst. */
    fun perDag(rijen: List<JsonElement>, wacht: List<WachtItem>): List<MetingDag> {
        val uit = linkedMapOf<String, MetingDag>()
        for (rij in rijen) { val dag = rij["log_date"].tekst ?: continue; if (dag !in uit) uit[dag] = MetingDag(dag, rij["data"] as? JsonObject ?: continue, rij["updated_at"].tekst) }
        for (item in wacht) if (item.tabel == "body_metrics" && item.dag.isNotEmpty()) uit[item.dag] = MetingDag(item.dag, item.rij["data"] as? JsonObject ?: continue, wacht = true, fout = item.fout)
        return uit.values.sortedByDescending { it.datum }
    }

    /** De laatste waarde voor deze dag. `dagen`: nieuwste eerst. */
    fun vorige(dagen: List<MetingDag>, veld: Veld, dag: String): VorigeKeer? = dagen.filter { it.datum < dag }.firstNotNullOfOrNull { d -> waarde(d.data, veld)?.let { VorigeKeer(d.datum, it) } }

    /** Alles wat je ooit mat, nieuwste eerst: ook je gewicht uit het Dagboek. Een meting wint van het Dagboek van dezelfde dag. */
    fun lijst(dagen: List<MetingDag>, dagboek: List<JsonElement>, vandaag: String): List<MetingRij> {
        val metingen = dagen.filter { it.datum <= vandaag && heeft(it.data) }.associateBy { it.datum }
        val gewogen = Progressie.reeks("gewicht", emptyList(), dagboek, vandaag).associate { it.datum to it.waarde }
        var eerder: Double? = null
        return (metingen.keys + gewogen.keys).sorted().map { dag ->
            val kg = metingen[dag]?.let { waarde(it.data, gewicht) } ?: gewogen[dag]; val was = eerder
            if (kg != null) eerder = kg
            MetingRij(dag, kg, if (kg == null || was == null) null else Math.round((kg - was) * 10) / 10.0, zin(metingen[dag]?.data, velden - gewicht), metingen[dag]?.wacht == true, dag !in metingen)
        }.reversed()
    }

    fun verschilZin(verschil: Double?): String = when {
        verschil == null -> ""
        verschil < 0 -> t("{kg} kg minder dan de vorige keer", "kg" to Opmaak.getal(-verschil))
        verschil > 0 -> t("{kg} kg meer dan de vorige keer", "kg" to Opmaak.getal(verschil))
        else -> t("Gelijk aan de vorige keer")
    }

    // --- wat je typte en nog niet bewaarde

    /** Blijft per dag op het toestel: wie even naar de app van zijn weegschaal gaat, begint niet opnieuw. */
    fun concept(getypt: Map<String, String>, op: Long) = buildJsonObject { put("op", op); put("getypt", JsonObject(getypt.mapValues { JsonPrimitive(it.value) })) }

    /**
     * Tot versie 1.0 stond er enkel de tekst van alle vakken; die vorm wordt nog gelezen. `bewaardOp`: wanneer de rij van die dag
     * laatst veranderde. Is er na het typen nog bewaard, hier of op een ander toestel, dan telt dat en is het concept voorbij.
     */
    fun leesConcept(bron: JsonElement?, bewaardOp: String?): Map<String, String> {
        val nieuw = bron["getypt"] as? JsonObject; val op = if (nieuw == null) 0L else bron["op"].getal?.toLong() ?: 0L
        val bewaard = bewaardOp?.let { runCatching { OffsetDateTime.parse(it).toInstant().toEpochMilli() }.getOrNull() ?: Long.MAX_VALUE }
        if (bewaard != null && op <= bewaard) return emptyMap()
        val namen = velden.map { it.sleutel }.toSet()
        return (nieuw ?: bron as? JsonObject).orEmpty().mapNotNull { (veld, w) -> w.tekst?.takeIf { veld in namen && (nieuw != null || it.isNotBlank()) }?.let { veld to it.take(20) } }.toMap()
    }
}

/** De metingen en het hele dagboek van de klant, nieuwste eerst, met een kopie op het toestel. Voor Meting en Progressie. */
class LichaamBron(private val kern: Kern) {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private suspend fun alles(tabel: String, kopie: String, velden: String) =
        kern.kopie.met(wie, kopie) { Rest(kern.sessie).alles(tabel, wie, mapOf("select" to velden, "log_date" to "lte.${Opmaak.vandaag()}", "order" to "log_date.desc,id.desc")) }

    suspend fun metingen(): Gelezen = alles("body_metrics", "metingen", "id,log_date,data,updated_at")
    suspend fun dagboek(): Gelezen = alles("daily_logs", "dagboek-heel", "id,log_date,data")
    /** Wat er de laatste keer op het toestel kwam, voor een scherm dat er meteen moet staan. */
    suspend fun kopieMetingen(): Gelezen? = kern.kopie.lees(wie, "metingen")
}

/** De pagina "Meting" van één dag, en de lijst van alle metingen. */
class MetingenModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val voorkeuren = Voorkeuren(kern)
    private val bron = LichaamBron(kern)
    var vandaag by mutableStateOf(Opmaak.vandaag()); private set
    var datum by mutableStateOf(vandaag); private set
    /** De metingen, van de server of uit de kopie op het toestel; null zolang ze er niet zijn. */
    private var rijen by mutableStateOf<List<JsonElement>?>(null)
    private var wacht by mutableStateOf<List<WachtItem>>(emptyList())
    /** Je gewicht kan ook in het Dagboek staan. Null zolang dat niet gelezen is. */
    private var dagboek by mutableStateOf<List<JsonElement>?>(null)
    /** Uit het Dagboek, zoals de server het uitzoekt (contract C1). */
    private var vorigGewicht by mutableStateOf<VorigeKeer?>(null)
    /** De rijen komen van de server en niet uit een kopie: pas dan weten we zeker wat er al staat. */
    private var vers = false
    /** Lezen is mislukt en er is ook geen kopie. Zonder verbinding kan invullen gewoon. */
    var fout by mutableStateOf<String?>(null); private set
    var standVan by mutableStateOf<Long?>(null); private set
    /** Wat je typte en nog niet bewaarde, per veld. */
    var getypt by mutableStateOf<Map<String, String>>(emptyMap()); private set
    /** Wat er bij een vak moet staan omdat het niet klopt. */
    var fouten by mutableStateOf<Map<String, String>>(emptyMap()); private set
    var bezig by mutableStateOf(false); private set
    private var stand by mutableStateOf<KaartStand?>(null)
    var gewichtVerborgen by mutableStateOf(voorkeuren.nu(Voorkeuren.GEWICHT_VERBORGEN).waar == true); private set
    private var taak: Job? = null

    init {
        viewModelScope.launch { kern.wachtrij.items.collect { wacht = it } }
        viewModelScope.launch { kern.wachtrij.verstuurd.collect { if ("body_metrics" in it) haal() } }
        viewModelScope.launch { kern.ververs.collect { laad() } }
    }

    private val dagen get() = MetingRegels.perDag(rijen.orEmpty(), wacht)
    private val vanDeDag get() = dagen.firstOrNull { it.datum == datum }
    val data get() = vanDeDag?.data
    /** Er is een lijst om naartoe te gaan. */
    val meer get() = !gewichtVerborgen && dagen.count { MetingRegels.heeft(it.data) } > 1

    /** Wat er in een vak staat: wat je typte, anders wat er bewaard is. */
    fun nu(veld: MetingRegels.Veld) = getypt[veld.sleutel] ?: MetingRegels.inVak(MetingRegels.waarde(data, veld))
    fun onbewaard(velden: List<MetingRegels.Veld>) = velden.any { it.sleutel in getypt }

    /** De vorige keer; van een meting en je gewicht in het Dagboek telt de laatste. */
    fun vorige(veld: MetingRegels.Veld): VorigeKeer? {
        val uitLijst = MetingRegels.vorige(dagen, veld, datum)
        return if (veld !== MetingRegels.gewicht) uitLijst else listOfNotNull(uitLijst, vorigGewicht?.takeIf { it.datum < datum }).maxByOrNull { it.datum }
    }

    /** Wat er onder de knop staat; null: er is niets bewaard voor deze dag, of je bent nog aan het typen. */
    val toon: KaartStand? get() = when {
        stand is KaartStand.Fout -> stand
        getypt.isNotEmpty() -> null
        vanDeDag?.fout != null -> KaartStand.Fout(vanDeDag?.fout.orEmpty())
        vanDeDag?.wacht == true -> KaartStand.Wacht(kern.online.value)
        vanDeDag != null -> KaartStand.Bewaard
        else -> null
    }

    /** De pagina gaat open, of komt terug naar voren. */
    fun open(dag: String) {
        vandaag = Opmaak.vandaag(); stand = null; fouten = emptyMap()
        if (dag != datum) { datum = dag; getypt = emptyMap(); vorigGewicht = null }
        laad()
        viewModelScope.launch { voorkeuren.ververs(Voorkeuren.GEWICHT_VERBORGEN); gewichtVerborgen = voorkeuren.nu(Voorkeuren.GEWICHT_VERBORGEN).waar == true }
    }

    fun laad() {
        taak?.cancel()
        taak = viewModelScope.launch {
            kern.wachtrij.koppel(); fout = null
            // Eerst wat al op het toestel staat, dan pas de server: zo staat de pagina er meteen.
            if (rijen == null) bron.kopieMetingen()?.let { rijen = it.waarde.lijst }
            haal()
            // Wat je intussen al typte, gaat voor op wat er nog van vroeger stond.
            getypt = zonderGelijk(MetingRegels.leesConcept(kern.geheugen.lees(plek())?.let(::leesJson), vanDeDag?.op) + getypt)
        }
        viewModelScope.launch { haalVorige() }
    }

    /** Voor de lijst: ook wie zich in het Dagboek weegt, vindt alles terug. */
    fun laadAlles() { open(datum); viewModelScope.launch { try { dagboek = bron.dagboek().waarde.lijst } catch (_: AppFout) { if (dagboek == null) dagboek = emptyList() } } }
    /** Null zolang er nog niets te tonen is. */
    val lijst: List<MetingRij>? by derivedStateOf { MetingRegels.lijst(dagen, dagboek.orEmpty(), vandaag).takeIf { (rijen != null && dagboek != null) || it.isNotEmpty() } }

    /** Geeft de fout terug, of null als de metingen er zijn, van de server of uit de kopie. */
    private suspend fun haal(): AppFout? = try {
        val uit = bron.metingen()
        rijen = uit.waarde.lijst; standVan = uit.standVan; vers = uit.standVan == null; fout = null; null
    } catch (f: AppFout) {
        vers = false
        if (f.status != 401 && rijen == null) fout = if (Wachtrij.geenVerbinding(f)) t("Geen verbinding. Je kunt gewoon invullen: alles vertrekt vanzelf als je weer verbinding hebt.") else t("Je metingen laden lukt even niet.")
        f
    }

    private suspend fun haalVorige() {
        val dag = datum
        try {
            val w = Api(kern.sessie).get("log/dagboek-kaart", mapOf("datum" to dag, "vandaag" to vandaag))["vorig_gewicht"]
            if (dag == datum) vorigGewicht = VorigeKeer(w["datum"].tekst ?: return, w["kg"].getal ?: return)
        } catch (_: AppFout) { /* dan telt de lijst */ }
    }

    // --- typen

    private fun plek() = "meting-$wie-$datum"
    /** Staat er weer wat er al bewaard was, dan is er niets te bewaren. */
    private fun zonderGelijk(velden: Map<String, String>) = velden.filter { (sleutel, tekst) -> tekst.trim() != MetingRegels.inVak(MetingRegels.waarde(data, MetingRegels.velden.first { it.sleutel == sleutel })) }

    fun typ(veld: MetingRegels.Veld, tekst: String) {
        getypt = zonderGelijk(getypt + (veld.sleutel to tekst)); fouten -= veld.sleutel; stand = null
        bewaarConcept()
    }

    private fun bewaarConcept() { if (getypt.isEmpty()) kern.geheugen.wis(plek()) else kern.geheugen.schrijf(plek(), MetingRegels.concept(getypt, System.currentTimeMillis()).toString()) }

    // --- bewaren

    /**
     * Bewaart alles wat voor deze dag getypt is als één meting. `hier`: de velden bij de knop waarop je tikte; enkel hun fouten
     * houden het bewaren tegen. Een ander vak dat niet klopt, blijft staan zoals je het typte.
     */
    fun bewaar(hier: List<MetingRegels.Veld>, gelukt: () -> Unit = {}) {
        if (bezig) return
        bezig = true; fouten = emptyMap(); stand = null
        viewModelScope.launch { try { if (schrijf(hier)) gelukt() } finally { bezig = false } }
    }

    private suspend fun schrijf(hier: List<MetingRegels.Veld>): Boolean {
        taak?.join()
        // Zonder de metingen van de server weten we niet wat er voor deze dag al staat. Zonder verbinding kan het niet anders.
        if (!vers) haal()?.let { f -> if (rijen == null && !Wachtrij.geenVerbinding(f)) { if (f.status != 401) stand = KaartStand.Fout(t("Bewaren lukt even niet. Probeer het zo opnieuw.")); return false } }
        val dag = datum; val stond = data
        var mee = getypt; var uit = MetingRegels.met(stond, mee, dag)
        if (uit is MetingRegels.Uit.Fout) {
            val namen = hier.map { it.sleutel }.toSet(); val mis = uit.velden
            mis.filterKeys { it in namen }.takeIf { it.isNotEmpty() }?.let { fouten = it; return false }
            mee = mee - mis.keys; uit = MetingRegels.met(stond, mee, dag)
        }
        if (uit !is MetingRegels.Uit.Rij) { fouten = mapOf(hier.first().sleutel to t(hier.first().fout)); return false }
        if (mee.isEmpty()) return true
        val bewaard = try {
            kern.wachtrij.bewaar("body_metrics", buildJsonObject { put("user_id", wie); put("log_date", dag); put("data", uit.data) })
        } catch (f: AppFout) { if (f.status != 401) stand = KaartStand.Fout(f.tekst); return false }
        // Wat de server bevestigde, staat er meteen; het opnieuw lezen van de lijst mag dan even duren.
        if (bewaard is Uitkomst.Bewaard) rijen = listOf(buildJsonObject { put("log_date", dag); put("data", uit.data); bewaard.rij["updated_at"]?.let { put("updated_at", it) } }) + rijen.orEmpty().filter { it["log_date"].tekst != dag }
        if (dag == datum) { getypt = getypt.filter { (veld, tekst) -> mee[veld] != tekst }; bewaarConcept() }
        // Progressie en het beginscherm lezen dan ook opnieuw.
        if (bewaard is Uitkomst.Bewaard) kern.wachtrij.meldVerstuurd("body_metrics")
        return true
    }
}
