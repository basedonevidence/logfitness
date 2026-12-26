// De Android-app van MDK Loggen. Een echte app, geen schil rond de website: de schermen zijn hier getekend, de
// cijfers komen van dezelfde server als de web-app en de iPhone-app, zodat de regels op één plek staan.
package com.mdkpersonalcoaching.loggen

import android.app.Application
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import androidx.lifecycle.compose.collectAsStateWithLifecycle

class MdkApp : Application() {
    /** De taal van dit toestel, voor het eerste scherm er staat. */
    override fun onCreate() { super.onCreate(); Taal.start(this) }

    val kern by lazy {
        val http = Http(BuildConfig.BASIS)
        val kopie = Kopie(filesDir.resolve("kopie"))
        val schuif = Schuif(this, kopie)
        Kern(Sessie(http, Kluis(this, http.basis.host), schuif), schuif, Statisch(http, filesDir.resolve("statisch")), kopie, TaakPlanner(this), HealthConnectBron(this)).also { kern ->
            // Komt het internet terug terwijl de app leeft, dan gaat wat wacht meteen mee.
            Verbinding(this, kern.online) { kern.verstuur() }
        }
    }
}

/** De concepten en kleine instellingen. Uitloggen wist ze, samen met de kopieën van wat de server gaf en de taalkeuze (die staat bij het account). */
private class Schuif(private val context: Context, private val kopie: Kopie) : Geheugen {
    private val bestand = context.getSharedPreferences("mdk-app", Context.MODE_PRIVATE)
    override fun lees(sleutel: String): String? = bestand.getString(sleutel, null)
    override fun schrijf(sleutel: String, waarde: String) = bestand.edit { putString(sleutel, waarde) }
    override fun wis(sleutel: String) = bestand.edit { remove(sleutel) }
    override fun sleutels(): Set<String> = bestand.all.keys.toSet()
    override fun wisAlles() { bestand.edit { clear() }; kopie.wisAlles(); deelMap(context).deleteRecursively(); Taal.wis(context) }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val kern = (application as MdkApp).kern
        setContent { Wortel(kern) }
    }

    /** Bij het openen en bij terugkeer naar voren: versturen wat nog wacht, en lezen wat Health Connect nieuw heeft. */
    override fun onStart() {
        super.onStart()
        (application as MdkApp).kern.geopend()
    }
}

@Composable
fun Wortel(kern: Kern) {
    val sessie = kern.sessie
    LaunchedEffect(Unit) { sessie.start() }
    val stand by sessie.stand.collectAsStateWithLifecycle()
    when (stand) {
        Stand.LADEN -> Column(Modifier.fillMaxSize().background(Kleur.bg), Arrangement.spacedBy(20.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Image(painterResource(R.drawable.logo), "MDK", Modifier.width(120.dp))
            Draaier()
        }
        Stand.UIT -> InlogScherm(sessie)
        Stand.KIES_WACHTWOORD -> KiesWachtwoordScherm(sessie)
        Stand.AAN -> Schil(kern)
    }
}
