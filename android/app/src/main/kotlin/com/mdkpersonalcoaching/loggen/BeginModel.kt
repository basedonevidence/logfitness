// Wat het beginscherm toont. De server rekent, de app toont: zo geven de web-app, de iPhone-app en deze app
// altijd dezelfde cijfers.
package com.mdkpersonalcoaching.loggen

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

data class Doel(
    val soort: String, val eenheid: String?, val doel: Double, val huidig: Double?, val datum: String?, val rest: Double?,
    val richting: String?, val deel: Double?, val naam: String?, val jaar: Int?,
) {
    companion object {
        fun lees(j: JsonElement?): Doel? = Doel(
            j["soort"].tekst ?: return null, j["eenheid"].tekst, j["doel"].getal ?: return null, j["huidig"].getal, j["datum"].tekst, j["rest"].getal,
            j["richting"].tekst, j["deel"].getal, j["naam"].tekst, j["jaar"].getal?.toInt(),
        )
    }
}

/** Een klein doel van de dag of de week, onder het hoofddoel. */
data class KleinDoel(val soort: String, val huidig: Double?, val doel: Double?) {
    val deel get() = if (huidig != null && doel != null && doel > 0) (huidig / doel).coerceIn(0.0, 1.0) else 0.0

    companion object {
        fun lees(j: JsonElement?): KleinDoel? = KleinDoel(j["soort"].tekst ?: return null, j["huidig"].getal, j["doel"].getal)
    }
}

data class Doelen(val hoofddoel: Doel?, val klein: List<KleinDoel>) {
    companion object {
        fun lees(j: JsonElement?): Doelen {
            val keuze = j["beginscherm"]
            // Een server die de keuze van de coach nog niet kent: het eerste lichaams- of krachtdoel.
            if (keuze == null) return Doelen(j["doelen"].lijst.mapNotNull(Doel::lees).firstOrNull { it.soort in setOf("gewicht", "vet", "spier", "oefening") }, emptyList())
            return Doelen(Doel.lees(keuze["hoofddoel"]), keuze["klein"].lijst.mapNotNull(KleinDoel::lees))
        }
    }
}

/** De stand van vandaag op de tegels: wat al gedaan is, krijgt een vinkje. Zolang er niets geladen is, blijft de regel leeg. */
data class Dag(
    val geladen: Boolean = false, val ingevuld: Boolean = false, val getraind: Boolean = false,
    /** De naam van de volgende training. */
    val volgende: String? = null,
    /** Leeg: niets gelogd vandaag, of niet kunnen laden. */
    val kcal: Double? = null, val doelKcal: Double? = null,
) {
    val trainingTekst get() = if (!geladen) "" else if (getraind) t("Vandaag getraind") else volgende ?: t("Jouw programma’s")
    val dagboekTekst get() = if (!geladen) "" else if (ingevuld) t("Ingevuld") else t("Hoe voel je je vandaag?")
    val voedingTekst get() = when {
        !geladen -> ""
        kcal == null || kcal <= 0 -> t("Wat heb je gegeten?")
        doelKcal != null -> t("{kcal} van {doel} kcal", "kcal" to Opmaak.getal(kcal, 0), "doel" to Opmaak.getal(doelKcal, 0))
        else -> t("{kcal} kcal vandaag", "kcal" to Opmaak.getal(kcal, 0))
    }
}

/** De woorden bij een doel op het beginscherm (nr. 5: Training en Dagboek, geen workout of check-in). */
object BeginTekst {
    fun label(doel: Doel): String = when (doel.soort) {
        "gewicht" -> t("Gewicht"); "vet" -> t("Vetpercentage"); "spier" -> t("Spiermassa"); "oefening" -> doel.naam ?: t("Oefening")
        "workouts" -> t("Trainingen"); "stappen" -> t("Stappen"); else -> doel.soort
    }

    /** Onder het grote getal: bij het gewicht spreekt het voor zich, bij een ander doel staat er wat er gemeten is. Geen datum (Max, 23/12/2026). */
    fun wat(doel: Doel): String = when {
        doel.huidig == null -> t("{doel}: nog niets gelogd", "doel" to label(doel))
        doel.soort == "workouts" -> t("Trainingen dit jaar")
        else -> if (doel.soort == "gewicht") t("Huidig") else label(doel)
    }

    /** Met de richting erbij: "-2,8 kg te gaan". */
    fun teGaan(doel: Doel): String = when {
        doel.huidig == null -> ""
        doel.richting == "gehaald" -> t("Doel gehaald")
        doel.rest == null -> ""
        else -> t("{rest} te gaan", "rest" to (if (doel.richting == "omlaag") "-" else "+") + Opmaak.waarde(doel.rest, doel.eenheid))
    }

