/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.parser

import org.json.JSONArray
import org.json.JSONObject

/**
 * Length bindings (`{ var, fallback? }` on a font size, a text's maxWidth or a stroke's width) resolved once,
 * when a document is loaded. Mirrors `resolveLengthBindings` in `@oim-media/core`; the cases are
 * packages/spec/length-binding-cases.json.
 */
internal object OimLengthBindings {
    private fun asNumber(v: Any?): Double? = when (v) {
        is Number -> v.toDouble().takeIf { it.isFinite() }
        is String -> v.trim().takeIf { it.isNotEmpty() }?.toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }

    /** One binding as a Double or a `{ value, modes }` JSONObject, or null when nothing gives it one. */
    fun resolve(binding: JSONObject, variables: JSONObject?): Any? {
        val fallback = asNumber(binding.opt("fallback"))
        val raw = variables?.optJSONObject("values")?.opt(binding.optString("var"))
        asNumber(raw)?.let { return it }
        if (raw !is JSONObject) return fallback
        val modes = LinkedHashMap<String, Double>()
        for (mode in raw.keys()) asNumber(raw.opt(mode))?.let { modes[mode] = it }
        if (modes.isEmpty()) return fallback
        val defaults = variables.optJSONObject("defaults")
        val byDefault = defaults?.keys()?.asSequence()?.map { defaults.optString(it) }?.firstOrNull { it in modes }
        val value = byDefault?.let { modes.getValue(it) } ?: fallback ?: modes.values.first()
        return JSONObject().put("value", value).put("modes", JSONObject(modes as Map<*, *>))
    }

    private fun resolveIn(owner: JSONObject?, key: String, variables: JSONObject?, perMode: Boolean = true) {
        val v = owner?.optJSONObject(key) ?: return
        if (v.opt("var") !is String) return
        when (val resolved = resolve(v, variables)) {
            null -> owner.remove(key)
            // A stroke width has no per-language form in any renderer: it takes the value.
            is JSONObject -> owner.put(key, if (perMode) resolved else resolved.getDouble("value"))
            else -> owner.put(key, resolved)
        }
    }

    private fun resolveLayers(layers: JSONArray?, variables: JSONObject?, depth: Int) {
        if (layers == null || depth > 32) return
        for (i in 0 until layers.length()) {
            val layer = layers.optJSONObject(i) ?: continue
            val text = layer.optJSONObject("text")
            resolveIn(text?.optJSONObject("font"), "size", variables)
            resolveIn(text, "maxWidth", variables)
            val strokes = layer.optJSONArray("strokes")
            if (strokes != null) for (j in 0 until strokes.length()) resolveIn(strokes.optJSONObject(j), "width", variables, perMode = false)
            resolveLayers(layer.optJSONArray("children"), variables, depth + 1)
        }
    }

    /** A copy of a 2.0 document with every length binding resolved; the input is not touched. */
    fun resolveAll(doc: JSONObject): JSONObject {
        val copy = JSONObject(doc.toString())
        resolveLayers(copy.optJSONArray("layers"), copy.optJSONObject("variables"), 0)
        return copy
    }
}
