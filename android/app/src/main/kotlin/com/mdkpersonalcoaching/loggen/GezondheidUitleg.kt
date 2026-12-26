// Het uitlegscherm dat Health Connect opent als iemand daar op de privacytekst van deze app tikt. Verplicht voor wie uit
// Health Connect leest. Dezelfde uitleg als op het blad waar de klant ja op zegt, met de weg naar de volledige tekst.
// Dit scherm leest niets en vraagt geen aanmelding.
package com.mdkpersonalcoaching.loggen

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class GezondheidUitleg : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        Taal.start(this)
        setContent { GezondheidUitlegPagina(::openPrivacytekst, ::finish) }
    }
}

@Composable
fun GezondheidUitlegPagina(privacy: () -> Unit, sluit: () -> Unit) = Column(Modifier.fillMaxSize().gloed().systemBarsPadding()) {
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(20.dp, 28.dp)) {
        Kop(t("Je gezondheidsgegevens").uppercase(), 44.sp, Modifier.semantics { heading() }, regels = 2)
        GezondheidUitlegTekst()
    }
    Column(Modifier.padding(20.dp, 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        GeleKnop(t("Lees de privacytekst"), tik = privacy)
        StilleKnop(t("Sluiten"), tik = sluit)
    }
}
