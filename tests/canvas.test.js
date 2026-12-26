// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { createDrawingPad } from "../js/canvas.js";

const noop = () => {};
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    setTransform: noop, clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
  });
  HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
});

const pointer = (target, type, x, y) =>
  target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerId: 1 }));

describe("drawing pad", () => {
  it("includes a stroke still being drawn when time runs out", () => {
    const canvas = document.createElement("canvas");
    const pad = createDrawingPad(canvas);
    pointer(canvas, "pointerdown", 10, 10);
    pointer(canvas, "pointermove", 50, 50);
    expect(pad.getDrawing().strokes).toHaveLength(1);
  });

  it("stores points rounded to 3 decimals", () => {
    const canvas = document.createElement("canvas");
    const pad = createDrawingPad(canvas);
    pointer(canvas, "pointerdown", 100 / 3, 200 / 3);
    expect(pad.getDrawing().strokes[0].points[0]).toEqual([0.333, 0.667]);
  });

  it("drops moves too small to see", () => {
    const canvas = document.createElement("canvas");
    const pad = createDrawingPad(canvas);
    pointer(canvas, "pointerdown", 50, 50);
    pointer(canvas, "pointermove", 50.1, 50.1);
    pointer(canvas, "pointermove", 50.2, 50.1);
    pointer(canvas, "pointermove", 60, 60);
    expect(pad.getDrawing().strokes[0].points).toEqual([[0.5, 0.5], [0.6, 0.6]]);
  });
});
