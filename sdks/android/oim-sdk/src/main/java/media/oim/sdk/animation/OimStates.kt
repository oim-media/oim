/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.animation

import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import org.json.JSONObject

/** What a page state sets on a layer; null leaves the layer's own value. */
data class OimPageStateProps(
    val x: Float? = null,
    val y: Float? = null,
    val scale: Float? = null,
    val rotation: Float? = null,
    val opacity: Float? = null,
    val fill: String? = null,
    val visible: Boolean? = null,
    /** A text layer's words by language; "*" is one text for all. */
    val text: Map<String, String>? = null
)

data class OimPageStateTarget(val to: String, val duration: Double? = null, val easing: String? = null)

/** A state leaves by itself after [seconds]. */
data class OimPageStateAfter(val to: String, val seconds: Double = 4.0)

data class OimPageState(
    val layers: Map<String, OimPageStateProps>,
    val on: Map<String, OimPageStateTarget>,
    val after: OimPageStateAfter? = null
)

/** Experimental `extensions["oim:states"]`: named states of the whole work and the events between them. */
data class OimPageStates(
    val initial: String,
    val list: Map<String, OimPageState>,
    val duration: Double? = null,
    val easing: String? = null
)

internal data class OimStateMove(val to: String, val duration: Double, val easing: String)

/** A translation, a factor and an angle (degrees, clockwise) about a layer's centre. */
internal data class StateMove(val x: Float = 0f, val y: Float = 0f, val scale: Float = 1f, val rotation: Float = 0f)

/** A group's state: where its centre is and the static rotation of the groups around it. */
internal data class GroupMove(val centerX: Float, val centerY: Float, val frame: Float, val move: StateMove)

/** Port of core/src/v2/states.ts; packages/spec/states-cases.json pins both. */
internal object OimStatesEngine {
    private const val MAX_STATES = 8
    private const val MAX_EVENTS = 16
    private const val MAX_LAYERS = 32
    private const val MAX_DURATION = 2.0
    private const val MAX_TEXT = 2000

    /** Far off any canvas: keeps a file's huge numbers from reaching infinity or NaN in a Float. */
    private const val FAR = 1e6
    private val NUM_PROPS = setOf("x", "y", "scale", "rotation", "opacity")
    private val EVENT = Regex("""(?:press|hover|leave)(?:@[A-Za-z0-9_-]{1,128})?|[a-z0-9-]{1,32}""")
    // [0-9], not \d: Android's \d also takes digits that toDouble refuses.
    private const val N = """\s*-?[0-9]*\.?[0-9]+\s*"""
    private val EASING = Regex(
        """linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\((?:$N,){3}$N\)|""" +
            """steps\(\s*[0-9]+\s*(?:,\s*(?:start|end|jump-start|jump-end|jump-none|jump-both)\s*)?\)"""
    )

    private fun JSONObject.entries() = keys().asSequence().map { it to get(it) }

    private fun args(easing: String) = easing.substringAfter('(').substringBeforeLast(')').split(',').map { it.trim() }

    private fun okDuration(o: JSONObject) = !o.has("duration") || (o.get("duration") as? Number)?.let { it.toDouble() in 0.0..MAX_DURATION } == true

    private fun okEasing(o: JSONObject): Boolean {
        if (!o.has("easing")) return true
        val e = o.get("easing") as? String ?: return false
        if (e.length > 64 || !EASING.matches(e)) return false
        // What the grammar alone lets through: a bezier's x values stay in 0..1, and steps() needs at least one jump.
        if (e.startsWith("cubic")) return args(e).let { a -> listOf(a[0], a[2]).all { it.toDouble() in 0.0..1.0 } }
        if (e.startsWith("steps")) return args(e).let { a -> (a[0].toIntOrNull() ?: 0) in (if (a.getOrNull(1) == "jump-none") 2 else 1)..1000 }
        return true
    }

