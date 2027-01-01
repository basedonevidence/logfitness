// De rekenregels van een training, zonder scherm en zonder netwerk. Zelfde regels als op web (set-regels.js,
// oefening-op-naam.js, volgende-training.js) en iPhone (TrainingRegels.swift):
//   - alleen ingevulde sets worden bewaard; een set waar een vak van ontbreekt, verdwijnt nooit stil: de app vraagt ernaar;
//   - wijzigt de coach het schema terwijl een training loopt, dan blijven de sets bij hun oefening;
//   - "vorige keer" is de laatste training waarin de oefening voorkomt, ook onder de naam die vroeger in het schema stond;
//   - de volgende training is die na de laatst gelogde.
package com.mdkpersonalcoaching.loggen

import java.math.BigDecimal
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Een vak van een set: welke getallen erin mogen, en wat de klant moet doen als het niet klopt (workout-validation.js). */
enum class Vak(private val min: Double, private val max: Double, val heel: Boolean = false) {
    REPS(1.0, 1000.0, true), KG(0.0, 1500.0), MIN(0.1, 1440.0), KM(0.0, 1000.0), ZWAAR(1.0, 10.0);

    val uitleg get() = when (this) {
        REPS -> t("Typ de herhalingen als een heel getal, bijvoorbeeld 10.")
        KG -> t("Typ het gewicht in kg, bijvoorbeeld 42,5.")
        MIN -> t("Typ het aantal minuten, bijvoorbeeld 20.")
        KM -> t("Typ de afstand in km, bijvoorbeeld 4,2.")
        ZWAAR -> t("Typ hoe zwaar het was, van 1 tot 10.")
    }

    /** Het getal, of niets als de tekst niet klopt. Een komma en een punt mogen allebei; een leeg vak wordt nooit stil een nul. */
    fun lees(tekst: String): Double? = Getal.lees(tekst)?.takeIf { it.isFinite() && it in min..max && (!heel || it == Math.rint(it)) }
}

/** Een begonnen set waar nog een vak van ontbreekt: `i` is de plaats in de rij, vanaf nul. */
data class HalveSet(val sleutel: String, val i: Int, val mist: Vak)

/** Eén eerdere training met deze oefening. */
class Sessieregel(val datum: String, val sets: List<JsonElement>)
class Zwaarste(val datum: String, val kg: Double, val reps: Double)

/** Eén gelogde training, enkel wat nodig is om de volgende te kiezen. */
data class TrainingLog(val datum: String, val programmaId: String, val workoutId: String)

object TrainingRegels {
    /** Het aantal sets dat het schema voor een oefening vraagt, minstens één. */
    fun aantalSets(oefening: JsonElement?) = (oefening["sets"].getal ?: 1.0).toInt().coerceIn(1, 50)

    /** De oefening op één plaats in het schema. `bekend` en `getypt` zoals bij `Slot`. */
    class InSchema(val oefening: Oefening, val bekend: Boolean, val getypt: String? = null)

    /**
     * Op haar id; anders op de naam die er getypt staat (Oefenboek.herken). Kent de app ze niet, dan blijft het die naam.
     * Zolang de oefenlijst niet geladen is, weet de app niet of een id gekend is en geldt het zoals het er staat. Het
     * schema zelf verandert nooit.
     */
    fun uitSchema(o: JsonElement?, boek: Oefenboek): InSchema {
        val id = o["exercise_id"].id.orEmpty().trim(); val naam = o["exercise_name"].tekst?.trim()?.ifEmpty { null } ?: id
        boek.lijst[id]?.let { return InSchema(it, true) }
        boek.opNaam(naam)?.let { return InSchema(it, true, naam) }
        return InSchema(Oefening(id, naam, spiergroep = o["spiergroep"].tekst ?: "overig", materiaal = o["equipment"].tekst), boek.kent(id))
    }

    // --- het schema wijzigt terwijl een training loopt

    /**
     * De oefeningen zoals de klant ze ziet: die van het schema, en daaronder wat de coach er intussen uithaalde maar de klant al
     * deed. Hun plaats is de sleutel van hun sets.
     */
    fun oefeningen(workout: Workout, concept: Concept): List<JsonElement> = workout.oefeningen + concept.plaatsen.orEmpty().filter { it.sets != null }.map { it.alsOefening }

