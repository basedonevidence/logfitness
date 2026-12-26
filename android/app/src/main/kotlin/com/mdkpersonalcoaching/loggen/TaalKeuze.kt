// De taalkeuze rechtsboven, NL en EN (nr. 34, 22/12/2026), zoals assets/ui/taalknop.js, taal-besluit.js en
// taal-account.js op web en TaalKeuze.swift op de iPhone. Een keuze geldt meteen in de hele app en gaat daarna naar het
// account (user_metadata.taal), zodat elk toestel van de klant ze kent.
package com.mdkpersonalcoaching.loggen

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

data class TaalBesluit(val zetToestel: String? = null, val bewaarAccount: String? = null, val wisWacht: Boolean = false)

/**
 * Welke taal wint, dezelfde drie regels als op web:
 *   1. een eigen keuze op dit toestel die nog niet bij het account staat, wint en gaat naar het account;
 *   2. anders wint het account als dit toestel geen of een andere taal heeft;
 *   3. heeft het account nog geen taal en dit toestel wel, dan gaat die naar het account.
 */
fun taalBesluit(toestel: String?, wacht: String?, account: String?): TaalBesluit {
    fun geldig(code: String?) = code?.takeIf { it == "nl" || it == "en" }
    val hier = geldig(toestel); val daar = geldig(account)
    // Een merkteken zonder de keuze erbij telt niet.
    val eigen = geldig(wacht)?.takeIf { it == hier }
    val wis = wacht != null && eigen == null
    if (eigen != null) return if (daar == eigen) TaalBesluit(wisWacht = true) else TaalBesluit(bewaarAccount = eigen)
    if (daar != null) return TaalBesluit(zetToestel = daar.takeIf { it != (hier ?: "nl") }, wisWacht = wis)
    return TaalBesluit(bewaarAccount = hier, wisWacht = wis)
}

/**
 * Bij het openen van de app en na een eigen keuze. Zonder verbinding blijft de taal van dit toestel gelden; een eigen
 * keuze gaat dan de volgende keer mee.
 */
suspend fun volgAccountTaal(context: Context, rest: Rest) {
    val meta = try { rest.gebruiker()["user_metadata"] } catch (_: AppFout) { return }
    val besluit = taalBesluit(Taal.bewaard(context), Taal.wacht(context), meta["taal"].tekst)
    if (besluit.wisWacht) Taal.zetWacht(context, null)
    besluit.zetToestel?.let { Taal.zet(context, it); return }
    val code = besluit.bewaarAccount ?: return
    try { rest.zetVoorkeur("taal", code) } catch (_: AppFout) { return }
    // Koos de klant intussen iets anders, dan blijft dat nieuwe merkteken staan.
    if (Taal.wacht(context) == code) Taal.zetWacht(context, null)
}

/** NL en EN naast elkaar, de gekozen taal in het geel. De namen van de talen worden nooit vertaald. */
@Composable
fun TaalKnoppen(modifier: Modifier = Modifier, kies: (String) -> Unit) {
    val groep = t("Taal")
    // De letters groeien een stuk mee met de telefoon, tot ze nog net in hun rand passen.
    val maat = with(LocalDensity.current) { (13 * fontScale.coerceIn(1f, 1.3f)).dp.toSp() }
    Row(modifier.selectableGroup().semantics { contentDescription = groep }) {
        for ((code, naam) in listOf("nl" to "Nederlands", "en" to "English")) {
            val actief = Taal.code == code
            Box(Modifier.width(34.dp).height(48.dp).selectable(actief, role = Role.RadioButton) { if (!actief) kies(code) }, Alignment.Center) {
                Box(
                    Modifier.size(34.dp, 26.dp)
                        .background(if (actief) Kleur.accent.copy(alpha = 0.09f) else Color.Transparent, CircleShape)
                        .border(1.dp, if (actief) Kleur.accent.copy(alpha = 0.55f) else Color.Transparent, CircleShape)
                        .clearAndSetSemantics { contentDescription = "${code.uppercase()}, $naam" },
                    Alignment.Center,
                ) { Tekst(code.uppercase(), maat, kleur = if (actief) Kleur.accent else Kleur.dim, gewicht = FontWeight.Medium) }
            }
        }
    }
}
