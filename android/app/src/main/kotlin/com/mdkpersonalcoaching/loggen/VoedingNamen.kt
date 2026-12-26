// De ene regel onder een maaltijd: "Havermout, magere kwark, banaan" (22/12/2026, nrs. 2, 5 en 10). Dezelfde regels als
// op web (assets/features/client/voeding-namen.js).
//
// De voedingslijst schrijft elke naam met een hoofdletter. In een opsomming krijgt alleen de eerste er een, behalve wat
// zelf een naam is: een merk ("Leffe", "KitKat") of een land of streek ("Griekse yoghurt"). Dit zijn de eerste woorden
// uit de Nederlandse en de Engelse lijst waarvoor dat geldt. Staat een nieuw merk er nog niet bij, dan krijgt het in zo'n
// opsomming een kleine letter; op zijn eigen regel blijft zijn naam altijd wat ze is.
package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement

object VoedingNamen {
    private val EIGEN_NAAM = """
        7Up Actimel After All-Bran Aperol Aquarius Ardennes Ardense Aromat Asian Aziatische Babybel Baileys Bastogne Belgian
        Belgische Ben Berliner Bicky Bounty Boursin Brazil Brinta Brussels Bugles Béarnaise Caesar Calippo Campari Cecemel Cheerios
        Cheetos Chinees Chinese Chocomel Coco Cornetto Croky Cruesli Crystal Cuba Dijon Doritos Dr Duo Fanta Ferrero French Frosties
        Greek Greek-style Griekse Haribo Hoegaarden Hollandse Italiaanse Italian Japanese Japanse Karmeliet Kinder KitKat Kornuit La
        Lay's Lays Leerdammer Leffe Liga Lindt Liège Liégeoise Luikse Magnum Maltesers Mars Martini Mentos Mikado Milka Monster Nile
        Nutella Omer Oreo Philadelphia Picon Pringles Provencaalse Provençal Quaker Quick Quorn Ranja Red Rice Ritter Rivella Roosvicee
        Savoy Skittles Snickers Spa Spaanse Spanish Special Sprite Stroganoff Sultana Swiss Tabasco Thaise Tic Toblerone Turkish Turks
        Turkse Twix Vlaams Vlaamse Weetabix Westmalle Westvleteren Wiener Wokkels Worcester Worcestershire Yakult
    """.split(Regex("\\s+")).filterTo(HashSet()) { it.isNotEmpty() }

    private val eersteWoord = Regex("[\\s,/]+")
    private val teken = Regex("[&\\d]")
    private val afkorting = Regex("^[A-ZÀ-Þ]{2}")
    private val lettersIJ = Regex("^IJ[A-Z]")

    /** De naam midden in een opsomming. Een afkorting (BBQ, IPA) en alles met een teken erin (M&M's) blijven staan; de IJ is één letter. */
    fun kleineLetter(naam: String): String {
        val eerste = naam.split(eersteWoord).first()
        return when {
            naam.isEmpty() || eerste in EIGEN_NAAM || teken.containsMatchIn(eerste) -> naam
            naam.startsWith("IJ") && !lettersIJ.containsMatchIn(naam) -> "ij" + naam.drop(2)
            afkorting.containsMatchIn(eerste) -> naam
            else -> naam.take(1).lowercase() + naam.drop(1)
        }
    }

    /**
     * Een merkproduct en een naam die de klant zelf typte, blijven zoals ze zijn: daar kennen we de woorden niet van.
     * Tweemaal hetzelfde staat er één keer.
     */
    fun opsomming(items: List<JsonElement?>): String {
        return schrijf(items.map(::Deel))
    }

    /**
     * De titel van "Zelfde als gisteren" als de app hem zelf schrijft: uit de dagen op het toestel, of in het Engels (de
     * server kent enkel de bewaarde Nederlandse namen). Gaf de klant de maaltijd een naam ("Pasta, van mama"), dan staat die er in haar
     * geheel. Zonder naam zet de app er de namen van de producten in: dat is er geen, en dan staan de producten er zelf.
     */
    fun opsommingVan(rijen: List<JsonElement>): String = schrijf(rijen.flatMap { data ->
        val items = VoedingVaak.items(data); val namen = items.map { it["name"].tekst.orEmpty() }; val naam = data["name"].tekst.orEmpty().trim()
        if (naam.isNotEmpty() && naam != namen.firstOrNull() && naam != namen.joinToString(", ").take(200)) listOf(Deel(naam, null, true)) else items.map(::Deel)
    })

    /** Eén naam in een opsomming. `heel`: van de klant zelf, dus niet inkorten en niet aan de letters komen. */
    private class Deel(val naam: String, val bron: String?, val heel: Boolean) { constructor(item: JsonElement?) : this(item["name"].tekst.orEmpty(), item["source"].tekst?.lowercase(), false) }

    private fun schrijf(delen: List<Deel>): String {
        val uit = mutableListOf<String>(); val gezien = HashSet<String>()
        for (deel in delen) {
            val kort = if (deel.heel) VoedingTaal.maaltijd(deel.naam) else VoedingMaten.kopVanNaam(deel.naam)
            if (kort.isEmpty() || !gezien.add(kort.lowercase())) continue
            uit += if (uit.isNotEmpty() && !deel.heel && deel.bron !in setOf("off", "manual")) kleineLetter(kort) else kort
        }
        return uit.joinToString(", ")
    }
}
