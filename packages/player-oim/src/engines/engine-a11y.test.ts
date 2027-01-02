/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Screen-reader reading (contract 1.16.0): a hidden `.oim-a11y` layer in
// visual order, built from the document, never from the painted DOM.

import { describe, it, expect, vi } from "vitest";
import ImageEngine from "./ImageEngine";
import { doc2, shape2, text2, paintedEngine } from "./scene-engine.fixture";
import { readingOrder, a11yNodes, artworkLabel } from "../../../scene/src/runtime/a11y";
import { upgradeFixture } from '../test-utils/upgrade-fixture.js';

function mount(slots: any[], extra: any = {}) {
  const host = document.createElement("div");
  const shadow = (host as any).attachShadow({ mode: "open" });
  document.body.appendChild(host);
  const motor: any = new ImageEngine(host as any);
  motor.lang = "es";
  motor._viewport = document.createElement("div");
  shadow.appendChild(motor._viewport);
  motor._overlay = document.createElement("div");
  motor._viewport.appendChild(motor._overlay);
  motor.metadata = upgradeFixture({ slots, width: 800, height: 600, lang: ["es", "en"], ...extra });
  return { host, motor };
}

const textItem = (id: string, x: number, y: number, content: any, style: any = {}) => ({
  id, type: "text", align: "left", position: [x, y], content, style: { fontSize: 20, ...style },
});
const imageItem = (id: string, x: number, y: number, style: any = {}) => ({
  id, type: "image", align: "left", position: [x, y], width_px: 100, height_px: 100,
  content: { "*": "data:image/png;base64,AAAA" }, style,
});

const a11y = (host: HTMLElement) => host.shadowRoot!.querySelector(".oim-a11y") as HTMLElement;
const shape = (motor: any) => motor._viewport as HTMLElement;

describe("reading order", () => {
  it("groups boxes within 8 px of y into one row, left to right", () => {
    expect(readingOrder([{ x: 200, y: 10 }, { x: 10, y: 15 }, { x: 10, y: 100 }]))
      .toEqual([{ x: 10, y: 15 }, { x: 200, y: 10 }, { x: 10, y: 100 }]);
  });
});

