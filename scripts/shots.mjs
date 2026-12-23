/* global window, localStorage, location, requestAnimationFrame, getComputedStyle */
// Screenshot + smoke harness: `npm run shots [-- --only hub,menu] [-- --keep]`
//
// Starts the Vite dev server, opens every screen in headless Chrome, saves
// screenshots to shots/ and fails if a page logs a console error. The hub is
// shot in a test world (roads with cars, a river with a boat and a fish,
// blocks, slopes and fences with walkers) a few seconds apart, so movement
// can be compared. Uses the installed Chrome (channel "chrome").

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "shots");
const PORT = 5199;
const BASE = `http://localhost:${PORT}/`;
const arg = (n) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const only = arg("only")?.split(",");
const want = (name) => !only || only.includes(name);

const SCREENS = [
  ["menu", "#/menu"],
  ["worlds", "#/worlds"],
  ["play", "#/play"],
  ["daily", "#/daily"],
  ["game-maths", "#/play/maths"],
  ["run-maths", "#/play/maths/run?d=1"],
  ["run-elements", "#/play/elements/run?d=1"],
  ["run-typing", "#/play/typing/run?d=1"],
  ["run-target", "#/play/target/run?d=1"],
  ["collection", "#/collection"],
  ["stats", "#/stats"],
  ["settings", "#/settings"],
  ["about", "#/about"],
];

/**
 * Plays one level-1 round of every game with the answers the round exposes in
 * dev mode (window.__answer), then opens the box. Fails if a round isn't cleared.
 */
/**
 * Typing (level 1, unlocked in the test save; 70 words): deep into the text the caret's line must be
 * whole in view (scrolled by whole lines), and the box meter shows the box
 * on track; typing badly turns it to "no box".
 */
async function typingMeter(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/play/typing/run?d=1");
  await page.waitForTimeout(1000);
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.__answer !== undefined && !document.querySelector(".countdown"),
    null,
    {
      timeout: 10000,
    },
  );
  const answer = await page.evaluate(() => window.__answer);
  await page.keyboard.type(answer.slice(0, 260), { delay: 8 });
  await page.waitForTimeout(400);
  const view = await page.evaluate(() => {
    const b = document.querySelector(".typing-text");
    const c = b.querySelector(".caret");
    const br = b.getBoundingClientRect(),
      cr = c.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(b).lineHeight);
    return {
      inside: cr.top >= br.top - 1 && cr.bottom <= br.bottom + 1,
      whole: b.scrollTop % line === 0,
      scrolled: b.scrollTop,
      meter: document.querySelector(".boxmeter-text")?.textContent,
    };
  });
  await shot("typing-meter");
  console.log(
    `typing scroll: ${view.inside && view.whole && view.scrolled > 0 ? "OK" : "FAILED"} (scrolled ${view.scrolled}px, caret in view ${view.inside}, whole lines ${view.whole}) · meter: ${view.meter}`,
  );
  await page.keyboard.type("qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq", { delay: 5 });
  await page.waitForTimeout(300);
  const locked = await page.evaluate(() => !!document.querySelector(".boxmeter.locked"));
  await shot("typing-meter-locked");
  console.log(`typing meter: ${locked ? "OK" : "FAILED"} (no box shown after many typos)`);
}

/**
 * The box pile: rounds above left boxes unopened (the first-clear bonus
 * box, at least). The hub's gift button shows them; opening them all
 * through it empties the pile and the button goes away.
 */
