// Wat de klant van de wachtrij ziet, met de woorden van de web-app:
//   - WachtrijMelding: de regel op het beginscherm, "1 registratie wacht op verbinding." (wachtrij.js, toonWachtrij).
//   - WachtrijLijst: het blok "Nog niet verstuurd" van de pagina Meer (more.js), met versturen en verwijderen.
//   - UitlogVraag: wie uitlogt terwijl er iets wacht, krijgt eerst de vraag van de web-app.
//   - VerbindingBalk: "Geen verbinding." onder de merkbalk; komt het internet terug, dan een tik om te verversen.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val rond10 = RoundedCornerShape(10.dp)

/** De stille knop van de web-app (`.knop--stil`): doorzichtig met een rand. */
@Composable
fun RandKnop(tekst: String, modifier: Modifier = Modifier, aan: Boolean = true, rood: Boolean = false, label: String? = null, tik: () -> Unit) = Box(
    modifier.alpha(if (aan) 1f else 0.5f).clip(rond10).border(1.dp, if (rood) Kleur.fout.copy(alpha = 0.55f) else Kleur.lijn, rond10)
        .clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(14.dp, 8.dp)
        .semantics { label?.let { contentDescription = it } },
    Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = if (rood) Kleur.fout else Kleur.tekst, gewicht = FontWeight.SemiBold, midden = true, regel = 21.sp) }

/** De regel op het beginscherm. Verdwijnt als er niets wacht. `tabel`: alleen die soort tellen. */
@Composable
fun WachtrijMelding(kern: Kern, tabel: String? = null) {
    val items by kern.wachtrij.items.collectAsStateWithLifecycle()
    val bezig by kern.wachtrij.bezig.collectAsStateWithLifecycle()
    val aantal = items.count { tabel == null || it.tabel == tabel }
    if (aantal == 0) return
    Column(Modifier.fillMaxWidth().kaart(rond = 14.dp).padding(14.dp, 12.dp), Arrangement.spacedBy(10.dp)) {
        Tekst(Wachtrij.aantalTekst(aantal), 16.sp, regel = 22.sp)
        RandKnop(if (bezig) t("Bezig…") else t("Opnieuw versturen"), Modifier.fillMaxWidth(), !bezig) { kern.verstuur() }
    }
}