describe("screen-reader layer", () => {
  const artwork = () => [
    imageItem("gato", 10, 200, { alt: { es: "Un gato", en: "A cat" } }),
    textItem("titulo", 10, 10, { es: "Título", en: "Title" }),
    imageItem("deco", 10, 300, { alt: { es: "Adorno" }, decorative: true }),
    imageItem("sinalt", 10, 400),
  ];

  it("reads text and described images in visual order, skipping decorative and alt-less", async () => {
    const { host, motor } = mount(artwork());
    await motor.renderSlots();
    const box = a11y(host);
    const kids = Array.from(box.children) as HTMLElement[];
    expect(kids.length).toBe(2);
    expect(kids[0].tagName).toBe("P");
    expect(kids[0].getAttribute("lang")).toBe("es");
    expect(kids[0].textContent).toBe("Título");
    expect(kids[1].getAttribute("role")).toBe("img");
    expect(kids[1].getAttribute("aria-label")).toBe("Un gato");
    expect(box.textContent).not.toContain("Adorno");
    expect(motor._overlay.getAttribute("aria-hidden")).toBe("true");
  });

  it("names the figure from description, else the first text, else Imagen/Image", async () => {
    let m = mount(artwork(), { description: { es: "Un póster", en: "A poster" } });
    await m.motor.renderSlots();
    expect(shape(m.motor).getAttribute("role")).toBe("figure");
    expect(shape(m.motor).getAttribute("aria-label")).toBe("Un póster");

    m = mount(artwork());
    await m.motor.renderSlots();
    expect(shape(m.motor).getAttribute("aria-label")).toBe("Título");

    m = mount([imageItem("sinalt", 0, 0)]);
    await m.motor.renderSlots();
    expect(shape(m.motor).getAttribute("aria-label")).toBe("Imagen");
    m.motor.setLang("en");
    expect(shape(m.motor).getAttribute("aria-label")).toBe("Image");
  });

  it("the base image is silent", async () => {
    const host = document.createElement("div");
    const motor: any = new ImageEngine(host as any);
    try { await motor.load("data:image/png;base64,AAAA"); } catch (e) {}
    const base = host.shadowRoot!.querySelector(".oim-player-base")!;
    expect(base.getAttribute("alt")).toBe("");
    expect(base.getAttribute("aria-hidden")).toBe("true");
  });

  it("an alt with markup is read as literal text", async () => {
    const { host, motor } = mount([
      imageItem("x", 0, 0, { alt: { es: "<img src=x onerror=alert(1)>" } }),
      textItem("y", 0, 50, { es: "<img src=y>" }),
    ]);
    await motor.renderSlots();
    const box = a11y(host);
    expect(box.querySelector("img")).toBeNull();
    expect(box.querySelector("[role=img]")!.getAttribute("aria-label")).toBe("<img src=x onerror=alert(1)>");
    expect(box.querySelector("p")!.textContent).toBe("<img src=y>");
  });

  it("a whitespace alt counts as missing; alt falls back to the primary language", async () => {
    const { host, motor } = mount([imageItem("a", 0, 0, { alt: { es: "  " } }), imageItem("b", 0, 50, { alt: { es: "Perro" } })]);
    await motor.renderSlots();
    motor.setLang("en");
    const kids = Array.from(a11y(host).children);
    expect(kids.length).toBe(1);
    expect(kids[0].getAttribute("aria-label")).toBe("Perro");
  });

  it("rebuilds on language change with the same nodes", async () => {
    const { host, motor } = mount(artwork());
    await motor.renderSlots();
    const before = a11y(host).children.length;
    motor.setLang("en");
    await new Promise((r) => setTimeout(r, 0));
    const p = a11y(host).querySelector("p")!;
    expect(p.getAttribute("lang")).toBe("en");
    expect(p.textContent).toBe("Title");
    expect(a11y(host).children.length).toBe(before);
    expect(a11y(host).querySelector("[role=img]")!.getAttribute("aria-label")).toBe("A cat");
  });

  it("an interactive layer is a button; click and Enter run its action", async () => {
    const buttonItem = { ...imageItem("b", 0, 0), interaction: { action_type: "toggle_elements", target: { hide_slots: ["t"] } } };
    const { host, motor } = mount([buttonItem, textItem("t", 0, 100, { es: "Hola" })]);
    motor.disableActions = false;
    await motor.renderSlots();
    // Ruling (13 Nov): a 2.0 layer runs its press as actions, so the run is seen in
    // the `oim:action` event, not in the old toggle function.
    const runs: unknown[] = [];
    host.addEventListener("oim:action", (e: Event) => runs.push((e as CustomEvent).detail));
    const btn = a11y(host).querySelector("button")!;
    expect(btn.textContent).toBe("Botón");
    btn.click();
    expect(runs).toMatchObject([{ targets: ["t"], types: ["hide"] }]);
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(runs).toHaveLength(2);
  });

  it("in image mode (actions off) an interactive layer is not a button", async () => {
    const buttonItem = { ...textItem("b", 0, 0, { es: "Comprar" }), interaction: { action_type: "toggle_elements", target: { hide_slots: ["b"] } } };
    const { host, motor } = mount([buttonItem]);
    motor.disableActions = true;
    await motor.renderSlots();
    expect(a11y(host).querySelector("button")).toBeNull();
    expect(a11y(host).querySelector("p")!.textContent).toBe("Comprar");
  });

  it("a scene loop's duplicated track reads each text once", async () => {
    const trackItem = textItem("track", 0, 0, { es: "Desfile" }, {
      parallax: { enabled: true, speedPxSec: 40, direction: "left" },
    });
    const { host, motor } = mount([trackItem], { sceneLoop: { enabled: true } });
    await motor.renderSlots();
    const ps = Array.from(a11y(host).querySelectorAll("p")).filter((p) => p.textContent === "Desfile");
    expect(ps.length).toBe(1);
  });
});

describe("hidden layers", () => {
  it("a layer with isVisible false is not read", () => {
    const slots: any[] = [
      { id: "a", type: "text", position: [10, 10], content: { es: "Visible" }, style: {} },
      { id: "b", type: "text", position: [10, 50], content: { es: "Oculto" }, style: { isVisible: false } },
    ];
    expect(a11yNodes(slots, "es", "es")).toEqual([{ type: "text", lang: "es", text: "Visible" }]);
  });
});

describe("toggle actions", () => {
  it("a layer hidden or shown by an action changes what is read", async () => {
    const { host, engine, el } = await paintedEngine(doc2([
      text2("t1", { es: "Antes" }),
      text2("t2", { es: "Después" }, { visible: false }),
      shape2("btn", { interactions: [{ on: "press", actions: [{ type: "hide", target: "t1" }, { type: "show", target: "t2" }] }] }),
    ]), { lang: "es", mode: "full" });
    engine.lang = "es";
    engine._buildA11y();
    const read = () => (host.shadowRoot!.querySelector(".oim-a11y")!.textContent ?? "");
    expect(read()).toContain("Antes");
    expect(read()).not.toContain("Después");
    el("btn")!.click();
    await Promise.resolve();
    expect(read()).toContain("Después");
    expect(read()).not.toContain("Antes");
  });

  it("the button that ran the action keeps the focus", async () => {
    const { host, engine } = await paintedEngine(doc2([
      text2("t1", { es: "Antes" }),
      shape2("btn", { interactions: [{ on: "press", actions: [{ type: "hide", target: "t1" }] }] }),
    ]), { lang: "es", mode: "full" });
    engine._buildA11y();
    const button = () => a11y(host).querySelector("button")!;
    const before = button();
    before.focus();
    before.click();
    await Promise.resolve();
    expect(button()).not.toBe(before);
    expect(host.shadowRoot!.activeElement).toBe(button());
    button().blur();
  });
});

