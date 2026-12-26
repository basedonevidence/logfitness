// De stand van "Schema bouwen" (Kompas): de eigen schema's van de klant, de vragen voor een nieuw schema, en het schema
// in bewerking. Zelfde gang van zaken als client/kompas.js in de web-app: bewaren maakt altijd een nieuwe versie. Wat nog
// niet bewaard is, blijft op het toestel staan: wie even weggaat, vindt zijn schema terug zoals het was.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.text.Collator
import java.util.Locale
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Wat er van onder over de bouwer ligt. `fout`: het vak dat nog niet klopt; daar begint de klant. */
sealed interface KompasBlad {
    data class Schema(val fout: String? = null) : KompasBlad
    data class Training(val fout: String? = null) : KompasBlad
    data class Oefening(val sleutel: String, val fout: String? = null) : KompasBlad
    /** De oefenbibliotheek; `vervangt` is de oefening die plaats maakt. */
    data class Kiezen(val vervangt: String? = null) : KompasBlad
    data object Weggaan : KompasBlad
}

/** Wat net verwijderd is en nog terug kan. `training`: waar de klant dan weer uitkomt (leeg: waar hij is). */
class KompasWeg(val naam: String, val training: String?, val terug: (KompasConcept) -> KompasConcept)

class KompasModel(private val kern: Kern) : ViewModel() {
    enum class Stand { LADEN, FOUT, DICHT, OPEN }

    private val sessie = kern.sessie
    private val kladPlek = kladPlek(sessie.tokens?.userId.orEmpty())
    private val lid = KompasLid(kern)
    var stand by mutableStateOf(Stand.LADEN); private set
    /** Wat er op de lijst misging: laden, of een schema offline halen. */
    var fout by mutableStateOf<String?>(null); private set
    /** Per schema de nieuwste versie, het laatst bewaarde eerst. */
    var schemas by mutableStateOf<List<JsonElement>>(emptyList()); private set
    /** De oefeningen om uit te kiezen, op naam. */
    var catalogus by mutableStateOf<List<Oefening>>(emptyList()); private set
    var bezig by mutableStateOf(false); private set
    var melding by mutableStateOf<String?>(null)

    // de vragen voor een nieuw schema
    var vragen by mutableStateOf(false); private set
    var intake by mutableStateOf(KompasIntake())
    var vraagFout by mutableStateOf<String?>(null); private set
    /** Kompas is bezig met een voorstel. */
    var zoekt by mutableStateOf(false); private set
    /** De AI staat nog uit: dan staat er wat er naartoe gaat, met een knop om ze aan te zetten. */
    var aiUit by mutableStateOf(false); private set
    var aiFout by mutableStateOf<String?>(null); private set
    private var aiAanvraag: Pair<String, KompasIntake>? = null

    // de bouwer
    var concept by mutableStateOf<KompasConcept?>(null); private set
    /** Nog nooit bewaard: een nieuw schema of een voorstel. */
    var nieuw by mutableStateOf(false); private set
    /** Zoals het schema openging. Leeg bij een voorstel: dat bestaat nog nergens anders, dus weggaan vraagt het altijd. */
    private var begin by mutableStateOf<JsonObject?>(null)
    /** Is er sindsdien niets gewijzigd, dan mag je zonder vraag terug. */
    val gewijzigd by derivedStateOf { concept?.let { it.alsKlad() != begin } ?: false }
    /** De training die openstaat; leeg is het schema zelf. */
    var open by mutableStateOf<String?>(null); private set
    /** De rijen laten zich verschuiven; `verschoven` is de laatste die van plaats ging. */
    var volgorde by mutableStateOf(false)
    var verschoven by mutableStateOf<String?>(null); private set
    var bewaarFout by mutableStateOf<String?>(null); private set
    var weg by mutableStateOf<KompasWeg?>(null)
    var blad by mutableStateOf<KompasBlad?>(null)
    /**
     * Blijft hetzelfde bij een nieuwe poging met hetzelfde schema: zo wordt het nooit twee keer bewaard. Bij een wijziging
     * komt er een nieuw: kwam de vorige poging toch aan, dan zou de server anders de oude versie houden.
     */
    private var aanvraag = ""
    /** De hoeveelste keer de lijst gelezen wordt: een trager antwoord van daarvoor telt niet meer. */
    private var lezing = 0
    val training get() = concept?.trainingen?.firstOrNull { it.sleutel == open }
    /** Waar je bent: LIJST zijn je schema's, daarboven de vragen of het schema, en daarboven een training ("schema/<sleutel>"). */
    val plek get() = if (stand != Stand.OPEN) LIJST else if (concept == null) (if (vragen) VRAGEN else LIJST) else if (open == null) SCHEMA else "$SCHEMA/$open"
    /** Terug gaat hier niet zomaar: er wordt net bewaard, of er is iets te vragen. */
    val houdt get() = concept != null && (bezig || open == null && gewijzigd)

