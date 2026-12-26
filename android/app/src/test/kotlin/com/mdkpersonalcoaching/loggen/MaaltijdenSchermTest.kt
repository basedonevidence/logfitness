package com.mdkpersonalcoaching.loggen

import android.content.ClipboardManager
import android.graphics.Bitmap
import android.util.Base64
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performTextInput
import com.google.zxing.BinaryBitmap
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Mijn maaltijden (nr. 27): per kaart de naam, de kcal en één knop; de rest na een tik op de kaart. */
class MaaltijdenSchermTest : VoedingProef() {
    private fun open(vul: () -> Unit = {}): Kern {
        val k = voeding(); vul(); toonVoeding(k); plus("lunch"); tik("Mijn maaltijden"); tot("de stap Mijn maaltijden") { staatNaam("Terug naar Lunch") }; return k
    }
    private fun pagina(vul: () -> Unit = {}): Kern { val k = open(vul); tik("Maaltijden beheren of delen"); wacht("Maaltijd samenstellen"); return k }

    @Test fun `een kaart toont de naam, de kcal en één knop, en de rest pas na openen`() {
        pagina { maaltijden += """{"id":8,"data":{"name":"Rijst met kip","items":[${eten("Witte rijst, gekookt", 200, 260, 5.4, 0.6, 56)},$kip]}}""" }
        wacht("Ontbijtbowl"); wacht("378 kcal"); bekijk("v55-mijn-maaltijden")
        assertFalse(staat("Magere kwark")); assertFalse(staat("Deel met een QR-code")); assertFalse(staat("Verwijderen")); assertEquals(2, regel.onAllNodes(hasContentDescription("toevoegen aan dag", substring = true) and hasClickAction()).fetchSemanticsNodes().size)
        tik("Ontbijtbowl", deel = true); wacht("Magere kwark"); wacht("Deel met een QR-code"); assertTrue(staat("60 g")); bekijk("v55b-kaart-open")
    }

    @Test fun `toevoegen met anderhalve portie, en terugzetten`() {
        pagina(); tikNaam("Ontbijtbowl toevoegen aan dag"); wacht("1 portie"); bekijk("v56-gebruiken"); tikNaam("Meer"); wacht("1½ portie"); wacht("567 kcal"); tik("Snacks"); bekijk("v56b-anderhalf")
        tik("Toevoegen aan dag"); tot("bewaard") { gelogd.size == 1 }; wacht("Toegevoegd")
        val d = gelogd[0]["data"]; assertEquals(listOf("Ontbijtbowl", "snack", vandaag), listOf("name", "maaltijd", "datum").map { d[it].tekst }); assertEquals(false, d["remember"].waar)
        d["items"].lijst.let { (haver, kwark) -> assertEquals(listOf(90.0, 333.0), listOf("grams", "kcal").map { haver[it].getal }); assertEquals(listOf(375.0, 234.0), listOf("grams", "kcal").map { kwark[it].getal }) }
        tik("Zet terug"); wacht("Teruggezet"); tot("weg") { rijen.size == 3 }; assertEquals(1, verwijderd.size)
    }

    @Test fun `een andere dag kiezen, en een storing houdt alles vast tot het lukt`() {
        pagina(); tikNaam("Ontbijtbowl toevoegen aan dag"); wacht("1 portie"); tikNaam("Vorige dag"); wacht("Gisteren"); tik("Diner"); weigerNa = 3; tik("Toevoegen aan dag"); wacht("Even wachten."); bekijk("v56c-mislukt")
        val eerste = gelogd.size; weigerNa = null; tik("Opnieuw proberen"); wacht("Toegevoegd"); assertEquals(0, eerste); assertEquals(gisteren, gelogd.single()["log_date"].tekst); assertEquals("diner", gelogd.single()["data"]["maaltijd"].tekst)
    }

