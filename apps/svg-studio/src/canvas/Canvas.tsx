/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  computeLayerBBox,
  convertLayerToPath,
  findLayerById,
  findNearestSegment,
  getLayerLocalPivot,
  layerLocalToWorldPoint,
  parsePathToCommands,
  serializeDocumentToSvg,
  vectorReducer,
  type SvgLayerNode,
  type VectorAction,
  type VectorState,
} from "@oim-media/svg-studio";
import { fitView, resizeBox, rotationFor, screenToDoc, zoomAt, type Box, type Handle, type Viewport } from "./geometry";
import { penEscape, penToD, type PenPoint } from "./pen";
import { ContextMenu } from "./ContextMenu";

export type Tool = "select" | "direct" | "pen" | "rect" | "ellipse" | "line" | "polygon" | "hand";
type Pt = { x: number; y: number };

/** A gesture in progress; its result is previewed and committed once, on release. */
type Gesture =
  | { kind: "move"; ids: string[]; from: Pt; to: Pt }
  | { kind: "resize"; id: string; handle: Handle; box: Box; from: Pt; to: Pt; aspect: boolean }
  | { kind: "rotate"; id: string; centre: Pt; start: number; from: Pt; to: Pt; snap: boolean }
  | { kind: "shape"; shape: "rect" | "ellipse" | "line" | "polygon"; from: Pt; to: Pt; square: boolean }
  | { kind: "node"; id: string; index: number; handle?: "cp1" | "cp2"; to: Pt }
  | { kind: "pan"; from: Pt; start: Viewport };

const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const CLOSE_PX = 8;

/** The single action a gesture commits, or null when it changed nothing. */
function gestureAction(g: Gesture, state: VectorState): VectorAction | null {
  switch (g.kind) {
    case "move": {
      const dx = g.to.x - g.from.x, dy = g.to.y - g.from.y;
      return dx || dy ? { type: "moveLayers", ids: g.ids, dx, dy } : null;
    }
    case "resize": {
      const l = findLayerById(state.doc.layers, g.id);
      if (!l) return null;
      const b = resizeBox(g.box, g.handle, g.to.x - g.from.x, g.to.y - g.from.y, g.aspect);
      const ow = g.box.maxX - g.box.minX, oh = g.box.maxY - g.box.minY;
      // shortcut: scales about the layer's pivot and recentres; exact for unrotated layers, close for rotated ones.
      return {
        type: "setTransform", layerId: g.id,
        scaleX: l.scaleX * ((b.maxX - b.minX) / ow), scaleY: l.scaleY * ((b.maxY - b.minY) / oh),
        tx: l.tx + (b.minX + b.maxX - g.box.minX - g.box.maxX) / 2, ty: l.ty + (b.minY + b.maxY - g.box.minY - g.box.maxY) / 2,
      };
    }
    case "rotate":
      return { type: "setTransform", layerId: g.id, rotation: rotationFor(g.centre, g.from, g.to, g.start, g.snap) };
    case "shape": {
      let w = g.to.x - g.from.x, h = g.to.y - g.from.y;
      if (g.square && g.shape !== "line") { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
      return { type: "addShape", shape: g.shape, x: g.from.x, y: g.from.y, w, h };
    }
    case "node":
      return g.handle
        ? { type: "moveHandle", layerId: g.id, index: g.index, handle: g.handle, x: g.to.x, y: g.to.y }
        : { type: "moveNode", layerId: g.id, index: g.index, x: g.to.x, y: g.to.y };
    case "pan":
      return null;
  }
}

/** The top-level layer a clicked element belongs to; locked layers are not picked. */
function pick(layers: SvgLayerNode[], target: EventTarget | null): string | null {
  const el = target instanceof Element ? target.closest("[id]") : null;
  if (!el) return null;
  const top = layers.find((l) => findLayerById([l], el.id));
  return top && !top.locked && top.visible ? top.id : null;
}

/** Fallback for thin or unfilled shapes the pointer missed: the topmost layer whose box is under it. */
function pickAt(layers: SvgLayerNode[], p: Pt, tol: number): string | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (l.locked || !l.visible) continue;
    const b = computeLayerBBox(l);
    if (p.x >= b.minX - tol && p.x <= b.maxX + tol && p.y >= b.minY - tol && p.y <= b.maxY + tol) return l.id;
  }
  return null;
}