    init {
        kern.geheugen.lees(kladPlek)?.let(::leesJson)?.let { j ->
            concept = KompasConcept.lees(j["concept"]); nieuw = j["nieuw"].waar == true; begin = j["begin"] as? JsonObject
            aanvraag = j["aanvraag"].tekst ?: KompasRegels.nieuweId()
        }
    }

    // --- laden

    /** Alles opnieuw lezen. Staat er al iets, dan blijft dat staan tot er een antwoord is, en ook als dat er niet komt. */
    fun laad() {
        if (stand == Stand.FOUT) stand = Stand.LADEN
        val keer = ++lezing
        viewModelScope.launch {
            try {
                if (!lid.ververs()) { if (keer == lezing) stand = Stand.DICHT; return@launch }
                if (catalogus.isEmpty()) {
                    val naam = Collator.getInstance(Locale.forLanguageTag("nl"))
                    catalogus = kern.oefenlijst.kiesbaar()?.sortedWith { a, b -> naam.compare(a.naam, b.naam) } ?: throw AppFout(t("De oefeningen laden niet. Controleer je verbinding en probeer opnieuw."))
                }
                val gelezen = KompasRegels.laatste(try { KompasRegels.versies(sessie) } catch (_: AppFout) { throw AppFout(t("Je schema’s laden niet. Controleer je verbinding en probeer opnieuw.")) })
                if (keer == lezing) { schemas = gelezen; stand = Stand.OPEN; fout = null }
            } catch (f: AppFout) { if (keer == lezing && stand != Stand.OPEN) { stand = Stand.FOUT; fout = f.tekst } }
        }
    }

    private suspend fun bewaarRij(data: JsonObject) {
        KompasRegels.bewaar(sessie, data)
        lezing++
        schemas = listOf(buildJsonObject { put("data", data) }) + schemas.filter { it["data"]["program_id"].id != data["program_id"].id }
        // Training en het beginscherm tonen meteen het nieuwe schema.
        kern.ververs.tryEmit(Unit)
    }

    /** Offline halen of weer activeren: een nieuwe versie met de andere status. */
    fun wissel(rij: JsonElement) {
        val data = rij["data"] as? JsonObject ?: return
        if (bezig) return
        val status = if (data["status"].tekst == "pauze") "actief" else "pauze"
        bezig = true; fout = null; melding = null
        viewModelScope.launch {
            try {
                bewaarRij(JsonObject(data - "proposal").met("status" to js(status), "request_id" to js(KompasRegels.nieuweId())))
                melding = if (status == "pauze") t("Schema offline gehaald. Activeren kan altijd weer.") else t("Schema is weer actief.")
            } catch (f: AppFout) { fout = f.tekst } finally { bezig = false }
        }
    }

    // --- de vragen

    fun nieuwSchema() { vraagFout = null; aiUit = false; melding = null; fout = null; vragen = true }

    private fun gecontroleerd(): KompasIntake? = try { vraagFout = null; aiUit = false; intake.gecontroleerd() } catch (f: AppFout) { vraagFout = f.tekst; null }

    /** Zelf bouwen: één lege training per trainingsdag. */
    fun bouwZelf() {
        if (bezig) return
        val i = gecontroleerd() ?: return
        start(KompasConcept(buildJsonObject { put("program_id", KompasRegels.nieuweId()); put("program_name", ""); put("description", ""); put("status", "actief"); put("source", "kompas"); put("intake", i.alsJson()) }, (1..i.dagen).map(KompasRegels::nieuweTraining)))
    }

