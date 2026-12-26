// Waar de klant in de app is, en hoe hij terugkomt (Max, 23/12/2026). Eén stap terug is de pagina erboven in dit tabblad, en
// op de eerste pagina het tabblad waar hij vandaan kwam. Zo eindigt hij altijd op Vandaag. De knop "‹ Terug", de veeg en de
// systeemknop gaan alle drie langs `terug` (Schil.kt), zoals `Navigatie` in Schil.swift.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.saveable.listSaver

/** Op Training en Voeding: de pagina van Progressie die er bovenop openging ("Mijn training-data"). Het tweede stuk van het pad zegt welke. */
const val CIJFERS = "*cijfers"
val KOMPAS_CIJFERS = listOf(CIJFERS, "training")
val VOEDING_CIJFERS = listOf(CIJFERS, "voeding")
/** Schema bouwen, op Training. */
val KOMPAS_PAD = listOf("*kompas")
/** Vooraan in een pad van Training voor wie via "Alle programma's" komt: de weg terug gaat dan ook daar langs. */
const val ALLE = "*"

/** Eén pagina van de app. Een leeg pad is de eerste pagina van het tabblad. */
data class Pagina(val tab: Tab, val pad: List<String> = emptyList()) {
    /** De pagina erboven in hetzelfde tabblad, of niets op de eerste pagina. */
    val ouder: Pagina? get() = when {
        pad.isEmpty() -> null
        pad[0] == CIJFERS -> listOf(CIJFERS) + progressieOuder(pad.getOrElse(1) { "" }).orEmpty()
        else -> when (tab) {
            Tab.TRAINING -> trainingOuder()
            Tab.PROGRESSIE -> progressieOuder(pad[0])?.let(::listOf)
            // Metingen vanaf een ander tabblad: "meting" is er de eerste pagina, met daarachter de lijst en een dag eruit.
            Tab.METINGEN -> if (pad[0] == METINGEN) emptyList() else if (pad[0].startsWith("$METINGEN/")) listOf(METINGEN) else null
            // Een andere dag op de kaart is geen stap dieper; een dag uit de lijst wel.
            Tab.DAGBOEK -> if (pad[0].startsWith("$DAGBOEK_OVERZICHT/")) listOf(DAGBOEK_OVERZICHT) else if (pad[0] == DAGBOEK_OVERZICHT) emptyList() else null
            Tab.MEER -> if (pad[0] == MeerPad.WACHTWOORD) listOf(MeerPad.ACCOUNT) else emptyList()
            // Elk gesprek met het MDK'tje heeft zijn eigen nummer.
            Tab.CHAT, Tab.VANDAAG -> null
            Tab.VOEDING -> emptyList()
        }
    }?.let { van(tab, it) }

    /** Het id van een programma, daarna dat van een training, en soms de dag waarop ze begon: dan ging ze rechtstreeks open. */
    private fun trainingOuder(): List<String> {
        val via = pad.takeWhile { it == ALLE }; val ids = pad.drop(via.size)
        return if (ids.size == 1) via else if (ids.size == 2) via + ids[0] else emptyList()
    }

    /** Een andere dag op dezelfde kaart is dezelfde pagina: ze blijft staan waar ze stond. */
    val sleutel: String get() {
        val p = pad.joinToString("\n"); val zonder = if (tab == Tab.TRAINING) p else p.replace(DAG, "")
        return "$tab\n" + if (zonder.endsWith("$METING/")) zonder.dropLast(1) else zonder
    }

    companion object {
        private val DAG = Regex("""\d{4}-\d{2}-\d{2}$""")
        /** Het pad van een eerste pagina is altijd leeg, hoe het ook geschreven staat. */
        fun van(tab: Tab, pad: List<String>) = Pagina(tab, if (pad == listOf("") || pad == listOf(CIJFERS) || pad == listOf(CIJFERS, "") || tab == Tab.METINGEN && pad == listOf(METING)) emptyList() else pad)
        fun van(tab: Tab, pad: String) = van(tab, listOf(pad))
    }
}

/** De stand van de app. Elke stap geeft een nieuwe stand; `Schil` onthoudt ze, ook als het toestel de app even weglegt. */
data class Navigatie(val tab: Tab = Tab.VANDAAG, private val eerder: List<Tab> = emptyList(), private val paden: Map<Tab, List<String>> = emptyMap()) {
    val plek get() = plek(tab)
    fun plek(t: Tab) = Pagina(t, paden[t].orEmpty())

    /** Het tabblad waar je vandaan kwam toen `t` openging, of niets op Vandaag: dat is het begin. */
    fun herkomst(t: Tab = tab): Tab? = if (t == Tab.VANDAAG) null else eerder.takeWhile { it != t }.lastOrNull() ?: Tab.VANDAAG
    /** Waar "terug" je brengt. */
    val vorige: Pagina? get() = plek.ouder ?: herkomst()?.let(::plek)
    /** Wat in het menu oplicht: een pagina zonder eigen tabblad hoort bij het tabblad waar ze openging. */
    val menu: Tab get() = if (tab.inMenu) tab else eerder.lastOrNull(Tab::inMenu) ?: Tab.VANDAAG
    /** Alles waar je nog naar terug kan: elk tabblad houdt zijn pad, en een pagina zonder tabblad zolang je er vandaan komt. */
    val open: List<Pagina> get() = (Tab.entries.filter(Tab::inMenu) + eerder + tab).distinct().flatMap { t -> generateSequence(plek(t), Pagina::ouder) }

    fun terug(): Navigatie {
        plek.ouder?.let { return zet(it) }
        val naar = herkomst() ?: return this
        return Navigatie(naar, if (naar == Tab.VANDAAG) emptyList() else eerder.dropLast(1), if (tab.inMenu) paden else paden - tab)
    }

    /** Naar een ander tabblad, waar je er de vorige keer was. Is het dat van nu, dan gaat het naar zijn eerste pagina. */
    fun ga(naar: Tab) = if (naar == tab) zet(Pagina(naar)) else naar(plek(naar))
    /** Rechtstreeks naar één pagina. */
    fun naar(p: Pagina) = Navigatie(p.tab, if (p.tab == tab) eerder else if (p.tab == Tab.VANDAAG) emptyList() else eerder.filter { it != tab && it != p.tab } + tab, paden + (p.tab to p.pad))
    /** Een andere pagina in het tabblad van `p`; je blijft waar je bent. */
    fun zet(p: Pagina) = copy(paden = paden + (p.tab to p.pad))

    /** Een tik in het menu. Op het tabblad dat al oplicht, brengt ze je naar zijn eerste pagina. */
    fun tik(t: Tab): Navigatie = if (t != menu) ga(t) else if (t == tab) zet(Pagina(t)) else {
        val voor = if (t == Tab.VANDAAG) emptyList() else eerder.takeWhile { it != t }
        Navigatie(t, voor, paden - tab + (t to emptyList()))
    }

    companion object {
        val saver = listSaver<Navigatie, ArrayList<String>>(
            { n -> listOf(arrayListOf(n.tab.name), ArrayList(n.eerder.map(Tab::name))) + n.paden.map { (t, pad) -> ArrayList(listOf(t.name) + pad) } },
            { r -> Navigatie(Tab.valueOf(r[0][0]), r[1].map(Tab::valueOf), r.drop(2).associate { Tab.valueOf(it[0]) to it.drop(1) }) },
        )
    }
}