async function boxPile(page, shot) {
  await page.evaluate(() => (location.hash = "#/"));
  await page.waitForTimeout(800);
  const before = Number((await page.textContent(".hud-boxes").catch(() => "0"))?.trim() || 0);
  await shot("boxes-hud");
  if (!before) {
    console.log("box pile: FAILED (no gift button after the games)");
    failed = true;
    return;
  }
  // Four more copies of the first box, to click through quickly.
  await page.evaluate(async () => {
    const { updateSave } = await import("/src/storage/save.ts");
    updateSave((s) => {
      for (let k = 0; k < 4; k++) s.boxes.push({ ...s.boxes[0], id: `harness-${k}` });
    });
  });
  const total = before + 4;
  await page.waitForTimeout(300);
  await page.click(".hud-boxes", { force: true }); // it bobs, so never "stable"
  // The first box shakes; a click anywhere opens it. Then "Next" at once:
  // each following box should open with no shake.
  await page.waitForSelector(".box-stage");
  await page.click(".box-stage");
  await page.waitForSelector(".reveal", { timeout: 2000 });
  await shot("boxes-open");
  const started = Date.now();
  let shook = 0;
  for (let i = 1; i < total; i++) {
    await page.click(".box-stage .btn.good");
    await page.waitForTimeout(60);
    if (await page.$(".box-stage .box")) shook++;
    await page.waitForSelector(".reveal", { timeout: 3000 });
  }
  const rushMs = Date.now() - started;
  await page.keyboard.press("Enter"); // Done
  await page.waitForTimeout(800);
  console.log(
    `box rush: ${shook === 0 && rushMs < 3000 ? "OK" : "FAILED"} (${total - 1} boxes after the first in ${rushMs} ms, ${shook} shook)`,
  );
  if (shook) failed = true;
  const after = await page.$(".hud-boxes");
  const route = await page.evaluate(() => location.hash);
  console.log(
    `box pile: ${!after && (route === "#/" || route === "") ? "OK" : "FAILED"} (${total} waiting, opened all, button gone: ${!after})`,
  );
  if (after) failed = true;
}

