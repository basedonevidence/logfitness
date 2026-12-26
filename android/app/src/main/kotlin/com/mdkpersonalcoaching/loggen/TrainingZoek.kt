// Een oefening zoeken in de oefenlijst (ruim 6.000 oefeningen): dezelfde regels als de web-app
// (assets/features/oefening-zoek.js) en de iPhone-app (TrainingZoek.swift).
//  - Elk woord van de zoekvraag moet ergens passen: in de naam, de spiergroep, de spieren of het materiaal.
//  - Nederlandse woorden vinden de Engelse namen (halter, kabel, opdrukken ...); een woord past vanaf het begin van
//    een woord: "rug" vindt geen "shrug".
//  - De beste treffer staat bovenaan: de naam die precies klopt, dan de basisoefening met de minste woorden erbij,
//    dan wat alle woorden in de naam heeft, dan wat alleen op spier of materiaal past.
package com.mdkpersonalcoaching.loggen

import java.text.Normalizer
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.min

object TrainingZoek {
    private class Tekst(val naam: String, val naamDicht: String, val eerste: String, val hoofd: String, val erbij: String)
    private val teksten = ConcurrentHashMap<Oefening, Tekst>()
    private val accenten = Regex("\\p{M}+")
    private val geenLetter = Regex("[^a-z0-9°]+")
    private val ups = Regex("""\b(push|pull|chin|sit|step|press|muscle|get) ups\b""")

    fun plat(tekst: String): String = Normalizer.normalize(tekst, Normalizer.Form.NFD).replace(accenten, "").lowercase().replace(geenLetter, " ").trim()

