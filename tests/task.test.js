// @vitest-environment jsdom
// The task controller after a page reload: it must restore the player's saved
// draft and never write an empty buffer over it.
import { describe, it, expect, vi, beforeEach } from "vitest";

const saveDraft = vi.fn(() => Promise.resolve());
const submitChain = vi.fn(() => Promise.resolve());
vi.mock("../js/game.js", () => ({ saveDraft, submitChain }));

const pads = [];
vi.mock("../js/canvas.js", () => ({
  renderDrawing: () => {},
  createDrawingPad: (canvas, opts = {}) => {
    const pad = {
      strokes: (opts.strokes || []).slice(),
      locked: false,
      getDrawing() { return { w: 100, h: 75, strokes: this.strokes.slice() }; },
      setLocked(v) { this.locked = v; },
      setColor() {}, setWidth() {}, undo() {}, clear() {}, destroy() {},
    };
    pads.push(pad);
    return pad;
  },
}));

const { createTaskController } = await import("../js/task.js");

const STROKE = { color: "#000", width: 0.01, points: [[0.1, 0.1], [0.5, 0.5]] };

function gameAt(round, { type = "word", drafts = {}, submitted = {}, settings = {} } = {}) {
  // offset 0: round 1 is "image", round 2 is "word"
  return {
    meta: { status: "playing", startOffset: 0 },
    settings,
    round: { index: round, type, state: "active", startOffset: 0 },
    chains: { c1: { segments: { 0: { word: "cat" }, 1: { drawing: { strokes: [STROKE] } } } } },
    assignments: { [round]: { c1: "me" } },
    drafts: { [round]: drafts },
    submitted: { [round]: submitted },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("task controller after reload", () => {
  let container, task;
  beforeEach(() => {
    saveDraft.mockClear();
    pads.length = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    task = createTaskController({ gameId: "g", uid: "me", container });
  });

  it("restores a saved word draft into the input", async () => {
    task.sync(gameAt(2, { drafts: { c1: { word: "dog" } } }));
    await tick();
    expect(container.querySelector(".word-input").value).toBe("dog");
  });

  it("autosave does not blank a saved word draft", async () => {
    task.sync(gameAt(2, { drafts: { c1: { word: "dog" } } }));
    await tick();
    task.autosave();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("restores saved strokes into the drawing pad", async () => {
    task.sync(gameAt(1, { type: "image", drafts: { c1: { drawing: { w: 100, h: 75, strokes: [STROKE] } } } }));
    await tick();
    expect(pads[0].strokes).toEqual([STROKE]);
  });

  it("autosave never writes a chain that is already submitted", async () => {
    task.sync(gameAt(2, { drafts: { c1: { word: "dog" } }, submitted: { c1: true } }));
    await tick();
    container.querySelector(".word-input").value = "";
    task.autosave();
    await task.flush();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("locks the drawing pad of a submitted chain", async () => {
    task.sync(gameAt(1, { type: "image", submitted: { c1: true } }));
    await tick();
    expect(pads[0].locked).toBe(true);
  });

  it("a save before the drawing pad loads keeps the draft's drawing", async () => {
    const draft = { word: "cat", drawing: { w: 100, h: 75, strokes: [STROKE] } };
    const g = gameAt(0, { type: "combo", drafts: { c1: draft } });
    g.round.startOffset = g.meta.startOffset = 1; // odd pass count: round 0 is write-and-draw
    task.sync(g);
    task.autosave(); // the timer hit zero in the same tick as the reload
    await tick();
    expect(saveDraft).not.toHaveBeenCalled();
    task.autosave();
    expect(saveDraft).not.toHaveBeenCalled(); // pad restored the strokes, so nothing changed
  });

  it("restores the chosen word-bank word", async () => {
    task.sync(gameAt(0, { drafts: { c1: { word: "yeti" } }, settings: { useWordBank: true } }));
    await tick();
    expect(container.querySelector(".chosen-word").textContent).toContain("yeti");
    task.autosave();
    expect(saveDraft).not.toHaveBeenCalled();
  });
});