    @Test fun `delen geeft een code met enkel de naam, de ingrediënten en hun waarden`() {
        pagina(); tik("Ontbijtbowl", deel = true); tik("Deel met een QR-code"); wacht("Deel je maaltijd"); tot("de code") { staatNaam("QR-code om deze maaltijd te delen", false) }; bekijk("v57-delen")
        tik("Kopieer deellink"); wacht("Deellink gekopieerd.")
        val link = (RuntimeEnvironment.getApplication().getSystemService(ClipboardManager::class.java)).primaryClip!!.getItemAt(0).text.toString()
        assertTrue(link, link.startsWith("${nep.basis()}app/maaltijden.html#meal="))
        val inhoud = leesJson(String(Base64.decode(link.substringAfter("#meal="), Base64.URL_SAFE)))!!
        assertEquals("""[1,"Ontbijtbowl",[["Havermout",60,222,8,4.2,36,6],["Magere kwark",250,156,27,0.5,10,0]]]""", inhoud.toString())
        // De code op het scherm draagt precies die link.
        assertEquals(link, lees(MaaltijdDelen.qr(link)))
    }
    private fun lees(qr: Bitmap): String {
        val f = 4; val breed = qr.width * f; val punten = IntArray(breed * qr.height * f) { i -> qr.getPixel(i % breed / f, i / breed / f) }
        return QRCodeReader().decode(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(breed, qr.height * f, punten)))).text
    }

    @Test fun `een te grote maaltijd past in geen enkele code`() {
        val m = BewaardeMaaltijd.lees(leesJson("""{"id":1,"data":{"name":"Buffet","items":[${(1..30).joinToString(",") { eten("Een vrij lange naam voor een ingrediënt dat nergens in past, nummer $it", 100, 123, 4.5, 6.7, 8.9, 1.2) }}]}}""")!!)!!
        try { MaaltijdDelen.code(m); fail("te groot") } catch (f: AppFout) { assertTrue(f.tekst.startsWith("Deze maaltijd is te groot")) }
    }

    @Test fun `samenstellen uit de lijst, met een hoeveelheid per ingrediënt`() {
        pagina(); tik("Maaltijd samenstellen"); wacht("Naam van de maaltijd"); bekijk("v58-samenstellen")
        veld("Ingrediënt zoeken").performTextInput("banaan"); wacht("1 stuk, 105 kcal"); tikNaam("Banaan toevoegen", deel = true); wacht("Samen 105 kcal en 1,3 g eiwit"); tikNaam("Meer"); wacht("Samen 158 kcal")
        veld("Ingrediënt zoeken").performTextInput("tomaat"); wacht("1 stuk, 18 kcal"); tikNaam("Tomaat toevoegen", deel = true); wacht("Samen 176 kcal"); bekijk("v58b-samenstellen-twee")
        tik("Bewaar in Mijn maaltijden"); wacht("Geef je maaltijd eerst een naam."); veld("Naam van de maaltijd").performTextInput("Snelle snack"); zonder = true; tik("Bewaar in Mijn maaltijden"); wacht("Dit kan alleen met internet.")
        zonder = false; tik("Bewaar in Mijn maaltijden"); wacht("Snelle snack staat nu in Mijn maaltijden."); val d = geschreven("personal_meals save").single(); assertEquals("Snelle snack", d["name"].tekst); assertEquals(listOf(180.0, 100.0), d["items"].lijst.map { it["grams"].getal }); assertEquals(157.5, d["items"].lijst[0]["kcal"].getal!!, 0.51); wacht("176 kcal")
    }

    @Test fun `verwijderen vraagt het eerst, en zegt dat je dagboek blijft`() {
        pagina(); tik("Ontbijtbowl", deel = true); tikNaam("Verwijder Ontbijtbowl"); wacht("Eerdere registraties in je dagboek blijven bestaan."); bekijk("v59-verwijderen"); tik("Annuleren"); wachtWeg("Maaltijd verwijderen?"); assertTrue(staat("Ontbijtbowl"))
        tikNaam("Verwijder Ontbijtbowl"); tik("Uit mijn bibliotheek verwijderen"); wacht("Ontbijtbowl verwijderd"); wacht("Nog geen maaltijden bewaard."); assertTrue(maaltijden.isEmpty()); bekijk("v59b-leeg")
    }

    @Test fun `met veel maaltijden kan je zoeken, op de pagina en in het blad`() {
        open { for ((i, n) in listOf("Pasta pesto", "Wrap met kip", "Skyr met fruit", "Omelet", "Linzensoep", "Couscous").withIndex()) maaltijden += """{"id":${20 + i},"data":{"name":"$n","items":[$banaan]}}""" }
        wacht("Pasta pesto"); bekijk("v60-blad-maaltijden"); veld("Zoek in je maaltijden").performTextInput("linzen"); wachtWeg("Pasta pesto"); assertTrue(staat("Linzensoep"))
        tikNaam("Linzensoep toevoegen", deel = true); tot("bewaard") { gelogd.size == 1 }; assertEquals("lunch", gelogd[0]["data"]["maaltijd"].tekst)
        tik("Maaltijden beheren of delen"); wacht("Maaltijd samenstellen"); veld("Zoek in je maaltijden").performTextInput("xyz"); wacht("Geen maaltijd gevonden."); bekijk("v60b-zoeken-niets")
    }

    @Test fun `laden mislukt zonder kopie, met een knop om opnieuw te proberen`() {
        val k = voeding(); nep.bij("/db/rest/v1/personal_meals") { Nep.json("""{"message":"stuk"}""", 500) }; toonVoeding(k); plus("lunch"); tik("Mijn maaltijden"); wacht("Je maaltijden laden lukt niet. Probeer het opnieuw."); bekijk("v61-laden-mislukt")
        nep.bij("/db/rest/v1/personal_meals") { Nep.json("[${maaltijden.joinToString(",")}]") }; tik("Opnieuw proberen"); wacht("Ontbijtbowl")
    }

    @Test @Config(qualifiers = SMAL, fontScale = 1.3f) fun `op een smal toestel met grote letters`() {
        pagina { maaltijden += """{"id":8,"data":{"name":"Rijst met kip, broccoli en een lange naam erachter","items":[$kip]}}""" }; wacht("Ontbijtbowl"); tik("Ontbijtbowl", deel = true); wacht("Deel met een QR-code"); bekijk("v62-maaltijden-smal"); tikNaam("Ontbijtbowl toevoegen aan dag"); wacht("1 portie"); bekijk("v62b-gebruiken-smal"); tikNaam("Sluiten")
        tik("Deel met een QR-code"); wacht("Kopieer deellink"); bekijk("v62c-delen-smal")
    }
}