    /** The document's states, or null when absent or invalid: a bad block never stops the work painting. */
    fun read(doc: JSONObject): OimPageStates? {
        val s = doc.optJSONObject("extensions")?.opt("oim:states") as? JSONObject ?: return null
        val initial = s.opt("initial") as? String ?: return null
        val list = s.opt("list") as? JSONObject ?: return null
        if (list.length() !in 1..MAX_STATES || !list.has(initial)) return null
        val transition = if (s.has("transition")) s.get("transition") as? JSONObject ?: return null else JSONObject()
        if (!okDuration(transition) || !okEasing(transition)) return null
        val states = list.entries().associate { (name, v) -> name to (readState(v, list) ?: return null) }
        if (!settles(states, initial)) return null
        return OimPageStates(initial, states, transition.number("duration"), transition.opt("easing") as? String)
    }

    /** Timed states end in one that stays: the work never changes on its own forever, nor before anyone touches it. */
    private fun settles(list: Map<String, OimPageState>, initial: String): Boolean =
        list.getValue(initial).after == null && list.keys.all { name ->
            val seen = mutableSetOf<String>()
            generateSequence(name) { list.getValue(it).after?.to }.all { seen.add(it) }
        }

    private fun JSONObject.number(key: String) = (opt(key) as? Number)?.toDouble()

    private fun readState(raw: Any, names: JSONObject): OimPageState? {
        val s = raw as? JSONObject ?: return null
        // `loop` (a forever track per state) is accepted and ignored.
        if (s.has("loop") && s.get("loop") !is String) return null
        val layers = if (s.has("layers")) s.get("layers") as? JSONObject ?: return null else JSONObject()
        val on = if (s.has("on")) s.get("on") as? JSONObject ?: return null else JSONObject()
        if (layers.length() > MAX_LAYERS || on.length() > MAX_EVENTS) return null
        val after = if (!s.has("after")) null else {
            val a = s.get("after") as? JSONObject ?: return null
            val to = a.opt("to") as? String ?: return null
            val seconds = if (a.has("seconds")) (a.get("seconds") as? Number)?.toDouble() ?: return null else 4.0
            if (!names.has(to) || seconds !in 1.0..60.0) return null
            OimPageStateAfter(to, seconds)
        }
        return OimPageState(
            after = after,
            layers = layers.entries().associate { (id, v) -> id to (readProps(v) ?: return null) },
            on = on.entries().associate { (event, v) ->
                if (!EVENT.matches(event)) return null
                val t = if (v is String) JSONObject().put("to", v) else v as? JSONObject ?: return null
                val to = t.opt("to") as? String ?: return null
                if (!names.has(to) || !okDuration(t) || !okEasing(t)) return null
                event to OimPageStateTarget(to, t.number("duration"), t.opt("easing") as? String)
            }
        )
    }

    private fun okText(v: Any?) = v is String && v.length <= MAX_TEXT

    // A key this reader does not know is ignored, so a newer file still works; a known key with a bad value is not.
    private fun readProps(raw: Any): OimPageStateProps? {
        val p = raw as? JSONObject ?: return null
        val ok = p.entries().all { (k, v) ->
            when (k) {
                in NUM_PROPS -> v is Number && v.toDouble().isFinite()
                "fill" -> v is String && v.length <= 64
                "visible" -> v is Boolean
                "text" -> okText(v) || v is JSONObject && v.entries().all { okText(it.second) }
                else -> true
            }
        }
        if (!ok) return null
        val text = when (val t = p.opt("text")) {
            is String -> mapOf("*" to t)
            is JSONObject -> t.entries().associate { (lang, v) -> lang to v as String }
            else -> null
        }
        fun n(key: String) = p.number(key)?.coerceIn(-FAR, FAR)?.toFloat()
        return OimPageStateProps(n("x"), n("y"), n("scale"), n("rotation"), n("opacity"), p.opt("fill") as? String, p.opt("visible") as? Boolean, text)
    }

