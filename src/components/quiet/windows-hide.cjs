// Preloaded into every node process Kun starts on Windows (NODE_OPTIONS=--require, set by
// src/components/quiet/rust.rs). Kun starts node without a console window, but a node child spawned
// `detached` (background jobs that must outlive their parent) has no console at all, and Windows
// ignores CREATE_NO_WINDOW next to DETACHED_PROCESS: every gh, git or bash it then starts without
// `windowsHide` opens a new black window. This makes `windowsHide: true` the default for every
// child_process call in every script, and NODE_OPTIONS carries it to each generation below.
"use strict";
if (process.platform === "win32") {
  const cp = require("node:child_process");
  const { promisify } = require("node:util");
  const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const withHide = (args) => {
    const a = args.slice();
    for (let i = 1; i < a.length; i++) {
      if (plain(a[i])) {
        if (!("windowsHide" in a[i])) a[i] = { ...a[i], windowsHide: true };
        return a;
      }
    }
    const opts = { windowsHide: true };
    const last = a.length - 1;
    if (last >= 1 && typeof a[last] === "function") a.splice(last, 0, opts);
    else if (last >= 1 && a[last] == null) a[last] = opts;
    else a.push(opts);
    return a;
  };
  for (const name of ["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync"]) {
    const orig = cp[name];
    if (typeof orig !== "function") continue;
    const wrapped = function (...args) {
      return orig.apply(this, withHide(args));
    };
    if (orig[promisify.custom]) {
      const custom = orig[promisify.custom];
      Object.defineProperty(wrapped, promisify.custom, { value: (...args) => custom(...withHide(args)) });
    }
    cp[name] = wrapped;
  }
  try {
    require("node:module").syncBuiltinESMExports();
  } catch {
    // An old node without it: CommonJS callers are still covered.
  }
}
