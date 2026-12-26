// "Hulp" (nr. 22): een handvol korte vragen en antwoorden, en een knop om te mailen, zoals HulpScherm.swift. De inhoud
// komt uit /data/hulp.json, hetzelfde bestand als op web, en blijft op het toestel staan voor wie geen verbinding heeft.
// In de app uit de winkel staat er geen knop of link naar Skool (beslist op 11/12/2026).
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class HulpInhoud(val mail: String, val vragen: List<Pair<String, String>>) {
    companion object {
        const val MAIL = "info@example.com"

        /** Leest het bestand in de taal van de app; ontbreekt een vraag in het Engels, dan staat ze er in het Nederlands. */
        fun lees(tekst: String, taal: String = Taal.code): HulpInhoud? {
            val j = leesJson(tekst)
            val vragen = j["vragen"].lijst.mapNotNull { rij ->
                listOf(rij[taal], rij["nl"]).firstNotNullOfOrNull { zin -> (zin["v"].tekst.orEmpty().trim() to zin["a"].tekst.orEmpty().trim()).takeIf { (v, a) -> v.isNotEmpty() && a.isNotEmpty() } }
            }
            return if (vragen.isEmpty()) null else HulpInhoud(j["mail"].tekst?.takeIf { Sessie.isAdres(it) } ?: MAIL, vragen)
        }
    }
}

@Composable
fun HulpScherm(kern: Kern, terug: () -> Unit) = MeerPagina(t("Hulp"), t("Meer"), terug) {
    val context = LocalContext.current
    var inhoud by remember { mutableStateOf<HulpInhoud?>(null) }
    var mislukt by remember { mutableStateOf(false) }
    var keer by remember { mutableStateOf(0) }
    var open by rememberSaveable { mutableStateOf<Int?>(null) }
    var geenMail by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(keer, Taal.code) {
        mislukt = false
        inhoud = kern.statisch.haal("data/hulp.json")?.let { withContext(Dispatchers.IO) { HulpInhoud.lees(it.readText()) } }
        mislukt = inhoud == null
    }
    val nu = inhoud; val mail = nu?.mail ?: HulpInhoud.MAIL
    when {
        nu != null -> Column(Modifier.fillMaxWidth().kaart()) {
            nu.vragen.forEachIndexed { i, (vraag, antwoord) ->
                if (i > 0) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Kleur.kaartRand))
                Column(Modifier.fillMaxWidth().animateContentSize()) {
                    Row(
                        Modifier.fillMaxWidth().clickable(role = Role.Button) { open = if (open == i) null else i }.semantics(mergeDescendants = true) { stateDescription = if (open == i) t("Open") else t("Dicht") }
                            .heightIn(min = 58.dp).padding(16.dp, 14.dp),
                        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
                    ) {
                        Tekst(vraag, 17.sp, Modifier.weight(1f), gewicht = FontWeight.SemiBold, regel = 23.sp)
                        MeerPijl(open == i)
                    }
                    if (open == i) SelectionContainer { Tekst(antwoord, 16.sp, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp), Color(0xFFD6D6D6), regel = 24.sp) }
                }
            }
        }
        mislukt -> PaginaFout(t("De vragen laden niet. Kijk je verbinding na en probeer opnieuw.")) { keer++ }
        else -> MeerLaden()
    }
    Box(Modifier.padding(top = 20.dp)) { GeleKnop(t("Mail ons")) { geenMail = !context.mail(mail, t("Vraag over de app (Android, versie {versie})", "versie" to BuildConfig.VERSION_NAME)) } }
    SelectionContainer {
        Tekst(if (geenMail) t("Er opent geen mailapp. Mail naar {mail}.", "mail" to mail) else mail, 15.sp, Modifier.fillMaxWidth().padding(top = 12.dp), if (geenMail) Kleur.fout else Kleur.dim, midden = true, regel = 21.sp)
    }
    Tekst(t("Versie {versie}", "versie" to "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"), 14.sp, Modifier.fillMaxWidth().padding(top = 6.dp), Kleur.dim, midden = true)
}

/** Opent de mailapp met een onderwerp dat zegt om welke app het gaat. Geeft `false` als er geen mailapp is. */
fun Context.mail(adres: String, onderwerp: String): Boolean =
    runCatching { startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:${Uri.encode(adres, "@")}?subject=${Uri.encode(onderwerp)}"))) }.isSuccess
