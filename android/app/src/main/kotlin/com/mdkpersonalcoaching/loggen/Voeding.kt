// De regels van voeding, los van het scherm. Zelfde afspraken als de web-app en de iPhone-app (VoedingModel.swift):
//   - rekenen: assets/services/voeding-rekenen.js. Met verbinding rekent de server de dag (log/voeding-dag); de app
//     rekent alleen mee wat nog op verbinding wacht, met dezelfde regels.
//   - zoeken: assets/features/client/food-search.js, dezelfde score en dezelfde volgorde.
//   - een portie: VoedingHoeveelheid.kt (de regels van voeding-portie-model.js); maten als "1 stuk": VoedingMaten.kt.
//   - Mijn maaltijden: normalizeMeal uit assets/services/meal-model.js, bewaren via de rpc save_personal_meal.
package com.mdkpersonalcoaching.loggen

import java.text.Normalizer
import java.text.NumberFormat
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.floor
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class Macro(val kcal: Double = 0.0, val eiwit: Double = 0.0, val vet: Double = 0.0, val kh: Double = 0.0, val vezels: Double = 0.0) {
    operator fun plus(m: Macro) = Macro(kcal + m.kcal, eiwit + m.eiwit, vet + m.vet, kh + m.kh, vezels + m.vezels)

    companion object {
        /** De macro's van een item of van `macros`: wat geen getal is, telt als 0 (`getal` uit voeding-rekenen.js). */
        fun van(j: JsonElement?) = Macro(VoedingReken.getal(j["kcal"]) ?: 0.0, VoedingReken.getal(j["eiwit"]) ?: 0.0, VoedingReken.getal(j["vet"]) ?: 0.0, VoedingReken.getal(j["kh"]) ?: 0.0, VoedingReken.getal(j["vezels"]) ?: 0.0)
    }
}

enum class Maaltijd(private val nl: String) {
    ONTBIJT("Ontbijt"), LUNCH("Lunch"), DINER("Diner"), SNACK("Snacks");

    val sleutel get() = name.lowercase()
    val label get() = t(nl)
    /** Midden in een zin: "Bij je ontbijt". */
    val inZin get() = label.lowercase(Taal.locale)

    companion object {
        /** Onbekend of leeg telt als snack, zoals de voedingspagina dat altijd deed. */
        fun van(tekst: String?) = entries.firstOrNull { it.sleutel == tekst } ?: SNACK
        /** Het moment dat de web-app voorstelt op dit uur van de dag. */
        fun nu(): Maaltijd {
            val uur = ZonedDateTime.now(ZoneId.of("Europe/Brussels")).hour
            return if (uur < 10) ONTBIJT else if (uur < 15) LUNCH else if (uur < 21) DINER else SNACK
        }
    }
}

/** Math.round van JavaScript: een half naar boven. */
private fun rondJs(x: Double) = floor(x + 0.5)
private fun rond1Js(x: Double) = rondJs(x * 10) / 10

/** De rekenregels van assets/services/voeding-rekenen.js. */
object VoedingReken {
    /** Een getal, of tekst met een punt of een komma; al de rest is niets. */
    fun getal(j: JsonElement?): Double? {
        val p = j as? JsonPrimitive ?: return null
        if (p is JsonNull) return null
        if (!p.isString) return p.content.toDoubleOrNull()?.takeIf { it.isFinite() }
        if (p.content.isEmpty()) return null
        val t = p.content.replaceFirst(',', '.').trim()
        return if (t.isEmpty()) 0.0 else t.toDoubleOrNull()?.takeIf { it.isFinite() }
    }

    /** Afronden zoals de web-app: een half naar boven. */
    fun rond(x: Double) = rondJs(x)
    fun rond1(x: Double) = rond1Js(x)

    fun items(rij: JsonElement?) = rij["data"]["items"].lijst
    fun maaltijd(rij: JsonElement?) = Maaltijd.van(rij["data"]["maaltijd"].tekst)
    fun som(items: List<JsonElement>) = items.fold(Macro()) { s, i -> s + Macro.van(i) }
    fun somVanRijen(rijen: List<JsonElement>) = som(rijen.flatMap(::items))
    fun afgerond(s: Macro) = Macro(rondJs(s.kcal), rond1Js(s.eiwit), rond1Js(s.vet), rond1Js(s.kh), rond1Js(s.vezels))