describe("layers pressed through states", () => {
  const states = { "oim:states": { initial: "off", list: {
    off: { on: { "press@btn": "on" } },
    on: { layers: { panel: { opacity: 0 } }, on: { "press@btn": "off" } },
  } } };
  const file = () => doc2([
    { id: "btn", type: "group", box: { x: 0, y: 0, width: 100, height: 40 }, children: [shape2("bg"), text2("label", { es: "Abrir" })] },
    shape2("panel"),
  ], { extensions: states });

  it("are buttons of the reading, and nothing inside the hidden overlay takes focus", async () => {
    const { host, engine, el } = await paintedEngine(file(), { lang: "es", mode: "full" });
    const seen: string[] = [];
    host.addEventListener("oim:state", (e) => seen.push((e as CustomEvent).detail.state));
    await vi.waitFor(() => expect(el("btn")!.style.pointerEvents).toBe("auto"));
    expect(engine._overlay.getAttribute("aria-hidden")).toBe("true");
    expect(engine._overlay.querySelector("[tabindex], [role=button]")).toBeNull();
    const buttons = a11y(host).querySelectorAll("button");
    expect([...buttons].map((b) => b.textContent)).toEqual(["Abrir"]);
    buttons[0].dispatchEvent(new Event("focus"));
    expect(el("btn")!.style.outline).toContain("solid");
    buttons[0].dispatchEvent(new Event("blur"));
    expect(el("btn")!.style.outline).toBe("");
    buttons[0].click();
    expect(seen).toEqual(["on"]);
  });

  it("the reading says the words on screen: a state's, and the ones an action wrote", async () => {
    const press = (id: string, actions: object[]) => ({ ...shape2(id), interactions: [{ on: "press", actions }] });
    const { host, el } = await paintedEngine(doc2([
      text2("label", { es: "Guardar" }),
      press("go", [{ type: "fire", target: "go", value: "save" }]),
      press("write", [{ type: "setText", target: "label", value: "Reintentar" }]),
    ], { extensions: { "oim:states": { initial: "idle", list: {
      idle: { on: { save: "saved" } }, saved: { layers: { label: { text: { es: "Guardado" } } }, on: { save: "idle" } },
    } } } }), { lang: "es", mode: "full" });
    const read = () => a11y(host).querySelector("p")!.textContent;
    expect(read()).toBe("Guardar");
    await vi.waitFor(() => { el("go")!.click(); expect(read()).toBe("Guardado"); });
    el("write")!.click();
    el("go")!.click();
    await vi.waitFor(() => expect(read()).toBe("Reintentar"));
  });
});

describe("layers a state hides", () => {
  const paint = async (layers: object[], on: object) => {
    const { host, el } = await paintedEngine(doc2([...layers, shape2("go", { a11y: { alt: { es: "Ir" } } })], { extensions: { "oim:states": { initial: "off", list: {
      off: { on: { "press@go": "on" } }, on: { layers: on, on: { "press@go": "off" } },
    } } } }), { lang: "es", mode: "full" });
    const read = () => [...a11y(host).children].map((n) => n.textContent || n.getAttribute("aria-label"));
    await vi.waitFor(() => expect(el("go")!.style.pointerEvents).toBe("auto"));
    return { read, press: () => el("go")!.click() };
  };

  it("are not read while hidden or faded out, and are read again after", async () => {
    const { read, press } = await paint([text2("a", { es: "Uno" }), text2("b", { es: "Dos" }), text2("c", { es: "Tres" })],
      { a: { visible: false }, b: { opacity: 0 }, c: { opacity: 0.5 } });
    expect(read().sort()).toEqual(["Dos", "Ir", "Tres", "Uno"]);
    press();
    expect(read().sort()).toEqual(["Ir", "Tres"]);
    press();
    expect(read().sort()).toEqual(["Dos", "Ir", "Tres", "Uno"]);
  });

  it("a layer transparent at rest is read only in the state that shows it", async () => {
    const { read, press } = await paint([text2("a", { es: "Uno" }, { opacity: 0 })], { a: { opacity: 1 } });
    expect(read()).toEqual(["Ir"]);
    press();
    expect(read().sort()).toEqual(["Ir", "Uno"]);
  });

  it("a hidden group silences its layers, except one the state shows; a faded one, all", async () => {
    const group = (id: string, children: object[]) => ({ id, type: "group", box: { x: 0, y: 0, width: 100, height: 40 }, children });
    const { read, press } = await paint([group("g", [text2("a", { es: "Uno" }), text2("b", { es: "Dos" })]), group("h", [text2("c", { es: "Tres" })])],
      { g: { visible: false }, b: { visible: true }, h: { opacity: 0 } });
    press();
    expect(read().sort()).toEqual(["Dos", "Ir"]);
  });

  it("a faded layer that still takes the press stays a button", async () => {
    const { read, press } = await paint([], { go: { opacity: 0 } });
    press();
    expect(read()).toEqual(["Ir"]);
  });
});