    /**
     * Legt de training naast het schema van nu. De sets, de notitie en de wissel hangen aan een plaats ("0", "1"). Zette de coach
     * er een oefening voor, wisselde hij er twee van plaats of haalde hij er een weg, dan verhuist alles wat bij een oefening hoort
     * met haar mee. Haalde hij een oefening weg waar de klant al sets van deed, dan blijft ze onderaan staan met die sets: wat
     * gedaan is, verdwijnt nooit. Zelfde regels als `volgSchema` op web (training-staat.js) en `volg` op iPhone.
     */
    fun volg(workout: Workout, concept: Concept, boek: Oefenboek = Oefenboek()): Concept {
        val nu = workout.oefeningen.map { Plaats.van(it) }
        // Van voor de app de plaatsen bijhield: dan geldt het schema zoals het nu is.
        val toen = concept.plaatsen ?: return concept.copy(plaatsen = nu)
        if (toen.filter { it.sets == null } == nu) return concept

        // Waar staat elke oefening nu? Staat dezelfde er twee keer in, dan in dezelfde volgorde.
        val naar = arrayOfNulls<Int>(toen.size); val vrij = nu.indices.toMutableSet()
        fun koppel(van: (Int) -> String, kenmerk: (Plaats) -> String) {
            for (i in toen.indices) {
                val wie = van(i)
                if (naar[i] != null || wie.isEmpty()) continue
                naar[i] = vrij.firstOrNull { kenmerk(nu[it]) == wie }?.also { vrij -= it }
            }
        }
        fun opLijst(plek: Plaats) = uitSchema(plek.alsOefening, boek).oefening.id
        // Eerst op haar id, dan op de oefening die de lijst erbij kent (vroeger getypt, nu uit de lijst gekozen), dan op haar naam.
        koppel({ toen[it].id }, { it.id })
        koppel({ opLijst(toen[it]) }, { opLijst(it) })
        koppel({ OefeningExtra.norm(toen[it].naam) }, { OefeningExtra.norm(it.naam) })
        // En dan op de wissel: de coach zette in het schema waar de klant zelf al naar wisselde.
        koppel({ concept.wissels["$it"]?.id.orEmpty() }, { it.id })

        val plaatsen = nu.toMutableList(); val wissels = mutableMapOf<String, Wissel>()
        val sets = concept.sets.filterKeys { it.toIntOrNull() == null }.toMutableMap(); val notities = concept.notities.filterKeys { it.toIntOrNull() == null }.toMutableMap()
        for ((i, plek) in toen.withIndex()) {
            var eigen = concept.sets["$i"]; var plaats = naar[i]
            if (plaats == null) {
                // De lege sets op het einde vragen niets meer: de coach haalde de oefening weg.
                val gedaan = eigen.orEmpty().dropLastWhile { !it.begonnen }
                if (gedaan.isEmpty()) continue
                eigen = gedaan; plaats = plaatsen.size; plaatsen += plek.copy(sets = gedaan.size)
            }
            eigen?.let { sets["$plaats"] = it }
            concept.notities["$i"]?.let { notities["$plaats"] = it }
            concept.wissels["$i"]?.let { wissels["$plaats"] = it }
        }
        return concept.copy(sets = sets, notities = notities, wissels = wissels, plaatsen = plaatsen)
    }

    /** De oefeningen van vandaag (`oefeningen`) met de wissels, en wat de klant zelf toevoegde. */
    fun slots(workout: Workout, boek: Oefenboek, concept: Concept): List<Slot> = oefeningen(workout, concept).mapIndexed { i, o ->
        val schema = uitSchema(o, boek); val wissel = concept.wissels["$i"]
        Slot(
            "$i", if (wissel == null) schema.oefening else boek.lijst[wissel.id] ?: Oefening(wissel.id, wissel.naam, spiergroep = "overig", cardio = wissel.cardio),
            // Het gewicht hoort bij de oefening van het schema, niet bij die waarnaar gewisseld is.
            wissel?.origineelId, wissel?.origineelNaam, aantalSets(o), o["reps_target"].id?.ifEmpty { null }, o["weight_target_kg"].getal.takeIf { wissel == null },
            o["notes"].tekst?.trim()?.ifEmpty { null },
            bekend = if (wissel == null) schema.bekend else boek.kent(wissel.id), getypt = schema.getypt.takeIf { wissel == null },
        )
    } + concept.extra.map { Slot("x-${it.id}", boek.lijst[it.id] ?: Oefening(it.id, it.naam, spiergroep = "overig", cardio = it.cardio), extra = true, bekend = boek.kent(it.id)) }

    // --- vorige keer

    /**
     * Welke sets uit het logboek bij de oefening op deze plaats horen. Een bekende oefening telt op haar id, en ook op de
     * naam die vroeger in het schema getypt stond. Een onbekende telt enkel op exact dezelfde naam: anders toont "vorige
     * keer" de kilo's van een andere oefening zonder id.
     */
    private fun hoortBij(slot: Slot): (JsonElement) -> Boolean {
        val naam = OefeningExtra.norm(if (slot.bekend) slot.getypt else slot.oefening.naam)
        return { set -> slot.bekend && set["exercise_id"].id == slot.oefening.id || naam.isNotEmpty() && OefeningExtra.norm(set["exercise_name"].tekst) == naam }
    }

