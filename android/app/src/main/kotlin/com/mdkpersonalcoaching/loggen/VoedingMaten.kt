// Maten bij voeding (22/12/2026, nr. 25): "1 stuk", "2 sneetjes" of "½ eetlepel" in plaats van alleen gram.
// Dezelfde regels als op web (assets/features/client/voeding-maten.js).
//
// De lijst staat in data/voeding-maten.json: per product uit de voedingslijst een of meer maten met hun gewicht, de
// eerste is de gewone. Laadt ze niet, dan is er geen maat en blijft alles in gram werken. Bewaard wordt altijd het
// gewicht (`grams`): de maat is enkel de manier waarop de klant het leest en kiest.
//
// "Liever in gram" is een keuze van de klant. Ze hoort bij zijn account (user_metadata.porties_in_gram, zelfde weg als
// `lichaam` bij de spierfiguur) en staat ook op het toestel, zodat ze zonder verbinding geldt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Eén maat van een product: het woord, het meervoud, dezelfde twee in het Engels, en hoeveel gram ze weegt. */
data class VoedingMaat(val nl: String, val nlMeer: String, val en: String, val enMeer: String, val g: Double) {
    /**
     * Zo ver mag een gewicht van een halve maat afliggen om nog als die maat te lezen: de app bewaarde vroeger hele
     * grammen, dus hoogstens een halve gram, en bij een kleine maat (een theelepel) hoogstens een tiende ervan.
     */
    private val speling get() = minOf(0.5, g / 10) + 1e-6

    /** Het gewicht van zoveel maten, op één decimaal. */
    fun gram(aantal: Double) = maxOf(0.1, VoedingReken.rond1(aantal * g))
    fun aantal(gram: Double) = gram / g

    /** Is dit gewicht een geheel aantal halve maten? Dan geeft dit dat aantal (0,5 1 1,5 …), anders niets. */
    fun halven(gram: Double): Double? {
        if (!(gram > 0)) return null
        val n = floor(aantal(gram) * 2 + 0.5) / 2
        return n.takeIf { it >= 0.5 && abs(it * g - gram) <= speling }
    }

    /** Het woord bij een aantal. Nederlands: "½ stuk", "1½ stuk", vanaf 2 "stuks". Engels zegt "1½ slices". */
    fun woord(aantal: Double) = if (Taal.engels) (if (aantal <= 1) en else enMeer) else if (aantal < 2) nl else nlMeer
    /** "4 sneetjes", "½ stuk". */
    fun tekst(aantal: Double) = "${aantalTekst(aantal)} ${woord(aantal)}"
    /** Het woord zonder aantal, voor "Liever in stuks". */
    val meervoud get() = if (Taal.engels) enMeer else nlMeer

    companion object {
        fun lees(j: JsonElement?): VoedingMaat? {
            fun woord(sleutel: String) = j[sleutel].tekst?.trim()?.ifEmpty { null }
            val nl = woord("nl") ?: return null
            val g = j["g"].getal?.takeIf { it > 0 && it <= 5000 } ?: return null
            val en = woord("en") ?: nl
            return VoedingMaat(nl, woord("nl_meer") ?: nl, en, woord("en_meer") ?: en, g)
        }

        /**
         * Een merkproduct draagt zelf zijn portie (Open Food Facts): die telt als maat, "1 portie". Zonder gewicht (een
         * recept uit het kookboek) is het de eenheid zelf.
         */
        fun portie(gram: Double = 1.0): VoedingMaat? = if (gram.isFinite() && gram > 0) VoedingMaat("portie", "porties", "portion", "portions", gram) else null

        /** "½", "1", "1½": een half als breuk; al de rest met een komma ("1,2"). */
        fun aantalTekst(aantal: Double): String {
            val heel = floor(aantal + 1e-9)
            return if (abs(aantal - heel - 0.5) < 1e-6) (if (heel > 0) heel.toLong().toString() else "") + "½" else VoedingTekst.komma(aantal)
        }

        /** Eén tik op + of −: naar de volgende halve maat. Van 1,2 naar 1½ of naar 1; nooit onder een half. */
        fun volgendeHalve(aantal: Double, richting: Int): Double {
            val helften = aantal * 2
            return maxOf(1.0, if (richting > 0) floor(helften + 1e-6) + 1 else ceil(helften - 1e-6) - 1) / 2
        }

        /** Eén tik in gram: kleine porties per 1, gewone per 5, grote per 10, altijd naar een rond getal. */
        fun volgendGewicht(gram: Double, richting: Int, hoogste: Double = VoedingBasis.GRAM_MAX): Double {
            val stap = if (richting > 0) (if (gram < 20) 1.0 else if (gram < 100) 5.0 else 10.0) else if (gram <= 20) 1.0 else if (gram <= 100) 5.0 else 10.0
            val volgend = if (richting > 0) floor(gram / stap + 1e-6) * stap + stap else ceil(gram / stap - 1e-6) * stap - stap
            return minOf(hoogste, maxOf(1.0, VoedingReken.rond1(volgend)))
        }
    }
}