/** Het blok "Nog niet verstuurd" op Meer. Verdwijnt als er niets wacht. */
@Composable
fun WachtrijLijst(kern: Kern) {
    val items by kern.wachtrij.items.collectAsStateWithLifecycle()
    val bezig by kern.wachtrij.bezig.collectAsStateWithLifecycle()
    var bezigMet by remember { mutableStateOf<String?>(null) }
    var weg by remember { mutableStateOf<WachtItem?>(null) }
    var melding by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    // De actie loopt door als dit scherm verdwijnt (de wachtrij werkt niet af te breken).
    val scope = rememberCoroutineScope()
    LaunchedEffect(melding) { if (melding != null) { delay(4000); melding = null } }
    if (items.isEmpty() && melding == null) return
    Column(Modifier.fillMaxWidth().kaart().padding(16.dp), Arrangement.spacedBy(12.dp)) {
        if (items.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Tekst(t("Nog niet verstuurd"), 18.sp, Modifier.semantics { heading() }, gewicht = FontWeight.Bold, regel = 24.sp)
                Tekst(t("Dit staat enkel op dit toestel. Verstuur het zodra je verbinding hebt."), 15.sp, kleur = Kleur.dim, regel = 21.sp)
            }
            items.forEach { item ->
                val actief = !bezig && bezigMet == null; val dag = Opmaak.datumInZin(item.dag)
                Box(Modifier.fillMaxWidth().height(1.dp).background(TrainingKleur.lijn))
                Column(Modifier.semantics(mergeDescendants = true) { }, Arrangement.spacedBy(3.dp)) {
                    Tekst(item.soort, 17.sp, gewicht = FontWeight.SemiBold, regel = 22.sp)
                    // De naam van de training of de producten; een dag in je dagboek heeft er geen.
                    Tekst(listOfNotNull(TrainingTekst.hoofdletter(dag), item.detail.takeIf { it != t("Registratie") }).joinToString(", "), 15.sp, kleur = Kleur.dim, regel = 21.sp)
                    FoutRegel(item.fout?.ifEmpty { null })
                }
                val verstuur = @Composable { m: Modifier ->
                    RandKnop(if (bezigMet == item.plaats || bezig) t("Bezig…") else t("Versturen"), m, actief, label = t("{wat} van {dag} versturen", "wat" to item.soort, "dag" to dag)) {
                        bezigMet = item.plaats
                        scope.launch {
                            melding = try { kern.wachtrij.opnieuw(item); t("Verstuurd en bewaard.") to false } catch (f: AppFout) { f.tekst to true }
                            bezigMet = null
                        }
                    }
                }
                val verwijder = @Composable { m: Modifier -> RandKnop(t("Verwijderen"), m, actief, rood = true, label = t("{wat} van {dag} verwijderen", "wat" to item.soort, "dag" to dag)) { weg = item } }
                if (krap()) { verstuur(Modifier.fillMaxWidth()); verwijder(Modifier.fillMaxWidth()) }
                else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { verstuur(Modifier.weight(1f)); verwijder(Modifier.weight(1f)) }
            }
        }
        melding?.let { (tekst, fout) ->
            if (fout) FoutRegel(tekst) else Tekst(tekst, 15.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, Color(0xFFB5DABA), regel = 21.sp)
        }
    }
    weg?.let { item ->
        VraagBlad({ weg = null }, t("Deze registratie verwijderen?")) {
            Tekst(t("Ze staat alleen op dit toestel en is daarna weg."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
            Knop(t("Verwijderen"), rood = true) { weg = null; scope.launch { kern.wachtrij.gooiWeg(item) } }
            StilleKnop(t("Annuleren")) { weg = null }
        }
    }
}

/** De vraag van de web-app voor wie uitlogt terwijl er nog registraties wachten (more.js). */
@Composable
fun UitlogVraag(sluit: () -> Unit, uitloggen: () -> Unit) = VraagBlad(sluit, t("Toch uitloggen?")) {
    Tekst(t("Er staat nog iets klaar om te versturen. Log je nu uit, dan gaat dat verloren."), 16.sp, kleur = Kleur.dim, regel = 23.sp)
    Knop(t("Uitloggen"), rood = true, tik = uitloggen)
    StilleKnop(t("Annuleren"), tik = sluit)
}

/** Onder de merkbalk. Zonder internet: "Geen verbinding." Komt het terug: de tik om te verversen, nooit vanzelf. */
@Composable
fun VerbindingBalk(kern: Kern, ververs: () -> Unit) {
    val online by kern.online.collectAsStateWithLifecycle()
    var was by remember { mutableStateOf(online) }
    var terug by remember { mutableStateOf(false) }
    LaunchedEffect(online) { if (online && !was) terug = true; if (!online) terug = false; was = online }
    if (online && !terug) return
    val vorm = Modifier.fillMaxWidth().background(Color(0xFF2B2618)).heightIn(min = 48.dp).padding(20.dp, 12.dp)
    if (!online) Tekst(t("Geen verbinding."), 15.sp, vorm.semantics { liveRegion = LiveRegionMode.Polite }, Color(0xFFECDCA6), regel = 21.sp)
    else Tekst(
        buildAnnotatedString { withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) { append(t("Je hebt weer verbinding. Tik om te verversen.")) } }, 15.sp,
        Modifier.clickable(role = Role.Button) { terug = false; ververs() }.then(vorm), Color(0xFFECDCA6), regel = 21.sp,
    )
}
