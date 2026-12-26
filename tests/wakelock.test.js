// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { keepAwake } from "../js/util.js";

let requests, released;
beforeEach(() => {
  requests = 0;
  released = 0;
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request: async () => { requests++; return { release: async () => { released++; } }; } },
  });
});
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("keepAwake", () => {
  it("requests a screen wake lock and releases it on cleanup", async () => {
    const stop = keepAwake();
    await flush();
    expect(requests).toBe(1);
    stop();
    expect(released).toBe(1);
  });

  it("asks again when the page becomes visible (the browser drops the lock when hidden)", async () => {
    const stop = keepAwake();
    await flush();
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(requests).toBe(2);
    stop();
  });

  it("releases a lock that arrives after cleanup", async () => {
    const stop = keepAwake();
    stop();
    await flush();
    expect(released).toBe(1);
  });

  it("does nothing where the API is missing", () => {
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: undefined });
    expect(() => keepAwake()()).not.toThrow();
  });
});