    /** De doelen uit een doelenrij (targets.data). Alleen een getal boven 0 is een doel. */
    fun doelen(data: JsonElement?): VoedingDoelen {
        fun doel(j: JsonElement?) = getal(j)?.takeIf { it > 0 }
        return VoedingDoelen(doel(data["target_kcal"]), doel(data["target_eiwit_g"] ?: data["target_eiwit"]), doel(data["target_kh_g"] ?: data["target_kh"]), doel(data["target_vet_g"] ?: data["target_vet"]), doel(data["target_vezels_g"]))
    }

    fun stand(s: Macro, d: VoedingDoelen): DagStand {
        val gegeten = rondJs(s.kcal)
        val kcal = d.kcal?.let { dk -> KcalStand(gegeten, rondJs(dk), rondJs(dk) - gegeten, minOf(1.0, maxOf(0.0, s.kcal) / dk), if (rondJs(dk) - gegeten >= 0) "accent" else "over") }
            ?: KcalStand(gegeten, null, null, 0.0, "neutraal")
        fun macro(waarde: Double, doel: Double?, vezels: Boolean = false) = if (doel == null) MacroStand(rond1Js(waarde), null, 0.0, "neutraal")
            else MacroStand(rond1Js(waarde), rondJs(doel), rondJs(minOf(1.0, waarde / doel) * 100), if (vezels) (if (waarde >= doel) "groen" else "accent") else if (waarde > doel) "over" else "accent")
        return DagStand(kcal, macro(s.eiwit, d.eiwit), macro(s.kh, d.kh), macro(s.vet, d.vet), macro(s.vezels, d.vezels, true))
    }

    /** De dag per maaltijd, in de vaste volgorde, ook als een maaltijd leeg is: (aantal items, totaal). */
    fun perMaaltijd(rijen: List<JsonElement>) = Maaltijd.entries.associateWith { m -> rijen.filter { maaltijd(it) == m }.flatMap(::items).let { it.size to afgerond(som(it)) } }

    // --- porties

    const val PORTIE_MIN = 1
    const val PORTIE_MAX = 2000

    /** Een gewicht binnen de grenzen: een heel getal van 1 tot 2000. */
    fun portieGram(g: Double?): Int = if (g == null || !g.isFinite()) PORTIE_MIN else rondJs(g).toInt().takeIf { it != 0 }?.coerceIn(PORTIE_MIN, PORTIE_MAX) ?: PORTIE_MIN

    /** Wat een portie van zoveel gram bevat. */
    fun portie(per100: Macro, gram: Int): Macro {
        val f = gram / 100.0
        return Macro(rondJs(per100.kcal * f), rond1Js(per100.eiwit * f), rond1Js(per100.vet * f), rond1Js(per100.kh * f), rond1Js(per100.vezels * f))
    }

    /** De waarden per 100 gram: een merkproduct geeft ze zelf mee, anders volgen ze uit de standaardportie. */
    fun per100(item: JsonElement?): Macro {
        item["per100"]?.let { return Macro.van(it) }
        val basis = getal(item["portie"]["grams"])?.takeIf { it != 0.0 } ?: 100.0
        val m = item["macros"]
        fun per(veld: String) = ((getal(m[veld]) ?: 0.0) / basis) * 100
        return Macro(per("kcal"), per("eiwit"), per("vet"), per("kh"), per("vezels"))
    }
}

data class VoedingDoelen(val kcal: Double?, val eiwit: Double?, val kh: Double?, val vet: Double?, val vezels: Double?) {
    val iets get() = listOf(kcal, eiwit, kh, vet, vezels).any { it != null }
}
data class KcalStand(val gegeten: Double, val doel: Double?, val rest: Double?, val deel: Double, val toon: String)
data class MacroStand(val gegeten: Double, val doel: Double?, val procent: Double, val toon: String)
data class DagStand(val kcal: KcalStand, val eiwit: MacroStand, val kh: MacroStand, val vet: MacroStand, val vezels: MacroStand)

