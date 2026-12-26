// "Privacy" (nr. 22): de privacytekst van de web-app (privacy.html), in de app zelf en met een kopie op het toestel,
// zodat ze ook zonder verbinding te lezen is. Een link in de tekst (mail, website) opent buiten de app.
package com.mdkpersonalcoaching.loggen

import android.content.Intent
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun PrivacyScherm(kern: Kern, terug: () -> Unit) = Box(Modifier.fillMaxSize().gloed(), Alignment.TopCenter) {
    var html by remember { mutableStateOf<String?>(null) }
    var mislukt by remember { mutableStateOf(false) }
    var keer by remember { mutableStateOf(0) }
    LaunchedEffect(keer, Taal.code) {
        mislukt = false; html = null
        html = kern.statisch.haal(if (Taal.engels) "privacy-en.html" else "privacy.html")?.let { withContext(Dispatchers.IO) { it.readText() } }?.takeIf { "<main" in it }
        mislukt = html == null
    }
    Column(Modifier.widthIn(max = 640.dp).fillMaxSize()) {
        Column(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 8.dp)) {
            TerugKnop(t("Meer"), terug)
            Kop(t("Privacy").uppercase(), 52.sp, Modifier.padding(bottom = if (mislukt) 14.dp else 0.dp).semantics { heading() })
            if (mislukt) PaginaFout(t("De privacytekst laadt niet. Kijk je verbinding na en probeer opnieuw.")) { keer++ }
        }
        html?.let { tekst ->
            // In de letters van de telefoon. Er draait geen script, en de pagina haalt zelf niets op buiten haar stijl.
            val letters = (LocalConfiguration.current.fontScale * 100).roundToInt()
            AndroidView({ context ->
                WebView(context).apply {
                    setBackgroundColor(android.graphics.Color.TRANSPARENT)
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            if (request.url.scheme in setOf("https", "mailto")) runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                            return true
                        }
                    }
                    loadDataWithBaseURL(kern.sessie.http.basis.toString(), privacyInApp(tekst), "text/html", "utf-8", null)
                }
            }, Modifier.weight(1f).fillMaxWidth(), update = { it.settings.textZoom = letters })
        } ?: if (!mislukt) MeerLaden() else Unit
    }
}

/** De pagina van de web-app zonder haar eigen titel en haar link terug: die staan er al in de app. */
internal fun privacyInApp(html: String) = html.replaceFirst("</head>", """<style>
    html,body{background:transparent!important}
    body{font-size:16px;line-height:1.5;overflow-wrap:break-word}
    main{max-width:none;padding:0 20px 32px}
    h1,.terug{display:none}
    h2{font-size:1.15em;margin-top:1.6em}
    table{font-size:1em}
    th,td{padding:8px 8px 8px 0}
    .stil{font-size:.9em;color:#b0b0b0;margin-top:0}
    </style></head>""")