async function playGames(page, shot) {
  for (const game of ["maths", "elements", "typing", "target"]) {
    await page.goto("about:blank");
    await page.goto(BASE + `?dev#/play/${game}/run?d=1`);
    await page.waitForTimeout(1000);
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => window.__answer !== undefined && !document.querySelector(".countdown"),
      null,
      { timeout: 10000 },
    );
    await page.waitForTimeout(300);
    const started = Date.now();
    let last = null;
    while (Date.now() - started < 60000) {
      if (await page.$(".result-big")) break;
      const [answer, step] = await page.evaluate(() => [window.__answer, window.__step]);
      if (game === "typing") {
        // About 45 words a minute until the 30 s round ends.
        await page.keyboard.type(answer, { delay: 25 });
        await page.waitForSelector(".result-big", { timeout: 40000 });
        break;
      }
      // Two tasks in a row can share an answer, so watch the step, not the answer.
      const key = `${step}:${answer}`;
      if (key === last) {
        await page.waitForTimeout(100);
        continue;
      }
      last = key;
      if (process.env.DEBUG_PLAY)
        console.log(
          game,
          JSON.stringify(answer),
          await page.evaluate(() => document.activeElement?.className),
        );
      await page.keyboard.type(answer, { delay: 15 });
      await page.waitForTimeout(250);
    }
    const result = await page.evaluate(
      () => document.querySelector(".result-big")?.textContent ?? "no result",
    );
    console.log(`${game}: ${result} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    if (!/cleared/i.test(result)) failed = true;
    await shot(`games-${game}-results`);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2200);
    await shot(`games-${game}-box`);
  }
}

/**
 * A well-filled 32×32 world (DESIGN.md §10.7): grass floor, walls of blocks,
 * ~80 kinds of props and 40 movers. Prints the ?debug numbers while the camera spins.
 */
async function perf(page, shot, saveText) {
  const { items } = JSON.parse(fs.readFileSync(path.join(ROOT, "data/items.json"), "utf8"));
  const one = (i) => i.size.join() === "1,1,1" && !i.retired;
  const props = items
    .filter((i) => one(i) && ["prop", "nature"].includes(i.category) && i.shape === "prop")
    .slice(0, 80);
  const walkers = items.filter((i) => one(i) && i.movement === "walk");
  const pieces = [];
  const P = (item, x, y, z) => pieces.push({ item, x, y, z, rot: 0 });
  for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) P("basic.block_grass", x, 0, z);
  // Rows of block walls, two high, with gaps
  for (let z = 4; z < 32; z += 8)
    for (let x = 0; x < 32; x++)
      if (x % 6 !== 0) {
        P("nature.rock_block", x, 1, z);
        P("nature.rock_block", x, 2, z);
      }
  let k = 0;
  for (let x = 1; x < 32; x += 2)
    for (let z = 1; z < 32; z += 3) if (z % 8 !== 4) P(props[k++ % props.length].id, x, 1, z);
  for (let n = 0; n < 40; n++) P(walkers[n % walkers.length].id, (n * 7) % 31, 1, 2 + ((n * 3) % 8) * 4 - 1);
  const text = await page.evaluate(
    ([saveText, pieces]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = "g".repeat(32 * 32);
      return JSON.stringify(s);
    },
    [saveText, pieces],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  const t0 = Date.now();
  await page.goto(BASE + "?dev&debug#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  console.log(
    `perf: ${pieces.length} pieces, ${props.length} prop kinds; world ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`,
  );
  // Spin the camera for 6 s so frames render continuously.
  await page.evaluate(() => {
    const c = window.__hub.scene.controls;
    c.autoRotate = true;
    c.autoRotateSpeed = 6;
    const spin = () => {
      c.update();
      requestAnimationFrame(spin);
    };
    spin();
  });
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(2000);
    console.log("  " + (await page.evaluate(() => document.querySelector(".hud-debug")?.textContent)));
  }
  console.log(
    "  " +
      (await page.evaluate(() => {
        const { scene } = window.__hub;
        let inst = 0,
          plain = 0,
          instParts = 0,
          shadow = 0;
        scene.scene.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          if (o.isInstancedMesh) {
            inst++;
            instParts += o.count;
          } else plain++;
          if (o.castShadow) shadow++;
        });
        return `${inst} instanced meshes (${instParts} instances), ${plain} plain meshes, ${shadow} cast shadows, shadows ${scene.renderer.shadowMap.enabled}`;
      })),
  );
  await shot("perf");
}

/** Plays the daily word: a wrong guess, then the answer, then the box and the end screen. */
async function dailyPlay(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/daily");
  await page.waitForFunction(() => window.__daily);
  const word = await page.evaluate(() => window.__daily.word);
  const wrong = [...word].reverse().join("");
  await page.keyboard.type(wrong === word ? "x".repeat(word.length) : wrong);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  await shot("daily-guess");
  await page.keyboard.type(word);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1300);
  await page.keyboard.press("Space");
  await page.waitForTimeout(1500);
  await shot("daily-box");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(900);
  await shot("daily-end");
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/play");
  await page.waitForTimeout(1200);
  await shot("daily-card");
}

/**
 * Ground of the test world: grass over 1..27, a lake at 16..21 × 3..6 with a
 * sandy shore, and patches of Mars dust, snow and rock. One char per cell.
 */
function testGround() {
  const g = [];
  for (let z = 0; z < 32; z++)
    for (let x = 0; x < 32; x++) {
      let c = x >= 1 && x <= 27 && z >= 1 && z <= 27 ? "g" : ".";
      if (x >= 15 && x <= 22 && z >= 2 && z <= 7) c = "s";
      if (x >= 16 && x <= 21 && z >= 3 && z <= 6) c = "w";
      if (x >= 20 && x <= 25 && z >= 12 && z <= 15) c = "m";
      if (x >= 20 && x <= 25 && z >= 18 && z <= 21) c = "n";
      if (x >= 20 && x <= 25 && z >= 24 && z <= 27) c = "r";
      // a notch and an inlet, so the outline isn't just a square
      if (x >= 1 && x <= 4 && z >= 24) c = ".";
      if (x === 27 && z >= 8 && z <= 10) c = ".";
      g.push(c);
    }
  return g.join("");
}

/** The test world at four hours (dev ?time=), and the clock popover. */
async function timeShots(page, shot) {
  for (const h of [6.5, 12, 18.5, 22]) {
    await page.goto("about:blank");
    await page.goto(`${BASE}?dev&time=${h}#/`);
    await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    await shot(`time-${String(h).replace(".", "_")}`);
  }
  await page.locator(".hud-chip.clock").click();
  await page.waitForTimeout(300);
  await shot("time-clock");
}

/** Close-ups of the test world's ground: shore, island edge, borders between types. */
/** Picking from the bag replaces the selected hotbar slot (not the last one). */
/** The HUD's sound button turns sound off and on (settings.sound), and M does too. */
async function soundToggle(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  // The button's state (the save is written a moment later).
  const sound = async () =>
    (await page.locator(".hud-tr button[aria-pressed]").getAttribute("aria-pressed")) === "false";
  const before = await sound();
  await page.locator(".hud-tr button[aria-pressed]").click();
  const clicked = await sound();
  await shot("hud-sound-off");
  await page.keyboard.press("m");
  const pressed = await sound();
  const ok = clicked === !before && pressed === before;
  console.log(`sound toggle: ${ok ? "OK" : "FAILED"} (${before} → click ${clicked} → M ${pressed})`);
}

