// De training die op dit toestel bezig is, voor de tegel Training op het beginscherm. Zelfde regel als op web
// (open-training-model.js) en iPhone (OpenTraining.swift): minstens één ingevuld vak (herhalingen, kg, minuten of
// kilometers), laatst gewijzigd minder dan 24 uur geleden en nog niet bewaard. Een training die zonder verbinding
// afgerond is, staat in de wachtrij en is dus niet meer bezig, tenzij de klant er daarna nog iets aan wijzigde. Viel het
// antwoord op een bijwerking weg, dan weet het toestel niet wat er bewaard is, en staat ze weer als bezig.
//
//     val bezig = OpenTraining.zoek(kern)
//     if (bezig != null) tegel(bezig.naam, bezig.regel) { naar de plek bezig.pad op het tabblad Training }
//     else tegel zoals nu, naar de programma's                       // "Full Body B", "Bezig, 1 van 18 sets"
//
// `zoek` leest alleen wat op het toestel staat (geen verbinding nodig) en is snel genoeg om bij elk laden te roepen.
package com.mdkpersonalcoaching.loggen

import java.time.Instant
import java.time.ZoneId

data class OpenTraining(
    val programmaId: String, val workoutId: String,
    /** De dag waarop de training begon. Haar sets staan onder die dag, ook als het intussen na middernacht is. */
    val datum: String,
    val naam: String,
    /** Sets waar herhalingen en kg allebei staan (cardio: de minuten), en alle sets van de training zoals ze nu op het toestel staat. */
    val gedaan: Int, val totaal: Int,
    val gewijzigd: Long,
) {
    /** "Bezig, 1 van 18 sets" */
    val regel get() = if (totaal == 1) t("Bezig, {n} van 1 set", "n" to gedaan) else t("Bezig, {n} van {totaal} sets", "n" to gedaan, "totaal" to totaal)
    /** Het pad op het tabblad Training (Navigatie.kt): opent deze training, met haar eigen datum. */
    val pad get() = listOf(programmaId, workoutId, datum)

    /** Een concept op het toestel. `plaats` is "<programma>-<training>", zoals in de sleutel. */
    class Gevonden(val plaats: String, val datum: String, val concept: Concept)

    companion object {
        /** Hoe lang een training open blijft staan na de laatste wijziging. */
        const val DUUR = 24 * 3600_000L

        /** De laatst gewijzigde open training van wie aangemeld is, of niets. */
        suspend fun zoek(kern: Kern, nu: Long = System.currentTimeMillis()): OpenTraining? {
            val wie = kern.sessie.tokens?.userId?.ifEmpty { null } ?: return null
            // Van voor versie 1.1 weet een concept niet dat het zonder verbinding afgerond is: dan zegt de wachtrij het
            // zelf, zolang het wacht en ook nadat ze het verstuurde. Ook een training die nu voor het eerst vertrekt, staat er al in.
            val open = concepten(kern.geheugen, wie).filter {
                isOpen(it, nu) && (it.concept.ingediend != null || it.concept.opgeslagen == TrainingRegels.ONBEKEND || !kern.wachtrij.kent(it.concept.aanvraag))
            }
            // Geen begonnen training: de programma's hoeven niet gelezen te worden.
            if (open.isEmpty()) return null
            return kies(open, Programma.lijst(kern.kopie.lees(wie, "programmas")?.waarde.lijst), nu)
        }

        /** Alles wat er van deze klant aan trainingen op het toestel staat. De ids mogen zelf streepjes bevatten. */
        fun concepten(geheugen: Geheugen, wie: String): List<Gevonden> {
            val begin = Concept.voorvoegsel(wie)
            return geheugen.sleutels().filter { it.startsWith(begin) }.mapNotNull { sleutel ->
                val (plaats, datum) = Regex("""(.+)-(\d{4}-\d{2}-\d{2})""").matchEntire(sleutel.removePrefix(begin))?.destructured ?: return@mapNotNull null
                Gevonden(plaats, datum, Concept.lees(geheugen.lees(sleutel)) ?: return@mapNotNull null)
            }
        }

        /**
         * Mag deze training verdergaan? Een concept van voor versie 1.1 heeft geen tijdstip: dan telt alleen dat van
         * vandaag, want ouder dan een dag kan dat niet zijn.
         */
        fun isOpen(g: Gevonden, nu: Long): Boolean {
            val c = g.concept
            if (!c.begonnen) return false
            if (c.afgerondId != null) { if (c.opgeslagen != TrainingRegels.ONBEKEND) return false }
            else if (c.ingediend != null && (c.gewijzigd ?: 0) <= c.ingediend) return false
            return if (c.gewijzigd != null) nu - c.gewijzigd < DUUR else g.datum == "${Instant.ofEpochMilli(nu).atZone(ZoneId.of("Europe/Brussels")).toLocalDate()}"
        }

        /** De keuze zelf. Staan er meer open, dan die waar de klant het laatst mee bezig was. */
        fun kies(concepten: List<Gevonden>, programmas: List<Programma>, nu: Long): OpenTraining? {
            val trainingen = programmas.flatMap { it.workouts }
            return concepten.filter { isOpen(it, nu) }.mapNotNull { g ->
                val w = trainingen.firstOrNull { "${it.programmaId}-${it.id}" == g.plaats } ?: return@mapNotNull null
                val (gedaan, totaal) = tel(w, g.concept)
                OpenTraining(w.programmaId, w.id, g.datum, w.naam, gedaan, totaal, g.concept.gewijzigd ?: 0)
            }.maxWithOrNull(compareBy({ it.gewijzigd }, { it.datum }))
        }

        /** Hoeveel sets er staan, en hoeveel er in de training zitten: die van het schema, wat de klant er zelf bij zette en zijn extra oefeningen. */
        fun tel(workout: Workout, concept: Concept): Pair<Int, Int> {
            // Wijzigde de coach het schema intussen, dan tellen de sets bij hun oefening, zoals op het scherm van de training zelf.
            val nu = TrainingRegels.volg(workout, concept)
            val rijen = TrainingRegels.oefeningen(workout, nu).mapIndexed { i, o -> nu.sets["$i"].orEmpty() to TrainingRegels.aantalSets(o) } + nu.extra.map { nu.sets["x-${it.id}"].orEmpty() to 1 }
            return rijen.sumOf { (sets, _) -> sets.count(SetInvoer::volledig) } to rijen.sumOf { (sets, schema) -> maxOf(schema, sets.size) }
        }
    }
}