describe("the keyboard focus when a state takes the focused button away", () => {
  const press = (id: string, es: string) => shape2(id, { a11y: { alt: { es } } });
  const paint = async (layers: object[], list: object) => {
    const { host, el } = await paintedEngine(doc2(layers, { extensions: { "oim:states": { initial: "a", list } } }), { lang: "es", mode: "full" });
    const focused = () => host.shadowRoot!.activeElement;
    const key = (init: KeyboardEventInit) => focused()!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
    return { host, el, focused, key };
  };
  const button = (host: HTMLElement, id: string) => a11y(host).querySelector<HTMLElement>(`button[id="${id}"]`)!;

  it("goes to the button in its place, and a held key does not press that one", async () => {
    const { host, el, focused, key } = await paint([press("open", "Abrir"), press("close", "Cerrar")], {
      a: { layers: { close: { visible: false } }, on: { "press@open": "b" } },
      b: { layers: { open: { visible: false } }, on: { "press@close": "a" } },
    });
    await vi.waitFor(() => expect(el("open")!.style.pointerEvents).toBe("auto"));
    await vi.waitFor(() => expect(button(host, "close")).toBeNull());
    button(host, "open").focus();
    key({ key: "Enter" });
    expect(focused()).toBe(button(host, "close"));
    key({ key: "Enter", repeat: true });
    expect(focused()!.id).toBe("close");
    key({ key: "Enter" });
    expect(focused()).toBe(button(host, "open"));
    (focused() as HTMLElement).blur();
  });

  it("stays in the reading when no button is left, and comes back with the button", async () => {
    const { host, el, focused, key } = await paint([press("open", "Abrir"), shape2("back")], {
      a: { on: { "press@open": "b" } }, b: { layers: { open: { visible: false } }, on: { back: "a" }, after: { to: "a", seconds: 1 } },
    });
    await vi.waitFor(() => expect(el("open")!.style.pointerEvents).toBe("auto"));
    button(host, "open").focus();
    key({ key: "Enter" });
    expect(focused()).toBe(a11y(host));
    await vi.waitFor(() => expect(focused()!.id).toBe("open"), { timeout: 2000 });
    (focused() as HTMLElement).blur();
  });

  it("is not taken when the focus is elsewhere", async () => {
    const { host, el, focused } = await paint([press("open", "Abrir"), press("other", "Otro")], {
      a: { on: { "press@open": "b", "press@other": "b" } }, b: { layers: { open: { visible: false } } },
    });
    await vi.waitFor(() => expect(el("open")!.style.pointerEvents).toBe("auto"));
    el("open")!.click();
    expect(button(host, "open")).toBeNull();
    expect(focused()).toBeNull();
  });
});

describe("a group an action hides", () => {
  it("silences the layers inside", async () => {
    const { host, el } = await paintedEngine(doc2([
      { id: "g", type: "group", box: { x: 0, y: 0, width: 100, height: 40 }, children: [text2("a", { es: "Uno" })] },
      shape2("go", { interactions: [{ on: "press", actions: [{ type: "hide", target: "g" }] }] }),
    ]), { lang: "es", mode: "full" });
    expect(a11y(host).textContent).toContain("Uno");
    el("go")!.click();
    await Promise.resolve();
    expect(a11y(host).textContent).not.toContain("Uno");
  });
});

describe("artworkLabel", () => {
  it("falls back to the principal language's description", () => {
    expect(artworkLabel({ description: { es: "Un faro" } }, [], "en", "es")).toBe("Un faro");
  });
  it("prefers the reader's language when it exists", () => {
    expect(artworkLabel({ description: { es: "Un faro", en: "A lighthouse" } }, [], "en", "es")).toBe("A lighthouse");
  });
});
