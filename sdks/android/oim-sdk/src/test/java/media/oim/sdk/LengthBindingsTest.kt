/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.parser.OimLengthBindings
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LengthBindingsTest {
    private val specDir = File(checkNotNull(System.getProperty("oim.spec.dir")) { "oim.spec.dir not set" })

    /** Numbers as doubles, so 24 and 24.0 compare equal across JSON parsers. */
    private fun norm(v: Any?): Any? = when (v) {
        null, JSONObject.NULL -> null
        is Number -> v.toDouble()
        is JSONObject -> v.keys().asSequence().associateWith { norm(v.opt(it)) }
        else -> v
    }

    @Test
    fun sharedCases() {
        val cases = JSONArray(File(specDir, "length-binding-cases.json").readText())
        for (i in 0 until cases.length()) {
            val c = cases.getJSONObject(i)
            val got = OimLengthBindings.resolve(c.getJSONObject("binding"), c.getJSONObject("variables"))
            assertEquals(c.getString("name"), norm(c.opt("expected")), norm(got))
        }
    }

    @Test
    fun boundLengthsParseAsTheirLiterals() {
        fun parse(size: Any, width: Any, stroke: Any, variables: JSONObject? = null) = OimBinaryCodec.parseDocumentJson(
            JSONObject()
                .put("oim", "2.0.0")
                .put("canvas", JSONObject().put("width", 1000).put("height", 500))
                .put("languages", JSONArray().put("es"))
                .apply { if (variables != null) put("variables", variables) }
                .put(
                    "layers", JSONArray().put(
                        JSONObject().put("id", "s").put("type", "shape")
                            .put("box", JSONObject().put("x", 0).put("y", 0).put("width", 10).put("height", 10))
                            .put("geometry", JSONObject().put("kind", "rect"))
                            .put("strokes", JSONArray().put(JSONObject().put("paint", JSONObject().put("kind", "color").put("value", "#000")).put("width", stroke)))
                    ).put(
                        JSONObject().put("id", "t").put("type", "text").put("box", JSONObject().put("x", 0).put("y", 0))
                            .put("text", JSONObject().put("content", JSONObject().put("es", "Hola")).put("font", JSONObject().put("size", size)).put("maxWidth", width))
                    )
                )
        ).layers
        val literal = parse(40, 300, 2)
        val bound = parse(
            JSONObject().put("var", "s"), JSONObject().put("var", "w"), JSONObject().put("var", "k"),
            JSONObject().put("values", JSONObject().put("s", JSONObject().put("es", 40).put("en", 20)).put("w", "300").put("k", "2"))
                .put("defaults", JSONObject().put("language", "es")),
        )
        assertEquals(literal[0].style.toString(), bound[0].style.toString())
        assertEquals(literal[1].style.toString(), bound[1].style.toString())
    }
}
