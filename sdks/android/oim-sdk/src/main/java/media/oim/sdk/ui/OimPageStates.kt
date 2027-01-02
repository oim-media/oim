/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import media.oim.sdk.animation.GroupMove
import media.oim.sdk.animation.OimPageStateProps
import media.oim.sdk.animation.OimPageStateTarget
import media.oim.sdk.animation.OimPageStates
import media.oim.sdk.animation.OimStateMove
import media.oim.sdk.animation.OimStatesEngine
import media.oim.sdk.animation.StateMove
import media.oim.sdk.model.OimDocument
import media.oim.sdk.model.OimLayer
import media.oim.sdk.model.OimLayerKind
import kotlin.math.roundToInt

/** Fires named events (`fire("flip")`) into the player it is given to. Call it on the main thread. */
class OimStatesController {
    internal var run: PageStatesRun? = null

    fun fire(event: String) {
        run?.fire(event)
    }
}

/**
 * Runs the experimental `oim:states`, as the web's scene/src/blocks/states.ts: a transition plays
 * once and holds the end, an event halfway starts from the values on screen, nothing is queued.
 */
internal class PageStatesRun(
    private val states: OimPageStates,
    private val doc: OimDocument,
    private val scope: CoroutineScope,
    private val still: () -> Boolean,
    private val onState: (String) -> Unit
) {
    /** The layers' values at both ends of the transition, and how it gets there. */
    private class Tween(val from: Map<String, FloatArray>, val to: Map<String, FloatArray>, val easing: String)

    private val touched: Map<String, List<OimPageStateProps>> =
        states.list.values.flatMap { it.layers.entries }.groupBy({ it.key }, { it.value })
    private val targets = OimStatesEngine.pointerTargets(states)
    /** How many of an id's layers the pointer is on: a group counts its children. */
    private val hovered = mutableMapOf<String, Int>()
    /** The ids whose `hover` was sent and whose `leave` was not. */
    private val over = mutableSetOf<String>()
    private var current by mutableStateOf(states.initial)
    private var tween by mutableStateOf(aim(states.initial).let { Tween(it, it, "linear") })
    private var t by mutableFloatStateOf(1f)
    private var job: Job? = null
    private var waiting: Job? = null
    /** False once the player shows another file: what still runs late says nothing. */
    private var alive = true

    fun stop() {
        alive = false
        waiting?.cancel()
    }

    // dx, dy, scale, rotation, ownOpacity, opacity, ownFill, r, g, b, a. Opacity and fill are a share of
    // the layer's own value plus a premultiplied amount, so a tween needs no copy of the own values.
    private fun aim(state: String): Map<String, FloatArray> = touched.mapValues { (id, _) ->
        val p = states.list[state]?.layers?.get(id)
        val fill = cssHexColor(p?.fill)
        floatArrayOf(
            p?.x ?: 0f, p?.y ?: 0f, p?.scale ?: 1f, p?.rotation ?: 0f,
            if (p?.opacity == null) 1f else 0f, p?.opacity ?: 0f,
            if (fill == null) 1f else 0f,
            (fill?.red ?: 0f) * (fill?.alpha ?: 0f), (fill?.green ?: 0f) * (fill?.alpha ?: 0f), (fill?.blue ?: 0f) * (fill?.alpha ?: 0f), fill?.alpha ?: 0f
        )
    }

    private fun now(id: String): FloatArray? {
        val to = tween.to[id] ?: return null
        if (t >= 1f) return to
        val from = tween.from.getValue(id)
        val p = OimStatesEngine.ease(tween.easing, t)
        return FloatArray(to.size) { OimStatesEngine.tame(from[it] + (to[it] - from[it]) * p) }
    }

    fun fire(event: String, layerId: String? = null) {
        val r = OimStatesEngine.resolve(states, current, event, layerId) ?: return
        if (r.to != current) go(r)
    }

    private fun go(r: OimStateMove) {
        job?.cancel()
        waiting?.cancel()
        val to = aim(r.to)
        tween = Tween(touched.keys.associateWith { now(it)!! }, to, r.easing)
        current = r.to
        if (still() || r.duration == 0.0) {
            t = 1f
        } else {
            t = 0f
            // The system's "remove animations" shortens this to nothing.
            job = scope.launch {
                animate(0f, 1f, animationSpec = tween((r.duration * 1000).roundToInt().coerceAtLeast(1), easing = LinearEasing)) { v, _ -> t = v }
            }
        }
        states.list[current]?.after?.let { waiting = scope.launch { leaveAfter(it.seconds, it.to) } }
        onState(current)
    }

    /**
     * Counts in quarters of a second between frames: with the app in the background no frame comes, so the clock stops.
     * It reads no system animation scale: with "remove animations" the state still lasts its seconds.
     */
    private suspend fun leaveAfter(seconds: Double, to: String) {
        var left = seconds * 1000
        var last = withFrameNanos { it }
        while (left > 0) {
            delay(left.coerceAtMost(250.0).toLong().coerceAtLeast(1))
            val t = withFrameNanos { it }
            left -= ((t - last) / 1e6).coerceAtMost(300.0)
            last = t
        }
        waiting = null
        go(OimStatesEngine.move(states, OimPageStateTarget(to)))
    }

    /** The words the state puts on a text layer, by language; null leaves its own. */
    fun words(id: String): Map<String, String>? = states.list[current]?.layers?.get(id)?.text

    /** Whether a state touches [layer] or a group around it. */
    fun moves(layer: OimLayer) = layer.id in touched || layer.groups.any { it.id in touched }

    /** Where the states put [layer], whose centre is [center] (px); [unit] is one canvas unit in px. */
    fun move(layer: OimLayer, center: Offset, unit: Float): StateMove {
        fun of(id: String) = now(id)?.let { StateMove(it[0] * unit, it[1] * unit, it[2], it[3]) }
        val groups = layer.groups.mapIndexedNotNull { i, g ->
            val c = centers[g.id] ?: return@mapIndexedNotNull null
            GroupMove(c.x * unit, c.y * unit, layer.groups.take(i).sumOf { it.rotationDeg }.toFloat(), of(g.id) ?: return@mapIndexedNotNull null)
        }
        return OimStatesEngine.compose(center.x, center.y, of(layer.id) ?: StateMove(), layer.groups.sumOf { it.rotationDeg }.toFloat(), groups.reversed())
    }

    /** The centres of the groups the states name, in canvas units: each has an empty box among the layers. */
    private val centers: Map<String, Offset> = doc.layers.filter { it.isGroupBox }.associate {
        it.id to Offset(
            (it.x / 100.0 * doc.canvas.width + (it.widthPx() ?: 0.0) / 2).toFloat(),
            (it.y / 100.0 * doc.canvas.height + (it.heightPx() ?: 0.0) / 2).toFloat()
        )
    }

    /** The layer's opacity with its groups', each as its state leaves it; null when no state touches one. */
    fun opacity(layer: OimLayer): Float? {
        val ids = layer.groups.map { it.id to it.opacity } + (layer.id to layer.ownOpacity)
        if (ids.none { (id, _) -> touched[id]?.any { it.opacity != null } == true }) return null
        return ids.fold(1f) { acc, (id, own) -> acc * (now(id)?.let { own.toFloat() * it[4] + it[5] } ?: own.toFloat()).coerceIn(0f, 1f) }
    }

    fun shown(layer: OimLayer): Boolean =
        states.list[current]?.layers.orEmpty().let { on -> on[layer.id]?.visible != false && layer.groups.none { on[it.id]?.visible == false } }

    /** [layer] with its state's colour. A gradient, a pattern or a picture stays: the colour is for a layer painted with one. */
    fun painted(layer: OimLayer, palette: Map<String, String>): OimLayer {
        val s = layer.style
        if (touched[layer.id]?.any { it.fill != null } != true) return layer
        if (s.gradientFill != null || s.patternFill != null || s.generativeFill != null || s.imageFill != null) return layer
        val text = layer.kind == OimLayerKind.TEXT
        if (!text && layer.kind != OimLayerKind.GEO) return layer
        val v = now(layer.id)!!
        if (v[6] == 1f && v[10] == 0f) return layer
        val own = if (text) resolveSlotColor(s.colorRole, s.textColorHex, palette, Color.White)
        else resolveSlotColor(s.fillColorRole, s.fillColorHex ?: s.backgroundColorHex, palette, Color.Transparent)
        // sRGB, premultiplied: how CSS mixes colours.
        val a = (own.alpha * v[6] + v[10]).coerceIn(0f, 1f)
        fun c(o: Float, x: Float) = if (a == 0f) 0 else ((o * own.alpha * v[6] + x) / a * 255f).roundToInt().coerceIn(0, 255)
        val css = "rgba(${c(own.red, v[7])}, ${c(own.green, v[8])}, ${c(own.blue, v[9])}, $a)"
        return layer.copy(
            style = if (text) s.copy(textColorHex = css, colorRole = null)
            else s.copy(fillColorHex = css, backgroundColorHex = css, fillColorRole = null)
        )
    }

    /** What a tap on [layer] presses: the innermost that listens, itself or a group around it. */
    fun pressTarget(layer: OimLayer): String? = chain(layer).firstOrNull { "press" in targets[it].orEmpty() }

    private fun chain(layer: OimLayer) = listOf(layer.id) + layer.groups.asReversed().map { it.id }

    /** The hover events the pointer's last move owes: what it left first, then what it entered. A group stays hovered from one child to the next. */
    private fun settleHover() {
        val under = hovered.filterValues { it > 0 }.keys
        (over - under).forEach { over -= it; fire("leave", it) }
        (under - over).forEach { over += it; fire("hover", it) }
    }

    /** `hover` and `leave`, for a mouse or a stylus: a touch does not hover. */
    fun hoverModifier(layer: OimLayer): Modifier {
        val ids = chain(layer).filter { id -> targets[id].orEmpty().any { it != "press" } }
        if (ids.isEmpty()) return Modifier
        fun count(by: Int) {
            ids.forEach { hovered[it] = (hovered[it] ?: 0) + by }
            // On the next frame: one move of the pointer sends an Exit to one layer and then an Enter to another.
            scope.launch {
                withFrameNanos { }
                if (alive) settleHover()
            }
        }
        return Modifier.pointerInput(this, layer.id) {
            var inside = false
            // A layer hidden under the pointer gets no Exit: it leaves here.
            try { awaitPointerEventScope {
                while (true) {
                    val e = awaitPointerEvent()
                    if (e.changes.any { it.type == PointerType.Touch }) continue
                    val enters = e.type == PointerEventType.Enter
                    if (enters == inside || !enters && e.type != PointerEventType.Exit) continue
                    inside = enters
                    count(if (enters) 1 else -1)
                }
            } } finally {
                if (inside) count(-1)
            }
        }
    }
}

/** The empty box a group gets when the page states name it: its centre, and the area that takes its taps. */
internal val OimLayer.isGroupBox get() = rawType == "group"

internal fun OimLayer.widthPx() = (widthDim as? media.oim.sdk.model.OimDimension.Px)?.value?.toDouble()
internal fun OimLayer.heightPx() = (heightDim as? media.oim.sdk.model.OimDimension.Px)?.value?.toDouble()

/** CSS hex: #RGB, #RRGGBB or #RRGGBBAA (Android reads eight digits as AARRGGBB). */
internal fun cssHexColor(raw: String?): Color? {
    val s = raw?.trim() ?: return null
    if (s.equals("transparent", ignoreCase = true)) return Color.Transparent
    var h = s.removePrefix("#")
    if (h == s) return null
    if (h.length == 3) h = h.map { "$it$it" }.joinToString("")
    if (h.length == 6) h += "FF"
    val v = h.takeIf { it.length == 8 }?.toLongOrNull(16) ?: return null
    return Color((v shr 24 and 0xFF).toInt(), (v shr 16 and 0xFF).toInt(), (v shr 8 and 0xFF).toInt(), (v and 0xFF).toInt())
}
