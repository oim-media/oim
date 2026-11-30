/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.parser

import org.json.JSONObject

/**
 * The named gradients a gradient paint may give as `preset`. Mirrors `GRADIENT_PRESETS` in
 * `@oim-media/core`; GradientPresetsTest compares it with packages/spec/gradient-presets.json.
 */
internal val OIM_GRADIENT_PRESETS: JSONObject by lazy {
    JSONObject(
        """
    {
      "sunset-gold": {
        "type": "linear",
        "angle": 180,
        "stops": [
          {
            "color": "#FDE047",
            "at": 0
          },
          {
            "color": "#F97316",
            "at": 0.5
          },
          {
            "color": "#BE185D",
            "at": 1
          }
        ]
      },
      "metallic-chrome": {
        "type": "linear",
        "angle": 180,
        "stops": [
          {
            "color": "#FFFFFF",
            "at": 0
          },
          {
            "color": "#E2E8F0",
            "at": 0.35
          },
          {
            "color": "#64748B",
            "at": 0.5
          },
          {
            "color": "#0F172A",
            "at": 0.51
          },
          {
            "color": "#94A3B8",
            "at": 0.75
          },
          {
            "color": "#FFFFFF",
            "at": 1
          }
        ]
      },
      "neon-glow": {
        "type": "linear",
        "angle": 90,
        "stops": [
          {
            "color": "#67E8F9",
            "at": 0
          },
          {
            "color": "#A5F3FC",
            "at": 1
          }
        ]
      }
    }
        """.trimIndent()
    )
}