    /** Kompas een voorstel laten maken. Zonder antwoord blijft het nummer hetzelfde: opnieuw vragen kost geen tweede voorstel. */
    fun vraagVoorstel() {
        if (bezig) return
        val i = gecontroleerd() ?: return
        val (nummer, _) = aiAanvraag?.takeIf { it.second == i } ?: (KompasRegels.nieuweId() to i).also { aiAanvraag = it }
        val geen = t("Er kwam geen voorstel. Probeer opnieuw of bouw je schema zelf.")
        bezig = true; zoekt = true
        viewModelScope.launch {
            try {
                val uit = Api(sessie).post("ai/kompas-program", buildJsonObject { put("request_id", nummer); put("intake", i.alsJson()) }, 65)
                val schema = try { KompasRegels.klaar(KompasConcept.nieuw((uit as? JsonObject)?.met("status" to js("actief")))) } catch (_: AppFout) { throw AppFout(geen, 422) }
                aiAanvraag = null
                start(KompasConcept.nieuw(schema.met("source" to js("kompas"), "intake" to i.alsJson(), "proposal" to js("ai"))), voorstel = true)
                melding = t("Je voorstel is klaar. Kijk het na en bewaar het.")
            } catch (f: AppFout) {
                if (f.code == "AI_RESTART" || f.status != null && f.status != 409) aiAanvraag = null
                if (f.code == Advies.AI_UIT) aiUit = true
                else vraagFout = if (f.status == null) t("Er kwam geen antwoord. Controleer je verbinding en probeer opnieuw.") else if (f.status == 502 && f.code == null) geen else f.tekst
            } finally { bezig = false; zoekt = false }
        }
    }

    /** Zet de schakelaar van het MDK'tje aan en vraagt daarna meteen het voorstel. */
    fun zetAiAan() {
        if (bezig) return
        bezig = true; aiFout = null
        viewModelScope.launch {
            val gelukt = try { Toestemming.bewaar(sessie, Toestemming.VRAAG, true, Advies.UITLEG); true } catch (_: AppFout) { aiFout = t("Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw."); false }
            bezig = false
            if (gelukt) vraagVoorstel()
        }
    }

    // --- naar een ander scherm

    private fun start(k: KompasConcept, voorstel: Boolean = false) { toon(k); nieuw = true; if (voorstel) begin = null; onthoud() }
    fun bewerk(rij: JsonElement) { toon(KompasConcept.open(rij["data"])); intake = KompasIntake.lees(rij["data"]["intake"]) ?: intake }
    private fun toon(k: KompasConcept) { sluit(); concept = k; begin = k.alsKlad(); aanvraag = KompasRegels.nieuweId(); melding = null; fout = null }

    /** Terug naar de lijst. Wat nog niet bewaard is, is dan weg. */
    fun sluit() { concept = null; begin = null; nieuw = false; vragen = false; blad = null; weg = null; naar(null); kern.geheugen.wis(kladPlek) }

    fun naar(training: String?) { open = training; volgorde = false; verschoven = null; bewaarFout = null }

    /** Eén scherm terug, tot bij de lijst. */
    fun terug() = when {
        concept != null && bezig -> { }
        concept != null && open != null -> naar(null)
        concept != null -> if (gewijzigd) blad = KompasBlad.Weggaan else sluit()
        else -> vragen = false
    }

    // --- bouwen

    /** Is alles weer zoals het openging, dan is er ook niets meer te onthouden. */
    private fun onthoud() {
        val k = concept ?: return
        if (!nieuw && !gewijzigd) return kern.geheugen.wis(kladPlek)
        kern.geheugen.schrijf(kladPlek, buildJsonObject { put("concept", k.alsKlad()); begin?.let { put("begin", it) }; put("nieuw", nieuw); put("aanvraag", aanvraag) }.toString())
    }
    private fun wijzig(hoe: (KompasConcept) -> KompasConcept) {
        if (bezig) return
        val was = concept ?: return; val nu = hoe(was)
        if (nu != was) aanvraag = KompasRegels.nieuweId()
        concept = nu; bewaarFout = null; melding = null
        onthoud()
    }
    /** Hetzelfde voor de training die openstaat. */
    private fun wijzigTraining(hoe: (KompasTraining) -> KompasTraining) { val w = open ?: return; wijzig { it.met(w, hoe) } }

    fun zetSchema(veld: String, getypt: String) = wijzig { it.copy(data = it.data.met(veld to KompasRegels.lees(veld, getypt))) }
    fun zetTraining(veld: String, getypt: String) = wijzigTraining { it.copy(data = it.data.met(veld to KompasRegels.lees(veld, getypt))) }
    fun zetOefening(sleutel: String, veld: String, getypt: String) = wijzigTraining { w -> w.met(sleutel) { it.copy(data = it.data.met(veld to KompasRegels.lees(veld, getypt))) } }

    fun trainingErbij() {
        val w = KompasRegels.nieuweTraining((concept ?: return).trainingen.size + 1)
        wijzig { it.copy(trainingen = it.trainingen + w) }
        naar(w.sleutel)
    }

    private fun <T> List<T>.metErbij(plaats: Int, iets: T) = toMutableList().apply { add(plaats.coerceIn(0, size), iets) }
    private fun <T> List<T>.verplaatst(van: Int, naar: Int) = if (van in indices && naar in indices) toMutableList().apply { add(naar, removeAt(van)) } else this

