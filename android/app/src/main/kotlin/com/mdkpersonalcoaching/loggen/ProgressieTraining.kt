// Progressie, Training (nrs. 16 en 26, bijgestuurd door Max op 23/12/2026): hoe vaak je per week traint, met je afspraak als
// stippellijn, en je totale volume per week. Tik op een staaf en ze wordt geel, met haar waarde erbij. Voor een Kompas-lid
// staat eronder zijn data per training en per oefening.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.dp

@Composable
fun TrainingPagina(kern: Kern, model: ProgressieModel, weg: Weg) = ProgPagina(t("Training"), weg, listOf(model.trainingen), listOf(model.overzicht, model.doelRij)) {
    val rijen = model.trainingen.waarde?.rijen ?: return@ProgPagina; val vandaag = model.vandaag
    if (rijen.isEmpty()) LeegScherm(t("Na je eerste training zie je hier hoe vaak je per week traint."), t("Naar je training")) { weg.naar(Tab.TRAINING) }
    else {
        val weken = remember(rijen, vandaag) { ProgressieDetail.weken(rijen, vandaag) }
        if (weken.isNotEmpty()) {
            // De afspraak met je coach, of hoeveel trainingen je schema telt: de server zegt welke van de twee geldt.
            val afspraak = model.overzicht.waarde?.training?.doel
            val links = Opmaak.datumInZin(weken.first().start); val rechts = if (weken.size > 1) t("deze week") else ""
            Kopje(t("Trainingen per week"))
            GroteStaven(
                weken.map { Staaf(it.aantal.toDouble(), meervoud(it.aantal, "1 training", "{n} trainingen"), ProgressieDetail.week(it.start, it.huidig), "${it.aantal}", it.huidig) },
                "${t("Trainingen per week, de laatste {n} weken", "n" to weken.size)}: ${weken.joinToString { "${it.aantal}" }}" + afspraak?.let { ". ${t("afspraak: {n} per week", "n" to Opmaak.getal(it))}" }.orEmpty(),
                links, rechts, doel = afspraak,
            )
            // Boven een staaf past bij het volume geen getal: de regel erboven zegt deze week en de hoogste week.
            val hoogste = weken.maxOf { it.volume }; val nu = weken.last()
            if (hoogste > 0) {
                Kopje(t("Totaal volume per week"))
                Uitleg(if (nu.volume == hoogste) t("deze week {kg} kg", "kg" to ProgressieDetail.heel(hoogste)) else t("deze week {kg} kg, het meest was {hoogste} kg", "kg" to ProgressieDetail.heel(nu.volume), "hoogste" to ProgressieDetail.heel(hoogste)), 2.dp)
                GroteStaven(
                    weken.map { Staaf(it.volume, "${ProgressieDetail.heel(it.volume)} kg", ProgressieDetail.week(it.start, it.huidig), nu = it.huidig) },
                    "${t("Totaal volume per week, de laatste {n} weken", "n" to weken.size)}: ${weken.joinToString { "${ProgressieDetail.heel(it.volume)} kg" }}", links, rechts,
                )
            }
        }
        val feiten = remember(rijen, vandaag, model.doelRij.waarde) {
            val dertig = Progressie.terug(vandaag, 29); val volume = rijen.filter { Progressie.datumVan(it) >= dertig }.sumOf(Progressie::volume)
            val ditJaar = rijen.count { Progressie.datumVan(it).take(4) == vandaag.take(4) }; val doel = DoelenRegels.van(model.doelRij.waarde, "doel_workouts_jaar")
            fun n(v: Double) = Opmaak.getal(v, 0)
            listOfNotNull(
                if (volume > 0) t("Totaal volume, laatste 30 dagen") to "${ProgressieDetail.heel(volume)} kg" else null,
                t("Trainingen dit jaar") to if (doel == null) n(ditJaar.toDouble()) else t("{n} van {doel}", "n" to n(ditJaar.toDouble()), "doel" to n(doel)),
            )
        }
        Feiten(feiten)
    }
    if (model.lid) TrainingData(kern, model, weg)
}