/** Eén dag zoals de server ze uitrekent (log/voeding-dag), eventueel met wat nog wacht erbij. */
class VoedingDag(val datum: String, val stand: DagStand, val doelen: VoedingDoelen, val rijen: List<JsonElement>) {
    /** Dezelfde dag met de registraties die nog op verbinding wachten erbij, opnieuw uitgerekend. */
    fun met(extra: List<JsonElement>): VoedingDag = if (extra.isEmpty()) this else metRijen(rijen + extra)
    /** Dezelfde dag met andere rijen, opnieuw uitgerekend. */
    fun metRijen(nieuw: List<JsonElement>) = VoedingDag(datum, VoedingReken.stand(VoedingReken.somVanRijen(nieuw), doelen), doelen, nieuw)

    companion object {
        /** `datum`: de gevraagde dag, voor een antwoord dat ze niet meegeeft. */
        fun lees(j: JsonElement?, datum: String? = null): VoedingDag? {
            val s = j["stand"] ?: return null
            fun kcal(k: JsonElement?) = KcalStand(k["gegeten"].getal ?: 0.0, k["doel"].getal, k["rest"].getal, k["deel"].getal ?: 0.0, k["toon"].tekst ?: "neutraal")
            fun macro(m: JsonElement?) = MacroStand(m["gegeten"].getal ?: 0.0, m["doel"].getal, m["procent"].getal ?: 0.0, m["toon"].tekst ?: "neutraal")
            val stand = DagStand(kcal(s["kcal"]), macro(s["eiwit"]), macro(s["kh"]), macro(s["vet"]), macro(s["vezels"]))
            val d = j["doelen"]
            // Een server zonder de doelen apart: die uit de stand.
            val doelen = VoedingDoelen(d["kcal"].getal ?: stand.kcal.doel, d["eiwit"].getal ?: stand.eiwit.doel, d["kh"].getal ?: stand.kh.doel, d["vet"].getal ?: stand.vet.doel, d["vezels"].getal ?: stand.vezels.doel)
            return VoedingDag(j["datum"].tekst ?: datum ?: return null, stand, doelen, j["rijen"].lijst)
        }

        /** Een lege dag met de laatst bekende doelen: zonder verbinding kan loggen toch. */
    }
}

/** Eén regel op het scherm: een item uit een bewaarde (of wachtende) rij. */
class VoedingRegel(val rij: JsonElement, val index: Int) {
    val item get() = VoedingReken.items(rij)[index]
    val dag get() = rij["log_date"].tekst?.take(10) ?: rij["data"]["datum"].tekst.orEmpty()
    val sleutel get() = "${rij["id"].id ?: rij["request_id"].tekst}-$index"
    val naam get() = item["name"].tekst ?: "?"
    val gram get() = VoedingReken.getal(item["grams"])
    val macro get() = Macro.van(item)
    val maaltijd get() = VoedingReken.maaltijd(rij)
    val bron get() = item["source"].tekst.orEmpty().lowercase()
    /** De foto bij deze maaltijd (media_assets). Ze gaat samen met de maaltijd weg. */
    val foto get() = rij["data"]["asset_id"].tekst
    /** Staat nog op het toestel en wacht op verbinding. */
    val wacht get() = rij["wacht"].waar == true
}

/** Een recept uit het kookboek: geen gewicht, wel drie porties met vaste waarden (kookboek/recepten). */
class VoedingRecept private constructor(val id: String, val titel: String, val categorie: String, val porties: Map<String, Macro>) {
    /** Het kookboek opent op medium; ontbreekt die, dan de kleinste portie die er wel is. */
    val standaard get() = if ("medium" in porties) "medium" else porties.keys.first()

