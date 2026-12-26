// De deelkaarten van Progressie, zoals deelkaart-model.js (wat erop staat) en deelkaart.js (hoe ze getekend wordt): een
// afbeelding van 1080 × 1350, en het blad om ze te delen (de knoppen staan in ProgressieDeelWegen.kt). Zelfde maten en
// teksten als de web-app; een tekst staat op zijn basislijn.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.res.ResourcesCompat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlin.math.min
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement

enum class DeelSoort(val bestand: String) {
    MAAND("mijn-maand"), RECORDS("records"), SPIEREN("spieren");
    /** Op de keuze bovenaan. */
    val naam get() = when (this) { MAAND -> t("Mijn maand"); RECORDS -> t("Records"); SPIEREN -> t("Spieren") }
}

/** Wat er op een kaart staat. `records`: per record de naam, de waarde, wat voor record het is en de dag. */
class DeelKaart(
    val soort: DeelSoort, val titel: String, val periode: String, val cijfers: List<Pair<String, String>> = emptyList(), val rijen: List<Pair<String, String>> = emptyList(),
    val nieuweRecords: Int = 0, val records: List<List<String>> = emptyList(), val niveaus: Map<String, Int> = emptyMap(), val kaart: Spierkaart? = null,
) {
    /** Hoe een schermlezer en het deelmenu de kaart noemen. */
    val hardop get() = "$titel, $periode"
    companion object {
        /** `null` als er voor die kaart niets te tonen is. */
        fun maak(soort: DeelSoort, rijen: List<JsonElement>, tot: String, catalogus: Map<String, Oefening>, kaart: Spierkaart?): DeelKaart? {
            val van = Progressie.terug(tot, 29); val records = Progressie.nieuweRecords(Progressie.perOefening(rijen), tot)
            val perOefening = linkedMapOf<String, Int>(); var trainingen = 0; var sets = 0; var volume = 0.0
            for (rij in rijen) if (Progressie.datumVan(rij) in van..tot) {
                var geteld = 0; var getild = 0.0
                for (set in Progressie.setsVan(rij)) {
                    // Een cardio-set (minuten in plaats van herhalingen) telt als set, zonder getild gewicht.
                    val cardio = (set["duration_min"].getal ?: 0.0) > 0
                    if (!cardio && ((Progressie.reps(set) ?: 0.0) <= 0 || (Progressie.kg(set) ?: 0.0) < 0)) continue
                    geteld++
                    if (!cardio) getild += Progressie.setVolume(set)
                    val naam = (set["exercise_name"].tekst?.ifEmpty { null } ?: set["exercise_id"].id).orEmpty().trim()
                    if (naam.isNotEmpty()) perOefening.merge(naam, 1, Int::plus)
                }
                // Per training afgerond, zoals op de pagina Training: anders staat er op de kaart net een ander getal.
                if (geteld > 0) { trainingen++; sets += geteld; volume += Progressie.rond(getild) }
            }
            if (trainingen == 0) return null
            fun dag(iso: String) = LocalDate.parse(iso).format(DateTimeFormatter.ofPattern("d MMMM", Taal.locale))
            val periode = t("{van} tot {tot} {jaar}", "van" to dag(van), "tot" to dag(tot), "jaar" to tot.take(4))
            return when (soort) {
                DeelSoort.MAAND -> DeelKaart(
                    soort, t("Mijn maand"), periode,
                    listOf("$trainingen" to if (trainingen == 1) t("training") else t("trainingen"), "$sets" to if (sets == 1) "set" else "sets", ProgressieDetail.heel(volume) to t("kg getild")),
                    perOefening.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenComparing({ it.key }, Progressie.op)).take(3).map { it.key to Progressie.setsTekst(it.value.toDouble()) },
                    records.size,
                )
                DeelSoort.RECORDS -> if (records.isEmpty()) null else DeelKaart(soort, t("Nieuwe records"), periode, records = records.take(4).map {
                    listOf(it.naam, Progressie.recordTekst(it.soort, it.waarde), Progressie.soortLabel(it.soort), dag(it.datum))
                })
                DeelSoort.SPIEREN -> {
                    val spieren = if (kaart == null || catalogus.isEmpty()) emptyList() else Progressie.spierSets(rijen, catalogus, van, tot).filter { it.sets > 0 }
                    if (spieren.isEmpty()) null else DeelKaart(
                        soort, t("Mijn spieren"), periode, rijen = spieren.take(3).map { t(it.label) to Progressie.setsTekst(it.sets) }, niveaus = spieren.associate { it.spier to Progressie.niveau(it.sets, 30) }, kaart = kaart,
                    )
                }
            }
        }
    }
}