    /** Alle sessies waarin de oefening voorkomt, nieuwste eerst. De eerste is "vorige keer". */
    fun historiek(historie: List<JsonElement>, slot: Slot, zonder: String?): Sequence<Sessieregel> {
        val hoort = hoortBij(slot)
        return historie.asSequence().filter { zonder == null || it["id"].id != zonder }
            .map { rij -> Sessieregel(rij["log_date"].tekst.orEmpty(), rij["data"]["sets"].lijst.filter(hoort)) }.filter { it.sets.isNotEmpty() }
    }

    /** De zwaarste set. Bij gelijk gewicht de meeste herhalingen, dan de oudste datum. */
    fun zwaarste(sessies: List<Sessieregel>): Zwaarste? = sessies
        .flatMap { s -> s.sets.mapNotNull { set -> Zwaarste(s.datum, set["weight_kg"].getal ?: return@mapNotNull null, set["reps"].getal ?: 0.0) } }
        .minWithOrNull(compareByDescending<Zwaarste> { it.kg }.thenByDescending { it.reps }.thenBy { it.datum })

    /**
     * De grijze voorbeeldwaarden van set `i`: de overeenkomstige set van vorige keer (waren er toen minder, dan de
     * laatste), anders het doel ("8-10" wordt 8). "Hoe zwaar" nooit.
     */
    fun hint(slot: Slot, vorige: Sessieregel?, i: Int): SetInvoer {
        val v = vorige?.sets?.let { it.getOrNull(i) ?: it.lastOrNull() }
        return if (slot.cardio) SetInvoer(min = Getal.veld(v["duration_min"].getal ?: TrainingDoel.minuten(slot.repsDoel)), km = Getal.veld(afstand(v)))
        // Een doel van 0 kg is geen voorbeeld: de app vult nooit zelf 0 in.
        else SetInvoer(Getal.veld(v["reps"].getal ?: TrainingDoel.eerste(slot.repsDoel)), Getal.veld(v["weight_kg"].getal ?: slot.kgDoel?.takeIf { it > 0 }))
    }

    /** Eén tik op het nummer van een set neemt de voorbeeldwaarde over voor wat nog leeg is. */
    fun neemOver(set: SetInvoer, hint: SetInvoer): SetInvoer {
        fun kies(nu: String, voorbeeld: String) = if (nu.isBlank() && Getal.lees(voorbeeld) != null) voorbeeld else nu
        return set.copy(reps = kies(set.reps, hint.reps), kg = kies(set.kg, hint.kg), min = kies(set.min, hint.min), km = kies(set.km, hint.km))
    }

    /**
     * "Zelfde invullen": enkel de lege vakken, set per set uit de vorige keer. Waren er toen minder sets, dan telt de
     * laatste verder. "Hoe zwaar" blijft leeg: dat voel je pas vandaag.
     */
    fun zelfde(sets: List<SetInvoer>, vorige: Sessieregel?, cardio: Boolean): List<SetInvoer> {
        if (vorige == null || vorige.sets.isEmpty()) return sets
        return sets.mapIndexed { i, set ->
            val toen = vorige.sets.getOrNull(i) ?: vorige.sets.last()
            fun veld(naam: String) = Getal.veld(toen[naam].getal)
            neemOver(set, if (cardio) SetInvoer(min = veld("duration_min"), km = Getal.veld(afstand(toen))) else SetInvoer(veld("reps"), veld("weight_kg")))
        }
    }

    /** De kilometers van een gelogde set. Nul kilometer is geen afstand. */
    fun afstand(set: JsonElement?) = set["distance_km"].getal?.takeIf { it > 0 }

    // --- bewaren

    /** Elke set die begonnen is maar niet af, in de volgorde van de training. */
    fun halve(slots: List<Slot>, concept: Concept): List<HalveSet> = slots.flatMap { slot ->
        concept.sets[slot.sleutel].orEmpty().mapIndexedNotNull { i, set -> set.mist(slot.cardio)?.let { HalveSet(slot.sleutel, i, it) } }
    }

