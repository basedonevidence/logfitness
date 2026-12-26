// "Wat het MDK'tje mag zien" (nr. 22): de schakelaars voor de AI-functies. Elke keuze is een nieuwe regel in `consents`
// (Toestemming.kt). De tekst naast een schakelaar wordt mee bewaard als bewijs van wat de klant las: ze is letterlijk
// die van de web-app en wijzigt hier niet.
package com.mdkpersonalcoaching.loggen

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
fun MagZienScherm(kern: Kern, terug: () -> Unit) = MeerPagina(t("Wat het MDK’tje mag zien"), t("Meer"), terug, 44) {
    var stand by remember { mutableStateOf<Map<String, Boolean>?>(null) }
    var laadFout by remember { mutableStateOf<String?>(null) }
    var fout by remember { mutableStateOf<String?>(null) }
    var bezig by remember { mutableStateOf(emptySet<String>()) }
    var keer by remember { mutableStateOf(0) }
    LaunchedEffect(keer) { laadFout = null; try { stand = Toestemming.lees(kern.sessie) } catch (f: AppFout) { laadFout = f.tekst } }
    val nu = stand
    if (nu == null) { laadFout?.let { PaginaFout(it) { keer++ } } ?: MeerLaden(); return@MeerPagina }
    // De schakelaar springt meteen om; lukt het bewaren niet, dan springt hij terug.
    fun zet(key: String, aan: Boolean) {
        stand = stand.orEmpty() + (key to aan); bezig = bezig + key; fout = null
        kern.scope.launch {
            try { Toestemming.bewaar(kern.sessie, key, aan) } catch (f: AppFout) { stand = stand.orEmpty() + (key to !aan); fout = f.tekst } finally { bezig = bezig - key }
        }
    }
    Column(Modifier.fillMaxWidth().kaart()) {
        Toestemming.onderwerpen.entries.forEachIndexed { i, (key, titel) ->
            if (i > 0) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Kleur.kaartRand))
            MeerSchakelaar(t(titel), nu[key] == true, key in bezig) { zet(key, it) }
        }
    }
    FoutRegel(fout, Modifier.padding(top = 14.dp))
}

/** Een rij met een schakelaar: de hele rij is te raken. */
@Composable
fun MeerSchakelaar(titel: String, aan: Boolean, bezig: Boolean = false, zet: (Boolean) -> Unit) = Row(
    Modifier.fillMaxWidth().toggleable(aan, !bezig, Role.Switch, onValueChange = zet).semantics { stateDescription = if (aan) t("Aan") else t("Uit") }.heightIn(min = 64.dp).padding(16.dp, 14.dp),
    Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
) {
    val plaats by animateDpAsState(if (aan) 28.dp else 4.dp, label = "schakelaar")
    Tekst(titel, 16.sp, Modifier.weight(1f), gewicht = FontWeight.Medium, regel = 22.sp)
    Box(Modifier.alpha(if (bezig) 0.6f else 1f).size(56.dp, 32.dp).clip(CircleShape).background(if (aan) Kleur.accent else Color(0xFF3A3A3A)), Alignment.CenterStart) {
        Box(Modifier.offset(x = plaats).size(24.dp).clip(CircleShape).background(if (aan) Kleur.bg else Color(0xFFD0D0D0)))
    }
}