/** Tekent een kaart zoals tekenDeelkaart in deelkaart.js. */
class DeelTekening(private val context: Context) {
    private val groot = ResourcesCompat.getFont(context, R.font.bebas_neue)!!
    private val letter = ResourcesCompat.getFont(context, R.font.hanken)!!
    private val dim = 0xFFA3A3A3.toInt(); private val tekst = 0xFFF4F4F4.toInt(); private val accent = 0xFFF9D441.toInt(); private val lijn = 0xFF2B2B2B.toInt(); private val achter = 0xFF0F0F0F.toInt()

    private fun pen(font: Typeface, maat: Float, gewicht: Int = 400) = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = font; textSize = maat; if (font === letter) fontVariationSettings = "'wght' $gewicht" }
    private fun kop(maat: Float) = pen(groot, maat)
    private fun gewoon(maat: Float, gewicht: Int = 400) = pen(letter, maat, gewicht)
    private fun vlak(kleur: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = kleur }
    private fun Canvas.schrijf(s: String, pen: Paint, kleur: Int, x: Float, y: Float, rechts: Boolean = false, spatie: Float = 0f) {
        pen.color = kleur; pen.letterSpacing = spatie / pen.textSize; drawText(s, if (rechts) x - pen.measureText(s) else x, y, pen)
    }
    /** De letter krimpt per 2 punten tot de regel past. */
    private fun passend(s: String, ruimte: Float, maat: Float, minimum: Float = 0.5f, maak: (Float) -> Paint): Paint {
        var m = maat
        while (maak(m).measureText(s) > ruimte && m - 2 > maat * minimum) m -= 2
        return maak(m)
    }

    /** `deel`: 1 is de afbeelding om te delen. Voor een kleine kaart op het scherm volstaat minder. */
    fun teken(k: DeelKaart, deel: Float = 1f): Bitmap = Bitmap.createBitmap((B * deel).toInt(), (H * deel).toInt(), Bitmap.Config.ARGB_8888).also { beeld ->
        val c = Canvas(beeld).apply { scale(deel, deel) }
        c.drawColor(achter); c.drawRect(0f, 0f, B, 10f, vlak(accent))
        val logo = BitmapFactory.decodeResource(context.resources, R.drawable.logo_balk)
        val breed = 92f * logo.width / logo.height
        c.drawBitmap(logo, null, RectF(RAND, 70f, RAND + breed, 162f), Paint(Paint.FILTER_BITMAP_FLAG))
        c.schrijf("PERSONAL", gewoon(25f, 600), tekst, RAND + breed + 26, 108f, spatie = 7f); c.schrijf("COACHING", gewoon(25f, 600), tekst, RAND + breed + 26, 142f, spatie = 7f)
        k.titel.uppercase().let { c.schrijf(it, passend(it, RUIM, 196f, maak = ::kop), tekst, RAND, 400f) }
        c.schrijf(k.periode, gewoon(36f), dim, RAND, 462f)
        when (k.soort) { DeelSoort.MAAND -> maand(c, k); DeelSoort.RECORDS -> records(c, k); DeelSoort.SPIEREN -> spieren(c, k) }
        c.drawRect(RAND, H - 128, B - RAND, H - 126, vlak(lijn))
        c.schrijf(t("Kleine stappen. Blijvend resultaat."), gewoon(32f), dim, RAND, H - 70)
    }

    private fun rijen(c: Canvas, lijst: List<Pair<String, String>>, begin: Float, stap: Float) = lijst.forEachIndexed { i, (naam, rechts) ->
        val y = begin + i * stap; val pen = gewoon(38f)
        c.schrijf(rechts, pen, dim, B - RAND, y, rechts = true)
        c.schrijf(naam, passend(naam, RUIM - pen.measureText(rechts) - 36, 44f, 0.6f) { gewoon(it, 600) }, tekst, RAND, y)
    }

    private fun maand(c: Canvas, k: DeelKaart) {
        val kolom = RUIM / 3
        k.cijfers.forEachIndexed { i, (waarde, label) -> val x = RAND + i * kolom; c.schrijf(waarde, passend(waarde, kolom - 24, 150f, maak = ::kop), accent, x, 690f); c.schrijf(label, gewoon(34f), dim, x, 742f) }
        c.drawRect(RAND, 800f, B - RAND, 802f, vlak(lijn))
        c.schrijf(t("Meest getraind").uppercase(), gewoon(24f, 600), dim, RAND, 880f, spatie = 5f)
        rijen(c, k.rijen, 954f, 84f)
        if (k.nieuweRecords == 0) return
        // Het aantal nieuwe records als gele pil, rechts op de regel van het kopje.
        val s = meervoud(k.nieuweRecords, "{n} NIEUW RECORD", "{n} NIEUWE RECORDS")
        val pen = kop(40f); val breed = pen.measureText(s) + 44
        c.drawRoundRect(RectF(B - RAND - breed, 838f, B - RAND, 896f), 29f, 29f, vlak(accent)); c.schrijf(s, pen, achter, B - RAND - breed + 22, 881f)
    }

    private fun records(c: Canvas, k: DeelKaart) {
        // Bij vier records is elk cijfer iets kleiner: zo hoort het duidelijk bij de naam erboven en plakt het niet aan de
        // volgende. Bij minder krijgt elk record meer ruimte.
        val vol = k.records.size >= 4; val maat = if (vol) 82f else 96f
        k.records.forEachIndexed { i, (naam, waarde, label, dag) ->
            val y = if (vol) 572f + i * 166 else 585f + i * 190
            c.schrijf(naam, passend(naam, RUIM, 44f, 0.6f) { gewoon(it, 600) }, tekst, RAND, y)
            c.schrijf(waarde, passend(waarde, RUIM - 330, maat, maak = ::kop), accent, RAND, y + maat)
            // Rechts wat voor record het is en wanneer, iets boven de voet van het cijfer.
            c.schrijf("$label, $dag", gewoon(28f), dim, B - RAND, y + maat - 6, rechts = true)
        }
    }

    private fun spieren(c: Canvas, k: DeelKaart) {
        val breed = (RUIM - 40) / 2
        listOf(k.kaart!!.voor to RAND, k.kaart.achter to RAND + breed + 40).forEach { (kant, x) ->
            val s = min(breed / kant.vak.width, 470f / kant.vak.height)
            val m = Matrix().apply { setTranslate(-kant.vak.left, -kant.vak.top); postScale(s, s); postTranslate(x + (breed - kant.vak.width * s) / 2, 520f + (470f - kant.vak.height * s) / 2) }
            fun vul(pad: androidx.compose.ui.graphics.Path, kleur: Int) = c.drawPath(Path(pad.asAndroidPath()).apply { transform(m) }, vlak(kleur))
            vul(kant.omtrek, 0xFF1E1E1E.toInt())
            kant.spieren.forEach { (spier, pad) -> vul(pad, when (k.niveaus[spier] ?: 0) { 0 -> 0xFF343434.toInt(); 1 -> 0x4DF9D441; 2 -> 0x9EF9D441.toInt(); else -> accent }) }
        }
        rijen(c, k.rijen, 1056f, 62f)
    }

    companion object { const val B = 1080f; const val H = 1350f; private const val RAND = 84f; private const val RUIM = B - 2 * RAND }
}