async function hotbarSwap(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  // More kinds than hotbar slots, so the bag has something that isn't on it
  // (the dev "give all" button; the same module the app uses).
  await page.evaluate(() => import("/src/app/dev.ts").then((d) => d.giveAllItems(3)));
  await page.waitForTimeout(500);
  const slots = () => page.$$eval(".hud-slot", (b) => b.map((x) => x.title));
  const before = await slots();
  await page.keyboard.press("3");
  await page.keyboard.press("i");
  const cards = await page.$$eval(".hub-card", (b) => b.map((x) => x.title));
  const other = cards.findIndex((t) => !before.includes(t));
  if (other < 0) return console.log("hotbar swap: every bag item is on the hotbar, nothing to check");
  await page.locator(".hub-card").nth(other).click();
  await page.keyboard.press("Escape");
  const after = await slots();
  const ok = after[2] === cards[other] && after.filter((t, i) => t !== before[i]).length === 1;
  console.log(`hotbar swap: ${ok ? "OK" : "FAILED"} (slot 3 ${before[2]} → ${after[2]})`);
  // Terrain badges: roads, and movers by where they go (water, air, land).
  await page.keyboard.press("i");
  await page.waitForTimeout(300);
  const counts = await page.$$eval(".hud-bag .road-badge", (b) =>
    b.reduce((c, x) => {
      const k = [...x.classList].find((n) => n !== "road-badge") ?? "road";
      c[k] = (c[k] ?? 0) + 1;
      return c;
    }, {}),
  );
  const fish = await page
    .$eval('.hub-card[title="Fish"] .road-badge', (x) => x.className)
    .catch(() => "none");
  console.log(
    `terrain badges: ${counts.water && counts.air && counts.land && counts.road && /water/.test(fish) ? "OK" : "FAILED"} (${JSON.stringify(counts)}; fish: ${fish})`,
  );
  await page.locator(".hub-tabs button", { hasText: "Vehicles" }).click();
  await page.waitForTimeout(500);
  await shot("bag-vehicles");
  await page.locator(".hub-tabs button", { hasText: "Creatures" }).click();
  await page.waitForTimeout(500);
  await shot("bag-creatures");
  await page.keyboard.press("Escape");
}

async function groundShots(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  for (const [name, x, z, d, side] of [
    ["ground-lake", 19, 5, 7, 1],
    ["ground-edge", 3, 24, 7, -1],
    ["ground-types", 22, 19, 10, 1],
    ["ground-road", 7, 3, 3.5, 1],
    ["ground-road-far", 7, 7, 16, -1],
    ["ground-mars-road", 23, 13.5, 4, 1],
    ["ground-rocket", 21, 13, 6, 1],
  ]) {
    await page.evaluate(
      ([x, z, d, side]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0, z);
        scene.camera.position.set(x + d * 0.6 * side, d * 0.7, z + d);
        scene.controls.update();
        scene.render();
      },
      [x, z, d, side],
    );
    await page.waitForTimeout(600);
    await shot(name);
  }
  // Build mode (an item in hand): road marks show which way each road runs.
  await page.keyboard.press("1");
  for (const [name, x, z, d] of [
    ["ground-road-marks", 7, 7, 11],
    ["ground-mars-marks", 23, 14, 4.5],
  ]) {
    await page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0, z);
        scene.camera.position.set(x + d * 0.3, d * 0.9, z + d * 0.7);
        scene.controls.update();
        scene.render();
      },
      [x, z, d],
    );
    await page.waitForTimeout(600);
    await shot(name);
  }
  await page.keyboard.press("Escape");
  // Paint with the real UI: G, snow, drag a stroke over the field, then undo it.
  const screen = (x, z) =>
    page.evaluate(
      ([x, z]) => {
        const { scene } = window.__hub;
        const v = scene.camera.position.clone().set(x, 0, z).project(scene.camera);
        const r = scene.renderer.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      [x, z],
    );
  const ground = () =>
    page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("lg.save"));
      return s.worlds.find((w) => w.id === s.activeWorldId).ground;
    });
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(9, 0, 15);
    scene.camera.position.set(9, 14, 27);
    scene.controls.update();
    scene.render();
  });
  const before = await ground();
  await page.keyboard.press("g");
  await page.getByRole("button", { name: /snow|snø/i }).click();
  const a = await screen(12.5, 13.5);
  const b = await screen(19.5, 13.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++)
    await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await ground();
  const changed = [...after].filter((c, i) => c !== before[i]).length;
  console.log(`paint: ${changed} cells changed${changed === 8 ? "" : " (expected 8)"}`);
  await shot("ground-paint");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  console.log(`paint undo: ${(await ground()) === before ? "restored" : "NOT restored"}`);
  await page.keyboard.press("Escape");
  // What a new player starts with: a new world (12×12, a pond), seen from the default view.
  await page.goto(BASE + "?dev#/worlds");
  await page.getByRole("button", { name: /new world|ny verden/i }).click();
  await page.waitForTimeout(2500);
  await shot("ground-starter");
}

