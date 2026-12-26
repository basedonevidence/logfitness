// De stand van het Dagboek: de kaart van een dag, en de eerdere dagen. Elke tik gaat meteen op het toestel en dan naar de
// server (Wachtrij.dagboek, contract C2): er is geen knop Versturen en geen concept meer. De regels staan in DagboekKaart.kt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Keuzes die bij het account van de klant horen (`user_metadata`, contract C3): welke vragen op de kaart staan, het
 * gewicht verbergen. De laatst bekende stand staat ook op het toestel: een keuze geldt meteen, ook zonder verbinding, en
 * gaat mee zodra het kan. Uitloggen wist ze hier.
 */
class Voorkeuren(private val kern: Kern) {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private fun plaats(naam: String) = "voorkeur-$wie-$naam"
    private fun wacht(naam: String) = "voorkeur-wacht-$wie-$naam"

    fun nu(naam: String): JsonElement? = kern.geheugen.lees(plaats(naam))?.let(::leesJson)
    /** Koos de klant dit op dit toestel en weet de server het nog niet? */
    fun eigen(naam: String) = kern.geheugen.lees(wacht(naam)) != null

    fun zet(naam: String, waarde: JsonElement): Job {
        kern.geheugen.schrijf(plaats(naam), waarde.toString()); kern.geheugen.schrijf(wacht(naam), "ja")
        return kern.scope.launch { try { stuur(naam) } catch (_: AppFout) { /* de volgende keer dat het scherm opengaat */ } }
    }

    private suspend fun stuur(naam: String) {
        val waarde = nu(naam) ?: return
        Rest(kern.sessie).zetVoorkeur(naam, waarde)
        if (nu(naam) == waarde) kern.geheugen.wis(wacht(naam))
    }

    /** Wat de server weet. Een eigen keuze die nog moet vertrekken, geldt en gaat eerst. Lukt het niet, dan blijft alles staan. */
    suspend fun ververs(vararg namen: String) {
        try {
            namen.filter(::eigen).forEach { stuur(it) }
            val data = Rest(kern.sessie).gebruiker()["user_metadata"]
            namen.filterNot(::eigen).forEach { naam -> data[naam]?.let { kern.geheugen.schrijf(plaats(naam), it.toString()) } ?: kern.geheugen.wis(plaats(naam)) }
        } catch (_: AppFout) { }
    }

    companion object { const val VRAGEN = "dagboek_vragen"; const val GEWICHT_VERBORGEN = "gewicht_verborgen" }
}

/** Hoort deze klant bij het Kompas? De laatst bekende stand staat op het toestel, zodat het scherm niet verspringt. */
class KompasLid(private val kern: Kern) {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    val nu get() = kern.geheugen.lees("kompas-$wie") == "ja"

    suspend fun ververs(): Boolean {
        try {
            val lid = Rest(kern.sessie).roep("kompas_access_state", buildJsonObject { put("p_user_id", wie) })["enabled"].waar == true
            kern.geheugen.schrijf("kompas-$wie", if (lid) "ja" else "nee")
        } catch (_: AppFout) { }
        return nu
    }
}

/** Wat er onder de vijf figuren staat. `Wacht`: het staat op het toestel; met verbinding (`online`) proberen we het zo opnieuw. */
sealed interface KaartStand { data object Bewaard : KaartStand; data class Wacht(val online: Boolean) : KaartStand; data class Fout(val tekst: String) : KaartStand }

class DagboekModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val voorkeuren = Voorkeuren(kern)
    private val kompas = KompasLid(kern)
    var kaart by mutableStateOf(Opmaak.vandaag().let { DagKaart(it, it) }); private set
    /** De kaart van deze dag is gelezen, van de server of van het toestel. */
    var geladen by mutableStateOf(false); private set
    /** Lezen is mislukt en er is ook geen kopie. Invullen kan dan nog altijd: enkel wat je tikt, wordt bewaard. */
    var fout by mutableStateOf<String?>(null); private set
    var standVan by mutableStateOf<Long?>(null); private set
    /** Wat er onder de vijf figuren staat na een tik; null: er is op dit scherm nog niets gewijzigd. */
    var stand by mutableStateOf<KaartStand?>(null); private set
    /** Iets van versie 1.0 dat ingevuld maar nooit verstuurd is. De klant kiest zelf of het bewaard wordt. */
    var concept by mutableStateOf<Pair<String, Map<String, String>>?>(null); private set
    var gewichtVerborgen by mutableStateOf(voorkeuren.nu(Voorkeuren.GEWICHT_VERBORGEN).waar == true); private set
    var lid by mutableStateOf(kompas.nu); private set
    /** Staat het Dagboek in beeld? Zo niet, dan moet een ander scherm horen dat er iets bewaard is. */
    var inBeeld = false

    /** Per dag wat de klant op dit scherm invulde. `op`: wanneer de server het bevestigde (null: nog niet). */
    private class Eigen(val waarde: String?, var op: Int? = null)
    private val eigen = mutableMapOf<String, MutableMap<String, Eigen>>()
    private var klok = 0
    private var taak: Job? = null
    private var bezig = 0
    private var geladenOp = 0L
    private var opnieuw: Job? = null

    /** De dagen waarvan nog iets op verbinding wacht. */
    private var dagenInWacht by mutableStateOf<Set<String>>(emptySet())

    init {
        viewModelScope.launch {
            kern.wachtrij.items.collect { items ->
                dagenInWacht = items.filter { it.tabel == "daily_logs" }.map { it.dag }.toSet()
                if (stand is KaartStand.Wacht && !wachtNog && bezig == 0) stand = KaartStand.Bewaard
            }
        }
        viewModelScope.launch { kern.wachtrij.verstuurd.collect { if (inBeeld && "daily_logs" in it && bezig == 0) laad() } }
        viewModelScope.launch { kern.ververs.collect { laad() } }
    }

    /** Het Dagboek gaat open. Bleef de app over middernacht staan, dan schuiven de zeven dagen mee. */
    fun begin(dag: String) {
        val vandaag = Opmaak.vandaag()
        if (dag != kaart.datum || vandaag != kaart.vandaag) naar(dag, vandaag)
        laad()
        viewModelScope.launch { voorkeuren.ververs(Voorkeuren.VRAGEN, Voorkeuren.GEWICHT_VERBORGEN); gewichtVerborgen = voorkeuren.nu(Voorkeuren.GEWICHT_VERBORGEN).waar == true }
        viewModelScope.launch { lid = kompas.ververs() }
    }

    fun kies(dag: String) { if (dag != kaart.datum && dag <= Opmaak.vandaag()) { naar(dag, Opmaak.vandaag()); laad() } }

    /** Meteen naar de andere dag, met wat we er al van weten; de rest vult zich aan. */
    private fun naar(dag: String, vandaag: String) { kaart = metEigen(kaart.voorDag(dag, vandaag)); geladen = false; fout = null; stand = null; standVan = null }

    /** De app komt terug naar voren: na een minuut kan er op een ander toestel iets bijgekomen zijn. */
    fun hervat() { if (geladenOp > 0 && System.currentTimeMillis() - geladenOp > 60_000) laad() }

    /** Eén kopie per weekdag: de laatste zeven dagen staan zo altijd op het toestel, en er stapelt zich niets op. */
    private fun plek(dag: String) = "dagkaart-${LocalDate.parse(dag).dayOfWeek.value}"
    private fun wacht(dag: String) = DagKaart.velden(kern.wachtrij.dagboekWacht(dag))
    /** Een kaart met wat op dit toestel nog wacht, en wat de klant invulde sinds `sinds`: dat kan de server nog niet geweten hebben. */
    private fun metEigen(k: DagKaart, sinds: Int = Int.MAX_VALUE) = k.metWacht(::wacht).metVelden(eigen[k.datum].orEmpty().filterValues { it.op?.let { op -> op > sinds } ?: true }.mapValues { it.value.waarde })

    fun laad() {
        taak?.cancel()
        val dag = kaart.datum; val vandaag = kaart.vandaag; val start = ++klok
        taak = viewModelScope.launch {
            kern.wachtrij.koppel()
            // Eerst wat al op het toestel staat, dan pas de server: zo staat de kaart er meteen.
            val kopie = if (geladen) null else kern.kopie.lees(wie, plek(dag))
            val oud = DagKaart.lees(kopie?.waarde)?.takeIf { it.datum == dag }
            if (oud != null) { kaart = metEigen(oud.voorDag(dag, vandaag)); geladen = true }
            try {
                val vers = DagKaart.lees(Api(kern.sessie).get("log/dagboek-kaart", mapOf("datum" to dag, "vandaag" to vandaag))) ?: throw AppFout(t("Je dagboek laden lukt even niet. Probeer straks opnieuw."), 502)
                kaart = metEigen(vers, start); standVan = null; fout = null; geladen = true; geladenOp = System.currentTimeMillis()
                if (stand is KaartStand.Wacht && !wachtNog) stand = KaartStand.Bewaard
                bewaarKopie(vers)
                if (concept == null) zoekConcept()
            } catch (f: AppFout) {
                if (f.status == 401) return@launch
                if (oud != null || geladen) { standVan = kopie?.standVan ?: standVan; return@launch }
                // Nog nooit gezien op dit toestel: dezelfde vragen als de laatste keer, en verder leeg.
                if (kaart.vragen.isEmpty()) DagKaart.lees(kern.kopie.lees(wie, LAATSTE)?.waarde)?.let { kaart = metEigen(it.voorDag(dag, vandaag)) }
                fout = if (Wachtrij.geenVerbinding(f)) t("Geen verbinding. Je kunt gewoon invullen: alles vertrekt vanzelf als je weer verbinding hebt.") else f.tekst + " " + t("Wat je al invulde, zie je straks weer. Invullen kan wel.")
            }
        }
    }

    private suspend fun bewaarKopie(k: DagKaart) { k.alsJson().let { kern.kopie.bewaar(wie, plek(k.datum), it); if (k.datum == k.vandaag) kern.kopie.bewaar(wie, LAATSTE, it) } }

    // --- een concept van het formulier van versie 1.0

    private fun conceptPlek(dag: String) = "daglog-$wie-$dag"

    /**
     * Tot versie 1.0 bewaarde de app elke toets als concept, tot je op Versturen tikte. Bleef er de laatste dertig dagen zo
     * iets liggen, dan vraagt de kaart één keer of het bewaard mag worden: de klant verstuurde het nooit zelf.
     */
    private suspend fun zoekConcept() {
        val begin = conceptPlek("")
        for (dag in kern.geheugen.sleutels().filter { it.startsWith(begin) }.map { it.removePrefix(begin) }.sortedDescending()) {
            val velden = if (dag > kaart.vandaag || dag < Datum.plus(kaart.vandaag, -30)) emptyMap() else {
                val stond = if (dag == kaart.datum) kaart.dag else try { DagKaart.lees(Api(kern.sessie).get("log/dagboek-kaart", mapOf("datum" to dag, "vandaag" to kaart.vandaag)))?.dag ?: return } catch (_: AppFout) { return }
                DagVragen.uitConcept(kern.geheugen.lees(conceptPlek(dag))?.let(::leesJson), stond)
            }
            if (velden.isNotEmpty()) { concept = dag to velden; return }
            kern.geheugen.wis(conceptPlek(dag))
        }
    }

    /** "Bewaren" of "Weggooien". Geeft de dag waar het bij hoort: daar gaat de kaart dan naartoe. */
    fun kiesConcept(bewaren: Boolean) {
        val (dag, velden) = concept ?: return
        kern.geheugen.wis(conceptPlek(dag)); concept = null
        if (bewaren) { kies(dag); bewaar(velden) } else viewModelScope.launch { zoekConcept() }
    }

    /**
     * Antwoorden bewaren; null wist er een. De kaart toont ze meteen. Weigert de server ze, dan komt terug wat er stond en
     * zegt `stand` wat je kunt doen.
     */
    fun bewaar(velden: Map<String, String?>) {
        val dag = kaart.datum; val voor = kaart
        val nieuw = velden.filter { (veld, waarde) -> kaart.dag[veld] != waarde }
        if (nieuw.isEmpty()) return
        val mijn = eigen.getOrPut(dag) { mutableMapOf() }
        val gezet = nieuw.mapValues { Eigen(it.value) }
        mijn += gezet
        kaart = kaart.metVelden(nieuw); stand = if (kern.online.value) KaartStand.Bewaard else KaartStand.Wacht(false); bezig++
        kern.scope.launch {
            try {
                val uit = kern.wachtrij.dagboek(dag, JsonObject(nieuw.mapValues { (_, w) -> w?.let(::JsonPrimitive) ?: JsonNull }))
                val op = ++klok; gezet.values.forEach { it.op = op }
                // Wat wacht, ligt vanaf nu via de wachtrij over de kaart.
                if (uit is Uitkomst.Wacht) { mijn -= nieuw.keys.filter { mijn[it] === gezet[it] }.toSet(); if (dag == kaart.datum) stand = KaartStand.Wacht(kern.online.value); probeerStraks() }
                val k = if (dag == kaart.datum) kaart.takeIf { geladen } else DagKaart.lees(kern.kopie.lees(wie, plek(dag))?.waarde)?.takeIf { it.datum == dag }?.metVelden(nieuw)
                k?.let { bewaarKopie(it) }
            } catch (f: AppFout) {
                // Intussen opnieuw gewijzigd? Dan telt dat, en blijft het staan.
                val terug = nieuw.keys.filter { mijn[it] === gezet[it] }
                mijn -= terug.toSet()
                if (dag == kaart.datum) { kaart = kaart.metVelden(terug.associateWith { voor.dag[it] }).copy(uitToestel = kaart.uitToestel + (voor.uitToestel intersect terug.toSet())); if (f.status != 401) stand = KaartStand.Fout(f.tekst) }
            } finally {
                bezig--
                if (!inBeeld && bezig == 0) kern.wachtrij.meldVerstuurd("daily_logs")
            }
        }
    }

    /** De server had een storing: zolang de kaart openstaat, proberen we het zelf nog eens. */
    private fun probeerStraks() { opnieuw?.cancel(); opnieuw = viewModelScope.launch { delay(20_000); if (inBeeld && kern.online.value) kern.wachtrij.verstuur() } }

    // --- "Wat wil je bijhouden?"

    private val eigenVragen get() = (voorkeuren.nu(Voorkeuren.VRAGEN) as? JsonArray)?.mapNotNull { it.tekst }
    /** Wacht er van deze dag nog iets op verbinding? */
    val wachtNog get() = kaart.datum in dagenInWacht
    fun vraagAan(id: String) = kaart.vragen.any { it.id == id }
    fun vanCoach(id: String) = kaart.vragen.any { it.id == id && it.door == Gesteld.COACH }

    fun wissel(id: String) {
        if (vanCoach(id)) return
        val nieuw = DagVragen.wissel(eigenVragen, kaart.vragen, id)
        voorkeuren.zet(Voorkeuren.VRAGEN, JsonArray(nieuw.map(::JsonPrimitive)))
        kaart = kaart.copy(vragen = DagVragen.naKeuze(nieuw, kaart.vragen))
        if (geladen) viewModelScope.launch { bewaarKopie(kaart) }
    }

    private companion object { const val LAATSTE = "dagkaart-laatste" }
}