/** Een kaart met een kleine tekening ervan, voor op het hoofdscherm. */
class KleineKaart(val kaart: DeelKaart, val beeld: ImageBitmap)

/** Het blad "Delen": kies je kaart, bekijk ze en breng ze ergens naartoe. Enkel de kaarten waar iets op te zetten valt, staan erbij. */
@Composable
fun DeelBlad(model: ProgressieModel, weg: Weg, begin: DeelSoort, sluit: () -> Unit) {
    val context = LocalContext.current
    LaunchedEffect(Unit) { model.vraagOnder(context) }
    var soort by rememberSaveable { mutableStateOf(begin) }
    val kaarten = model.deelKaarten; val klein = kaarten?.let { lijst -> lijst.firstOrNull { it.kaart.soort == soort } ?: lijst.firstOrNull() }; val kaart = klein?.kaart
    val getekend by produceState<Pair<DeelKaart, Bitmap>?>(null, kaart) { if (kaart != null) value = kaart to withContext(Dispatchers.Default) { DeelTekening(context).teken(kaart) } }
    val groot = getekend?.takeIf { it.first === kaart }?.second
    VlakBlad(sluit, t("Delen"), kaart?.let { { DeelWegen(it, groot, model.vandaag) } }, kruis = sluit, maat = 34.sp) {
        val fout = model.trainingen.fout.takeIf { model.trainingen.waarde == null && model.trainingen.klaar }
        if (fout != null) VlakMelding(fout, t("Opnieuw proberen")) { model.trainingen.laad() }
        else if (kaarten == null) Stil(t("Progressie laden…"), 0.dp)
        else if (klein == null) { Stil(t("Train een keer, dan kan je hier een kaart delen met je maand in cijfers."), 0.dp); VlakKnop(t("Naar je training"), Modifier.padding(top = 16.dp)) { sluit(); weg.naar(Tab.TRAINING) } }
        else {
            if (kaarten.size > 1) ProgKeuzes(t("Welke kaart"), kaarten.map { it.kaart.soort to it.kaart.soort.naam }, klein.kaart.soort, boven = 0.dp) { soort = it }
            // De kleine tekening staat er meteen, tot de grote klaar is: het blad verspringt niet.
            val beeld = remember(klein, groot) { groot?.asImageBitmap() ?: klein.beeld }; val rond = RoundedCornerShape(14.dp)
            Image(beeld, klein.kaart.hardop, Modifier.padding(top = 14.dp).fillMaxWidth().aspectRatio(DeelTekening.B / DeelTekening.H).clip(rond).border(1.dp, Vlak.lijn, rond))
        }
    }
}