/** Pieces of the test world. */
function testPieces() {
  const P = (item, x, y, z, rot = 0, edge) => ({ item, x, y, z, rot, ...(edge ? { edge } : {}) });
  const out = [];
  // Road loop 9×9 at (3..11, 3..11) with cars.
  for (let i = 3; i <= 11; i++)
    for (const [x, z] of [
      [i, 3],
      [i, 11],
      [3, i],
      [11, i],
    ])
      if (!(i === 3 || i === 11) && !(x === 7 && (z === 3 || z === 11)))
        out.push(P("city.road_straight", x, 0, z, x === 3 || x === 11 ? 0 : 1));
  // A road down the middle with a crossing at each end: junctions to choose at.
  out.push(P("city.road_crossing", 7, 0, 3), P("city.road_crossing", 7, 0, 11));
  for (let z = 4; z <= 10; z++) out.push(P("city.road_straight", 7, 0, z));
  // Corners (a corner opens east and south at rot 0), so the loop joins up.
  out.push(
    P("city.road_corner", 3, 0, 3, 0),
    P("city.road_corner", 11, 0, 3, 1),
    P("city.road_corner", 11, 0, 11, 2),
    P("city.road_corner", 3, 0, 11, 3),
  );
  out.push(P("tech.kart_oobi", 5, 0, 3), P("tech.sedan", 11, 0, 6), P("tech.taxi", 3, 0, 7));
  // Lake 6×4 (water ground, see testGround) with a boat and a fish.
  out.push(P("tech.rowboat", 17, 0, 4), P("creatures.fish", 20, 0, 5));
  // Meadow with a block step, a slope up onto blocks, a fence and walkers.
  for (let x = 14; x < 18; x++) out.push(P("nature.rock_block", x, 0, 16));
  out.push(P("nature.rock_block", 14, 0, 15), P("nature.rock_slope", 15, 0, 17, 0));
  // Grass blocks beside them, to compare their green with the ground grass.
  out.push(
    P("basic.block_grass", 19, 0, 16),
    P("basic.block_grass", 20, 0, 16),
    P("basic.block_grass", 20, 0, 15),
    P("basic.block_grass", 20, 1, 16),
    // The rounded rock arch, open north-south.
    // Grass steps up onto the grass blocks (uphill "s", rotated to face east).
    P("basic.grass_steps", 18, 0, 16, 1),
    P("basic.grass_steps", 19, 0, 15),
    P("nature.rock_arch", 18, 0, 14),
    P("nature.rock_arch", 17, 0, 14, 1),
  );
  for (let x = 8; x < 12; x++) out.push(P("nature.fence", x, 0, 18, 0, "n"));
  out.push(
    P("nature.fence_gate", 12, 0, 18, 0, "n"),
    P("nature.tree", 6, 0, 20),
    // A little wood: leafy trees, pines, bushes and the castle kit's fir.
    P("nature.tree_oak", 4, 0, 21),
    P("nature.tree_pine", 5, 0, 23),
    P("nature.tree_pine_round", 3, 0, 23),
    P("nature.bush", 6, 0, 22),
    P("fantasy.tree_small", 7, 0, 23),
    P("nature.tree_cone", 6, 0, 25),
    P("city.light_post", 7, 0, 17),
    // A little loop on Mars (a corner opens east and south at rot 0, like the city one).
    P("space.road_corner", 22, 0, 13, 0),
    P("space.road_straight", 23, 0, 13, 1),
    P("space.road_corner", 24, 0, 13, 1),
    P("space.road_straight", 24, 0, 14),
    P("space.road_corner", 24, 0, 15, 2),
    P("space.road_straight", 23, 0, 15, 1),
    P("space.road_corner", 22, 0, 15, 3),
    P("space.road_straight", 22, 0, 14),
    P("space.rover", 23, 0, 15),
    // A rocket built from its modules (the fins stretch to a full level, §10.1).
    P("space.rocket_base", 20, 0, 12),
    P("space.rocket_fuel", 20, 1, 12),
    P("space.rocket_middle", 20, 2, 12),
    P("space.rocket_top", 20, 3, 12),
    P("nature.campfire", 13, 0, 21),
    P("spooky.lantern", 17, 0, 19),
    P("nature.flower_red", 9, 0, 21),
  );
  out.push(
    P("characters.knight", 10, 0, 20),
    P("characters.villager_a", 12, 0, 22),
    P("creatures.cat", 15, 0, 19),
    P("creatures.bunny", 9, 0, 23),
    P("creatures.pig", 13, 0, 24),
    P("creatures.bee", 11, 0, 19),
    // No clips of their own: clips made in code (animated.ts madeClips).
    P("space.astronaut", 16, 0, 23),
    P("space.alien", 10, 0, 25),
    P("winter.nutcracker", 15, 0, 25),
    P("winter.reindeer", 17, 0, 21),
  );
  return out;
}