/** De eerdere dagen: een periode, 50 dagen per pagina, nieuwste eerst. */
class OverzichtModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    var van by mutableStateOf(Datum.plus(Opmaak.vandaag(), -29))
    var tot by mutableStateOf(Opmaak.vandaag())
    var toegepast by mutableStateOf(van to tot); private set
    var dagen by mutableStateOf<List<DagboekDag>>(emptyList()); private set
    var pagina by mutableStateOf(0); private set
    var heeftVolgende by mutableStateOf(false); private set
    var bezig by mutableStateOf(true); private set
    var fout by mutableStateOf<String?>(null); private set
    var standVan by mutableStateOf<Long?>(null); private set
    private var taak: Job? = null

    fun toon() {
        if (van > tot) { dagen = emptyList(); heeftVolgende = false; fout = t("Kies twee datums, met de vroegste eerst."); return }
        toegepast = van to tot
        laad(0)
    }

    fun laad(nieuw: Int = pagina) {
        taak?.cancel()
        taak = viewModelScope.launch {
            pagina = nieuw; bezig = true; fout = null
            try {
                // Eén rij extra zegt of er nog een pagina volgt.
                suspend fun lees() = JsonArray(Rest(kern.sessie).lees("daily_logs", mapOf(
                    "select" to "id,log_date,data", "user_id" to "eq.$wie", "and" to "(log_date.gte.${toegepast.first},log_date.lte.${toegepast.second})",
                    "order" to "log_date.desc,id.desc", "offset" to "${nieuw * PER_PAGINA}", "limit" to "${PER_PAGINA + 1}",
                )))
                // Van de gewone eerste pagina (de laatste 30 dagen) staat een kopie op het toestel, voor zonder verbinding.
                val gewoon = nieuw == 0 && toegepast == Datum.plus(Opmaak.vandaag(), -29) to Opmaak.vandaag()
                val uit = if (gewoon) kern.kopie.met(wie, "dagboek") { lees() } else Gelezen(lees(), null)
                val rijen = uit.waarde.lijst
                heeftVolgende = rijen.size > PER_PAGINA
                dagen = rijen.take(PER_PAGINA).map(::DagboekDag); standVan = uit.standVan
            } catch (f: AppFout) {
                if (f.status != 401) { dagen = emptyList(); heeftVolgende = false; fout = f.tekst }
            }
            bezig = false
        }
    }

    companion object { const val PER_PAGINA = 50 }
}
