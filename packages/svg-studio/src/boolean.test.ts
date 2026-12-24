/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { normalizeSvg } from "@oim-media/core/v2";
import { samplePathSegmentAt, pathFromPathData } from "path-bool";
import { describe, expect, it } from "vitest";
import { combineLayers, combineProblem, type CombineOp } from "./boolean";
import { exportCleanSvg, findLayerById, hydrateDocumentFromSvg } from "./document";

const open = (body: string, root = 'viewBox="0 0 200 200"') => hydrateDocumentFromSvg(`<svg xmlns="http://www.w3.org/2000/svg" ${root}>${body}</svg>`);

/** Area of an even-odd path whose subpaths do not cross: a subpath inside another is a hole. */
function area(d: string): number {
  const rings = d.split(/(?=M)/).filter((s) => s.trim()).map((s) => [...pathFromPathData(s)].flatMap((seg) => Array.from({ length: 41 }, (_, i) => samplePathSegmentAt(seg, i / 40))));
  const signed = (r: number[][]) => r.reduce((sum, p, i) => { const q = r[(i + 1) % r.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const inside = (p: number[], r: number[][]) => r.reduce((odd, a, i) => { const b = r[(i + 1) % r.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0] ? !odd : odd; }, false);
  return rings.reduce((sum, r) => sum + Math.abs(signed(r)) * (rings.filter((o) => o !== r && inside(r[0], o)).length % 2 ? -1 : 1), 0);
}

function combined(body: string, op: CombineOp, ids = ["a", "b"], root?: string) {
  const res = combineLayers(open(body, root), ids, op);
  if (!res.ok) throw new Error(res.problem);
  return { ...res, layer: findLayerById(res.doc.layers, res.id)! };
}

const SQUARE = '<rect id="a" x="0" y="0" width="60" height="60" fill="#f00"/>';
const CIRCLE = '<circle id="b" cx="60" cy="30" r="20" fill="#00f"/>';
const HALF = 200 * Math.PI;
// Four Béziers for a circle and 3 decimals: within 0.2 %.
const near = (value: number, want: number) => expect(Math.abs(value - want)).toBeLessThan(Math.max(0.5, want * 0.002));

describe("combineLayers", () => {
  it.each([["unite", 3600 + HALF], ["subtract", 3600 - HALF], ["intersect", HALF]] as const)("%s covers the right area", (op, want) => {
    near(area(combined(SQUARE + CIRCLE, op).layer.d!), want);
  });

  it("subtract with a shape inside leaves a hole", () => {
    near(area(combined(SQUARE + '<circle id="b" cx="30" cy="30" r="10"/>', "subtract").layer.d!), 3600 - 100 * Math.PI);
  });

  it("takes every shape above the bottom one, in stacking order and not in click order", () => {
    const body = SQUARE + CIRCLE + '<circle id="c" cx="0" cy="30" r="20"/>';
    near(area(combined(body, "subtract", ["c", "b", "a"]).layer.d!), 3600 - 2 * HALF);
  });

  it("separate shapes, equal shapes and a shared edge", () => {
    near(area(combined(SQUARE + '<rect id="b" x="100" y="100" width="5" height="5"/>', "unite").layer.d!), 3625);
    near(area(combined(SQUARE + SQUARE.replace('id="a"', 'id="b"'), "unite").layer.d!), 3600);
    near(area(combined(SQUARE + '<rect id="b" x="60" y="0" width="40" height="60"/>', "unite").layer.d!), 6000);
  });

  it("respects an even-odd ring, its own or the document's", () => {
    const ring = 'd="M0 0H60V60H0Z M15 15H45V45H15Z"';
    const bar = '<rect id="b" x="-5" y="28" width="70" height="4"/>';
    near(area(combined(`<path id="a" ${ring} fill-rule="evenodd"/>${bar}`, "subtract").layer.d!), 2700 - 120);
    near(area(combined(`<path id="a" ${ring}/>${bar}`, "subtract", ["a", "b"], 'viewBox="0 0 200 200" fill-rule="evenodd"').layer.d!), 2700 - 120);
  });

  it("combines turned, scaled and flipped shapes as they look, and the result has no transform", () => {
    const { layer } = combined('<rect id="a" x="0" y="0" width="40" height="20" transform="translate(50 50) rotate(90) scale(-2 1)" stroke="#000" stroke-width="3"/>' + '<rect id="b" x="150" y="150" width="10" height="10"/>', "unite");
    near(area(layer.d!), 1600 + 100);
    expect(layer).toMatchObject({ tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotation: 0 });
    expect(Number(layer.strokeWidth)).toBeCloseTo(3 * Math.SQRT2, 2);
  });

  it("a group counts as one shape and gives its paint", () => {
    const { layer } = combined('<g id="a" fill="#0f0" opacity="0.5"><rect x="0" y="0" width="30" height="60"/><rect x="20" y="0" width="40" height="60" opacity="0.5"/></g>' + CIRCLE, "subtract");
    near(area(layer.d!), 3600 - HALF);
    expect(layer).toMatchObject({ kind: "path", fill: "#0f0", opacity: "0.5" });
    expect(layer.children).toBeUndefined();
  });

  it("the result takes the bottom shape's place, name and look, and the rest of the document stays", () => {
    const { doc, layer } = combined(`<rect id="z" width="1" height="1"/>${SQUARE}<rect id="m" width="2" height="2"/>${CIRCLE}`, "unite");
    expect(doc.layers.map((l) => l.id)).toEqual(["z", "a", "m"]);
    expect(layer).toMatchObject({ name: "a", fill: "#f00", fillRule: "evenodd" });
  });

  it("works inside a group, in the group's own space", () => {
    const { doc } = combined(`<g id="g" transform="translate(10 0)">${SQUARE}${CIRCLE}</g>`, "unite");
    expect(doc.layers[0]).toMatchObject({ id: "g", tx: 10 });
    near(area(doc.layers[0].children![0].d!), 3600 + HALF);
  });

  it("keeps the detail of a 24 px icon and exports with no losses", () => {
    const { doc, layer } = combined('<rect id="a" x="2" y="2" width="20" height="20"/><circle id="b" cx="12" cy="12" r="4.5"/>', "subtract", ["a", "b"], 'viewBox="0 0 24 24"');
    expect(Math.abs(area(layer.d!) - (400 - 4.5 ** 2 * Math.PI))).toBeLessThan(0.1);
    const out = normalizeSvg(exportCleanSvg(doc));
    expect(out.ok && out.losses).toEqual([]);
    expect(out.ok && out.value.paths).toHaveLength(1);
  });

  it("closed outlines drawn only with a stroke can be combined", () => {
    near(area(combined((SQUARE + CIRCLE).replace(/fill="#\w+"/g, 'fill="none" stroke="#000"'), "unite").layer.d!), 3600 + HALF);
  });
});

describe("what cannot be combined", () => {
  const problem = (body: string, ids = ["a", "b"]) => combineProblem(open(body), ids);
  it.each([
    ["few", SQUARE, ["a"]],
    ["parents", `${SQUARE}<g id="g">${CIRCLE}</g>`, ["a", "b"]],
    ["locked", SQUARE + CIRCLE.replace("<circle", '<circle data-oim-locked="true"'), ["a", "b"]],
    ["hidden", SQUARE + CIRCLE.replace("<circle", '<circle display="none"'), ["a", "b"]],
    ["open", SQUARE + '<line id="b" x1="0" y1="0" x2="9" y2="9"/>', ["a", "b"]],
    ["open", SQUARE + '<path id="b" d="M0 0L50 0L50 50" fill="none" stroke="#000"/>', ["a", "b"]],
    ["open", SQUARE + '<g id="b"></g>', ["a", "b"]],
  ])("%s", (want, body, ids) => expect(problem(body, ids)).toBe(want));

  it("effects, set in the inspector on a layer or inside a group", () => {
    const doc = open(`${SQUARE}<g id="b"><circle id="c" cx="60" cy="30" r="20"/></g>`);
    doc.layers[1].children![0].mask = "url(#m)";
    expect(combineProblem(doc, ["a", "b"])).toBe("effects");
  });

  it("a filled open path is combined as it is painted", () => {
    expect(problem(SQUARE + '<path id="b" d="M0 0L50 0L50 50"/>')).toBeNull();
    near(area(combined(SQUARE + '<path id="b" d="M0 0L50 0L50 50"/>', "subtract").layer.d!), 3600 - 1250);
  });

  it("nothing left: no shared area, or the cut covers everything", () => {
    const apart = open(SQUARE + '<rect id="b" x="100" y="100" width="5" height="5"/>');
    expect(combineLayers(apart, ["a", "b"], "intersect")).toEqual({ ok: false, problem: "empty" });
    expect(combineLayers(open('<circle id="a" cx="30" cy="30" r="5"/>' + SQUARE.replace('id="a"', 'id="b"')), ["a", "b"], "subtract")).toEqual({ ok: false, problem: "empty" });
  });
});