    /** Wat een woord van de klant ook mag betekenen. Links het woord, rechts wat in de lijst staat. */
    private val anders: Map<String, List<String>> = mapOf(
        "halter" to listOf("dumbbell", "barbell"), "halters" to listOf("dumbbell", "barbell"), "dumbbell" to listOf("dumbbells"),
        "dumbell" to listOf("dumbbell"), "stang" to listOf("barbell", "bar"), "kabel" to listOf("cable"), "kabels" to listOf("cable"),
        "elastiek" to listOf("band"), "weerstandsband" to listOf("band"), "toestel" to listOf("machine"), "apparaat" to listOf("machine"),
        "bal" to listOf("ball", "fitnessbal"), "gewichtsschijf" to listOf("plate"), "schijf" to listOf("plate"), "lichaamsgewicht" to listOf("bodyweight"),
        "bank" to listOf("bench"), "touw" to listOf("rope"), "ringen" to listOf("ring"), "kettlebel" to listOf("kettlebell"), "chest" to listOf("borst"),
        "back" to listOf("rug"), "legs" to listOf("benen"), "glutes" to listOf("billen"), "bil" to listOf("billen"), "shoulders" to listOf("schouders"),
        "schouder" to listOf("schouders"), "arms" to listOf("armen"), "arm" to listOf("armen"), "abs" to listOf("core", "buik"),
        "buikspieren" to listOf("core", "buik"), "buik" to listOf("core", "buik"), "calves" to listOf("kuiten"), "kuit" to listOf("kuiten"),
        "neck" to listOf("nek"), "been" to listOf("benen"), "rekken" to listOf("mobiliteit", "stretch"), "stretchen" to listOf("mobiliteit", "stretch"),
        "stretching" to listOf("mobiliteit", "stretch"), "losmaken" to listOf("mobiliteit", "roll"), "mobility" to listOf("mobiliteit"),
        "opdrukken" to listOf("push up", "pushup"), "optrekken" to listOf("pull up", "pullup"), "pushup" to listOf("push up"),
        "pushups" to listOf("push up"), "pullup" to listOf("pull up"), "pullups" to listOf("pull up"), "chinup" to listOf("chin up"),
        "situp" to listOf("sit up"), "situps" to listOf("sit up"), "stepup" to listOf("step up"), "rug" to listOf("bovenrug", "onderrug", "lats"),
        "kniebuiging" to listOf("squat"), "uitvalspas" to listOf("lunge"), "roeien" to listOf("row"), "planken" to listOf("plank"),
        "lopen" to listOf("run", "lopen"), "bovenbenen" to listOf("quadriceps", "hamstrings"), "dijen" to listOf("quadriceps", "hamstrings"),
        "onderrug" to listOf("onderrug"), "bovenrug" to listOf("bovenrug"), "bicep" to listOf("biceps"), "tricep" to listOf("triceps"),
        "quads" to listOf("quadriceps"), "hams" to listOf("hamstrings"), "lat" to listOf("lats"), "onderarm" to listOf("onderarmen"),
        "bankdrukken" to listOf("bench press"), "bankdruk" to listOf("bench press"), "schouderdrukken" to listOf("shoulder press", "overhead press"),
        "drukken" to listOf("press"), "beenpers" to listOf("leg press"), "beendrukken" to listOf("leg press"), "kniebuigen" to listOf("squat"),
        "kniebuigingen" to listOf("squat"), "squatten" to listOf("squat"), "uitvalspassen" to listOf("lunge"), "deadliften" to listOf("deadlift"),
        "dippen" to listOf("dip"), "curlen" to listOf("curl"), "beenstrekken" to listOf("leg extension"), "beenbuigen" to listOf("leg curl"),
        "beenheffen" to listOf("leg raise"), "kuitheffen" to listOf("calf raise"), "heffen" to listOf("raise"), "schouderophalen" to listOf("shrug"),
        "brug" to listOf("bridge"), "bruggetje" to listOf("bridge"), "heupbrug" to listOf("glute bridge", "hip bridge"),
        "bilbrug" to listOf("glute bridge", "hip bridge"), "hangen" to listOf("hang"), "trekken" to listOf("pull"), "duwen" to listOf("push"),
        "springen" to listOf("jump"), "sprong" to listOf("jump"), "touwtjespringen" to listOf("jump rope", "rope jump"),
        "touwspringen" to listOf("jump rope", "rope jump"), "fietsen" to listOf("bike", "bicycle", "cycling"), "wandelen" to listOf("walk"),
        "sprinten" to listOf("sprint"), "zittend" to listOf("seated"), "staand" to listOf("standing"), "liggend" to listOf("lying"),
        "schuin" to listOf("incline"), "omgekeerd" to listOf("reverse"), "breed" to listOf("wide"), "smal" to listOf("close", "narrow"),
        "zijwaarts" to listOf("lateral", "side"), "eenbenig" to listOf("single leg", "one leg"), "eenarmig" to listOf("single arm", "one arm"),
        "bilspieren" to listOf("billen"), "borstspieren" to listOf("borst"), "rugspieren" to listOf("bovenrug", "onderrug", "lats"),
        "beenspieren" to listOf("benen"), "armspieren" to listOf("armen"), "schouderspieren" to listOf("schouders"), "kuitspieren" to listOf("kuiten"),
        "nekspieren" to listOf("nek"), "medicijnbal" to listOf("medicine ball"), "schuimrol" to listOf("foam roller"), "foamroller" to listOf("foam roller"),
        "gewichten" to listOf("dumbbell", "barbell", "weighted"),
    )
    private val geenEnkelvoud = setOf("lats", "hams", "abs", "delts", "plus", "bus")
    private val spierwoord = setOf("borst", "rug", "bovenrug", "onderrug", "lats", "benen", "billen", "schouders", "armen", "core", "buik", "kuiten", "nek", "quadriceps", "hamstrings", "biceps", "triceps", "onderarmen", "mobiliteit")

    /** Een meervoud vindt ook het enkelvoud: "lunges" vindt "Lunge", "crunches" vindt "Crunch". */
    private fun enkelvoud(woord: String): String = when {
        woord.length < 4 || !woord.endsWith("s") || woord.endsWith("ss") || woord in geenEnkelvoud -> ""
        listOf("ches", "shes", "xes", "sses").any(woord::endsWith) -> woord.dropLast(2)
        else -> woord.dropLast(1)
    }

    private fun tekst(o: Oefening) = teksten.getOrPut(o) {
        val en = if (o.naamEn != o.naam) o.naamEn.orEmpty() else ""
        Tekst(plat("${o.naam} $en"), plat(o.naam.replace("-", "")), plat(o.naam), plat((listOf(o.spiergroep.orEmpty()) + o.spieren).joinToString(" ")), plat((listOf(o.materiaal.orEmpty()) + o.secundair).joinToString(" ")))
    }

