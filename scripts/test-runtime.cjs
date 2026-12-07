const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const moduleSource = fs.readFileSync("marvin-animations.js", "utf8");
const sandbox = { window: {} };
vm.runInNewContext(moduleSource, sandbox, { filename: "marvin-animations.js" });
const api = sandbox.window.MarvinAnimations;
assert.ok(api, "animation API must load");

const state = api.create();
api.update(state, 1 / 60, { moving: 1, sprint: true, crouch: false, light: true, lookPitch: 0 });
assert.equal(state.sprint, true);
assert.ok(state.phase > 0);
api.trigger(state, "lantern-down");
api.update(state, 0.2, { moving: 0, sprint: false, crouch: false, light: false, lookPitch: 0 });
assert.ok(state.lanternPose < 1, "lantern should lower smoothly");
api.trigger(state, "pickup");
assert.equal(state.action, "pickup");

const fakeContext = new Proxy({}, {
  get(target, key) {
    if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
    return () => {};
  },
  set(target, key, value) { target[key] = value; return true; }
});
api.drawFirstPerson(fakeContext, 640, 360, state);
api.drawRemote(fakeContext, 320, 60, 100, 220, {
  slot: 2, moving: true, sprint: true, crouch: false, light: true
}, 1.25);

const html = fs.readFileSync("index.html", "utf8");
const inline = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(inline, "game inline script must exist");
new Function(inline[1]);
assert.ok(html.includes('<script src="marvin-animations.js"></script>'));
assert.ok(html.includes('id="crouch"'));
assert.ok(html.includes("drawFirstPerson"));
assert.ok(html.includes("drawRemote"));
assert.ok(html.includes("drawRemote(g,mid,top,ww,hh,p,t/1000)"), "remote animation clock must use seconds");

const server = fs.readFileSync("server/room.js", "utf8");
assert.ok(server.includes("moving:m.moving===true"));
assert.ok(server.includes("sprint:m.sprint===true"));
assert.ok(server.includes("light:m.light!==false"));

const iosBuild = fs.readFileSync("scripts/prepare-ios.cjs", "utf8");
assert.ok(iosBuild.includes("fs.copyFileSync('marvin-animations.js','www/marvin-animations.js')"));

console.log("OK: runtime animations, canvas rendering hooks, multiplayer fields and iOS bundling.");