    /** Het item zoals het bewaard wordt. Zonder gewicht: de dag toont dan "1 portie". */
    fun item(portie: String): JsonObject {
        val p = porties[portie] ?: throw AppFout(t("Deze portie bestaat niet voor dit recept."))
        return buildJsonObject {
            put("name", "$titel (${label(portie)})"); put("kcal", getalJson(p.kcal)); put("eiwit", getalJson(p.eiwit)); put("vet", getalJson(p.vet)); put("kh", getalJson(p.kh)); put("vezels", 0)
            put("source", "kookboek"); put("confidence", "high"); put("edited", false); put("sourceId", "$id:$portie")
        }
    }

    /** Het recept met de gekozen portie als maaltijd voor Mijn maaltijden: één ingrediënt zonder gewicht. */
    fun ingredient(portie: String): JsonObject = item(portie).let { i -> buildJsonObject { for (veld in listOf("name", "grams", "kcal", "eiwit", "vet", "kh", "vezels")) put(veld, i[veld] ?: JsonNull) } }

    companion object {
        private val PORTIES = linkedMapOf("small" to "Small", "medium" to "Medium", "large" to "Large")
        private val CATEGORIEEN = setOf("ontbijt", "lunch", "diner", "snack", "drink")
        fun label(portie: String) = PORTIES[portie].orEmpty()

        fun lees(j: JsonElement?): VoedingRecept? {
            val porties = PORTIES.keys.mapNotNull { naam ->
                val w = listOf("kcal", "eiwit", "vet", "kh").map { veld -> (j["porties"][naam][veld] as? JsonPrimitive)?.takeUnless { it.isString }?.getal?.takeIf { it >= 0 } }
                if (w.any { it == null }) null else naam to Macro(w[0]!!, w[1]!!, w[2]!!, w[3]!!)
            }.toMap()
            return VoedingRecept(j["id"].tekst?.ifEmpty { null } ?: return null, j["titel"].tekst?.trim()?.ifEmpty { null } ?: return null, j["categorie"].tekst?.takeIf { it in CATEGORIEEN } ?: return null, porties.ifEmpty { return null })
        }
    }
}

/** Een zoekresultaat: een voedingsmiddel uit de lijst, een eigen item van de coach, een merkproduct of een recept. */
class Voedingsmiddel(
    val id: String, val naam: String,
    /** Het gewicht van de gewone portie. */
    val portieGram: Double, val eenheid: String, val per100: Macro, val portie: Macro,
    /** "mdk", of "off": een merkproduct uit Open Food Facts, met zijn streepjescode als `bronId`. */
    val bron: String = "mdk", val bronId: String? = null, val recept: VoedingRecept? = null, val aliassen: List<String> = emptyList(), val categorie: String? = null,
) {
    /** Zoals de zoekfunctie ze vergelijkt (normaliseer uit food-search.js). */
    val naamVlak = VoedingZoek.normaliseer(naam)
    val aliasVlak = aliassen.map(VoedingZoek::normaliseer)
    val isMerk get() = bron == "off"

    /** Het item zoals het bewaard wordt, bij dit gewicht. */
    fun item(gram: Int): JsonObject = VoedingBasis.vanProduct(this).met(gram.toDouble())

    companion object {
        /** Een product uit voedingsmiddelen.json, uit custom_foods, of (als de bron "off" is) uit Open Food Facts. */
        fun lees(j: JsonElement?, id: String): Voedingsmiddel? {
            val naam = j["name"].tekst?.ifEmpty { null } ?: return null
            val merk = j["source"].tekst == "off"
            val gram = minOf(VoedingBasis.GRAM_MAX, VoedingReken.getal(j["portie"]["grams"])?.takeIf { it > 0 } ?: 100.0)
            return Voedingsmiddel(
                if (merk) j["id"].tekst ?: id else id, naam, gram, if (j["portie"]["unit"].tekst == "ml") "ml" else "g", VoedingReken.per100(j), Macro.van(j["macros"]),
                if (merk) "off" else "mdk", if (merk) j["code"].tekst else null, null, j["aliases"].lijst.mapNotNull { it.tekst }, j["category"].tekst,
            )
        }

        /** Een recept staat tussen de zoekresultaten met de waarden van zijn gewone portie. */
        fun van(recept: VoedingRecept): Voedingsmiddel {
            val p = recept.porties.getValue(recept.standaard)
            return Voedingsmiddel("kookboek-${recept.id}", recept.titel, 100.0, "g", p, p, "kookboek", recept.id, recept, categorie = recept.categorie)
        }
    }
}

