// game.js `advance` (the pass) against an in-memory database.
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fb from "./fake-firebase.js";

vi.mock("../js/firebase.js", () => import("./fake-firebase.js"));
const { advance } = await import("../js/game.js");

const GID = "g1";
const players = (...uids) => Object.fromEntries(uids.map((u) => [u, { name: u, connected: true }]));

/** A 3-player game in round 1 of 4 passes (offset 0), every chain one segment deep. */
function game3(overrides = {}) {
  return {
    meta: { createdBy: "host", status: "playing", gmPlays: false, totalPasses: 4, startOffset: 0 },
    settings: { drawTimerSec: 45, wordTimerSec: 30 },
    round: { index: 1, type: "image", state: "active", startOffset: 0 },
    players: players("a", "b", "c"),
    chains: {
      ca: { seedWord: "cat", seedPlayer: "a", status: "active", segments: { 0: { type: "word", playerId: "a", word: "cat" } } },
      cb: { seedWord: "dog", seedPlayer: "b", status: "active", segments: { 0: { type: "word", playerId: "b", word: "dog" } } },
      cc: { seedWord: "eel", seedPlayer: "c", status: "active", segments: { 0: { type: "word", playerId: "c", word: "eel" } } },
    },
    assignments: { 1: { ca: "b", cb: "c", cc: "a" } },
    ...overrides,
  };
}

beforeEach(() => fb.reset({ games: { [GID]: game3() } }));
const at = (path) => fb.read(`games/${GID}/${path}`);

describe("advance: one pass per round", () => {
  it("moves to the next round", async () => {
    await advance(GID, 1);
    expect(at("round/index")).toBe(2);
  });

  it("a repeat call for a round that already passed does nothing", async () => {
    await advance(GID, 1);
    await advance(GID, 1);
    expect(at("round/index")).toBe(2);
    expect(at("assignments/3")).toBeNull();
  });

  it("of two concurrent calls for one round, exactly one does the pass", async () => {
    const results = await Promise.all([advance(GID, 1), advance(GID, 1)]);
    expect(results.filter((r) => r.skipped)).toHaveLength(1);
    expect(at("round/index")).toBe(2);
  });

  it("does nothing when the round has already moved on", async () => {
    const r = await advance(GID, 0);
    expect(r.skipped).toBe(true);
    expect(at("round/index")).toBe(1);
    expect(at("chains/ca/segments/1")).toBeNull();
  });
});

describe("advance: starting words", () => {
  const round0 = (settings) => game3({
    settings: { drawTimerSec: 45, wordTimerSec: 30, ...settings },
    round: { index: 0, type: "word", state: "active", startOffset: 0 },
    chains: {
      ca: { seedWord: "", seedPlayer: "a", status: "active" },
      cb: { seedWord: "", seedPlayer: "b", status: "active" },
      cc: { seedWord: "", seedPlayer: "c", status: "active" },
    },
    assignments: { 0: { ca: "a", cb: "b", cc: "c" } },
    drafts: { 0: { ca: { word: "  " }, cb: { word: "dog" } } },
  });

  it("fills a blank starting word from the game's word list", async () => {
    fb.reset({ games: { [GID]: round0({ wordList: ["yeti"] }) } });
    await advance(GID, 0);
    expect(at("chains/ca/seedWord")).toBe("yeti");
    expect(at("chains/ca/segments/0/word")).toBe("yeti");
    expect(at("chains/cc/seedWord")).toBe("yeti");
  });

  it("keeps a word the player typed", async () => {
    fb.reset({ games: { [GID]: round0({ wordList: ["yeti"] }) } });
    await advance(GID, 0);
    expect(at("chains/cb/seedWord")).toBe("dog");
  });

  it("uses crowd words when the host turned them on", async () => {
    fb.reset({ games: { [GID]: { ...round0({ crowdWords: true }), wordpool: { b: ["kraken"] } } } });
    await advance(GID, 0);
    expect(at("chains/ca/seedWord")).toBe("kraken");
  });
});