const pct = (a, b) => `${Math.round((100 * a) / b)}%`.padStart(8);

/** Watches the test world's movers for 20 s: close-up shots and a report. */
async function movement(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.debugState().length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(2000);
  const look = (x, z, d = 7) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0, z);
        scene.camera.position.set(x + d * 0.6, d * 0.8, z + d);
        scene.controls.update();
        scene.render();
      },
      [x, z, d],
    );
  const pieces = testPieces();
  const ground = testGround();
  const terrainAt = (x, z) => {
    const p = pieces.find((p) => p.x === Math.floor(x) && p.z === Math.floor(z) && /road/.test(p.item));
    if (p) return "road";
    const c = ground[Math.floor(z) * 32 + Math.floor(x)];
    return c === "w" ? "river" : c === "." || c === undefined ? "void" : "ground";
  };
  const track = new Map();
  const said = new Set();
  const problems = [];
  for (let t = 0; t < 80; t++) {
    const state = await page.evaluate(() => window.__hub.creatures.debugState());
    state.forEach((m, i) => {
      const k = `${i}:${m.id}`;
      const tr = track.get(k) ?? {
        id: m.id,
        movement: m.movement,
        dist: 0,
        last: m,
        maxY: m.y,
        goals: new Set(),
        clips: new Set(),
        // Vehicles: samples stopped, and moving in the right or left lane.
        stopped: 0,
        right: 0,
        left: 0,
        samples: 0,
        why: new Set(),
      };
      if (m.clip) tr.clips.add(m.clip);
      if (m.say) said.add(`${m.id}: ${m.say}`);
      const step = Math.hypot(m.x - tr.last.x, m.z - tr.last.z);
      if (m.movement === "drive" && t > 0) {
        tr.samples++;
        if (step < 0.05) {
          tr.stopped++;
          tr.why.add(m.talk > 0 ? "talk" : m.idle > 0 ? "idle" : "blocked");
        } else {
          const hx = (m.x - tr.last.x) / step,
            hz = (m.z - tr.last.z) / step;
          // Right of the heading (seen from above: north -z, then east).
          const off = (m.x - Math.floor(m.x) - 0.5) * -hz + (m.z - Math.floor(m.z) - 0.5) * hx;
          if (Math.max(Math.abs(hx), Math.abs(hz)) > 0.95) {
            if (off > 0.08) tr.right++;
            else if (off < -0.08) tr.left++;
          }
        }
      }
      tr.dist += step;
      // TRACE=tech.sedan npm run shots -- --only movement: one mover, sample by sample.
      if (process.env.TRACE && m.id === process.env.TRACE)
        console.log(
          `TRACE t=${t} p=${m.x.toFixed(2)},${m.z.toFixed(2)} v=${m.v.toFixed(2)} yaw=${m.yaw.toFixed(2)} next=${m.next ? `${m.next.x.toFixed(2)},${m.next.z.toFixed(2)}` : "-"} n=${m.goals} idle=${m.idle.toFixed(1)} stuck=${m.stuck.toFixed(2)} talk=${m.talk.toFixed(1)}`,
        );
      tr.maxY = Math.max(tr.maxY, m.y);
      if (m.goal) tr.goals.add(`${m.goal.x.toFixed(1)},${m.goal.z.toFixed(1)}`);
      tr.last = m;
      track.set(k, tr);
      const ter = terrainAt(m.x, m.z);
      if (m.movement === "drive" && ter !== "road")
        problems.push(`${m.id} off road at ${m.x.toFixed(2)},${m.z.toFixed(2)}`);
      if (m.movement === "sail" || m.movement === "swim")
        if (ter !== "river") problems.push(`${m.id} out of water at ${m.x.toFixed(2)},${m.z.toFixed(2)}`);
      if ((m.movement === "walk" || m.movement === "hop") && ter === "river")
        problems.push(`${m.id} in water at ${m.x.toFixed(2)},${m.z.toFixed(2)}`);
      if (ter === "void") problems.push(`${m.id} off the ground at ${m.x.toFixed(2)},${m.z.toFixed(2)}`);
    });
    if (t === 20) {
      await look(7, 7, 9);
      await shot("move-roads");
    }
    if (t === 40) {
      await look(19, 5, 7);
      await shot("move-river");
    }
    if (t === 60) {
      await look(12, 20, 8);
      await shot("move-meadow");
      await look(5, 23, 6);
      await shot("move-wood");
      // The rock block with a rock slope up to it (rounded stone, §10.1).
      await look(17, 16.5, 5);
      await shot("move-rocks");
      await look(17.8, 14.5, 2.6);
      await shot("move-arch");
    }
    if (t === 70) {
      // Close-up of an animated pet and a figure (clips, rigified pets).
      for (const id of ["creatures.cat", "characters.knight", "space.astronaut"]) {
        const m = state.find((m) => m.id === id);
        if (!m) continue;
        await look(m.x, m.z, 2.6);
        await shot(`move-${id.split(".")[1]}`);
      }
    }
    await page.waitForTimeout(250);
  }
  console.log("\nmover              moved   goals  maxY  clips");
  for (const tr of track.values())
    console.log(
      `${tr.id.padEnd(20)} ${tr.dist.toFixed(1).padStart(5)} ${String(tr.goals.size).padStart(6)} ${tr.maxY.toFixed(2).padStart(5)}  ${[...tr.clips].join(",") || "-"}`,
    );
  console.log("\nvehicle            stopped  right lane  left lane  (why stopped)");
  for (const tr of track.values())
    if (tr.movement === "drive" && tr.samples)
      console.log(
        `${tr.id.padEnd(20)} ${pct(tr.stopped, tr.samples)}  ${pct(tr.right, tr.samples)}  ${pct(tr.left, tr.samples)}  ${[...tr.why].join(",")}`,
      );
  console.log(`\nchats seen: ${said.size ? [...said].join(" · ") : "none"}`);
  // Push the knight into the villager: both stop, face each other and talk.
  const pair = await page.evaluate(() => {
    const c = window.__hub.creatures;
    const ms = [...c.movers.values()];
    const k = ms.find((m) => m.item.id === "characters.knight");
    const v = ms.find((m) => m.item.id === "characters.villager_a");
    if (!k || !v) return null;
    for (const m of ms) m.cooldown = Math.max(m.cooldown, 30); // nobody else chats now
    k.cooldown = v.cooldown = 0;
    v.body.x = k.body.x + 0.3;
    v.body.z = k.body.z;
    v.body.y = k.body.y;
    return { x: k.body.x, z: k.body.z };
  });
  if (pair) {
    await page.waitForTimeout(1400);
    await look(pair.x, pair.z, 3.2);
    const now = await page.evaluate(() => window.__hub.creatures.debugState().filter((m) => m.say));
    console.log(`bump chat: ${now.map((m) => `${m.id} "${m.say}" (${m.clip})`).join(" / ") || "NONE"}`);
    await shot("move-chat");
  }
  // Building shows every mover's home cell and a line to where it is now.
  await page.keyboard.press("1");
  await page.waitForTimeout(1500);
  await look(13, 12, 14);
  await page.waitForTimeout(300);
  await shot("move-homes");
  await page.keyboard.press("Escape");
  if (problems.length)
    console.log(
      `\n${problems.length} terrain problem(s):\n` + [...new Set(problems)].slice(0, 20).join("\n"),
    );
  else console.log("\nno terrain problems");
}

