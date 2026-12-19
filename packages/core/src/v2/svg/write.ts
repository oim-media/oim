/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PathEntry, PathGradient, SvgPaths } from "../upgrade/svg-paths.js";

/** A value that would break out of its attribute; paths from normalizeSvg never carry one. */
const UNSAFE = /[<>"&]/;

function attr(name: string, value: string | number): string {
  const s = String(value);
  if (UNSAFE.test(s)) throw new Error(`pathsToSvg: unsafe ${name} value`);
  return ` ${name}="${s}"`;
}

function gradient(id: string, g: PathGradient): string {
  const units = g.units ? attr("gradientUnits", g.units) : "";
  const geo = g.type === "linear"
    ? attr("x1", g.x1) + attr("y1", g.y1) + attr("x2", g.x2) + attr("y2", g.y2)
    : attr("cx", g.cx) + attr("cy", g.cy) + attr("r", g.r) + (g.fx !== undefined ? attr("fx", g.fx) : "") + (g.fy !== undefined ? attr("fy", g.fy) : "");
  const stops = g.stops
    .map((s) => `<stop${attr("offset", s.offset)}${attr("stop-color", s.color)}${s.opacity !== undefined ? attr("stop-opacity", s.opacity) : ""}/>`)
    .join("");
  const tag = g.type === "linear" ? "linearGradient" : "radialGradient";
  return `<${tag}${attr("id", id)}${units}${geo}>${stops}</${tag}>`;
}

/**
 * Writes the clean SVG for a path list from normalizeSvg: normalizeSvg reads it back
 * with no loss and the same paths. The SVG Studio's "export" and the MCP's vector tools.
 */
export function pathsToSvg(svg: SvgPaths): string {
  const defs: string[] = [];
  const paint = (name: "fill" | "stroke", color: string | undefined, g: PathGradient | undefined): string => {
    if (g) {
      const id = `g${defs.length}`;
      defs.push(gradient(id, g));
      return attr(name, `url(#${id})`);
    }
    if (color !== undefined) return attr(name, color);
    // A missing fill means "none" in the path list; SVG's default would paint black.
    return name === "fill" ? attr("fill", "none") : "";
  };
  const body = svg.paths.map((p: PathEntry) =>
    "<path" + attr("d", p.d)
    + (p.fillRule ? attr("fill-rule", p.fillRule) : "")
    + paint("fill", p.fill, p.fillGradient)
    + paint("stroke", p.stroke, p.strokeGradient)
    + (p.strokeWidth !== undefined ? attr("stroke-width", p.strokeWidth) : "")
    + (p.cap ? attr("stroke-linecap", p.cap) : "")
    + (p.join ? attr("stroke-linejoin", p.join) : "")
    + (p.dash ? attr("stroke-dasharray", p.dash.join(" ")) : "")
    + (p.opacity !== undefined ? attr("opacity", p.opacity) : "")
    + (p.transform ? attr("transform", `matrix(${p.transform.join(" ")})`) : "")
    + "/>").join("");
  const head = `<svg xmlns="http://www.w3.org/2000/svg"${attr("viewBox", svg.viewBox.join(" "))}>`;
  return head + (defs.length ? `<defs>${defs.join("")}</defs>` : "") + body + "</svg>";
}