    private fun begint(tekst: String, woord: String) = tekst.startsWith(woord) || tekst.contains(" $woord")

    /** Hoe goed een oefening op de zoekvraag past: 0 = niet, hoger = beter. */
    private fun score(o: Oefening, vraag: String, woorden: List<String>): Double {
        val t = tekst(o)
        val aaneen = if (woorden.size > 1) vraag.replace(" ", "") else ""
        val alsEenWoord = aaneen.isNotEmpty() && (begint(t.naam, aaneen) || begint(t.naamDicht, aaneen))
        var score = 0.0; var inNaam = true; var heleWoorden = 0
        val omringd = " ${t.naam} "
        fun heelWoord(k: String) = listOf(k, "${k}s", "${k}es").any { omringd.contains(" $it ") }
        for (woord in woorden) {
            val enkel = enkelvoud(woord)
            val kandidaten = listOf(woord) + anders[woord].orEmpty() + if (enkel.isEmpty()) emptyList() else listOf(enkel) + anders[enkel].orEmpty()
            // In de naam telt het woord zoals getypt, of een vertaling die geen spierwoord is (halter → dumbbell).
            val voorNaam = kandidaten.filterIndexed { i, k -> i == 0 || k == enkel || k !in spierwoord }
            when {
                // Een spierwoord moet er als heel woord staan: "rug" vindt geen "Rugslag".
                voorNaam.any { if (it in spierwoord) heelWoord(it) else begint(t.naam, it) || begint(t.naamDicht, it) } -> {
                    score += 4
                    // Het hele woord weegt zwaarder dan het begin van een woord: "row" hoort bij "Barbell Row", niet bij "Rowing".
                    if (voorNaam.any(::heelWoord)) heleWoorden++
                }
                // Een oefening die voor die spier dient, gaat voor een oefening waar ze alleen meehelpt.
                kandidaten.any { begint(t.hoofd, it) } -> { score += 2; inNaam = false }
                kandidaten.any { begint(t.erbij, it) } -> { score += 1; inNaam = false }
                alsEenWoord -> score += 3
                else -> return 0.0
            }
        }
        // De naam die klopt of ermee begint weegt het zwaarst, ook als de klant het meervoud typte.
        val vormen = listOf(vraag, woorden.joinToString(" ") { enkelvoud(it).ifEmpty { it } })
        score += when {
            t.eerste in vormen -> 20.0
            vormen.any(t.eerste::startsWith) -> 4.2
            vormen.any { begint(t.naam, it) || begint(t.naamDicht, it) } -> 4.0
            else -> 0.0
        }
        val eigen = o.bron == null
        if (inNaam) {
            // Wie een oefening bij naam zoekt, wil eerst de basisoefening, met de minste woorden erbij.
            val gevraagd = vormen.flatMap { it.split(" ") }.toSet()
            val erbij = t.eerste.split(" ").count { it.isNotEmpty() && it !in gevraagd && enkelvoud(it) !in gevraagd }
            score += heleWoorden + (if (eigen) 3.0 else if (o.bron == "workout-guide") 1.5 else 0.0) - 0.5 * min(erbij, 6)
        } else if (eigen) score += 0.3
        // Bij gelijke stand gaat een oefening met tekening voor.
        return score + if (o.tekening.isNullOrEmpty()) 0.0 else 0.5
    }

    /** De oefeningen die passen, de beste eerst. Zonder zoekvraag blijft de volgorde van de lijst. */
    fun zoek(lijst: List<Oefening>, zoekvraag: String): List<Oefening> {
        val vraag = plat(zoekvraag).replace(ups, "$1 up")
        if (vraag.isEmpty()) return lijst
        val woorden = vraag.split(" ")
        return lijst.map { it to score(it, vraag, woorden) }.filter { it.second > 0 }
            .sortedWith(compareByDescending<Pair<Oefening, Double>> { it.second }.thenBy { it.first.naam.length }.thenBy { it.first.naam }).map { it.first }
    }
}