/** Zoeken zoals assets/features/client/food-search.js (zoekVoeding): in het Nederlands, en voor wie Engels koos ook in het Engels. */
object VoedingZoek {
    private val tekens = Regex("[̀-ͯ]")
    // Ook een harde spatie. Niet met (?U): dat kent de patroonmotor van Android niet, en de app viel erop uit.
    private val wit = Regex("[\\s\\p{Z}]+")

    /** Kleine letters, accenten weg, witruimte samengevoegd. */
    fun normaliseer(s: String) = Normalizer.normalize(s.lowercase(Locale.ROOT), Normalizer.Form.NFD).replace(tekens, "").replace(wit, " ").trim()

    private fun letter(c: Char) = c in 'a'..'z' || c in '0'..'9'
    private fun heelWoord(t: String, eind: Int) = eind >= t.length || !letter(t[eind])

    /** Waar begint w als woord in de naam (na een spatie of haakje)? waar = heel woord, onwaar = begin van een samenstelling. */
    private fun woordInNaam(naam: String, w: String): Boolean? {
        var deel = -1
        var i = naam.indexOf(w, 1)
        while (i > 0) {
            if (naam[i - 1] == ' ' || naam[i - 1] == '(') {
                if (heelWoord(naam, i + w.length)) return true
                deel = i
            }
            i = naam.indexOf(w, i + 1)
        }
        return if (deel > 0) false else null
    }

    /** Volledig woord vooraan > begin van een samenstelling > woord verderop > alias > ergens in de naam. */
    private fun score(naam: String, aliassen: List<String>, w: String): Double {
        var s = when {
            naam.startsWith(w) -> if (heelWoord(naam, w.length)) 3.3 else 3.0
            else -> when (woordInNaam(naam, w)) { true -> 2.5; false -> 2.0; null -> if (naam.contains(w)) 1.5 else 0.0 }
        }
        for (a in aliassen) { if (a.startsWith(w)) s = maxOf(s, 2.5) else if (a.contains(w)) s = maxOf(s, 1.2) }
        return s
    }

    /** Meervoud als laatste redmiddel: "krielaardappelen" vindt "krielaardappel". */
    private fun woordScore(it: Voedingsmiddel, w: String): Double {
        val s = score(it.naamVlak, it.aliasVlak, w)
        if (s != 0.0 || w.length < 5) return s
        var beste = 0.0
        for (uitgang in listOf("'s", "s", "en")) {
            if (!w.endsWith(uitgang)) continue
            val stam = w.dropLast(uitgang.length)
            if (stam.length >= 4) beste = maxOf(beste, score(it.naamVlak, it.aliasVlak, stam) * 0.9)
        }
        return beste
    }

    /**
     * Engels: hetzelfde woord telt met zijn beste score uit de twee talen, zodat "chicken breast" en "kipfilet" allebei
     * werken. Het Engelse meervoud is een eigen laatste redmiddel: "tomatoes" vindt "tomato", "berries" vindt "berry".
     */
    private fun woordScore(it: Voedingsmiddel, en: VoedingTaal.Woorden, w: String): Double {
        val s = maxOf(woordScore(it, w), score(en.vlak, en.alias, w))
        if (s > 0 || w.length < 4) return s
        var beste = 0.0
        for ((uitgang, vervanging, minstens) in ENGELS_MEERVOUD) {
            if (!w.endsWith(uitgang)) continue
            val stam = w.dropLast(uitgang.length) + vervanging
            if (stam.length >= minstens) beste = maxOf(beste, score(en.vlak, en.alias, stam) * 0.7)
        }
        return beste
    }
    private val ENGELS_MEERVOUD = listOf(Triple("'s", "", 3), Triple("ies", "y", 4), Triple("es", "", 4), Triple("s", "", 3), Triple("y", "", 4))