function unionBox(layers: SvgLayerNode[], ids: string[]): Box | null {
  const boxes = ids.map((id) => findLayerById(layers, id)).filter(Boolean).map((l) => computeLayerBBox(l!));
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

/** Path commands of a layer in document coordinates, for node editing. */
function worldCommands(l: SvgLayerNode | null) {
  if (!l || l.kind === "group") return [];
  const p = l.kind === "path" ? l : convertLayerToPath(l);
  const piv = getLayerLocalPivot(l);
  const w = (x?: number, y?: number) => (x === undefined || y === undefined ? undefined : layerLocalToWorldPoint({ x, y }, l, piv));
  return parsePathToCommands(p.d ?? "").map((c) => ({ ...c, at: w(c.x, c.y), cp1: w(c.cp1x, c.cp1y), cp2: w(c.cp2x, c.cp2y) }));
}

export function Canvas({ state, dispatch, tool, setTool }: {
  state: VectorState;
  dispatch: (a: VectorAction) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Viewport>({ zoom: 1, x: 0, y: 0 });
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [pen, setPen] = useState<PenPoint[]>([]);
  const [penDrag, setPenDrag] = useState(false);
  const [hover, setHover] = useState<Pt | null>(null);
  const [node, setNode] = useState<number | null>(null);
  const [space, setSpace] = useState(false);
  const [menu, setMenu] = useState<Pt | null>(null);
  const vb = state.doc.global.viewBox;

  const fit = () => {
    const r = host.current?.getBoundingClientRect();
    if (r && r.width && r.height) setView(fitView(vb, r.width, r.height));
  };
  useLayoutEffect(fit, [vb.width, vb.height]); // eslint-disable-line react-hooks/exhaustive-deps -- refit when the document size changes

  const toDoc = (e: { clientX: number; clientY: number }): Pt => {
    const r = host.current!.getBoundingClientRect();
    return screenToDoc(view, e.clientX - r.left, e.clientY - r.top);
  };
  const toScreen = (p: Pt) => ({ x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y });

  const action = gesture ? gestureAction(gesture, state) : null;
  const shown = useMemo(() => (action ? vectorReducer(state, action) : state), [state, action]);
  const markup = useMemo(() => {
    const svg = serializeDocumentToSvg(shown.doc, { includeCanonicalPivot: false });
    return svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>"));
  }, [shown.doc]);

  const single = shown.selection.length === 1 ? findLayerById(shown.doc.layers, shown.selection[0]) : null;
  const cmds = useMemo(() => (tool === "direct" ? worldCommands(single) : []), [tool, single]);
  const box = unionBox(shown.doc.layers, shown.selection);

  // Window listeners follow the gesture so a drag keeps working outside the canvas.
  useEffect(() => {
    if (!gesture) return;
    const move = (e: PointerEvent) => {
      if (gesture.kind === "pan") {
        setView({ ...gesture.start, x: gesture.start.x + e.clientX - gesture.from.x, y: gesture.start.y + e.clientY - gesture.from.y });
        return;
      }
      const to = toDoc(e);
      setGesture({ ...gesture, to, ...(gesture.kind === "resize" ? { aspect: e.shiftKey } : {}), ...(gesture.kind === "rotate" ? { snap: e.shiftKey } : {}), ...(gesture.kind === "shape" ? { square: e.shiftKey } : {}) } as Gesture);
    };
    const up = () => {
      const a = gestureAction(gesture, state);
      if (a) dispatch(a);
      if (gesture.kind === "shape" && a) setTool("select");
      setGesture(null);
    };
    // Capture phase: Esc cancels the gesture only, nothing else hears it.
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setGesture(null); } };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", esc, true); };
  });

  const commitPen = (closed: boolean) => {
    if (pen.length >= 2) dispatch({ type: "addPath", d: penToD(pen, closed) });
    setPen([]);
  };

  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === " ") { setSpace(true); e.preventDefault(); return; }
      if (e.key === "Escape") {
        setMenu(null);
        if (tool === "pen") {
          const r = penEscape(pen);
          if (r.commit) dispatch({ type: "addPath", d: r.commit });
          setPen([]);
          if (r.dropTool) setTool("select");
        } else if (node !== null) setNode(null);
        else dispatch({ type: "select", ids: [] });
        return;
      }
      if (e.key === "Enter" && tool === "pen") { commitPen(false); return; }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (tool === "direct" && node !== null && single) { dispatch({ type: "deleteNode", layerId: single.id, index: node }); setNode(null); }
        else if (state.selection.length) dispatch({ type: "deleteLayers", ids: state.selection });
        e.preventDefault();
        return;
      }
      if (mod && e.key.toLowerCase() === "z") { dispatch({ type: e.shiftKey ? "redo" : "undo" }); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "y") { dispatch({ type: "redo" }); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "d") { dispatch({ type: "duplicate", ids: state.selection }); e.preventDefault(); return; }
      if (mod && e.key.toLowerCase() === "g") {
        if (e.shiftKey && single?.kind === "group") dispatch({ type: "ungroup", layerId: single.id });
        else if (!e.shiftKey && state.selection.length) dispatch({ type: "group", ids: state.selection });
        e.preventDefault();
        return;
      }
      if (mod && (e.key === "0" || e.key === "1")) { if (e.key === "0") fit(); else setView((v) => zoomAt(v, v.x, v.y, 1 / v.zoom)); e.preventDefault(); return; }
      const keys: Record<string, Tool> = { v: "select", a: "direct", p: "pen", r: "rect", e: "ellipse", l: "line", y: "polygon", h: "hand" };
      const t = !mod && keys[e.key.toLowerCase()];
      if (t) { if (tool === "pen" && t !== "pen") commitPen(false); setTool(t); }
    };
    const up = (e: KeyboardEvent) => { if (e.key === " ") setSpace(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    setMenu(null);
    if (e.button === 1 || space || tool === "hand") {
      setGesture({ kind: "pan", from: { x: e.clientX, y: e.clientY }, start: view });
      return;
    }
    const p = toDoc(e);
    if (tool === "pen") {
      const first = pen[0];
      if (first && pen.length > 2) {
        const s = toScreen(first), r = host.current!.getBoundingClientRect();
        if (Math.hypot(s.x - (e.clientX - r.left), s.y - (e.clientY - r.top)) <= CLOSE_PX) { commitPen(true); return; }
      }
      setPen([...pen, p]);
      setPenDrag(true);
      return;
    }
    if (tool === "rect" || tool === "ellipse" || tool === "line" || tool === "polygon") {
      setGesture({ kind: "shape", shape: tool, from: p, to: p, square: e.shiftKey });
      return;
    }
    const hit = pick(state.doc.layers, e.target);
    const id = hit ?? (e.target instanceof Element && e.target.closest("[data-doc]") === null ? pickAt(state.doc.layers, p, 6 / view.zoom) : null);
    if (tool === "direct") {
      if (id) dispatch({ type: "select", ids: [id] });
      else dispatch({ type: "select", ids: [] });
      setNode(null);
      return;
    }
    if (!id) { dispatch({ type: "select", ids: [] }); return; }
    const ids = e.shiftKey
      ? state.selection.includes(id) ? state.selection.filter((x) => x !== id) : [...state.selection, id]
      : state.selection.includes(id) ? state.selection : [id];
    dispatch({ type: "select", ids });
    if (ids.includes(id)) setGesture({ kind: "move", ids, from: p, to: p });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (tool !== "pen") return;
    const p = toDoc(e);
    setHover(p);
    // Dragging right after a click pulls the new point's handle: a curve.
    if (penDrag && pen.length) setPen([...pen.slice(0, -1), { ...pen.at(-1)!, out: p }]);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool !== "direct" || !single) return;
    const p = toDoc(e);
    const world = cmds.map((c) => ({ ...c, x: c.at?.x, y: c.at?.y, cp1x: c.cp1?.x, cp1y: c.cp1?.y, cp2x: c.cp2?.x, cp2y: c.cp2?.y }));
    const hit = findNearestSegment(world, p.x, p.y, 12 / view.zoom);
    if (hit) dispatch({ type: "insertNode", layerId: single.id, segmentIndex: hit.segmentIndex, t: hit.t });
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const id = pick(state.doc.layers, e.target);
    if (id && !state.selection.includes(id)) dispatch({ type: "select", ids: [id] });
    const r = host.current!.getBoundingClientRect();
    setMenu({ x: e.clientX - r.left, y: e.clientY - r.top });
  };

  const sb = box && { a: toScreen({ x: box.minX, y: box.minY }), b: toScreen({ x: box.maxX, y: box.maxY }) };
  const handleAt = (h: Handle, s: NonNullable<typeof sb>) => ({
    x: h.includes("w") ? s.a.x : h.includes("e") ? s.b.x : (s.a.x + s.b.x) / 2,
    y: h.includes("n") ? s.a.y : h.includes("s") ? s.b.y : (s.a.y + s.b.y) / 2,
  });
  const startHandle = (h: Handle) => (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!single || !box) return;
    const p = toDoc(e);
    setGesture({ kind: "resize", id: single.id, handle: h, box, from: p, to: p, aspect: e.shiftKey });
  };
  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!single || !box) return;
    const p = toDoc(e);
    setGesture({ kind: "rotate", id: single.id, centre: { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, start: single.rotation, from: p, to: p, snap: e.shiftKey });
  };
  const startNode = (index: number, handle?: "cp1" | "cp2") => (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!single) return;
    setNode(handle ? node : index);
    setGesture({ kind: "node", id: single.id, index, handle, to: toDoc(e) });
  };

  const cursor = space || tool === "hand" ? (gesture?.kind === "pan" ? "grabbing" : "grab") : tool === "select" || tool === "direct" ? "default" : "crosshair";
  const edge = { a: toScreen({ x: vb.minX, y: vb.minY }), b: toScreen({ x: vb.minX + vb.width, y: vb.minY + vb.height }) };
  const penPreview = tool === "pen" && pen.length ? penToD(hover && !penDrag ? [...pen, hover] : pen, false) : "";

  return (
    <div ref={host} data-testid="canvas" className="relative h-full w-full overflow-hidden select-none touch-none" style={{ cursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => setPenDrag(false)}
      onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}
      onWheel={(e) => {
        const r = host.current!.getBoundingClientRect();
        if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY / 300)));
        else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }}>
      <svg className="absolute inset-0 h-full w-full">
        {/* The page: what lies outside it is not saved. */}
        <rect x={edge.a.x} y={edge.a.y} width={edge.b.x - edge.a.x} height={edge.b.y - edge.a.y} fill="#fff" stroke="var(--border)" />
        <g data-doc transform={`matrix(${view.zoom} 0 0 ${view.zoom} ${view.x} ${view.y})`} dangerouslySetInnerHTML={{ __html: markup }} />
      </svg>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" data-overlay>
        {sb && tool !== "direct" && (
          <g>
            <rect x={sb.a.x} y={sb.a.y} width={sb.b.x - sb.a.x} height={sb.b.y - sb.a.y} fill="none" stroke="#2563eb" />
            {single && !single.locked && gesture?.kind !== "move" && (
              <>
                <line x1={(sb.a.x + sb.b.x) / 2} y1={sb.a.y} x2={(sb.a.x + sb.b.x) / 2} y2={sb.a.y - 20} stroke="#2563eb" />
                <circle data-rotate className="pointer-events-auto cursor-grab" cx={(sb.a.x + sb.b.x) / 2} cy={sb.a.y - 20} r={5} fill="#fff" stroke="#2563eb" onPointerDown={startRotate} />
                {HANDLES.map((h) => {
                  const p = handleAt(h, sb);
                  return <rect key={h} data-handle={h} className="pointer-events-auto" style={{ cursor: `${h}-resize` }} x={p.x - 4} y={p.y - 4} width={8} height={8} fill="#fff" stroke="#2563eb" onPointerDown={startHandle(h)} />;
                })}
              </>
            )}
          </g>
        )}
        {cmds.flatMap((c, i) => (["cp1", "cp2"] as const).filter((h) => c[h] && c.type === "C").map((h) => {
          const hp = toScreen(c[h]!), owner = h === "cp1" ? cmds[i - 1]?.at : c.at;
          const o = owner && toScreen(owner);
          return (
            <g key={`${c.id}${h}`}>
              {o && <line x1={o.x} y1={o.y} x2={hp.x} y2={hp.y} stroke="#71717a" />}
              <rect data-node-handle={`${i}:${h}`} className="pointer-events-auto cursor-move" x={hp.x - 3.5} y={hp.y - 3.5} width={7} height={7} fill="#fff" stroke="#71717a" onPointerDown={startNode(i, h)} />
            </g>
          );
        }))}
        {cmds.map((c, i) => c.at && c.type !== "Z" && (() => {
          const s = toScreen(c.at);
          return <circle key={c.id} data-anchor={i} className="pointer-events-auto cursor-move" cx={s.x} cy={s.y} r={4.5} fill={node === i ? "#18181b" : "#fff"} stroke="#18181b" onPointerDown={startNode(i)} />;
        })())}
        {penPreview && <path d={penPreview} transform={`matrix(${view.zoom} 0 0 ${view.zoom} ${view.x} ${view.y})`} fill="none" stroke="#2563eb" strokeWidth={1.5 / view.zoom} />}
        {tool === "pen" && pen.map((p, i) => { const s = toScreen(p); return <rect key={i} data-pen-point={i} x={s.x - 3} y={s.y - 3} width={6} height={6} fill={i === 0 ? "#2563eb" : "#fff"} stroke="#2563eb" />; })}
      </svg>
      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-1 shadow-sm">
        <button type="button" aria-label="Zoom out" className="h-7 w-7 rounded hover:bg-[var(--bg-elevated)]" onClick={() => { const r = host.current!.getBoundingClientRect(); setView((v) => zoomAt(v, r.width / 2, r.height / 2, 1 / 1.25)); }}>−</button>
        <button type="button" aria-label="Fit" className="h-7 min-w-14 rounded px-1 tabular-nums hover:bg-[var(--bg-elevated)]" onClick={fit}>{Math.round(view.zoom * 100)}%</button>
        <button type="button" aria-label="Zoom in" className="h-7 w-7 rounded hover:bg-[var(--bg-elevated)]" onClick={() => { const r = host.current!.getBoundingClientRect(); setView((v) => zoomAt(v, r.width / 2, r.height / 2, 1.25)); }}>+</button>
      </div>
      {menu && <ContextMenu at={menu} state={state} dispatch={dispatch} onClose={() => setMenu(null)} />}
    </div>
  );
}
