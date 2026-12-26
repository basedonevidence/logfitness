package com.mdkpersonalcoaching.loggen

import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

/** Dezelfde verzonnen gegevens door de regels van de web-app (android/vergelijking/progressie.mjs) en door die van de app. */
@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner::class)
@org.robolectric.annotation.Config(sdk = [35], application = android.app.Application::class)
class ProgressieVergelijking {
    private val P = Progressie; private val D = ProgressieDetail; private val K = KompasData
    private fun n(v: Double?) = v?.let(Getal::kaal) ?: "null"

    @Test fun `Progressie rekent hetzelfde als de web-app`() {
        val bron = leesJson(javaClass.getResource("/progressie.json")!!.readText())
        val lijst = bron["exercises"].lijst.mapNotNull(Oefening::lees).associateBy { it.id }
        var geteld = 0
        bron["gevallen"].lijst.forEachIndexed { nr, g ->
            val vandaag = g["vandaag"].tekst!!; val trainingen = g["trainingen"].lijst; val dagboek = g["dagboek"].lijst; val metingen = g["metingen"].lijst; val eten = g["voeding"].lijst
            val uit = mutableListOf<String>()
            listOf("gewicht", "vet", "spier", "taille").forEach { veld -> uit += "$veld " + P.reeks(veld, metingen, dagboek, vandaag).joinToString(" ") { "${it.datum}=${n(it.waarde)}" } }
            val dagen = g["dagen"].getal!!.toInt(); val p = P.periode(P.reeks("gewicht", metingen, dagboek, vandaag), vandaag, dagen); val l = P.lijn(p.punten, g["doel"].getal)
            uit += "verschil $dagen ${n(p.verschil)}"
            uit += "lijn " + (l?.let { "${n(it.yLaag)} ${n(it.yHoog)} ${n(it.yDoel)} ${it.punten.joinToString(" ") { q -> "${n(q.x)},${n(q.y)}" }}" } ?: "null")
            uit += "weken " + P.weken(trainingen, vandaag).joinToString(" ") { "${it.start}:${it.aantal}:${n(it.volume)}" }
            fun w(soort: String, t: Top?) = t?.let { "$soort:${P.recordTekst(soort, it)}@${it.datum}" } ?: ""
            val per = P.perOefening(trainingen)
            P.overzicht(per, vandaag).forEach { o ->
                val waarden = listOf("gewicht", "e1rm", "volume", "reps").flatMap { listOf(w(it, o.ooit[it]), w(it, o.recent[it])) }.joinToString("|")
                val v = o.verloop?.let { "${it.status} ${n(it.eerderKg)}x${it.eerderReps} ${n(it.recentKg)}x${it.recentReps}" }
                uit += "oef ${o.sleutel}|${o.naam}|${o.gewogen}|${o.aantal}|$waarden|$v|${o.reeks.joinToString(" ") { s -> s.score?.let { "%.4f".format(Locale.ROOT, it) } ?: "null" }}"
            }
            P.nieuweRecords(per, vandaag).forEach { uit += "record ${it.naam}|${it.soort}|${P.recordTekst(it.soort, it.waarde)}|${it.datum}" }
            listOf(7, 30).forEach { d -> uit += "spieren " + P.spierSets(trainingen, lijst, P.terug(vandaag, d - 1), vandaag).joinToString(" ") { s -> "${s.label}=${n(s.sets)}#${P.niveau(s.sets, d)}(${s.oefeningen.joinToString(";") { "${it.first}:${n(it.second)}" }})" } }
            val leeg = Spierkaart.Kant(androidx.compose.ui.geometry.Rect.Zero, androidx.compose.ui.graphics.Path(), emptyList())
            DeelSoort.entries.forEach { soort ->
                uit += "kaart " + (DeelKaart.maak(soort, trainingen, vandaag, lijst, Spierkaart(leeg, leeg))?.let { k ->
                    val top = k.rijen.joinToString(";") { it.first + " " + it.second.substringBefore(" set") }
                    "${k.titel}|${k.periode}|${k.cijfers.joinToString(";") { "${it.first} ${it.second}" }}|${if (soort == DeelSoort.MAAND) "$top ${k.nieuweRecords}" else ""}|${k.records.joinToString(";") { it.joinToString("~") }}|${if (soort == DeelSoort.SPIEREN) top else ""}"
                } ?: "null")
            }
            uit += "volume " + trainingen.joinToString(" ") { n(P.volume(it)) }
            // De detailpagina's.
            fun punten(l: List<Plek>) = l.joinToString(" ") { "${n(it.x)},${n(it.y)}" }
            fun vlak(v: LijnVlak?) = v?.let { "${punten(it.lijn)}|${punten(it.punten)}|${n(it.doel?.second)}" } ?: "null"
            val doel = g["doel"].getal; val wegingen = D.metGemiddelde(P.reeks("gewicht", metingen, dagboek, vandaag))
            uit += "gemiddelde " + wegingen.joinToString(" ") { "${it.datum}=${n(it.kg)}~${n(it.gemiddelde)}" }
            listOf(30, 90, 365).forEach { d -> val x = D.gewicht(wegingen, vandaag, d); uit += "gewicht $d ${x.heel} ${n(x.verschil)} ${vlak(D.gewichtVlak(x.punten, doel))}" }
            P.overzicht(per, vandaag).forEach { o -> val waarden = D.lijn(o).map { D.waarde(o, it) }; uit += "lijn ${o.naam} ${waarden.joinToString(" ", transform = ::n)} ${vlak(D.waardeVlak(waarden, doel.takeIf { o.gewogen }))}" }
            D.records(per, vandaag).forEach { uit += "nieuw ${it.rij.naam}|${it.rij.soort}|${it.rij.datum}|${D.recordZin(it)}" }
            uit += "trainingsweken " + D.weken(trainingen, vandaag).joinToString(" ") { "${it.start}:${it.aantal}:${n(it.volume)}" }
            D.perMaand(trainingen).forEach { (maand, rijen) -> uit += "maand $maand ${rijen.joinToString(" ") { "${it.id},${it.datum},${it.naam},${it.sets},${n(it.volume)}" }}" }
            // JavaScript schrijft in een rij niets voor een getal dat er niet is.
            fun of(v: Double?) = v?.let(Getal::kaal).orEmpty()
            trainingen.forEach { t -> uit += "inhoud " + D.inhoud(t).joinToString(";") { o -> "${o.naam}|${o.cardio}|${o.van}|${o.extra}|${o.notities.joinToString("~")}|${o.sets.joinToString(" ") { "${it.nummer},${of(it.reps)},${of(it.kg)},${of(it.zwaar)},${of(it.minuten)},${of(it.km)}" }}" } }
            // De voeding over 30 dagen, 90 dagen en alles, en de lange lijnen met hun schaal.
            fun schaalVan(naam: String, waarden: List<Double?>, vanNul: Boolean) { val w = waarden.filterNotNull(); uit += "schaal $naam ${if (w.isEmpty()) "null" else P.schaal(if (vanNul) 0.0 else w.min(), w.max(), vanNul).joinToString(" ", transform = ::n)}" }
            fun macros(m: PMacros, tussen: String) = listOf(m.kcal, m.eiwit, m.kh, m.vet, m.vezels).joinToString(tussen, transform = ::n)
            val alles = P.voedingDagen(eten, vandaag); uit += "eetdagen $alles"
            listOf(30, 90, alles).distinct().filter { it > 0 }.forEach { d ->
                val staven = P.voedingStaven(eten, vandaag, d)
                uit += "eten $d ${P.voedingGemiddeld(eten, vandaag, d)?.let { macros(it, " ") }} ${staven.joinToString(" ") { "${it.start}:${macros(it.macros, "/")}:${it.gelogd}:${it.nu}:${it.nogNiet}" }}"
                schaalVan("macros $d", staven.flatMap { listOf(it.macros.eiwit, it.macros.kh, it.macros.vet, it.macros.vezels) }, true)
            }
            val lang = P.langTraining(trainingen, vandaag)
            listOf("gewicht" to P.langGewicht(P.reeks("gewicht", metingen, dagboek, vandaag), vandaag), "volume" to lang.volume, "aantal" to lang.aantal).forEach { (naam, l) ->
                uit += "lang $naam ${l.joinToString(" ") { "${it.datum}=${n(it.waarde)}" }}"; schaalVan(naam, l.map { it.waarde }, naam != "gewicht")
            }
            // De datablokken van een Kompas-lid.
            K.dagen(eten).take(3).forEach { dag ->
                val rijen = eten.filter { it["log_date"].tekst == dag }; val over = Math.floor(K.totaal(rijen, "kcal") - 900 + 0.5)
                assertEquals(if (over == 0.0) "precies je doel" else if (over > 0) "${Opmaak.getal(over, 0)} kcal boven je doel" else "nog ${Opmaak.getal(-over, 0)} kcal", K.tegenDoel(K.totaal(rijen, "kcal"), 900.0, "kcal"))
                uit += "dag $dag ${D.MACRO.joinToString(" ") { n(K.totaal(rijen, it)) }} ${n(Math.abs(over))} ${over > 0} ${K.maaltijden(rijen).joinToString(" ") { (naam, items) -> "$naam:${items.joinToString("+") { "${it.naam},${n(it.gram)},${n(it.kcal)}" }}" }}"
            }
            val sessies = trainingen.map(K::sessie); fun reeks(l: List<Punt>) = l.joinToString(" ") { "${it.datum}=${n(it.waarde)}" }
            uit += "sessies ${K.trainingen(sessies).joinToString(",") { "${it.first}:${it.second}" }} ${reeks(K.volumes(sessies))}"
            K.oefeningen(sessies).forEach { naam ->
                val (maat, beste) = K.besteSets(sessies, naam)
                uit += "beste $naam ${when (maat) { KompasData.Maat.KG -> "kg"; KompasData.Maat.MINUTEN -> "min"; else -> "reps" }} ${reeks(beste)} | ${reeks(K.volumes(sessies, naam))}"
            }
            // De regels "voeding" komen uit de staven van versie 1.0; die toont de app niet meer.
            val web = g["uit"].lijst.map { it.tekst!! }.filterNot { it.startsWith("voeding ") }
            web.zip(uit).forEach { (hoort, is_) -> assertEquals("geval $nr", hoort, is_) }
            assertEquals("geval $nr", web.size, uit.size)
            geteld += uit.size
        }
        println("$geteld uitkomsten gelijk")
    }
}