    /** Elk woord moet ergens passen. Wie exact een naam of zoekterm typt, krijgt dat item bovenaan. */
    fun zoek(lijst: List<Voedingsmiddel>, vraag: String, limiet: Int = 30): List<Voedingsmiddel> {
        val volledig = normaliseer(vraag)
        val woorden = volledig.split(' ').filter { it.isNotEmpty() }
        if (woorden.isEmpty()) return emptyList()
        // Score, lengte van de naam die de klant ziet, en het product zelf.
        val uit = ArrayList<Triple<Double, Int, Voedingsmiddel>>()
        for (kandidaat in lijst) {
            var totaal = 0.0
            var alles = true
            val en = VoedingTaal.woorden(kandidaat.naam)
            for (w in woorden) { val s = if (en == null) woordScore(kandidaat, w) else woordScore(kandidaat, en, w); if (s == 0.0) { alles = false; break }; totaal += s }
            if (!alles) continue
            if (kandidaat.naamVlak == volledig || volledig in kandidaat.aliasVlak || en != null && (en.vlak == volledig || volledig in en.alias)) totaal += 2
            uit += Triple(totaal, (en?.naam ?: kandidaat.naam).length, kandidaat)
        }
        // Bij gelijke score eerst de kortste naam; daarna de volgorde van de lijst.
        return uit.sortedWith(compareByDescending<Triple<Double, Int, Voedingsmiddel>> { it.first }.thenBy { it.second }).take(limiet).map { it.third }
    }
}

/** Een bewaarde maaltijd uit Mijn maaltijden: een naam met 1 tot 30 ingrediënten (meal-model.js). */
class BewaardeMaaltijd(val id: String, val naam: String, val items: List<JsonObject>) {
    /** De naam in de taal van het scherm; bewaard blijft `naam`. */
    val opScherm get() = VoedingTaal.maaltijd(naam)
    private val namen = listOf(naam) + items.map { it["name"].tekst.orEmpty() }
    /** Wie Engels koos, vindt een maaltijd ook met de Engelse naam van een ingrediënt. */
    private val zoekTekst get() = VoedingZoek.normaliseer((namen + namen.mapNotNull { VoedingTaal.woorden(it)?.naam }).joinToString(" "))

    /** De totalen bij een aantal porties. Een waarde die ontbreekt telt als 0. */
    fun totalen(porties: Double): Macro {
        fun som(veld: String) = items.sumOf { it[veld].getal ?: 0.0 } * porties
        return Macro(rondJs(som("kcal")), rond1Js(som("eiwit")), rond1Js(som("vet")), rond1Js(som("kh")), rond1Js(som("vezels")))
    }

    /** De items zoals ze in nutrition_logs komen: elk ingrediënt geschaald naar het aantal porties. */
    fun itemsVoorDag(porties: Double): List<JsonObject> = items.map { item ->
        val gram = item["grams"].getal
        val naam = item["name"].tekst.orEmpty()
        buildJsonObject {
            put("name", if (gram == null && porties != 1.0) "$naam × ${Getal.veld(rond1Js(porties))}".take(200) else naam)
            gram?.let { put("grams", getalJson(rond1Js(it * porties))) }
            for (veld in listOf("kcal", "eiwit", "kh", "vet", "vezels")) put(veld, getalJson(rond1Js((item[veld].getal ?: 0.0) * porties)))
            put("source", "saved"); put("confidence", "user"); put("edited", porties != 1.0)
        }
    }

    fun past(tekst: String): Boolean { val hier = zoekTekst; return VoedingZoek.normaliseer(tekst).split(' ').filter { it.isNotEmpty() }.all { hier.contains(it) } }

