// De zinnen van Training: het doel, de vorige keer, wat er aan een set ontbreekt, een record. Zelfde zinnen als op web
// (set-regels.js, volgende-training.js) en iPhone (TrainingRegels.swift). Alles gaat door t().
package com.mdkpersonalcoaching.loggen

import kotlinx.serialization.json.JsonElement

/** Het doel zoals de coach het schreef, begrepen waar dat kan: "8-10", "10", "30 sec". Al de rest blijft zijn eigen tekst. */
object TrainingDoel {
    private const val GETAL = """\d+(?:[.,]\d+)?"""
    private val getal = Regex(GETAL)
    private val bereik = Regex("""($GETAL)\s*(?:-|\u2010|\u2011|\u2012|\u2013|\u2014|tot|to|t/m|à|a)\s*($GETAL)""", RegexOption.IGNORE_CASE)
    private val seconden = Regex("""(.*\d)\s*(?:s|sec\.?|secs|seconden|seconde|seconds?|["\u2033])""", RegexOption.IGNORE_CASE)

    /** "6 tot 8", "10" of "30 seconden"; niets als het geen gewoon getal is ("AMRAP", "10 per kant"). */
    fun aantal(doel: String): String? {
        val sec = seconden.matchEntire(doel); val kern = (sec?.groupValues?.get(1) ?: doel).trim()
        fun nl(tekst: String) = TrainingTekst.nl(Getal.lees(tekst) ?: 0.0)
        val reeks = bereik.matchEntire(kern)?.groupValues
        val aantal = if (reeks != null) t("{van} tot {tot}", "van" to nl(reeks[1]), "tot" to nl(reeks[2])) else if (getal.matches(kern)) nl(kern) else return null
        return if (sec == null) aantal else t("{aantal} seconden", "aantal" to aantal)
    }

    /** Het getal dat in het vak komt als je het doel overneemt: van "8-10" de 8, van "10 per kant" de 10. */
    fun eerste(doel: String?): Double? = getal.find(doel.orEmpty())?.value?.let(Getal::lees)

    /** De minuten uit het doel van een cardio-oefening: "20", "20 min" of "20 minuten". */
    fun minuten(doel: String?): Double? =
        Regex("""\s*(\d+([.,]\d+)?)\s*(min(uten|uut)?\.?|')?\s*""", RegexOption.IGNORE_CASE).matchEntire(doel.orEmpty())?.groupValues?.get(1)?.let(Getal::lees)
}

object TrainingTekst {
    fun nl(n: Double) = Opmaak.getal(n, 2)
    fun hoofdletter(tekst: String) = tekst.replaceFirstChar(Char::uppercase)
    fun dag(iso: String) = Opmaak.datumInZin(iso)

    // --- het doel

    /**
     * Het doel in één zin: "3 sets van 6 tot 8, met 85 kg". Zonder gewicht valt het laatste stuk weg; vrije tekst staat
     * letterlijk achter het aantal sets. Cardio houdt zijn eigen vorm ("20 min", "4 × 5 min"), en is leeg zonder doel.
     */
    fun doelzin(slot: Slot): String {
        val zin = doel(slot); val kg = slot.kgDoel ?: 0.0
        return if (slot.cardio || zin.isEmpty() || kg <= 0) zin else t("{zin}, met {kg} kg", "zin" to zin, "kg" to nl(kg))
    }

    /** Dezelfde zin zonder het gewicht. */
    fun doel(slot: Slot): String {
        val doel = slot.repsDoel.orEmpty().trim()
        if (slot.extra) return ""
        if (slot.cardio) {
            val kort = if (Regex("""\d+([.,]\d+)?""").matches(doel)) "$doel min" else doel
            return if (doel.isNotEmpty() && slot.sets > 1) "${slot.sets} × $kort" else kort
        }
        if (doel.isEmpty()) return meervoud(slot.sets, "1 set", "{n} sets")
        return TrainingDoel.aantal(doel)?.let { meervoud(slot.sets, "1 set van {doel}", "{n} sets van {doel}", "doel" to it) } ?: meervoud(slot.sets, "1 set, {doel}", "{n} sets, {doel}", "doel" to doel)
    }

