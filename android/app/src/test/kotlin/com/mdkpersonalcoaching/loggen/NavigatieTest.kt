package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.saveable.SaverScope
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Waar "terug" je brengt: eerst de pagina erboven, dan het tabblad waar je vandaan kwam, en altijd eindigt het op Vandaag. */
class NavigatieTest {
    private fun ouder(tab: Tab, vararg pad: String) = Pagina.van(tab, pad.toList()).ouder?.pad
    private fun Navigatie.weg() = generateSequence(this) { if (it.vorige == null) null else it.terug() }.map { it.plek }.toList()

    @Test fun `vanaf de eerste pagina van een tabblad ga je naar het tabblad waar je vandaan kwam`() {
        val n = Navigatie().tik(Tab.TRAINING).tik(Tab.VOEDING).tik(Tab.MEER)
        assertEquals(listOf(Tab.MEER, Tab.VOEDING, Tab.TRAINING, Tab.VANDAAG), n.weg().map { it.tab })
        assertNull("op Vandaag is er geen terug", Navigatie().vorige); assertEquals(Navigatie(), Navigatie().terug())
    }

    @Test fun `heen en weer tikken maakt de weg terug niet langer`() {
        var n = Navigatie(); repeat(6) { n = n.tik(Tab.TRAINING).tik(Tab.VOEDING) }
        assertEquals(listOf(Tab.VOEDING, Tab.TRAINING, Tab.VANDAAG), n.weg().map { it.tab })
        assertEquals("Vandaag is altijd het begin", listOf(Tab.PROGRESSIE, Tab.VANDAAG), n.tik(Tab.VANDAAG).tik(Tab.PROGRESSIE).weg().map { it.tab })
    }

    @Test fun `in een tabblad gaat elke stap naar de pagina erboven`() {
        assertEquals(emptyList<String>(), ouder(Tab.TRAINING, "p")); assertEquals(listOf("p"), ouder(Tab.TRAINING, "p", "w"))
        assertEquals("via Alle programma's gaat de weg terug ook daar langs", listOf(ALLE), ouder(Tab.TRAINING, ALLE, "p")); assertEquals(listOf(ALLE, "p"), ouder(Tab.TRAINING, ALLE, "p", "w")); assertEquals(emptyList<String>(), ouder(Tab.TRAINING, ALLE))
        assertEquals("rechtstreeks geopend", emptyList<String>(), ouder(Tab.TRAINING, "p", "w", "2026-12-23")); assertEquals(emptyList<String>(), Pagina(Tab.TRAINING, KOMPAS_PAD).ouder?.pad)
        assertEquals(listOf(MeerPad.ACCOUNT), ouder(Tab.MEER, MeerPad.WACHTWOORD)); assertEquals(emptyList<String>(), ouder(Tab.MEER, MeerPad.ACCOUNT)); assertNull(Pagina(Tab.MEER).ouder)
        assertEquals(listOf("kracht/trainingen"), ouder(Tab.PROGRESSIE, "kracht/training/4")); assertEquals(listOf("kracht"), ouder(Tab.PROGRESSIE, "kracht/trainingen")); assertEquals(emptyList<String>(), ouder(Tab.PROGRESSIE, "kracht"))
        assertEquals(listOf(DAGBOEK_OVERZICHT), ouder(Tab.DAGBOEK, "$DAGBOEK_OVERZICHT/2026-12-20")); assertEquals(emptyList<String>(), ouder(Tab.DAGBOEK, DAGBOEK_OVERZICHT)); assertNull("een andere dag op de kaart is geen stap", ouder(Tab.DAGBOEK, "2026-12-20"))
    }