    /** De sets zoals ze bewaard worden. Gooit een fout met de oefening en de set erbij als een waarde niet klopt. */
    fun bouw(slots: List<Slot>, concept: Concept): List<JsonObject> = slots.flatMap { slot ->
        val eigen = concept.notities[slot.sleutel].orEmpty().trim()
        val vooraf = if (slot.extra) "[Extra oefening]" else slot.origineelNaam?.let { "[Gewisseld van: $it]" }.orEmpty()
        val notitie = listOf(vooraf, eigen).filter { it.isNotEmpty() }.joinToString(" ")
        concept.sets[slot.sleutel].orEmpty().withIndex().filter { it.value.ingevuld(slot.cardio) }.map { (i, set) ->
            fun lees(vak: Vak) = vak.lees(set[vak]) ?: throw AppFout(t("{naam}, set {n}. {melding}", "naam" to slot.oefening.naam, "n" to i + 1, "melding" to vak.uitleg))
            fun leesOfLeeg(vak: Vak) = if (set[vak].isBlank()) null else lees(vak)
            buildJsonObject {
                put("exercise_id", slot.oefening.id); put("exercise_name", slot.oefening.naam); put("set_num", i + 1); put("notes", notitie)
                put("original_exercise_id", slot.origineelId.orEmpty()); put("original_exercise_name", slot.origineelNaam.orEmpty())
                if (slot.cardio) {
                    put("duration_min", getalJson(lees(Vak.MIN)))
                    put("distance_km", leesOfLeeg(Vak.KM)?.takeIf { it > 0 }?.let(::getalJson) ?: JsonNull)
                } else {
                    put("reps", getalJson(lees(Vak.REPS))); put("weight_kg", getalJson(lees(Vak.KG)))
                }
                put("rpe", leesOfLeeg(Vak.ZWAAR)?.let(::getalJson) ?: JsonNull)
            }
        }
    }

    /**
     * Zolang een bijwerking onderweg is, en ook als haar antwoord wegvalt, weet het toestel niet wat er op de server staat. Dan
     * staat dit in `opgeslagen`: geen enkele training is eraan gelijk, dus er is altijd nog iets te bewaren. Dezelfde tekst als op
     * web (ONBEKEND in training-staat.js).
     */
    const val ONBEKEND = "[\"onbekend\"]"

    fun vinger(sets: List<JsonElement>) = sets.joinToString("|") { vingerafdruk(it) }

    /**
     * Zijn dit de sets van die vingerafdruk, in om het even welke volgorde? Zet de coach de oefeningen anders, dan is er aan de
     * sets niets gewijzigd.
     */
    fun zelfdeSets(sets: List<JsonElement>, afdruk: String?): Boolean {
        fun los(tekst: String) = tekst.removeSurrounding("{", "}").split("}|{").sorted()
        return afdruk != null && los(vinger(sets)) == los(afdruk)
    }

    // --- welke training is de volgende

    /** De trainingen van de klant, nieuwste eerst. Wat nog op verbinding wacht, is het laatst afgerond en staat bij dezelfde dag vooraan. */
    fun logs(server: List<JsonElement>, wacht: List<JsonElement>): List<TrainingLog> {
        // De server geeft de twee ids los terug (een lichte vraag); een rij uit de wachtrij heeft ze in `data`.
        fun log(rij: JsonElement): TrainingLog? = TrainingLog(
            rij["log_date"].tekst?.take(10) ?: return null, rij["program_id"].id ?: rij["data"]["program_id"].id ?: return null, rij["workout_id"].id ?: rij["data"]["workout_id"].id ?: return null,
        )
        return (wacht.asReversed() + server).mapNotNull(::log).sortedByDescending { it.datum }
    }

    /** De training na de laatst gelogde van dit programma, in de volgorde van het schema; zonder log de eerste. `logs` staan nieuwste eerst. */
    fun volgende(programma: Programma, logs: List<TrainingLog>): Workout? {
        val ids = programma.workouts.map { it.id }
        val laatste = logs.firstOrNull { it.programmaId == programma.id && it.workoutId in ids } ?: return programma.workouts.firstOrNull()
        return programma.workouts[(ids.indexOf(laatste.workoutId) + 1) % ids.size]
    }

    /** De dag waarop de klant deze training laatst deed. */
    fun laatst(workout: Workout, logs: List<TrainingLog>): String? = logs.filter { it.programmaId == workout.programmaId && it.workoutId == workout.id }.maxOfOrNull { it.datum }
}

object Getal {
    /** Leest wat iemand typte: komma of punt als decimaalteken. Leeg of onzin geeft niets terug. */
    fun lees(tekst: String): Double? = tekst.trim().replace(',', '.').takeIf { Regex("""-?\d+(\.\d*)?|\.\d+""").matches(it) }?.toDoubleOrNull()
    /** Wat er in een getalveld mag staan terwijl iemand typt: cijfers, en als het geen heel getal moet zijn een komma of een punt. */
    fun typ(tekst: String, heel: Boolean = false) = tekst.filter { it.isDigit() || !heel && it in ",." }.take(7)
    /** Een getal voor in een invoerveld: zonder duizendtallen, met een komma. */
    fun veld(n: Double?): String = n?.let { kaal(it).replace('.', ',') }.orEmpty()
    /** Zoals JavaScript het als tekst schrijft: 60, 107.5. */
    fun kaal(n: Double): String = BigDecimal(n.toString()).stripTrailingZeros().toPlainString().let { if (it == "-0") "0" else it }
}