    companion object {
        val VELDEN = listOf("grams", "kcal", "eiwit", "vet", "kh", "vezels")

        fun lees(rij: JsonElement?): BewaardeMaaltijd? {
            val schoon = runCatching { normaal(rij["data"]["name"].tekst, rij["data"]["items"].lijst) }.getOrNull() ?: return null
            return BewaardeMaaltijd(rij["id"].id ?: return null, schoon["name"].tekst.orEmpty(), schoon["items"].lijst.map { it as JsonObject })
        }

        fun geldigePorties(n: Double?) = n != null && n.isFinite() && n > 0 && n <= 20

        /** normalizeMeal: een naam en 1 tot 30 ingrediënten met een naam en zes getallen (of niets). */
        fun normaal(naam: String?, items: List<JsonElement>): JsonObject {
            if (items.size !in 1..30) throw AppFout(t("Deze maaltijd bevat geen geldige ingrediënten."))
            val schoon = items.map { item ->
                val n = item["name"].tekst.orEmpty().trim()
                if (n.isEmpty() || n.length > 200) throw AppFout(t("Geef elk ingrediënt een naam van maximaal 200 tekens."))
                buildJsonObject {
                    put("name", n)
                    for (veld in VELDEN) {
                        val w = (item as? JsonObject)?.get(veld)
                        when {
                            w == null || w is JsonNull -> put(veld, JsonNull)
                            w is JsonPrimitive && !w.isString && w.getal?.let { it in 0.0..50_000.0 } == true -> put(veld, getalJson(w.getal!!))
                            else -> throw AppFout(t("Controleer de portie en voedingswaarden."))
                        }
                    }
                }
            }
            val titel = naam?.trim()?.ifEmpty { null } ?: schoon[0]["name"].tekst.orEmpty()
            if (titel.isEmpty() || titel.length > 200) throw AppFout(t("Geef de maaltijd een naam van maximaal 200 tekens."))
            return buildJsonObject { put("name", titel); put("items", JsonArray(schoon)) }
        }
    }
}

/** Getallen en datums zoals op web: een komma en duizendtallen, in de taal van de klant. */
object VoedingTekst {
    private fun getal(n: Double, decimalen: Int) = NumberFormat.getNumberInstance(Taal.locale).apply { maximumFractionDigits = decimalen }.format(n)
    /** Hoogstens één cijfer na de komma: "12,5", "1.250". */
    fun komma(n: Double) = getal(rond1Js(n), 1)
    /** Zonder cijfers na de komma: "1.850". */
    fun heel(n: Double) = getal(rondJs(n), 0)
    fun kcal(n: Double) = t("{kcal} kcal", "kcal" to heel(n))
    /** Zonder vezels als de bron ze niet kent (een recept). Een nieuwe regel begint enkel na een komma, nooit tussen "4,5 g" en "vezels". */
    fun macros(m: Macro, vezels: Boolean = true) = (
        if (vezels) t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet, {vezels} g vezels", "eiwit" to komma(m.eiwit), "kh" to komma(m.kh), "vet" to komma(m.vet), "vezels" to komma(m.vezels))
        else t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet", "eiwit" to komma(m.eiwit), "kh" to komma(m.kh), "vet" to komma(m.vet))
    ).split(", ").joinToString(", ") { it.replace(' ', '\u00A0') }

    /** Bewaren lukte niet. De klant mag gerust nog eens tikken: dezelfde aanvraagcode maakt geen tweede rij. */
    fun nietOpgeslagen(f: AppFout) = t("Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", "fout" to f.tekst)

    private val zone = ZoneId.of("Europe/Brussels")
    fun morgen(): String = LocalDate.now(zone).plusDays(1).toString()

    /** In een zin: "gisteren", "20 december". */
    fun dagInZin(iso: String) = dagLabel(iso).replaceFirstChar { it.lowercase(Taal.locale) }
    /** "Vandaag", "Gisteren", "Morgen", anders "20 december" (met het jaar als het een ander jaar is). */
    fun dagLabel(iso: String): String {
        val nu = LocalDate.now(zone)
        return when (iso) {
            nu.toString() -> t("Vandaag")
            nu.minusDays(1).toString() -> t("Gisteren")
            nu.plusDays(1).toString() -> t("Morgen")
            else -> runCatching { LocalDate.parse(iso).let { it.format(DateTimeFormatter.ofPattern(if (it.year == nu.year) "d MMMM" else "d MMMM yyyy", Taal.locale)) } }.getOrDefault(iso)
        }
    }
}
