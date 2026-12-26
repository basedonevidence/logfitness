// Het figuur dat een oefening zonder eigen video voordoet (data/exercise-anim/<art>.json): eigen werk van MDK, met de
// beelden van de begin- naar de eindhouding. Ze spelen heen en terug, met een korte rust op elk uiteinde. Zelfde bestanden
// en zelfde tempo als op web (oefenanimatie.js) en op de iPhone (TrainingTekening.swift).
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import kotlinx.serialization.json.JsonElement

/** `links`, `boven` en `zijde`: het vierkant waarin de beelden getekend zijn. */
class OefenFiguur private constructor(val links: Float, val boven: Float, val zijde: Float, val beelden: List<Path>) {
    /** Eén keer heen en terug: het eerste en het laatste beeld staan er telkens twee keer, als rust. */
    val beurt = beelden.indices.flatMap { i -> List(if (i == 0 || i == beelden.lastIndex) 2 else 1) { i } }.let { it + it.reversed() }

    companion object {
        /** Zo lang blijft één beeld staan, in ms. */
        const val BEELD = 110
        private val naam = Regex("[a-z0-9]+(-[a-z0-9]+)*")

        fun pad(art: String?) = art?.takeIf(naam::matches)?.let { "data/exercise-anim/$it.json" }

        /** Niets als het bestand niet klopt. */
        fun lees(j: JsonElement?): OefenFiguur? {
            val vak = j["vb"].lijst.mapNotNull { it.getal?.toFloat() }; val beelden = j["f"].lijst.mapNotNull { it.tekst }
            if (vak.size != 3 || vak[2] <= 0f || beelden.size !in 2..24) return null
            return runCatching { OefenFiguur(vak[0], vak[1], vak[2], beelden.map { PathParser().parsePathString(it).toPath().apply { fillType = PathFillType.EvenOdd } }) }.getOrNull()
        }
    }
}

/** Voor een schermlezer staat er niets: de naam en de spieren staan eronder. */
@Composable
fun Figuur(figuur: OefenFiguur, modifier: Modifier = Modifier) {
    // Wie animaties op zijn toestel uitzet: dan blijft de overgang op haar einde staan, en dat is de beginhouding.
    val deel = rememberInfiniteTransition(label = "figuur").animateFloat(0f, 1f, infiniteRepeatable(tween(figuur.beurt.size * OefenFiguur.BEELD, easing = LinearEasing)), label = "deel")
    val beeld by remember(figuur) { derivedStateOf { figuur.beurt[(deel.value * figuur.beurt.size).toInt().coerceIn(figuur.beurt.indices)] } }
    Canvas(modifier) {
        val maat = size.minDimension / figuur.zijde
        withTransform({ translate((size.width - size.minDimension) / 2, (size.height - size.minDimension) / 2); scale(maat, maat, Offset.Zero); translate(-figuur.links, -figuur.boven) }) { drawPath(figuur.beelden[beeld], Kleur.tekst) }
    }
}