    fun label(doel: KleinDoel): String = when (doel.soort) {
        "stappen" -> t("Stappen"); "voeding" -> t("Voeding"); "workouts" -> t("Training"); "checkin" -> t("Dagboek"); else -> doel.soort
    }

    /** Niets geladen is geen nul: dan staat er "Nog niets". */
    fun stand(doel: KleinDoel): String = doel.huidig?.let { Opmaak.getal(it, 0) } ?: t("Nog niets")

    /** Voor een schermlezer, met het woord erbij: "Stappen, 6.850, van 9.000". */
    fun zin(doel: KleinDoel): String = listOf(label(doel), stand(doel), achter(doel)).joinToString(", ")

    /** Wat er onder het cijfer staat: "van 10.000", "van 2.300 kcal", "van 4 deze week", "vandaag". */
    fun achter(doel: KleinDoel): String {
        val week = doel.soort == "workouts" || doel.soort == "checkin"
        val eind = doel.doel?.let { Opmaak.getal(it, 0) } ?: return if (week) t("deze week") else if (doel.soort == "voeding") t("kcal vandaag") else t("vandaag")
        return if (doel.soort == "voeding") t("van {doel} kcal", "doel" to eind) else if (week) t("van {doel} deze week", "doel" to eind) else t("van {doel}", "doel" to eind)
    }
}

object BeginRegels {
    /**
     * Is een dag in het dagboek ingevuld? Ja zodra het gevoel (`energie`) er staat, of een ander veld dat de klant zelf
     * invulde. Enkel cijfers van het toestel tellen niet: de server onthoudt in `_gezondheid` wat het toestel schreef.
     */
    fun ingevuld(data: JsonElement?): Boolean {
        val toestel = data["_gezondheid"]["velden"]
        return (data as? JsonObject).orEmpty().any { (veld, waarde) ->
            !veld.startsWith("_") && veld != "type" && veld != "datum" && tekst(waarde).let { it.isNotEmpty() && (veld == "energie" || it != tekst(toestel[veld])) }
        }
    }

    /** Een waarde als tekst: het dagboek bewaart getallen soms als getal en soms als tekst. */
    private fun tekst(waarde: JsonElement?): String = waarde.tekst?.trim() ?: waarde.getal?.let { getalJson(it).content }.orEmpty()
}

/** De volgende training van het actieve programma: die na de laatst gelogde, of de eerste. Nieuwste rijen eerst. */
fun volgendeWorkout(programmas: List<JsonElement>, logs: List<JsonElement>): String? {
    val actief = programmas.map { it["data"] }.distinctBy { it["program_id"].tekst }.firstOrNull { it["status"].tekst?.lowercase() == "actief" } ?: return null
    val workouts = actief["workouts"].lijst
    val ids = workouts.map { it["workout_id"].tekst }
    val laatste = logs.map { it["data"] }.firstOrNull { it["program_id"].tekst == actief["program_id"].tekst && it["workout_id"].tekst in ids.filterNotNull() }
    val plek = if (laatste == null) 0 else (ids.indexOf(laatste["workout_id"].tekst) + 1) % workouts.size
    return workouts.getOrNull(plek)?.let { it["workout_name"].tekst ?: it["workout_id"].tekst }
}

data class BeginStand(
    val doelen: Doelen? = null, val dag: Dag = Dag(),
    /** De training die op dit toestel bezig is (OpenTraining.kt). */
    val open: OpenTraining? = null,
    val geladen: Boolean = false, val fout: String? = null, val bezig: Boolean = false,
    /** Zonder verbinding: van wanneer de doelen en de stand van de dag zijn (kopie op het toestel). Leeg: vers. */
    val standVan: Long? = null,
)

class BeginModel(private val kern: Kern) : ViewModel() {
    private val sessie = kern.sessie
    private val _stand = MutableStateFlow(BeginStand())
    val stand: StateFlow<BeginStand> = _stand.asStateFlow()
    private var taak: Job? = null
    /** Er kwam iets bij terwijl er al geladen werd: daarna nog één keer. */
    private var nogEens = false
    /** Het oudste tijdstip van een kopie die dit laden gebruikte. */
    private var kopieVan: Long? = null
    /**
     * Hoe hoog de kaart met het hoofddoel vorige keer was (dp). Zolang ze laadt, houdt ze die plaats vrij: zo staan de tegels
     * eronder meteen waar ze horen. Een vorige versie van de app zette er nog een woord achter.
     */
    var kaart = kern.geheugen.lees(KAART)?.substringBefore(' ')?.toFloatOrNull() ?: 0f; private set

    fun onthoud(hoogte: Float) { if (hoogte != kaart) { kaart = hoogte; kern.geheugen.schrijf(KAART, "$hoogte") } }