    /** Een zin eindigt op een nieuwe regel, of op een punt met daarna een hoofdletter ("12,5 kg" en "bv. 10" dus niet). */
    private val zinseinde = Regex("""[.!?]\s+(?=\p{Lu})|\n+""")

    /** Een lange tip in het kort: de eerste twee zinnen (Max, 23/12/2026). Leeg als er niets te verbergen valt. */
    fun kortTip(tip: String): String? {
        val tekst = tip.trim()
        if (tekst.codePointCount(0, tekst.length) <= 80) return null
        val einde = zinseinde.findAll(tekst).drop(1).firstOrNull() ?: return null
        return tekst.take(einde.range.first + if (einde.value[0] == '\n') 0 else 1)
    }

    // --- wat er gelogd is

    fun herhalingen(n: Double) = t(if (n == 1.0) "1 herhaling" else "{n} herhalingen", "n" to nl(n))

    /** Een set uit het logboek: "87,5 kg × 7", zonder gewicht "15 herhalingen", bij cardio "25 min · 4,2 km". */
    fun set(s: JsonElement): String {
        val min = s["duration_min"].getal ?: 0.0; val kg = s["weight_kg"].getal ?: 0.0; val reps = s["reps"].getal ?: 0.0
        if (min > 0) return listOfNotNull(t("{n} min", "n" to nl(min)), TrainingRegels.afstand(s)?.let { t("{n} km", "n" to nl(it)) }).joinToString(" · ")
        return if (kg > 0) t("{kg} kg × {n}", "kg" to nl(kg), "n" to nl(reps)) else herhalingen(reps)
    }

    /**
     * De sets van één keer in één regel. Waren ze allemaal gelijk, dan staat het er één keer ("87,5 kg × 7"); bleef het
     * gewicht gelijk, dan komen de herhalingen na elkaar ("87,5 kg × 7, 7, 6").
     */
    fun sets(sets: List<JsonElement>): String {
        sets.map(::set).distinct().singleOrNull()?.let { return it }
        val delen = mutableListOf<String>(); var vorig = 0.0
        for (s in sets) {
            val kg = if ((s["duration_min"].getal ?: 0.0) > 0) 0.0 else s["weight_kg"].getal ?: 0.0
            if (kg > 0 && kg == vorig) delen += "${delen.removeAt(delen.lastIndex)}, ${nl(s["reps"].getal ?: 0.0)}" else delen += set(s)
            vorig = kg
        }
        return delen.joinToString(" / ")
    }

    /** "Hoe zwaar: 8, 8, 9", als de klant dat toen invulde. */
    fun zwaarte(sets: List<JsonElement>): String? {
        val cijfers = sets.mapNotNull { it["rpe"].getal?.let(::nl) }.ifEmpty { return null }
        return t("Hoe zwaar: {n}", "n" to (cijfers.distinct().singleOrNull() ?: cijfers.joinToString(", ")))
    }

    /**
     * Eén nieuw record uit het antwoord van de server, in een gewone zin. Bleef het gewicht gelijk, dan staan de
     * herhalingen er twee keer: "Zwaarste set: 87,5 kg × 8. Je vorige record was 87,5 kg × 7."
     */
    fun record(r: JsonElement): String {
        val nu = r["waarde"].getal ?: 0.0; val oud = r["vorige"].getal ?: 0.0
        fun kg(n: Double) = t("{n} kg", "n" to nl(n))
        fun set(n: Double, reps: Double) = t("{kg} kg × {n}", "kg" to nl(n), "n" to nl(reps))
        return when (r["soort"].tekst) {
            "gewicht" -> {
                val zwaarste = r["kg"].getal ?: nu
                val toen = r["vorige_reps"].getal?.takeIf { oud == zwaarste }
                t("Zwaarste set: {nieuw}. Je vorige record was {oud}.", "nieuw" to set(zwaarste, r["reps"].getal ?: 0.0), "oud" to if (toen == null) kg(oud) else set(oud, toen))
            }
            "volume" -> t("Meeste volume: {nieuw}. Je vorige record was {oud}.", "nieuw" to kg(Math.round(nu).toDouble()), "oud" to kg(Math.round(oud).toDouble()))
            "reps" -> t("Meeste herhalingen: {nieuw}. Je vorige record was {oud}.", "nieuw" to nl(nu), "oud" to nl(oud))
            else -> t("Nieuw record: {nieuw}. Je vorige record was {oud}.", "nieuw" to kg(nu), "oud" to kg(oud))
        }
    }

