/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { normalizeSvg, type NormalizeResult } from "./normalize.js";

const svg = (body: string, attrs = `viewBox="0 0 100 100"`) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const okOf = (r: NormalizeResult) => {
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const loss = (kind: string, element: string, attribute?: string) =>
  expect.objectContaining({ kind, element, ...(attribute ? { attribute } : {}) });

describe("normalizeSvg", () => {
  it("Figma export keeps the gradient per path and removes the frame clip", () => {
    const r = okOf(
      normalizeSvg(
        svg(
          `<g clip-path="url(#clip0)"><rect width="100" height="100" fill="url(#paint0)"/><path d="M0 0L10 10" stroke="#000" stroke-opacity="0.5"/></g>
           <defs><linearGradient id="paint0" x1="0" y1="0" x2="100" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#f00"/><stop offset="1" stop-color="#00f" stop-opacity="0.4"/></linearGradient>
           <clipPath id="clip0"><rect width="100" height="100" fill="white"/></clipPath></defs>`,
          `width="100" height="100" viewBox="0 0 100 100" fill="none"`,
        ),
      ),
    );
    expect(r.value.paths[0].fillGradient).toMatchObject({ type: "linear", x2: 100, units: "userSpaceOnUse" });
    expect(r.value.paths[0].fillGradient!.stops[1]).toMatchObject({ color: "#00f", opacity: 0.4 });
    expect(r.value.paths[1].stroke).toBe("rgba(0, 0, 0, 0.5)");
    expect(r.losses).toEqual([]);
  });

  it("resolves inherited paint and currentColor", () => {
    const r = okOf(normalizeSvg(svg(`<g color="#123456" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M0 0L5 5" fill="none"/></g>`)));
    expect(r.value.paths[0]).toMatchObject({ stroke: "#123456", strokeWidth: 2, cap: "round" });
    expect(r.value.paths[0].fill).toBeUndefined();
  });

  it("folds fill-opacity into the colour", () => {
    expect(okOf(normalizeSvg(svg(`<path d="M0 0H9V9Z" fill="#ff0000" fill-opacity=".25"/>`))).value.paths[0].fill).toBe("rgba(255, 0, 0, 0.25)");
  });

  it("group opacity over non-overlapping paths is exact", () => {
    const r = okOf(normalizeSvg(svg(`<g opacity="0.5"><rect width="10" height="10"/><rect x="50" width="10" height="10"/></g>`)));
    expect(r.value.paths.map((p) => p.opacity)).toEqual([0.5, 0.5]);
    expect(r.losses).toEqual([]);
  });

  it("group opacity over overlapping paths is approximated", () => {
    const r = okOf(normalizeSvg(svg(`<g opacity="0.5"><rect width="10" height="10"/><rect x="5" width="10" height="10"/></g>`)));
    expect(r.losses).toEqual([loss("approximated", "g", "opacity")]);
  });

  it("a shared dash lifts to layerPaint", () => {
    const r = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="4 2"/><path d="M0 5H9" stroke="#000" stroke-dasharray="4,2"/>`)));
    expect(r.layerPaint).toEqual({ dash: [4, 2] });
    expect(r.losses).toEqual([]);
  });

  it("different dashes stay on their own paths", () => {
    const r = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="6 4"/><path d="M0 5H9" stroke="#000" stroke-dasharray="2 2"/><path d="M0 9H9" stroke="#000"/>`)));
    expect(r.layerPaint).toBeUndefined();
    expect(r.value.paths.map((p) => p.dash)).toEqual([[6, 4], [2, 2], undefined]);
    expect(r.losses).toEqual([]);
  });

  it("an odd dash repeats; more than two values are approximated", () => {
    const one = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="5"/><path d="M0 5H9" stroke="#000"/>`)));
    expect(one.value.paths[0].dash).toEqual([5, 5]);
    expect(one.losses).toEqual([]);
    const three = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="3 1 2"/><path d="M0 5H9" stroke="#000"/>`)));
    expect(three.value.paths[0].dash).toEqual([3, 1]);
    expect(three.losses).toContainEqual(loss("approximated", "path", "stroke-dasharray"));
  });

  it("a dash with a negative or huge value draws solid and every path dash fits the schema", () => {
    const r = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="5 -2"/><path d="M0 5H9" stroke="#000" stroke-dasharray="20000 5"/><path d="M0 9H9" stroke="#000" stroke-dasharray="4 4"/>`)));
    expect(r.value.paths.map((p) => p.dash)).toEqual([undefined, [10000, 5], [4, 4]]);
  });

  it("many paths with the same approximation report it once", () => {
    const r = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="3 1 2"/><path d="M0 5H9" stroke="#000" stroke-dasharray="3 1 2"/><path d="M0 9H9" stroke="#000"/>`)));
    expect(r.losses.filter((l) => l.attribute === "stroke-dasharray")).toHaveLength(1);
  });

  it("a dash offset is approximated but the dash is kept", () => {
    const r = okOf(normalizeSvg(svg(`<path d="M0 0H9" stroke="#000" stroke-dasharray="4 2" stroke-dashoffset="1"/><path d="M0 5H9" stroke="#000"/>`)));
    expect(r.value.paths[0].dash).toEqual([4, 2]);
    expect(r.losses).toContainEqual(loss("approximated", "path", "stroke-dashoffset"));
  });

  it("expands <use> of a <symbol> with its viewBox", () => {
    const r = okOf(
      normalizeSvg(svg(`<defs><symbol id="s" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol></defs><use href="#s" x="20" y="30" width="20" height="20"/>`)),
    );
    expect(r.value.paths).toHaveLength(1);
    expect(r.value.paths[0].transform).toEqual([2, 0, 0, 2, 20, 30]);
  });

  it("refuses a <use> cycle", () => {
    const r = normalizeSvg(svg(`<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g><rect width="1" height="1"/>`));
    expect(r.losses).toContainEqual(loss("refused", "use"));
  });

  it("refuses a 10,000-deep <use> chain without overflowing", () => {
    let defs = "";
    for (let i = 0; i < 10000; i++) defs += `<g id="u${i}"><use href="#u${i + 1}"/></g>`;
    const r = normalizeSvg(svg(`<defs>${defs}<rect id="u10000" width="1" height="1"/></defs><use href="#u0"/><rect width="1" height="1"/>`), { maxBytes: 4 << 20 });
    expect(r.losses).toContainEqual(loss("refused", "use"));
  });

  it("refuses remote and javascript references and never follows them", () => {
    const r = normalizeSvg(svg(`<use href="https://x.test/a.svg#i"/><a href="javascript:alert(1)"><rect width="1" height="1"/></a>`));
    expect(r.losses).toContainEqual(loss("refused", "use", "href"));
    expect(r.losses).toContainEqual(loss("dropped", "a", "href"));
  });

  it("text is refused but the rest draws", () => {
    const r = okOf(normalizeSvg(svg(`<text>Hi</text><rect width="1" height="1"/>`)));
    expect(r.losses).toEqual([expect.objectContaining({ kind: "refused", element: "text", reason: expect.stringContaining("oim_create_vector_lettering") })]);
    expect(r.value.paths).toHaveLength(1);
  });

  it("a mask makes the result fail", () => {
    const r = normalizeSvg(svg(`<defs><mask id="m"><rect width="5" height="5" fill="#fff"/></mask></defs><rect width="9" height="9" mask="url(#m)"/>`));
    expect(r.ok).toBe(false);
    expect(r.losses).toContainEqual(loss("refused", "rect", "mask"));
  });

  it("a clip that is not the frame makes the result fail", () => {
    const r = normalizeSvg(svg(`<defs><clipPath id="c"><circle r="5"/></clipPath></defs><rect width="9" height="9" clip-path="url(#c)"/>`));
    expect(r.ok).toBe(false);
  });

  it("drops animation and attributes it cannot carry, naming them", () => {
    const r = okOf(normalizeSvg(svg(`<rect width="9" height="9" stroke="#000" stroke-miterlimit="4" onclick="x()"><animate attributeName="x"/></rect>`)));
    expect(r.losses).toEqual(
      expect.arrayContaining([loss("dropped", "animate"), loss("dropped", "rect", "stroke-miterlimit"), loss("dropped", "rect", "onclick")]),
    );
  });

  it("resolves mm and em lengths and refuses unknown units", () => {
    const r = okOf(normalizeSvg(svg(`<rect width="1em" height="10mm"/>`)));
    expect(r.value.paths[0].d).toContain("H16");
    expect(normalizeSvg(svg(`<rect width="3furlongs" height="1"/>`)).losses).toContainEqual(loss("refused", "rect", "width"));
  });

  it("returns the first <title> as alt and ignores editor metadata", () => {
    const r = okOf(
      normalizeSvg(
        svg(`<title>Logo</title><sodipodi:namedview inkscape:zoom="1"/><rect width="1" height="1" inkscape:label="x"/>`, `viewBox="0 0 9 9" xmlns:inkscape="i" xmlns:sodipodi="s"`),
      ),
    );
    expect(r.alt).toBe("Logo");
    expect(r.losses).toEqual([]);
  });

  it("nothing painted is not a drawing", () => {
    expect(normalizeSvg(svg(`<path d="M0 0L9 9" fill="none"/>`)).ok).toBe(false);
  });

  it("display none and visibility hidden draw nothing, without a loss", () => {
    const r = okOf(normalizeSvg(svg(`<rect width="1" height="1" display="none"/><rect width="2" height="2" visibility="hidden"/><rect width="3" height="3"/>`)));
    expect(r.value.paths).toHaveLength(1);
    expect(r.losses).toEqual([]);
  });
  it("refuses exponential <use> fan-out quickly", () => {
    let defs = `<rect id="l0" width="1" height="1"/>`;
    for (let i = 1; i <= 8; i++) defs += `<g id="l${i}">${`<use href="#l${i - 1}"/>`.repeat(10)}</g>`;
    const start = Date.now();
    const r = normalizeSvg(svg(`<defs>${defs}</defs><use href="#l8"/>`));
    expect(Date.now() - start).toBeLessThan(2000);
    expect(r.ok).toBe(false);
  });

  it("refuses very deep nesting without overflowing the stack", () => {
    const r = normalizeSvg(svg(`${"<g>".repeat(50000)}<rect width="1" height="1"/>${"</g>".repeat(50000)}`), { maxBytes: 4 << 20 });
    expect(r.ok).toBe(false);
  });

  it("measures a path with 200,000 points", () => {
    const d = "M0 0" + "L1 1".repeat(200000);
    expect(normalizeSvg(svg(`<path d="${d}"/>`), { maxBytes: 4 << 20 }).ok).toBe(true);
  });
  it("a frame clip drawn as a path (Godot, Inkscape) is removed", () => {
    const r = normalizeSvg(svg(`<clipPath id="a"><path d="m0 0h100v100h-100z"/></clipPath><g clip-path="url(#a)"><rect width="9" height="9"/></g>`));
    expect(r.ok).toBe(true);
    expect(r.losses).toEqual([]);
  });
  it("a frame-sized clip path with a hole is not the frame clip", () => {
    const r = normalizeSvg(svg(`<clipPath id="a"><path clip-rule="evenodd" d="M0 0h100v100h-100zM40 40h20v20h-20z"/></clipPath><g clip-path="url(#a)"><rect width="99" height="99"/></g>`));
    expect(r.ok).toBe(false);
  });
  it("a gradient stop colour that is not a colour is refused, not copied", () => {
    const r = normalizeSvg(svg(`<linearGradient id="g"><stop stop-color="red;}&lt;/style&gt;&lt;script&gt;x()&lt;/script&gt;"/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="9" height="9" fill="url(#g)"/>`));
    expect(JSON.stringify(r)).not.toContain("<script>");
    expect(r.losses).toContainEqual(expect.objectContaining({ kind: "refused", element: "stop", attribute: "stop-color" }));
  });
  it("a colour named like an Object key is not a colour, and does not throw", () => {
    const r = normalizeSvg(svg(`<rect width="5" height="5" fill="constructor" fill-opacity=".5"/>`));
    expect(r.ok).toBe(true);
  });

  it("path data is only path data", () => {
    const r = normalizeSvg(svg(`<path d="M0 0L5 5&quot;/&gt;&lt;script&gt;alert(1)&lt;/script&gt;"/><rect width="1" height="1"/>`));
    expect(JSON.stringify(r)).not.toContain("script");
    expect(r.losses).toContainEqual(expect.objectContaining({ kind: "refused", element: "path", attribute: "d" }));
  });

  it("nested translucent groups over many shapes stay fast", () => {
    const rects = Array.from({ length: 1999 }, (_, i) => `<rect x="${(i % 40) * 3}" y="${Math.floor(i / 40) * 3}" width="1" height="1"/>`).join("");
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${'<g opacity=".9">'.repeat(250)}${rects}${"</g>".repeat(250)}</svg>`;
    const start = performance.now();
    normalizeSvg(xml);
    expect(performance.now() - start).toBeLessThan(300);
  });

  it("a transform on the root <svg> is applied", () => {
    const r = normalizeSvg(svg(`<rect width="5" height="5"/>`).replace("<svg ", '<svg transform="scale(0.5)" '));
    expect(r.ok && r.value.paths[0].transform).toEqual([0.5, 0, 0, 0.5, 0, 0]);
  });

  it("<use> of a symbol with no size fills the viewport", () => {
    const r = normalizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><symbol id="s" viewBox="0 0 100 100"><rect width="100" height="100"/></symbol><use href="#s"/></svg>`);
    expect(r.ok && r.value.paths[0].transform).toEqual([0.1, 0, 0, 0.1, 0, 0]);
  });

  it("a symbol stretched with preserveAspectRatio none is named", () => {
    const r = normalizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><symbol id="s" viewBox="0 0 10 20" preserveAspectRatio="none"><rect width="10" height="20"/></symbol><use href="#s" width="10" height="10"/></svg>`);
    expect(r.losses).toContainEqual(expect.objectContaining({ element: "symbol", attribute: "preserveAspectRatio" }));
  });
});