    /** De training die openstaat verwijderen; zes tellen lang kan ze nog terug. */
    fun wisTraining() {
        val w = training ?: return; val plaats = concept!!.trainingen.indexOf(w)
        naar(null)
        wijzig { it.copy(trainingen = it.trainingen - w) }
        weg = KompasWeg(w.naam, null) { it.copy(trainingen = it.trainingen.metErbij(plaats, w)) }
    }

    fun wisOefening(sleutel: String) {
        val w = training ?: return; val x = w.oefeningen.firstOrNull { it.sleutel == sleutel } ?: return; val plaats = w.oefeningen.indexOf(x)
        wijzigTraining { it.copy(oefeningen = it.oefeningen - x) }
        weg = KompasWeg(x.naam, w.sleutel) { k -> k.met(w.sleutel) { it.copy(oefeningen = it.oefeningen.metErbij(plaats, x)) } }
    }

    fun zetTerug() { val w = weg ?: return; weg = null; if (w.training != null && w.training != open) naar(w.training); wijzig(w.terug) }

    fun verschuif(sleutel: String, stap: Int) {
        if (open == null) wijzig { k -> k.trainingen.indexOfFirst { it.sleutel == sleutel }.let { k.copy(trainingen = k.trainingen.verplaatst(it, it + stap)) } }
        else wijzigTraining { w -> w.oefeningen.indexOfFirst { it.sleutel == sleutel }.let { w.copy(oefeningen = w.oefeningen.verplaatst(it, it + stap)) } }
        verschoven = sleutel
    }

    /** Een gekozen oefening komt onderaan, of op de plaats van `vervangt`. Haar blad gaat open om de sets te zetten. */
    fun kies(o: Oefening, vervangt: String?) {
        val vorige = training?.oefeningen?.firstOrNull { it.sleutel == vervangt }
        val x = KompasRegels.voorschrift(o, vorige)
        wijzigTraining { w -> if (vorige == null) w.copy(oefeningen = w.oefeningen + x) else w.met(vorige.sleutel) { x } }
        blad = KompasBlad.Oefening(x.sleutel)
    }

    fun bewaar() {
        val k = concept ?: return
        if (bezig || !nieuw && !gewijzigd) return
        KompasRegels.foutPlek(k)?.let { wijsAan(it); return }
        val data = try { JsonObject(KompasRegels.klaar(k) - "proposal").met("source" to js("kompas"), "request_id" to js(aanvraag)) } catch (f: AppFout) { bewaarFout = f.tekst; return }
        bezig = true; bewaarFout = null; weg = null; volgorde = false; melding = null
        viewModelScope.launch {
            try { bewaarRij(data); sluit(); melding = t("Je schema is bewaard.") } catch (f: AppFout) { bewaarFout = f.tekst } finally { bezig = false }
        }
    }

    /** Brengt de klant naar wat er nog ontbreekt, met de melding erbij. */
    private fun wijsAan(p: KompasPlek) {
        naar(p.training); bewaarFout = p.melding
        blad = when {
            p.oefening != null -> KompasBlad.Oefening(p.oefening, p.veld)
            p.training != null -> if (p.veld == "exercises") null else KompasBlad.Training(p.veld)
            else -> if (p.veld == "workouts") null else KompasBlad.Schema(p.veld)
        }
    }

    companion object {
        const val LIJST = "lijst"; const val VRAGEN = "vragen"; const val SCHEMA = "schema"
        fun kladPlek(wie: String) = "kompas-klad-$wie"
    }
}

/** Wat Training over Kompas moet weten: hoort deze klant erbij, en ligt er nog een schema dat niet af is? */
class KompasIngangModel(private val kern: Kern) : ViewModel() {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val kompas = KompasLid(kern)
    var lid by mutableStateOf(kompas.nu); private set
    var concept by mutableStateOf(false); private set
    var klad by mutableStateOf(false); private set

    fun laad() {
        klad = kern.geheugen.lees(KompasModel.kladPlek(wie)) != null
        viewModelScope.launch {
            lid = kompas.ververs()
            if (lid) try {
                concept = Rest(kern.sessie).lees("programs", mapOf("select" to "program_id:data->>program_id,source:data->>source,status:data->>status", "user_id" to "eq.$wie", "order" to "created_at.desc,id.desc", "limit" to "500"))
                    .distinctBy { it["program_id"].id }.any { it["source"].tekst == "kompas" && it["status"].tekst == "concept" }
            } catch (_: AppFout) { }
        }
    }
}