/**
 * Lays out the items waiting for review (data/review.json), 64 per page on an
 * 8×8 grid four cells apart, and shoots each quarter close up. Prints which
 * item stands where (row by row, from the back left).
 */
async function gallery(page, shot, baseSave) {
  const ids = JSON.parse(fs.readFileSync(path.join(ROOT, "data/review.json"), "utf8")).items;
  for (let p = 0; p * 64 < ids.length; p++) {
    const chunk = ids.slice(p * 64, p * 64 + 64);
    const pieces = chunk.map((item, i) => ({
      item,
      x: 2 + (i % 8) * 4,
      y: 0,
      z: 2 + Math.floor(i / 8) * 4,
      rot: 0,
    }));
    const s = JSON.parse(baseSave);
    const world = s.worlds.find((w) => w.id === s.activeWorldId);
    world.pieces = pieces;
    world.ground = "g".repeat(32 * 32);
    await page.addInitScript(
      (text) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", text),
      JSON.stringify(s),
    );
    await page.goto("about:blank");
    await page.goto(BASE + "?dev#/");
    await page.waitForTimeout(6000);
    for (const [q, [cx, cz]] of [
      [0, [7, 7]],
      [1, [23, 7]],
      [2, [7, 23]],
      [3, [23, 23]],
    ]) {
      await page.evaluate(
        ([x, z]) => {
          const { scene } = window.__hub;
          scene.controls.target.set(x, 0, z);
          scene.camera.position.set(x, 13, z + 11);
          scene.controls.update();
          scene.render();
        },
        [cx, cz],
      );
      await page.waitForTimeout(500);
      await shot(`gallery-${p + 1}-${q + 1}`);
      const inQ = chunk.filter((_, i) => i % 8 >= 4 === (q % 2 === 1) && Math.floor(i / 8) >= 4 === q >= 2);
      for (let r = 0; r < 4; r++) console.log(`  row ${r + 1}: ${inQ.slice(r * 4, r * 4 + 4).join(", ")}`);
    }
  }
}