    fun laad() {
        if (taak?.isActive == true) { nogEens = true; return }
        taak = viewModelScope.launch {
            _stand.update { it.copy(bezig = true) }
            try {
                do {
                    nogEens = false; kopieVan = null
                    zoekOpen()
                    coroutineScope { launch { laadDoelen() }; launch { laadDag() } }
                    // De namen van de trainingen staan nu zeker op het toestel, ook bij de allereerste keer.
                    zoekOpen()
                    _stand.update { it.copy(standVan = kopieVan) }
                } while (nogEens)
            } finally { _stand.update { it.copy(bezig = false) } }
        }
    }

    /** Leest alleen het toestel: een begonnen training staat er ook zonder verbinding meteen. */
    private suspend fun zoekOpen() { val open = OpenTraining.zoek(kern); _stand.update { it.copy(open = open) } }

    /** Lezen met een kopie op het toestel als vangnet: zonder verbinding de laatst geladen stand. */
    private suspend fun metKopie(wie: String, sleutel: String, laad: suspend () -> JsonElement): JsonElement = noteer(kern.kopie.met(wie, sleutel, laad))
    private fun noteer(uit: Gelezen): JsonElement { uit.standVan?.let { kopieVan = minOf(kopieVan ?: it, it) }; return uit.waarde }

    private suspend fun laadDoelen() {
        val wie = sessie.tokens?.userId ?: return
        try {
            val doelen = Doelen.lees(metKopie(wie, "begin-doelen") { Api(sessie).get("log/doelen", mapOf("vandaag" to Opmaak.vandaag())) })
            _stand.update { it.copy(doelen = doelen, geladen = true, fout = null) }
        } catch (fout: AppFout) {
            when (fout.status) {
                401 -> Unit
                404 -> _stand.update { it.copy(doelen = null, geladen = true, fout = null) }
                else -> _stand.update { it.copy(geladen = true, fout = fout.tekst) }
            }
        }
    }

    /** Lukt een deel niet, dan houdt de tegel wat er stond of toont hij zijn gewone regel, nooit een nul. */
    private suspend fun laadDag() = coroutineScope {
        val wie = sessie.tokens?.userId ?: return@coroutineScope
        val vandaag = Opmaak.vandaag()
        val rest = Rest(sessie)
        suspend fun rijen(tabel: String, volgorde: String, aantal: Int, velden: String) = try {
            metKopie(wie, "begin-$tabel") { JsonArray(rest.lees(tabel, mapOf("select" to velden, "user_id" to "eq.$wie", "order" to volgorde, "limit" to "$aantal"))) }.lijst
        } catch (_: AppFout) { null }
        val daily = async { rijen("daily_logs", "log_date.desc", 7, "id,log_date,data") }
        val logs = async { rijen("workout_logs", "log_date.desc,id.desc", 30, "id,log_date,data") }
        // Dezelfde kopie als het tabblad Training: daar haalt OpenTraining de naam van een begonnen training.
        val programmas = async { try { noteer(kern.programmas(wie)).lijst } catch (_: AppFout) { null } }
        // Dezelfde kopie als het tabblad Voeding, en wat nog op verbinding wacht telt mee: zo staat er hetzelfde getal.
        val voeding = async {
            try {
                val dag = metKopie(wie, "voeding-$vandaag") { Api(sessie).get("log/voeding-dag", mapOf("datum" to vandaag)) }
                VoedingDag.lees(dag, vandaag)?.let { d -> d.met(wachtendeVoeding(kern.wachtrij.items.value, vandaag, d.rijen)) }
            } catch (_: AppFout) { null }
        }
        val oud = _stand.value.dag
        val v = voeding.await(); val l = logs.await(); val p = programmas.await(); val d = daily.await()
        // Wat zonder verbinding ingevuld is en nog wacht, telt mee: een hele dag, of enkele velden van een dag.
        val wacht = kern.wachtrij.wachtend("daily_logs", vandaag).any { BeginRegels.ingevuld(it.rij["data"]) || BeginRegels.ingevuld(it.rij["velden"]) }
        val nieuw = Dag(
            geladen = true,
            ingevuld = wacht || d?.any { it["log_date"].tekst == vandaag && BeginRegels.ingevuld(it["data"]) } ?: oud.ingevuld,
            getraind = l?.any { it["log_date"].tekst == vandaag } ?: oud.getraind,
            volgende = if (l != null && p != null) volgendeWorkout(p, l) else oud.volgende,
            kcal = if (v == null) oud.kcal else if (v.rijen.isEmpty()) null else v.stand.kcal.gegeten,
            doelKcal = if (v == null) oud.doelKcal else v.stand.kcal.doel,
        )
        _stand.update { it.copy(dag = nieuw) }
    }

    private companion object { const val KAART = "begin-kaart" }
}
