// Een streepjescode lezen op het toestel zelf (22/12/2026, nr. 31): met ZXing, dus zonder de diensten van Google en zonder
// dat er een beeld weggaat. De controle van de cijfers is die van web en iPhone (assets/features/client/barcode.js).
// Opzoeken gebeurt daarna bij de eigen server (food/product).
package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.Matrix
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.oned.MultiFormatOneDReader

object Streepjescode {
    /** Cijfers zoals iemand ze overtypt: spaties en streepjes ertussen tellen niet. */
    fun schoon(tekst: String) = tekst.filterNot { it.isWhitespace() || it == '-' || it == '\u00A0' }

    /** Een code van 8, 12, 13 of 14 cijfers waarvan het laatste klopt (GS1: maal 3 en 1, van rechts). */
    fun geldig(code: String): Boolean {
        if (code.length != 8 && code.length !in 12..14 || code.any { it !in '0'..'9' }) return false
        val som = code.dropLast(1).reversed().withIndex().sumOf { (i, c) -> (c - '0') * if (i % 2 == 0) 3 else 1 }
        return (10 - som % 10) % 10 == code.last() - '0'
    }

    /**
     * De korte Amerikaanse code (UPC-E, acht cijfers op een klein pakje) voluit geschreven: zo kennen de server en Open Food
     * Facts het product.
     */
    fun voluit(kort: String): String? {
        if (kort.length != 8 || kort.any { it !in '0'..'9' } || kort[0] !in "01") return null
        val m = kort.substring(1, 7)
        val midden = when (m[5]) {
            '0', '1', '2' -> m.substring(0, 2) + m[5] + "0000" + m.substring(2, 5)
            '3' -> m.substring(0, 3) + "00000" + m.substring(3, 5)
            '4' -> m.substring(0, 4) + "00000" + m[4]
            else -> m.substring(0, 5) + "0000" + m[5]
        }
        return kort[0] + midden + kort[7]
    }

    /** De code om op te zoeken, of niets als de cijfers niet kloppen. */
    fun code(getypt: String): String? { val c = schoon(getypt); return if (geldig(c)) c else voluit(c)?.takeIf(::geldig) }

    // --- lezen

    private val wenken = mapOf(
        DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.ITF),
        DecodeHintType.TRY_HARDER to true, DecodeHintType.ALLOWED_LENGTHS to intArrayOf(14),
    )

    private fun lees(bron: LuminanceSource): String? {
        val lezer = MultiFormatOneDReader(wenken)
        for (beeld in listOf(HybridBinarizer(bron), GlobalHistogramBinarizer(bron))) try {
            val uit = lezer.decode(BinaryBitmap(beeld), wenken)
            (if (uit.barcodeFormat == BarcodeFormat.UPC_E) voluit(uit.text) else uit.text)?.takeIf(::geldig)?.let { return it }
        } catch (_: ReaderException) { /* niets in dit beeld */ }
        return null
    }

    /** Een beeld van de camera: enkel de helderheid (het Y-vlak), al rechtgezet. */
    fun lees(licht: ByteArray, breed: Int, hoog: Int): String? = lees(PlanarYUVLuminanceSource(licht, breed, hoog, 0, 0, breed, hoog, false))

    /** Een foto: ook als de streepjes rechtop staan, en ook als ze te groot of te korrelig is. */
    fun lees(foto: Bitmap): String? {
        for (grootste in listOf(1600, 900, 500)) {
            val f = grootste.toFloat() / maxOf(foto.width, foto.height)
            if (f >= 1 && grootste != 1600) continue
            for (draai in listOf(0f, 90f)) {
                val b = if (f >= 1 && draai == 0f) foto else Bitmap.createBitmap(foto, 0, 0, foto.width, foto.height, Matrix().apply { if (f < 1) postScale(f, f); postRotate(draai) }, true)
                val punten = IntArray(b.width * b.height); b.getPixels(punten, 0, b.width, 0, 0, b.width, b.height)
                lees(RGBLuminanceSource(b.width, b.height, punten))?.let { return it }
            }
        }
        return null
    }

    /**
     * Het Y-vlak van de camera, gedraaid zoals het toestel vastgehouden wordt. `rij`: hoeveel bytes er per beeldlijn staan
     * (vaak meer dan de breedte). Geeft de punten, de breedte en de hoogte.
     */
    fun recht(vlak: ByteArray, breed: Int, hoog: Int, rij: Int, graden: Int): Triple<ByteArray, Int, Int> {
        val kwart = graden % 180 != 0; val draai = ((graden % 360) + 360) % 360
        val b = if (kwart) hoog else breed; val h = if (kwart) breed else hoog
        val uit = ByteArray(b * h); var i = 0
        for (y in 0 until h) for (x in 0 until b) uit[i++] = vlak[when (draai) {
            90 -> (hoog - 1 - x) * rij + y
            180 -> (hoog - 1 - y) * rij + breed - 1 - x
            270 -> x * rij + breed - 1 - y
            else -> y * rij + x
        }]
        return Triple(uit, b, h)
    }
}