async function waitForServer(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("dev server did not start");
}

const server = spawn(
  process.execPath,
  [path.join(ROOT, "node_modules/vite/bin/vite.js"), "--port", String(PORT), "--strictPort", "--bypass-lock"],
  {
    cwd: ROOT,
    stdio: "ignore",
  },
);
let failed = false;
try {
  await waitForServer(BASE);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));

  // Fresh save, then the test world and dev items.
  await page.goto(BASE + "?dev");
  await page.waitForTimeout(800);
  const saveText = await page.evaluate(
    ([pieces, ground]) => {
      const s = JSON.parse(localStorage.getItem("lg.save"));
      const w = s.worlds.find((x) => x.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [testPieces(), testGround()],
  );
  // The app writes its in-memory save when a page unloads, so seed it before each page starts.
  await page.addInitScript(
    (text) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", text),
    saveText,
  );

  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`shots/${name}.png`);
  };
  if (want("hub")) {
    await page.goto("about:blank");
    await page.goto(BASE + "?dev#/");
    await page.waitForTimeout(3000);
    await shot("hub-1");
    await page.waitForTimeout(3000);
    await shot("hub-2");
  }
  if (want("movement")) await movement(page, shot);
  if (want("ground")) await hotbarSwap(page, shot);
  if (want("ground")) await soundToggle(page, shot);
  if (want("ground")) await groundShots(page, shot);
  if (want("time")) await timeShots(page, shot);
  if (want("daily-play")) await dailyPlay(page, shot);
  if (only?.includes("games")) {
    await playGames(page, shot);
    await boxPile(page, shot);
  }
  if (only?.includes("games") || only?.includes("typing")) await typingMeter(page, shot);
  if (only?.includes("perf")) await perf(page, shot, saveText);
  if (only?.includes("gallery")) await gallery(page, shot, saveText);
  for (const [name, hash] of SCREENS) {
    if (!want(name)) continue;
    await page.goto("about:blank");
    await page.goto(BASE + "?dev" + hash);
    await page.waitForTimeout(1200);
    await shot(name);
  }
  await browser.close();
  if (errors.length) {
    failed = true;
    console.error(`\n${errors.length} console error(s):\n` + [...new Set(errors)].join("\n"));
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
