// game.js `advance` (the pass) against an in-memory database.
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fb from "./fake-firebase.js";

vi.mock("../js/firebase.js", () => import("./fake-firebase.js"));
const { advance, releaseStaleClaim } = await import("../js/game.js");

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

describe("advance: rebalancing chains against players", () => {
  const draws = { 1: { ca: { drawing: { strokes: [] } }, cb: { drawing: { strokes: [] } }, cc: { drawing: { strokes: [] } } } };
  const active = () => Object.entries(at("chains")).filter(([, c]) => c.status === "active");

  it("nobody is assigned a chain they already worked on", async () => {
    fb.reset({ games: { [GID]: game3({ drafts: draws }) } });
    await advance(GID, 1);
    const chains = at("chains");
    for (const [cid, uid] of Object.entries(at("assignments/2"))) {
      const authors = Object.values(chains[cid].segments).map((s) => s.playerId);
      expect(authors).not.toContain(uid);
    }
  });

  it("a late joiner gets a new branch of an existing chain", async () => {
    const g = game3({ drafts: draws });
    g.players.d = { name: "d", connected: true };
    fb.reset({ games: { [GID]: g } });
    await advance(GID, 1);
    const branches = Object.entries(at("chains")).filter(([, c]) => c.branchOf);
    expect(branches).toHaveLength(1);
    const [, branch] = branches[0];
    expect(branch.segments).toEqual(at(`chains/${branch.branchOf}/segments`));
    expect(new Set(Object.values(at("assignments/2")))).toEqual(new Set(["a", "b", "c", "d"]));
  });

  it("a leaver collapses a branch before anyone doubles up", async () => {
    const g = game3({ drafts: draws });
    g.chains.cx = { ...g.chains.ca, branchOf: "ca" }; // d joined late and got a branch
    g.assignments[1].cx = "d";
    g.players.d = { name: "d", connected: false }; // ...then left
    fb.reset({ games: { [GID]: g } });
    await advance(GID, 1);
    expect(at("chains/cx/status")).toBe("collapsed");
    expect(active()).toHaveLength(3);
    expect(new Set(Object.values(at("assignments/2")))).toEqual(new Set(["a", "b", "c"]));
  });

  it("with no branch to collapse, a remaining player works two chains", async () => {
    const g = game3({ drafts: draws });
    g.players.c.connected = false;
    fb.reset({ games: { [GID]: g } });
    await advance(GID, 1);
    const a2 = at("assignments/2");
    expect(Object.keys(a2).sort()).toEqual(["ca", "cb", "cc"]);
    expect(Object.values(a2)).not.toContain("c");
  });

  it("the final round completes every active chain and goes to review", async () => {
    const g = game3({ drafts: draws });
    g.meta.totalPasses = 1;
    fb.reset({ games: { [GID]: g } });
    expect((await advance(GID, 1)).finished).toBe(true);
    expect(at("meta/status")).toBe("review");
    expect(active()).toHaveLength(0);
    expect(at("assignments/2")).toBeNull();
  });
});

describe("releaseStaleClaim", () => {
  it("lets a round left \"advancing\" by a closed host tab be passed again", async () => {
    fb.reset({ games: { [GID]: game3({ round: { index: 1, type: "image", state: "advancing", startOffset: 0 } }) } });
    expect(await advance(GID, 1)).toEqual({ skipped: true });
    await releaseStaleClaim(GID);
    await advance(GID, 1);
    expect(at("round/index")).toBe(2);
  });

  it("leaves an active round alone", async () => {
    await releaseStaleClaim(GID);
    expect(at("round")).toEqual(game3().round);
  });
});
