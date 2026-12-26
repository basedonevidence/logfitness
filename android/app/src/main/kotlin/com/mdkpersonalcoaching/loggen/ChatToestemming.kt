// De vraag om toestemming in de chat (werklijst van 22/12/2026, nr. 13): in gewone taal, als een bericht van het
// MDK'tje, met de volledige uitleg achter "Lees meer". Wat bewaard wordt als bewijs, is die volledige uitleg en niet de
// korte vraag; de versie van de toestemming blijft dezelfde. Zonder ja gaat er niets naar de AI-dienst.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Waarvoor het MDK'tje iets vraagt: `onderwerp` is de sleutel in `consents`. */
enum class ChatVraagOm(val onderwerp: String) {
    LOGBOEK(Toestemming.VRAAG), FOTO(Toestemming.MAALTIJD);

    val vraag get() = when (this) {
        LOGBOEK -> t("Mag ik je logboek lezen? Dan denk ik mee over je training en je eten. Je logboek gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.")
        FOTO -> t("Mag ik je foto’s bekijken? Je foto’s en schermafbeeldingen gaan daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.")
    }
    val knop get() = if (this == LOGBOEK) t("MDK’tje aanzetten") else t("Foto’s aanzetten")
}

/** `nee` enkel bij een foto: verder zonder foto. */
@Composable
fun ChatToestemming(om: ChatVraagOm, bezig: Boolean, fout: String?, privacy: () -> Unit, modifier: Modifier = Modifier, nee: (() -> Unit)? = null, ja: () -> Unit) {
    var alles by rememberSaveable { mutableStateOf(false) }
    val naam = t("Toestemming")
    Column(modifier.fillMaxWidth().semantics { contentDescription = naam }, Arrangement.spacedBy(14.dp)) {
        ChatVlak(vanMij = false, breed = true, onder = 4.dp) {
            ChatWie()
            val kort = Toestemming.korteVraag
            Tekst(if (kort) om.vraag else t(Toestemming.VOLLEDIG), 17.sp, regel = 25.sp)
            if (kort) Link(if (alles) t("Minder tonen") else t("Lees meer"), Kleur.accent) { alles = !alles }
            if (alles || !kort) Column(Modifier.fillMaxWidth().padding(top = if (kort) 0.dp else 12.dp).lijnBoven().padding(top = 12.dp), Arrangement.spacedBy(10.dp)) {
                if (kort) Tekst(t(Toestemming.VOLLEDIG), 15.sp, kleur = UITLEG, regel = 22.sp)
                Tekst(t("Dit zet je aan: {tekst}.", "tekst" to t(Toestemming.onderwerpen.getValue(om.onderwerp))), 15.sp, kleur = UITLEG, regel = 22.sp)
                Link(t("Privacybeleid"), Kleur.tekst, privacy)
            }
        }
        FoutRegel(fout)
        GeleKnop(if (bezig) t("Bezig…") else om.knop, !bezig, tik = ja)
        if (nee != null) Knop(t("Niet nu"), !bezig, tik = nee)
    }
}

private val UITLEG = Color(0xFFC4C4C4)

@Composable
private fun Link(tekst: String, kleur: Color, tik: () -> Unit) =
    Box(Modifier.clickable(role = Role.Button, onClick = tik).heightIn(min = 48.dp), Alignment.CenterStart) { Tekst(onderstreept(tekst), 15.sp, kleur = kleur, regel = 21.sp) }
