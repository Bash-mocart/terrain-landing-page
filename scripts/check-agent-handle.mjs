// Run: node --experimental-strip-types scripts/check-agent-handle.mjs
import assert from "node:assert/strict";
import { agentHandle } from "../src/lib/agentHost.ts";

assert.equal(agentHandle("bashir.terrain.realestate"), "bashir");
assert.equal(agentHandle("Bashir.Terrain.Realestate:443"), "bashir");
assert.equal(agentHandle("terrain.realestate"), null);
assert.equal(agentHandle("www.terrain.realestate"), null);
assert.equal(agentHandle("a.b.terrain.realestate"), null);
assert.equal(agentHandle("terrain.ng"), null);
assert.equal(agentHandle("evilterrain.realestate"), null);
assert.equal(agentHandle(null), null);
console.log("agentHandle ok");