/** De lijst met maten: naam van het product in de voedingslijst (zo wordt hij ook bewaard), en zijn maten. */
class VoedingMaten(private val lijst: Map<String, List<VoedingMaat>> = emptyMap(), private val inMl: Set<String> = emptySet()) {
    /** De gewone maat van een product. Onbekend: niets, en dan staat alles in gram. */
    fun gewone(naam: String): VoedingMaat? = lijst[naam]?.firstOrNull()
    /** "ml" voor een drank uit de lijst, anders "g". Een gelogd item bewaart alleen het gewicht. */
    fun eenheid(naam: String) = if (naam in inMl) "ml" else "g"
    /** De naam op het scherm, zonder de maat erachter: "Volkoren brood (sneetje)" wordt "Volkoren brood". */
    fun kort(naam: String) = naamZonderMaat(naam, gewone(naam))
    /** Hetzelfde voor iets wat al gelogd is: daar kan ook nog het aantal porties achter de naam staan. */
    fun vanItem(naam: String) = kort(VoedingBasis.portiesUitNaam(naam).first)
    fun metMl(namen: Set<String>) = VoedingMaten(lijst, namen)

    /**
     * De maat van een zoekresultaat. Een merkproduct draagt zelf zijn portie; 100 gram is daar geen portie maar "niet
     * ingevuld". Een recept telt in porties.
     */
    fun van(p: Voedingsmiddel): VoedingMaat? = when { p.recept != null -> null; p.isMerk -> if (p.portieGram == 100.0) null else VoedingMaat.portie(p.portieGram); else -> gewone(p.naam) }

    /**
     * Met welk gewicht een product begint, op zijn rij en in het blad: de portie van de vorige keer. At de klant het nog
     * niet, dan de gewone portie uit de lijst. Heeft het product een maat, dan wordt dat het dichtste aantal halve maten:
     * 150 g met een stuk van 130 g wordt "1 stuk". Wie liever in gram leest, houdt de 150 g.
     */
    fun startGram(p: Voedingsmiddel, vorige: JsonElement? = null, inGram: Boolean = false): Double {
        VoedingReken.getal(vorige["grams"])?.takeIf { it > 0 }?.let { return minOf(VoedingBasis.GRAM_MAX, it) }
        val maat = van(p).takeUnless { inGram } ?: return p.portieGram
        return maat.gram(maxOf(0.5, VoedingReken.rond(maat.aantal(p.portieGram) * 2) / 2))
    }

    /** De portie van een gelogd item: "4 sneetjes", "200 g", of "1½ portie" als het geen gewicht heeft. */
    fun portie(item: JsonElement?, inGram: Boolean): String {
        val naam = item["name"].tekst.orEmpty(); val gram = VoedingReken.getal(item["grams"])
        return if (gram == null || gram <= 0) portiesTekst(VoedingBasis.portiesUitNaam(naam).second) else portieTekst(gram, gewone(naam), inGram, eenheid(naam))
    }
    /** De regel onder de naam van een gelogd item: "4 sneetjes, 280 kcal". */
    fun onder(item: JsonElement?, inGram: Boolean) = "${portie(item, inGram)}, ${VoedingTekst.kcal(Macro.van(item).kcal)}"

