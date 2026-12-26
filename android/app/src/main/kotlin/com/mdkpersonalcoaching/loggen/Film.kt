// Een video zonder geluid: in een lus (de beweging), of met een eenvoudige bediening (de uitleg). De muziek van de
// klant speelt gewoon door.
package com.mdkpersonalcoaching.loggen

import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.net.Uri
import android.provider.Settings
import android.view.Surface
import android.view.TextureView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.delay

private class Speler {
    var media: MediaPlayer? = null
    var klaar by mutableStateOf(false)
    var speelt by mutableStateOf(false)
    var mislukt by mutableStateOf(false)
    var deel by mutableFloatStateOf(0f)
    var gewenst = false

    fun zet(aan: Boolean) {
        gewenst = aan
        val m = media ?: return
        if (!klaar) return
        runCatching { if (aan) m.start() else m.pause() }
        speelt = aan
    }
    fun naar(deel: Float) { if (klaar) runCatching { media?.let { it.seekTo((it.duration * deel).toLong(), MediaPlayer.SEEK_CLOSEST_SYNC) } }; this.deel = deel }
    fun weg() { klaar = false; speelt = false; runCatching { media?.release() }; media = null }
}

/** `achter`: wat er te zien is tot het eerste beeld er staat. Doorzichtig: het stille beeld dat eronder ligt. */
@Composable
fun Film(adres: String, lus: Boolean, modifier: Modifier = Modifier, achter: Color = Color.White, laadtNiet: () -> Unit) {
    val context = LocalContext.current
    val speler = remember(adres) { Speler() }
    // Wie animaties op zijn toestel uitzet, krijgt ook hier stilstaand beeld.
    val stil = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    // Ligt er een blad over, dan ziet niemand het bewegen.
    val beweegt = lus && !stil && !LocalBedekt.current
    LifecycleResumeEffect(speler, beweegt) {
        if (beweegt) speler.zet(true)
        onPauseOrDispose { speler.zet(false) }
    }
    DisposableEffect(speler) { onDispose { speler.weg() } }
    // Wat er dan in de plaats komt (de korte video, of een zin met een knop), beslist wie de video toont.
    if (speler.mislukt) LaunchedEffect(speler) { laadtNiet() }
    if (!lus && speler.speelt) LaunchedEffect(speler) { while (true) { speler.deel = runCatching { speler.media!!.run { currentPosition.toFloat() / duration } }.getOrDefault(0f); delay(200) } }

    Box(modifier.background(achter), Alignment.Center) {
        AndroidView(factory = { ctx ->
            TextureView(ctx).apply {
                isOpaque = false
                surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(vlak: SurfaceTexture, b: Int, h: Int) {
                        val m = MediaPlayer()
                        speler.media = m
                        runCatching {
                            m.setDataSource(ctx, Uri.parse(adres)); m.setSurface(Surface(vlak)); m.isLooping = lus; m.setVolume(0f, 0f)
                            m.setOnPreparedListener { speler.klaar = true; if (speler.gewenst) speler.zet(true) else m.seekTo(1) }
                            m.setOnCompletionListener { if (!lus) { speler.speelt = false; speler.gewenst = false; speler.deel = 0f } }
                            m.setOnErrorListener { _, _, _ -> speler.mislukt = true; true }
                            m.prepareAsync()
                        }.onFailure { speler.mislukt = true }
                    }
                    override fun onSurfaceTextureSizeChanged(vlak: SurfaceTexture, b: Int, h: Int) = Unit
                    override fun onSurfaceTextureUpdated(vlak: SurfaceTexture) = Unit
                    override fun onSurfaceTextureDestroyed(vlak: SurfaceTexture): Boolean { speler.weg(); return true }
                }
            }
        }, Modifier.fillMaxSize())
        if (lus || speler.mislukt) return@Box
        Box(Modifier.fillMaxSize().clickable { speler.zet(!speler.speelt) }.semantics { contentDescription = if (speler.speelt) t("Uitlegvideo pauzeren") else t("Uitlegvideo afspelen") })
        if (!speler.klaar) Draaier()
        else if (!speler.speelt) Canvas(Modifier.size(64.dp)) {
            drawCircle(Color(0xB30F0F0F))
            drawPath(Path().apply { moveTo(size.width * 0.4f, size.height * 0.3f); lineTo(size.width * 0.72f, size.height * 0.5f); lineTo(size.width * 0.4f, size.height * 0.7f); close() }, Kleur.accent)
        }
        Canvas(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(32.dp).pointerInput(speler) { detectTapGestures { speler.naar((it.x / size.width).coerceIn(0f, 1f)) } }.padding(14.dp, 13.dp).clip(CircleShape)
        ) {
            drawRoundRect(Color(0x33000000), cornerRadius = CornerRadius(size.height))
            drawRoundRect(Kleur.accent, Offset.Zero, Size(size.width * speler.deel, size.height), CornerRadius(size.height))
        }
    }
}
