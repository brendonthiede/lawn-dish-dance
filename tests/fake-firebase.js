// In-memory stand-in for js/firebase.js, so game.js runs under vitest.
// Covers only the calls game.js and timer.js make. Transactions are atomic.
export let tree = {};
export const reset = (data = {}) => { tree = JSON.parse(JSON.stringify(data)); };

const parts = (path) => path.split("/").filter(Boolean);
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export function read(path) {
  let node = tree;
  for (const k of parts(path)) {
    if (node == null || typeof node !== "object") return null;
    node = node[k];
  }
  return clone(node);
}

function write(path, value) {
  const ks = parts(path);
  if (!ks.length) { tree = clone(value) || {}; return; }
  let node = tree;
  for (const k of ks.slice(0, -1)) {
    if (node[k] == null || typeof node[k] !== "object") node[k] = {};
    node = node[k];
  }
  const last = ks[ks.length - 1];
  if (value === null || value === undefined) delete node[last];
  else node[last] = clone(value);
}

const snapshot = (v) => ({ val: () => clone(v) });

export const db = {};
export const ref = (_db, path = "") => ({ path });
export const get = async (r) => snapshot(read(r.path));
export const set = async (r, v) => write(r.path, v);
export const update = async (r, obj) => {
  for (const [k, v] of Object.entries(obj)) write(`${r.path}/${k}`, v);
};
export const runTransaction = async (r, fn) => {
  const next = fn(read(r.path));
  if (next === undefined) return { committed: false, snapshot: snapshot(read(r.path)) };
  write(r.path, next);
  return { committed: true, snapshot: snapshot(read(r.path)) };
};
export const onValue = () => () => {};
export const onDisconnect = () => ({ remove: async () => {}, set: async () => {} });
export const serverTimestamp = () => ({ ".sv": "timestamp" });
export const remove = async (r) => write(r.path, null);
export const push = () => { throw new Error("push not faked"); };
export const ensureAuth = async () => "host";
export const isConfigured = true;
export const app = {};
export const auth = {};