    companion object {
        /** Wat het bestand gaf, nagekeken. Een maat die niet klopt valt weg; een product zonder maat ook. */
        fun lees(j: JsonElement?) = VoedingMaten((j["producten"] as? JsonObject).orEmpty().mapValues { (_, maten) -> maten.lijst.mapNotNull(VoedingMaat::lees) }.filterValues { it.isNotEmpty() })

        fun gramTekst(gram: Double, eenheid: String = "g") = "${VoedingTekst.komma(gram)} ${if (eenheid == "ml") "ml" else "g"}"
        /** Iets zonder gewicht (een recept uit het kookboek) telt in porties: "1 portie", "1½ portie", "2 porties". */
        fun portiesTekst(aantal: Double) = VoedingMaat.portie()!!.tekst(aantal)

        /**
         * Een gewicht op één regel: "4 sneetjes" of "200 g". In gram als de klant dat liever heeft, als er geen maat is
         * en als het gewicht niet op een halve maat uitkomt.
         */
        fun portieTekst(gram: Double?, maat: VoedingMaat? = null, inGram: Boolean = false, eenheid: String = "g"): String {
            if (gram == null || !(gram > 0)) return portiesTekst(1.0)
            val aantal = if (inGram) null else maat?.halven(gram)
            return if (aantal == null) gramTekst(gram, eenheid) else maat!!.tekst(aantal)
        }

        // --- korte namen

        private val haakjesAchteraan = Regex("""\s*\(([^()]*)\)\s*$""")
        private val haakjes = Regex("""\s*\([^()]*\)""")
        private val tussenWoorden = Regex("""[\s,]+""")

        /**
         * De voedingslijst zet de maat soms in de naam: "Volkoren brood (sneetje)", "Kipfilet gerookt (vleeswaren, plak)",
         * "Ei gekookt (1)". Staat er "2 sneetjes" onder, dan is dat dubbel. Zo'n toevoeging valt weg; een toevoeging die
         * iets over het product zelf zegt ("(gebakken)", "(Medium)") blijft staan.
         */
        fun naamZonderMaat(nederlands: String, maat: VoedingMaat? = null): String {
            val naam = VoedingTaal.toon(nederlands)
            val deel = haakjesAchteraan.find(naam) ?: return naam
            val binnen = deel.groupValues[1].trim().lowercase()
            val eigen = maat?.let { listOf(it.nl, it.nlMeer, it.en, it.enMeer).map(String::lowercase) }.orEmpty()
            val isMaat = binnen.isNotEmpty() && binnen.all(Char::isDigit) || binnen in listOf("portie", "1 portie", "portion", "1 portion") || binnen.split(tussenWoorden).any { it in eigen }
            return naam.substring(0, deel.range.first).trim().takeIf { isMaat && it.isNotEmpty() } ?: naam
        }

        /**
         * Voor de ene regel onder een maaltijd: alleen het hoofdwoord, zonder "(gebakken)" en zonder ", gekookt". De namen
         * staan daar met een komma ertussen; een komma in een naam zou twee producten lijken.
         */
        fun kopVanNaam(naam: String): String { val voluit = VoedingTaal.toon(naam.trim()); return voluit.replace(haakjes, "").substringBefore(',').trim().ifEmpty { voluit } }
    }
}

/** "Liever in gram": op dit toestel en bij het account. Een keuze die nog niet bij het account raakte, gaat later mee. */
class PortieKeuze(private val kern: Kern) {
    private val wie = kern.sessie.tokens?.userId.orEmpty()
    private val sleutel = "porties-in-gram-$wie"
    private val wacht = "$sleutel-wacht"

    var inGram by mutableStateOf(kern.geheugen.lees(sleutel) == "ja"); private set

    /** De keuze van het account lezen; zonder verbinding geldt wat op dit toestel staat. */
    suspend fun laad() {
        if (kern.geheugen.lees(wacht) != null) { stuur(inGram); return }
        val keuze = try { Rest(kern.sessie).gebruiker()["user_metadata"][VELD].waar } catch (_: AppFout) { null } ?: return
        // Intussen koos de klant zelf, of iemand anders is aangemeld: dan telt dit antwoord niet meer.
        if (kern.geheugen.lees(wacht) != null || kern.sessie.tokens?.userId != wie) return
        kern.geheugen.schrijf(sleutel, if (keuze) "ja" else "nee"); inGram = keuze
    }

    fun kies(nieuw: Boolean) {
        if (inGram == nieuw) return
        inGram = nieuw
        kern.geheugen.schrijf(sleutel, if (nieuw) "ja" else "nee"); kern.geheugen.schrijf(wacht, "ja")
        kern.scope.launch { stuur(nieuw) }
    }

    private suspend fun stuur(waarde: Boolean) {
        try { Rest(kern.sessie).zetVoorkeur(VELD, JsonPrimitive(waarde)); if (inGram == waarde && kern.sessie.tokens?.userId == wie) kern.geheugen.wis(wacht) } catch (_: AppFout) { /* volgende keer */ }
    }

    private companion object { const val VELD = "porties_in_gram" }
}
