/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Matrix
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ShaderBrush
import media.oim.sdk.model.OimGradientFill
import media.oim.sdk.model.OimGradientStop
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.oimGradientBrush
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TextSpacingAndRadialTest {
    @Test
    fun letterSpacingIsDesignPixelsStoredAsEmOfTheFontSize() {
        val doc = OimBinaryCodec.parseDocumentJson(JSONObject("""{"oim":"2.0.0","canvas":{"width":1080,"height":1920},"layers":[
            {"id":"hero","type":"text","box":{"x":40,"y":790,"width":1000,"height":300},
             "text":{"content":"48,213","font":{"size":250},"letterSpacing":-6}}]}"""))
        val hero = doc.layers.first { it.id == "hero" }
        assertEquals(-6f / 250f, hero.style.letterSpacingEm, 1e-6f)
    }

    @Test
    fun aFontWithoutWeightIsNormal() {
        val doc = OimBinaryCodec.parseDocumentJson(JSONObject("""{"oim":"2.0.0","canvas":{"width":1080,"height":1920},"layers":[
            {"id":"k","type":"text","box":{"x":0,"y":0,"width":900,"height":60},"text":{"content":"a","font":{"family":"Figtree","size":36}}}]}"""))
        assertEquals(400, doc.layers.first { it.id == "k" }.style.fontWeight)
    }

    @Test
    fun radialGradientIsTheBoxShapedEllipseCssDraws() {
        val fill = OimGradientFill(type = "radial", stops = listOf(OimGradientStop("#FFFFFF", 0f), OimGradientStop("#000000", 1f)))
        val shader = (oimGradientBrush(fill, emptyMap()) as ShaderBrush).createShader(Size(1600f, 1100f))
        val m = Matrix().also { shader.getLocalMatrix(it) }
        val v = FloatArray(9).also { m.getValues(it) }
        assertEquals(1f, v[Matrix.MSCALE_X], 1e-6f)
        assertEquals(1100f / 1600f, v[Matrix.MSCALE_Y], 1e-6f)
    }
}