    @Test fun `je cijfers liggen bovenop Training en Voeding`() {
        val n = Navigatie().tik(Tab.VOEDING).zet(Pagina(Tab.VOEDING, VOEDING_CIJFERS))
        assertEquals(Tab.VOEDING, n.tab); assertEquals(Pagina(Tab.VOEDING), n.vorige); assertEquals(Tab.VOEDING, n.menu)
        assertEquals(listOf(CIJFERS, "kracht"), ouder(Tab.TRAINING, CIJFERS, "kracht/records")); assertEquals(emptyList<String>(), Pagina(Tab.TRAINING, KOMPAS_CIJFERS).ouder?.pad)
        assertEquals("de knop terug van Progressie vraagt om een leeg pad", Pagina(Tab.VOEDING), Pagina.van(Tab.VOEDING, listOf(CIJFERS, "")))
    }

    @Test fun `het dagboek en de chat horen bij het tabblad waar ze openden`() {
        val dagboek = Navigatie().tik(Tab.TRAINING).naar(Pagina(Tab.DAGBOEK)); assertEquals(Tab.TRAINING, dagboek.menu); assertEquals(Tab.TRAINING, dagboek.vorige?.tab)
        val chat = dagboek.naar(Pagina(Tab.CHAT, listOf("1"))); assertEquals(listOf(Tab.CHAT, Tab.DAGBOEK, Tab.TRAINING, Tab.VANDAAG), chat.weg().map { it.tab })
        assertEquals("een tik op het tabblad dat oplicht, brengt je naar zijn eerste pagina", Pagina(Tab.TRAINING), chat.tik(Tab.TRAINING).plek); assertEquals(listOf(Tab.TRAINING, Tab.VANDAAG), chat.tik(Tab.TRAINING).weg().map { it.tab })
        assertEquals("vanaf Vandaag", Tab.VANDAAG, Navigatie().naar(Pagina(Tab.CHAT, listOf("1"))).terug().tab)
    }

    @Test fun `een ander tabblad opent waar je er was, en een tik op dat van nu gaat naar zijn begin`() {
        val n = Navigatie().tik(Tab.TRAINING).zet(Pagina(Tab.TRAINING, listOf("p", "w"))).tik(Tab.VOEDING)
        assertEquals(listOf("p", "w"), n.tik(Tab.TRAINING).plek.pad); assertEquals(Pagina(Tab.TRAINING), n.tik(Tab.TRAINING).tik(Tab.TRAINING).plek)
        assertEquals("elke pagina onderweg", listOf(listOf("p", "w"), listOf("p"), emptyList()), n.tik(Tab.TRAINING).weg().filter { it.tab == Tab.TRAINING }.map { it.pad })
        // Alles waar je nog naar terug kan, houdt zijn plaats: ook de pagina's onder die van nu.
        val open = n.open; assertTrue(open.containsAll(listOf(Pagina(Tab.VOEDING), Pagina(Tab.TRAINING, listOf("p", "w")), Pagina(Tab.TRAINING, listOf("p")), Pagina(Tab.TRAINING), Pagina(Tab.VANDAAG))))
    }

    @Test fun `een dag verder of terug blijft dezelfde pagina`() {
        fun sleutel(tab: Tab, vararg pad: String) = Pagina.van(tab, pad.toList()).sleutel
        assertEquals(sleutel(Tab.DAGBOEK, "2026-12-20"), sleutel(Tab.DAGBOEK, "2026-12-21")); assertEquals(sleutel(Tab.PROGRESSIE, METING), sleutel(Tab.PROGRESSIE, "$METING/2026-12-21"))
        assertTrue("een training die gisteren begon is een andere", sleutel(Tab.TRAINING, "p", "w", "2026-12-20") != sleutel(Tab.TRAINING, "p", "w", "2026-12-21")); assertTrue(sleutel(Tab.TRAINING) != sleutel(Tab.VOEDING))
    }

    @Test fun `legt het toestel de app even weg, dan staat de klant er daarna nog`() {
        val n = Navigatie().tik(Tab.TRAINING).zet(Pagina(Tab.TRAINING, listOf(ALLE, "p", "w"))).naar(Pagina(Tab.CHAT, listOf("3")))
        val bewaard = with(Navigatie.saver) { SaverScope { true }.save(n) }!!
        assertEquals(n, Navigatie.saver.restore(bewaard))
    }
}
