package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import com.google.zxing.BarcodeFormat
import com.google.zxing.MultiFormatWriter
import com.google.zxing.common.BitMatrix
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** De cijfers van een streepjescode nakijken, en ze echt lezen: van het camerabeeld en van een foto. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = android.app.Application::class)
class StreepjescodeTest {
    @Test fun `alleen een code waarvan het laatste cijfer klopt`() {
        for (goed in listOf("5400141123456".let { it.dropLast(1) + controle(it.dropLast(1)) }, "96385074", "036000291452", "4006381333931", "10614141000415")) assertEquals(goed, Streepjescode.code(goed))
        assertEquals("4006381333931", Streepjescode.code(" 4006-3813 33931 ")); assertEquals("4006381333931", Streepjescode.code("4 006381 333931"))
        for (fout in listOf("", "4006381333932", "123456789", "abc", "400638133393a", "40063813339311234")) assertNull(fout, Streepjescode.code(fout))
    }
    private fun controle(cijfers: String) = ((10 - cijfers.reversed().withIndex().sumOf { (i, c) -> (c - '0') * if (i % 2 == 0) 3 else 1 } % 10) % 10).toString()

    @Test fun `de korte code van een klein pakje wordt voluit opgezocht`() {
        // Elke regel van UPC-E: de laatste van de zes cijfers zegt waar de nullen stonden.
        assertEquals(listOf("012000003455", "012300000451", "012340000057", "012345000058", "012345000096"), listOf("01234505", "01234531", "01234547", "01234558", "01234596").map { Streepjescode.voluit(it) })
        assertNull(Streepjescode.voluit("51234505"))
        // Acht cijfers die als EAN-8 kloppen, blijven EAN-8.
        assertEquals("96385074", Streepjescode.code("96385074"))
    }

    private fun beeld(code: String, soort: BarcodeFormat, breed: Int = 640, hoog: Int = 240): BitMatrix = MultiFormatWriter().encode(code, soort, breed, hoog)
    /** Zoals het Y-vlak van de camera: licht is wit, met wat extra bytes achter elke lijn. */
    private fun vlak(m: BitMatrix, extra: Int = 0): ByteArray { val rij = m.width + extra; return ByteArray(rij * m.height) { i -> val x = i % rij; if (x < m.width && m.get(x, i / rij)) 30 else 220.toByte() } }

    @Test fun `de camera leest de streepjes, hoe het toestel ook staat`() {
        val gevallen = listOf("4006381333931" to BarcodeFormat.EAN_13, "96385074" to BarcodeFormat.EAN_8, "036000291452" to BarcodeFormat.UPC_A, "10614141000415" to BarcodeFormat.ITF)
        for ((code, soort) in gevallen) {
            val m = beeld(code, soort)
            // Een Amerikaanse code leest de lezer als EAN-13 met een nul ervoor: dat is hetzelfde product.
            fun zelfde(gelezen: String?) = assertEquals("$soort", code.trimStart('0'), gelezen?.trimStart('0'))
            for (graden in listOf(0, 180)) { val (licht, b, h) = Streepjescode.recht(vlak(m, 32), m.width, m.height, m.width + 32, graden); zelfde(Streepjescode.lees(licht, b, h)) }
            // De sensor ligt een kwartslag gedraaid: na `recht` staan de streepjes weer overeind.
            val gedraaid = Streepjescode.recht(vlak(m), m.width, m.height, m.width, 270)
            val (licht, b, h) = Streepjescode.recht(gedraaid.first, gedraaid.second, gedraaid.third, gedraaid.second, 90); zelfde(Streepjescode.lees(licht, b, h))
        }
        val kort = beeld("01234565", BarcodeFormat.UPC_E); assertEquals("012345000065", Streepjescode.lees(vlak(kort), kort.width, kort.height))
        assertNull(Streepjescode.lees(ByteArray(640 * 240) { 120 }, 640, 240))
    }

    @Test fun `draaien verplaatst elk punt naar de juiste plaats`() {
        // 3 breed, 2 hoog:  1 2 3 / 4 5 6, met twee loze bytes achter elke lijn.
        val v = byteArrayOf(1, 2, 3, 0, 0, 4, 5, 6, 0, 0)
        fun na(graden: Int) = Streepjescode.recht(v, 3, 2, 5, graden)
        assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5, 6), na(0).first); assertArrayEquals(byteArrayOf(4, 1, 5, 2, 6, 3), na(90).first); assertArrayEquals(byteArrayOf(6, 5, 4, 3, 2, 1), na(180).first); assertArrayEquals(byteArrayOf(3, 6, 2, 5, 1, 4), na(270).first)
        assertEquals(2 to 3, na(90).let { it.second to it.third }); assertArrayEquals(na(90).first, na(450).first)
    }

    @Test fun `een foto van de streepjes, ook groot, rechtop of zonder streepjes`() {
        val m = beeld("4006381333931", BarcodeFormat.EAN_13, 900, 320)
        fun foto(breed: Int, hoog: Int, draai: Float): Bitmap {
            val streepjes = Bitmap.createBitmap(IntArray(m.width * m.height) { if (m.get(it % m.width, it / m.width)) Color.rgb(25, 25, 25) else Color.rgb(235, 235, 230) }, m.width, m.height, Bitmap.Config.ARGB_8888)
            return Bitmap.createBitmap(breed, hoog, Bitmap.Config.ARGB_8888).also { b -> Canvas(b).apply { drawColor(Color.rgb(180, 150, 120)); drawBitmap(streepjes, Matrix().apply { postTranslate(-m.width / 2f, -m.height / 2f); postRotate(draai); postTranslate(breed / 2f, hoog / 2f) }, null) } }
        }
        assertEquals("4006381333931", Streepjescode.lees(foto(2000, 1500, 0f))); assertEquals("4006381333931", Streepjescode.lees(foto(1500, 2000, 90f))); assertEquals("4006381333931", Streepjescode.lees(foto(1200, 900, 3f)))
        assertNull(Streepjescode.lees(Bitmap.createBitmap(800, 600, Bitmap.Config.ARGB_8888)))
    }
}