    /** Where [event] leads from [current]; `press@layer` wins over `press` for that layer. */
    fun resolve(states: OimPageStates, current: String, event: String, layerId: String? = null): OimStateMove? {
        val on = states.list[current]?.on ?: return null
        val t = layerId?.let { on["$event@$it"] } ?: on[event] ?: return null
        return move(states, t)
    }

    /** A target with the tween it says, else the states' own, else the default. */
    fun move(states: OimPageStates, t: OimPageStateTarget): OimStateMove =
        OimStateMove(t.to, t.duration ?: states.duration ?: 0.3, t.easing ?: states.easing ?: "ease-out")

    /**
     * The pointer events each layer listens to: the layer an event names (`press@id`), or every
     * layer the states move for a bare one.
     */
    fun pointerTargets(states: OimPageStates): Map<String, Set<String>> {
        val moved = states.list.values.flatMapTo(linkedSetOf()) { it.layers.keys }
        val out = mutableMapOf<String, MutableSet<String>>()
        for (key in states.list.values.flatMap { it.on.keys }) {
            val event = key.substringBefore('@')
            if (event != "press" && event != "hover" && event != "leave") continue
            for (id in if ('@' in key) setOf(key.substringAfter('@')) else moved) out.getOrPut(id) { mutableSetOf() }.add(event)
        }
        return out
    }

    /** The progress of a CSS easing that passed [read]. */
    fun ease(easing: String, t: Float): Float = when {
        easing.startsWith("cubic") -> OimKeyframeSampler.easeProgress(null, args(easing).map { it.toDouble().coerceIn(-FAR, FAR) }, t)
        easing == "step-start" -> steps(1, "start", t)
        easing == "step-end" -> steps(1, "end", t)
        easing.startsWith("steps") -> args(easing).let { steps(it[0].toInt(), it.getOrElse(1) { "end" }, t) }
        else -> OimKeyframeSampler.easeProgress(easing, null, t)
    }

    private fun steps(count: Int, jump: String, t: Float): Float {
        if (t >= 1f) return 1f
        val first = jump == "start" || jump == "jump-start" || jump == "jump-both"
        val jumps = when (jump) { "jump-none" -> count - 1; "jump-both" -> count + 1; else -> count }
        return (floor(t * count) + if (first) 1 else 0) / jumps
    }

    /**
     * Groups are flattened, so the state of a group reaches each child here: what a layer centred
     * at ([x], [y]) does once its own state and then its [groups]' (innermost first) apply.
     * [frame] is the static rotation of the groups around the layer.
     */
    fun compose(x: Float, y: Float, own: StateMove, frame: Float, groups: List<GroupMove>): StateMove {
        val (ox, oy) = turn(own.x, own.y, frame)
        var px = x + ox
        var py = y + oy
        var scale = own.scale
        var rotation = own.rotation
        for (g in groups) {
            val (dx, dy) = turn(px - g.centerX, py - g.centerY, g.move.rotation)
            val (tx, ty) = turn(g.move.x, g.move.y, g.frame)
            px = g.centerX + tx + dx * g.move.scale
            py = g.centerY + ty + dy * g.move.scale
            scale *= g.move.scale
            px = tame(px)
            py = tame(py)
            scale = tame(scale)
            rotation += g.move.rotation
        }
        return StateMove(px - x, py - y, scale, rotation)
    }

    /** What a tween or a stack of groups may reach, so that it stays a number. */
    fun tame(v: Float): Float = v.coerceIn(-FAR.toFloat(), FAR.toFloat())

    private fun turn(x: Float, y: Float, degrees: Float): Pair<Float, Float> {
        if (degrees == 0f) return x to y
        val r = Math.toRadians(degrees.toDouble())
        return (x * cos(r) - y * sin(r)).toFloat() to (x * sin(r) + y * cos(r)).toFloat()
    }
}
