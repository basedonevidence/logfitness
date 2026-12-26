// Wanneer de wachtrij (Wachtrij.kt) verstuurt, als de app open is en als ze dicht is.
//   - Open: bij het openen, bij terugkeer naar voren (MainActivity.onStart) en zodra het toestel weer internet heeft
//     (Verbinding).
//   - Dicht: een taak van Android zelf (JobScheduler) met als voorwaarde "er is internet". Android start ze ook na een
//     herstart van het toestel en probeert later opnieuw als er nog iets openstaat. Bewust geen WorkManager: dat is een
//     extra bibliotheek (met een eigen databank) voor wat hier één taak met één voorwaarde is, en JobScheduler zit in
//     elke Android vanaf versie 8, de oudste die de app ondersteunt.
// Komen de taak en de app tegelijk, dan wachten ze op elkaar in het slot van de wachtrij: niets gaat twee keer.
package com.mdkpersonalcoaching.loggen

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

class TaakPlanner(private val context: Context) : Planner {
    private val planner get() = context.getSystemService(JobScheduler::class.java)

    override fun plan() {
        // Staat ze al ingepland, dan blijft die: anders schuift elke nieuwe registratie het versturen op.
        if (planner.getPendingJob(ID) != null) return
        planner.schedule(
            JobInfo.Builder(ID, ComponentName(context, VerzendTaak::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(30_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .setPersisted(true)
                .build()
        )
    }

    override fun stop() = planner.cancel(ID)

    companion object { const val ID = 4173 }
}

/** De taak van Android: aanmelding lezen, versturen wat wacht, en zeggen of het later opnieuw moet. */
class VerzendTaak : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var werk: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val kern = (application as MdkApp).kern
        werk = scope.launch {
            val opnieuw = try {
                kern.sessie.start()
                kern.wachtrij.verstuur().nogOpen
            } catch (_: Exception) { true }
            jobFinished(params, opnieuw)
        }
        return true
    }

    /** Android trekt de verbinding in: wat nog niet vertrok, gaat de volgende keer mee (zelfde aanvraag-id). */
    override fun onStopJob(params: JobParameters): Boolean { werk?.cancel(); return true }
}

/** Heeft het toestel internet? Zet het in `_online`; komt er een netwerk bij, dan verstuurt de wachtrij (`terug`). */
class Verbinding(context: Context, private val _online: MutableStateFlow<Boolean>, private val terug: () -> Unit) {
    init {
        runCatching {
            val beheer = context.getSystemService(ConnectivityManager::class.java)
            _online.value = beheer.getNetworkCapabilities(beheer.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
            beheer.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) { _online.value = true; terug() }
                override fun onLost(network: Network) { _online.value = false }
            })
        }
    }
}