    // --- een oefening en een training

    /** De spieren van een oefening, de belangrijkste eerst: "Borst, triceps, schouders". */
    fun spieren(o: Oefening): String? {
        val namen = (o.spieren + o.hulpspieren).mapNotNull(Progressie.spieren::get).ifEmpty { listOfNotNull(o.spiergroep?.takeIf { it.isNotEmpty() && it != "overig" }?.let(::hoofdletter)) }
        return namen.ifEmpty { null }?.let { hoofdletter(it.joinToString(", ") { naam -> t(naam).lowercase(Taal.locale) }) }
    }

    private fun minuten(w: Workout) = w.minuten?.let { Math.round(it).toInt() }?.takeIf { it > 0 }

    /** "Squat en drukken, ongeveer 60 minuten", onder de naam van de training. */
    fun ondertitel(w: Workout): String? {
        val n = minuten(w) ?: return w.focus
        return w.focus?.let { t("{focus}, ongeveer {n} minuten", "focus" to it, "n" to n) } ?: t("Ongeveer {n} minuten", "n" to n)
    }

    /** "6 oefeningen, ongeveer 60 minuten", op de kaart van je volgende training. */
    fun omvang(w: Workout): String {
        val oefeningen = meervoud(w.oefeningen.size, "1 oefening", "{n} oefeningen")
        return minuten(w)?.let { t("{oefeningen}, ongeveer {n} minuten", "oefeningen" to oefeningen, "n" to it) } ?: oefeningen
    }

    /** "Heup en trekken, laatst op 19 december"; nog nooit gedaan: enkel waar de training over gaat. */
    fun laatst(w: Workout, logs: List<TrainingLog>): String? {
        val laatst = when (val dag = TrainingRegels.laatst(w, logs)?.let(::dag)) { null -> null; t("vandaag") -> t("laatst vandaag"); t("gisteren") -> t("laatst gisteren"); else -> t("laatst op {dag}", "dag" to dag) }
        return listOfNotNull(w.focus, laatst).joinToString(", ").ifEmpty { null }?.let(::hoofdletter)
    }

    // --- een set waar iets aan ontbreekt

    /** De titel van het blad bij het afronden: "Set 1 heeft nog geen gewicht". */
    fun vraagTitel(half: HalveSet) = t(
        when (half.mist) { Vak.REPS -> "Set {n} heeft nog geen herhalingen"; Vak.MIN -> "Set {n} heeft nog geen minuten"; else -> "Set {n} heeft nog geen gewicht" }, "n" to half.i + 1,
    )

    /**
     * De regel eronder: welke oefening, en wat er al wel staat. "Push-up, 15 herhalingen. Enkel je eigen gewicht? Vul 0
     * in." De vraag staat er enkel bij een oefening die je met je eigen gewicht kan doen.
     */
    fun vraagRegel(half: HalveSet, set: SetInvoer, naam: String, eigenGewicht: Boolean): String {
        // Wat geen getal is, blijft staan zoals het getypt is.
        fun toon(vak: Vak) = Getal.lees(set[vak])?.let(::nl) ?: set[vak].trim()
        return when (half.mist) {
            Vak.REPS -> t("{naam}, {kg} kg.", "naam" to naam, "kg" to toon(Vak.KG))
            Vak.MIN -> t("{naam}, {km} km.", "naam" to naam, "km" to toon(Vak.KM))
            else -> t(if (Getal.lees(set.reps) == 1.0) "{naam}, {aantal} herhaling." else "{naam}, {aantal} herhalingen.", "naam" to naam, "aantal" to toon(Vak.REPS)) +
                if (eigenGewicht) " " + t("Enkel je eigen gewicht? Vul 0 in.") else ""
        }
    }
}
