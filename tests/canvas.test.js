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
});
