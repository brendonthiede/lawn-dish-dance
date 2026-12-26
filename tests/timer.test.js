import { describe, it, expect, vi } from "vitest";

vi.mock("../js/firebase.js", () => import("./fake-firebase.js"));
const { isExpired } = await import("../js/timer.js");

const running = (endsAgoMs) => ({ state: "running", endsAt: Date.now() - endsAgoMs });

describe("isExpired", () => {
  it("is false while time remains", () => {
    expect(isExpired(running(-5000), 2000)).toBe(false);
  });

  it("waits out the grace period after hitting zero", () => {
    expect(isExpired(running(500), 2000)).toBe(false);
    expect(isExpired(running(2500), 2000)).toBe(true);
  });

  it("is never true for a paused timer, even at zero", () => {
    expect(isExpired({ state: "paused", remainingMs: 0 }, 0)).toBe(false);
  });

  it("is false with no timer", () => {
    expect(isExpired(null, 0)).toBe(false);
  });
});
