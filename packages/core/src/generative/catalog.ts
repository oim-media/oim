/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { GeneratorSpec, ParamSchema } from "./types.js";

/** Opening ramp for the fields: dark ground to bright, so the first pick reads as a field. */
const FIELD_COLORS: GeneratorSpec["defaultColors"] = {
  mode: "palette",
  stops: ["#1C1C1C", "#5B4FD6", "#968EF1", "#7FD6A8", "#C9F56C"],
  direction: "forward",
};

export const GENERATOR_CATALOG: GeneratorSpec[] = [
  // 1. WAVES AND TERRAINS (layer-stack)
  {
    id: "stacked-waves",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "wave", boundary: "shared" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 },
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Frecuencia", en: "Frequency" }, min: 2, max: 12, step: 1, default: 4 },
      { key: "amplitude", kind: "range", group: "SHAPE", label: { es: "Amplitud", en: "Amplitude" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: "balance", kind: "range", group: "SHAPE", label: { es: "Balance", en: "Balance" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      {
        key: "anchor",
        kind: "enum",
        group: "DIRECTION",
        label: { es: "Anclaje", en: "Anchor" },
        options: [
          { value: "bottom", label: { es: "Abajo", en: "Bottom" } },
          { value: "top", label: { es: "Arriba", en: "Top" } },
          { value: "left", label: { es: "Izquierda", en: "Left" } },
          { value: "right", label: { es: "Derecha", en: "Right" } }
        ],
        default: "bottom"
      }
    ]
  },
  {
    id: "layered-waves",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "wave", boundary: "independent" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 },
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Frecuencia", en: "Frequency" }, min: 2, max: 12, step: 1, default: 4 },
      { key: "amplitude", kind: "range", group: "SHAPE", label: { es: "Amplitud", en: "Amplitude" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: "anchor", kind: "enum", group: "DIRECTION", label: { es: "Anclaje", en: "Anchor" }, options: [{ value: "bottom", label: { es: "Abajo", en: "Bottom" } }, { value: "top", label: { es: "Arriba", en: "Top" } }], default: "bottom" }
    ]
  },
  {
    id: "stacked-peaks",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "peak", boundary: "shared" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 },
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Picos", en: "Peaks" }, min: 2, max: 12, step: 1, default: 4 },
      { key: "amplitude", kind: "range", group: "SHAPE", label: { es: "Altura", en: "Height" }, min: 0, max: 1, step: 0.05, default: 0.6 }
    ]
  },
  {
    id: "layered-peaks",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "peak", boundary: "independent" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 },
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Picos", en: "Peaks" }, min: 2, max: 12, step: 1, default: 4 }
    ]
  },
  {
    id: "stacked-steps",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "step", boundary: "shared" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 },
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Escalones", en: "Steps" }, min: 2, max: 12, step: 1, default: 5 }
    ]
  },
  {
    id: "layered-steps",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "step", boundary: "independent" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Capas", en: "Layers" }, min: 1, max: 12, step: 1, default: 5 }
    ]
  },
  {
    id: "zigzag-chevron",
    layers: [{ primitive: "layer-stack", fixed: { interpolation: "zigzag", boundary: "independent" } }],
    schema: [
      { key: "layers", kind: "range", group: "SHAPE", label: { es: "Franjas", en: "Bands" }, min: 1, max: 12, step: 1, default: 6 }
    ]
  },

  // 2. SCATTERS AND ORGANICS (scatter, blob, mesh)
  {
    id: "circle-scatter",
    layers: [{ primitive: "scatter", fixed: { element: "circle" } }],
    schema: [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Círculos", en: "Circles" }, min: 1, max: 40, step: 1, default: 3 },
      { key: "sizeMin", kind: "range", group: "SHAPE", label: { es: "Tamaño Mín", en: "Min Size" }, min: 10, max: 100, step: 5, default: 60 },
      { key: "sizeMax", kind: "range", group: "SHAPE", label: { es: "Tamaño Máx", en: "Max Size" }, min: 60, max: 300, step: 10, default: 180 },
      { key: "minDistance", kind: "range", group: "SHAPE", label: { es: "Distancia Mín", en: "Min Distance" }, min: 0, max: 100, step: 5, default: 40 }
    ]
  },
  {
    id: "rose-petals",
    layers: [{ primitive: "scatter", fixed: { element: "petal" } }],
    schema: [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Pétalos", en: "Petals" }, min: 1, max: 40, step: 1, default: 12 },
      { key: "sizeMin", kind: "range", group: "SHAPE", label: { es: "Tamaño Mín", en: "Min Size" }, min: 10, max: 100, step: 5, default: 30 }
    ]
  },
  {
    id: "blob-scene",
    layers: [{ primitive: "blob", fixed: {} }],
    schema: [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Blobs", en: "Blobs" }, min: 1, max: 6, step: 1, default: 2 },
      { key: "points", kind: "range", group: "SHAPE", label: { es: "Complejidad", en: "Complexity" }, min: 5, max: 14, step: 1, default: 8 },
      { key: "irregularity", kind: "range", group: "SHAPE", label: { es: "Deformación", en: "Irregularity" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      {
        key: "anchor",
        kind: "enum",
        group: "DIRECTION",
        label: { es: "Anclaje", en: "Anchor" },
        options: [
          { value: "center", label: { es: "Centro", en: "Center" } },
          { value: "corner-tl", label: { es: "Esquina Sup-Izq", en: "Top-Left" } },
          { value: "corner-tr", label: { es: "Esquina Sup-Der", en: "Top-Right" } },
          { value: "corner-bl", label: { es: "Esquina Inf-Izq", en: "Bottom-Left" } },
          { value: "corner-br", label: { es: "Esquina Inf-Der", en: "Bottom-Right" } }
        ],
        default: "corner-tr"
      }
    ]
  },
  {
    id: "low-poly-grid",
    layers: [{ primitive: "mesh", fixed: {} }],
    schema: [
      { key: "resolution", kind: "range", group: "SHAPE", label: { es: "Resolución", en: "Resolution" }, min: 3, max: 20, step: 1, default: 8 },
      { key: "distortion", kind: "range", group: "SHAPE", label: { es: "Distorsión", en: "Distortion" }, min: 0, max: 1, step: 0.05, default: 0.6 },
      { key: "borderWidth", kind: "range", group: "SHAPE", label: { es: "Borde", en: "Border" }, min: 0, max: 4, step: 0.5, default: 0.5 }
    ]
  },

  // 3. RADIALS AND GRADIENTS (radial, gradient, iso-grid)
  {
    id: "bullseye-gradient",
    layers: [{ primitive: "radial", fixed: { kind: "rings" } }],
    schema: [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Anillos", en: "Rings" }, min: 3, max: 48, step: 1, default: 16 }
    ]
  },
  {
    id: "wintery-sunburst",
    layers: [{ primitive: "radial", fixed: { kind: "rays" } }],
    schema: [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Rayos", en: "Rays" }, min: 3, max: 48, step: 1, default: 16 }
    ]
  },
  {
    id: "radiant-gradient",
    layers: [{ primitive: "gradient", fixed: { kind: "radial" } }],
    schema: [
      { key: "softness", kind: "range", group: "SHAPE", label: { es: "Suavidad", en: "Softness" }, min: 0, max: 1, step: 0.05, default: 0.8 }
    ]
  },
  {
    id: "blurry-gradient",
    layers: [{ primitive: "gradient", fixed: { kind: "linear" } }],
    schema: [
      { key: "angle", kind: "range", group: "SHAPE", label: { es: "Ángulo", en: "Angle" }, min: 0, max: 360, step: 15, default: 135 }
    ]
  },
  {
    id: "protruding-cubes",
    layers: [{ primitive: "iso-grid", fixed: { hollow: false } }],
    schema: [
      { key: "cols", kind: "range", group: "SHAPE", label: { es: "Columnas", en: "Columns" }, min: 4, max: 20, step: 1, default: 8 },
      { key: "extrude", kind: "range", group: "SHAPE", label: { es: "Extrusión", en: "Extrusion" }, min: 0, max: 1, step: 0.05, default: 0.6 }
    ]
  },
  {
    id: "hollowed-boxes",
    layers: [{ primitive: "iso-grid", fixed: { hollow: true } }],
    schema: [
      { key: "cols", kind: "range", group: "SHAPE", label: { es: "Columnas", en: "Columns" }, min: 4, max: 20, step: 1, default: 8 }
    ]
  },

  // 4. COMPOSITES (new dynamic backgrounds)
  {
    id: "luz-difusa",
    layers: [
      { primitive: "gradient", fixed: { kind: "linear" } },
      { primitive: "radial", fixed: { kind: "radial" }, blend: "screen", opacity: 0.8, blur: 20 }
    ],
    grain: { intensity: 0.15 },
    schema: [
      { key: "angle", kind: "range", group: "SHAPE", label: { es: "Ángulo Base", en: "Base Angle" }, min: 0, max: 360, step: 15, default: 135 },
      { key: "softness", kind: "range", group: "SHAPE", label: { es: "Difusión", en: "Diffusion" }, min: 0.1, max: 1, step: 0.05, default: 0.8 }
    ]
  },
  {
    id: "malla-suave",
    layers: [
      { primitive: "mesh", fixed: { borderWidth: 0 } },
      { primitive: "radial", fixed: { kind: "radial" }, blend: "soft-light", opacity: 0.7 }
    ],
    schema: [
      { key: "resolution", kind: "range", group: "SHAPE", label: { es: "Resolución Malla", en: "Mesh Resolution" }, min: 3, max: 12, step: 1, default: 6 },
      { key: "distortion", kind: "range", group: "SHAPE", label: { es: "Fluidez", en: "Fluidity" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: "softness", kind: "range", group: "SHAPE", label: { es: "Luz Radial", en: "Radial Light" }, min: 0.1, max: 1, step: 0.05, default: 0.7 }
    ]
  },
  {
    // No accent mark on purpose: the id is persisted and compared with `===`.
    // The Spanish word for grid ("retícula") has two different Unicode forms (NFC and NFD) that are NOT
    // equal as strings, so a layer that normalizes differently would make
    // getGeneratorSpec fail and fall back to the default background with no
    // visible error.
    id: "reticula",
    layers: [
      { primitive: "gradient", fixed: { kind: "linear" } },
      { primitive: "iso-grid", fixed: { hollow: true }, blend: "screen", opacity: 0.85 }
    ],
    grain: { intensity: 0.18 },
    schema: [
      { key: "cols", kind: "range", group: "SHAPE", label: { es: "Densidad Rejilla", en: "Grid Density" }, min: 4, max: 24, step: 1, default: 10 },
      { key: "angle", kind: "range", group: "SHAPE", label: { es: "Inclinación Luz", en: "Light Angle" }, min: 0, max: 360, step: 15, default: 120 }
    ]
  },
  {
    id: "polvo",
    layers: [
      { primitive: "gradient", fixed: { kind: "radial" } },
      { primitive: "scatter", fixed: { element: "circle" }, blend: "lighten", opacity: 0.65 }
    ],
    grain: { intensity: 0.28 },
    schema: [
      { key: "count", kind: "range", group: "VARIANTS", label: { es: "Partículas", en: "Particles" }, min: 10, max: 80, step: 5, default: 35 },
      { key: "sizeMin", kind: "range", group: "SHAPE", label: { es: "Tamaño Mín", en: "Min Size" }, min: 2, max: 20, step: 1, default: 4 },
      { key: "sizeMax", kind: "range", group: "SHAPE", label: { es: "Tamaño Máx", en: "Max Size" }, min: 10, max: 50, step: 2, default: 20 }
    ]
  },
  // 5. FIELDS: banded, blurred colour fields (one primitive, five figures).
  ...fieldGenerators(),
  // 6. PRISM BARS: fluted / staircase / crest / wave / pulse gradient bars.
  {
    id: "prism-bars",
    layers: [{ primitive: "bars", fixed: {} }],
    defaultColors: {
      mode: "palette",
      stops: ["#05060F", "#102486", "#4C5BE0", "#B387E8", "#F88AC8", "#FF4E68"],
      direction: "forward",
    },
    schema: [
      {
        key: "envelope",
        kind: "enum",
        group: "VARIANTS",
        label: { es: "Perfil", en: "Envelope" },
        options: [
          { value: "ramp", label: { es: "Rampa", en: "Ramp" } },
          { value: "crest", label: { es: "Cresta", en: "Crest" } },
          { value: "valley", label: { es: "Valle", en: "Valley" } },
          { value: "wave", label: { es: "Onda", en: "Wave" } },
          { value: "flat", label: { es: "Plano", en: "Flat" } },
          { value: "pulse", label: { es: "Pulso", en: "Pulse" } },
        ],
        default: "ramp",
      },
      {
        key: "orientation",
        kind: "enum",
        group: "DIRECTION",
        label: { es: "Orientación", en: "Orientation" },
        options: [
          { value: "vertical", label: { es: "Vertical", en: "Vertical" } },
          { value: "horizontal", label: { es: "Horizontal", en: "Horizontal" } },
        ],
        default: "vertical",
      },
      {
        key: "anchor",
        kind: "enum",
        group: "DIRECTION",
        label: { es: "Anclaje", en: "Anchor" },
        options: [
          { value: "end", label: { es: "Final", en: "End" } },
          { value: "start", label: { es: "Inicio", en: "Start" } },
          { value: "center", label: { es: "Centro", en: "Center" } },
        ],
        default: "end",
      },
      { key: "flip", kind: "toggle", group: "DIRECTION", label: { es: "Espejo", en: "Flip" }, default: false },
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Barras", en: "Bars" }, min: 4, max: 32, step: 1, default: 12 },
      { key: "spread", kind: "range", group: "SHAPE", label: { es: "Contraste", en: "Spread" }, min: -1, max: 1, step: 0.05, default: 0.65 },
      { key: "softness", kind: "range", group: "SHAPE", label: { es: "Suavizado", en: "Softness" }, min: 0, max: 40, step: 2, default: 0 },
      { key: "gap", kind: "range", group: "SHAPE", label: { es: "Separación", en: "Gap" }, min: 0, max: 0.4, step: 0.02, default: 0 },
    ],
  },
];

export function getGeneratorSpec(id: string): GeneratorSpec | undefined {
  return GENERATOR_CATALOG.find((g) => g.id === id);
}


function fieldGenerators(): GeneratorSpec[] {
  const shared: ParamSchema[] = [
    { key: "bands", kind: "range", group: "SHAPE", label: { es: "Franjas", en: "Bands" }, min: 3, max: 12, step: 1, default: 8 },
    { key: "blur", kind: "range", group: "SHAPE", label: { es: "Desenfoque", en: "Blur" }, min: 0, max: 80, step: 2, default: 32 },
    { key: "spread", kind: "range", group: "SHAPE", label: { es: "Extensión", en: "Spread" }, min: 0, max: 1, step: 0.05, default: 0.9 },
  ];
  const anchor: ParamSchema = {
    key: "anchor", kind: "enum", group: "DIRECTION", label: { es: "Anclaje", en: "Anchor" },
    options: [
      { value: "bottom", label: { es: "Abajo", en: "Bottom" } },
      { value: "top", label: { es: "Arriba", en: "Top" } },
      { value: "left", label: { es: "Izquierda", en: "Left" } },
      { value: "right", label: { es: "Derecha", en: "Right" } },
    ],
    default: "bottom",
  };
  const field = (kind: string, own: ParamSchema[]): GeneratorSpec => ({
    id: `field-${kind}`,
    layers: [{ primitive: "field", fixed: { kind } }],
    schema: [...shared, ...own],
    defaultColors: FIELD_COLORS,
  });
  return [
    field("rings", [
      { key: "centerX", kind: "range", group: "DIRECTION", label: { es: "Centro X", en: "Center X" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: "centerY", kind: "range", group: "DIRECTION", label: { es: "Centro Y", en: "Center Y" }, min: 0, max: 1, step: 0.05, default: 0.5 },
    ]),
    field("waves", [
      { key: "frequency", kind: "range", group: "SHAPE", label: { es: "Frecuencia", en: "Frequency" }, min: 1, max: 8, step: 1, default: 2 },
      { key: "amplitude", kind: "range", group: "SHAPE", label: { es: "Amplitud", en: "Amplitude" }, min: 0, max: 1, step: 0.05, default: 0.3 },
      anchor,
    ]),
    field("blobs", [
      { key: "wobble", kind: "range", group: "SHAPE", label: { es: "Ondulación", en: "Wobble" }, min: 0, max: 1, step: 0.05, default: 0.4 },
    ]),
    field("fan", [
      { key: "count", kind: "range", group: "SHAPE", label: { es: "Aspas", en: "Blades" }, min: 3, max: 16, step: 1, default: 7 },
      anchor,
    ]),
    field("portal", [
      { key: "radius", kind: "range", group: "SHAPE", label: { es: "Redondeo", en: "Roundness" }, min: 0, max: 1, step: 0.05, default: 0.5 },
      { key: "inset", kind: "range", group: "SHAPE", label: { es: "Margen", en: "Inset" }, min: 0, max: 1, step: 0.05, default: 0.8 },
    ]),
  ];
}
