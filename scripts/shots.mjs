/* global window, localStorage, location, requestAnimationFrame, getComputedStyle, btoa, OfflineAudioContext, MutationObserver, performance, navigator, caches, PerformanceObserver, AudioScheduledSourceNode, AudioBufferSourceNode */
// Screenshot + smoke harness: `npm run shots [-- --only hub,menu] [-- --keep]`
//
// Starts the Vite dev server, opens every screen in headless Chrome, saves
// screenshots to shots/ and fails if a page logs a console error. The hub is
// shot in a test world (roads with cars, a river with a boat and a fish,
// blocks, slopes and fences with walkers) a few seconds apart, so movement
// can be compared. Uses the installed Chrome (channel "chrome").

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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
  // Deep into the text, but leaving room for the typos below: a round ends when its text is typed.
  const head = Math.min(260, answer.length - 60);
  await page.keyboard.type(answer.slice(0, head), { delay: 8 });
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
    `typing scroll: ${view.inside && view.whole && view.scrolled > 0 ? "OK" : "FAILED"} (${head} of ${answer.length} characters, scrolled ${view.scrolled}px, caret in view ${view.inside}, whole lines ${view.whole}) · meter: ${view.meter}`,
  );
  await page.keyboard.type("q".repeat(42), { delay: 5 });
  await page.waitForTimeout(300);
  const locked = await page.evaluate(() => !!document.querySelector(".boxmeter.locked"));
  await shot("typing-meter-locked");
  console.log(`typing meter: ${locked ? "OK" : "FAILED"} (no box shown after many typos)`);
  if (!locked || !(view.inside && view.whole && view.scrolled > 0)) failed = true;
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
  // No picture here: it takes a while with software drawing, and "Next"
  // counts as quick only within 1.5 s of a reveal. One of the last box below.
  const started = Date.now();
  let shook = 0;
  for (let i = 1; i < total; i++) {
    // At once, as a player would: not waiting for the button to settle after its entrance.
    await page.click(".box-stage .btn.good", { force: true });
    await page.waitForTimeout(60);
    if (await page.$(".box-stage .box")) {
      shook++;
      console.log(`  box ${i} of ${total} shook, ${Date.now() - started} ms in`);
    }
    await page.waitForSelector(".reveal", { timeout: 3000 }).catch(async (e) => {
      await shot("boxes-rush-stuck");
      console.log(`box rush: stuck after box ${i} of ${total}`);
      throw e;
    });
  }
  const rushMs = Date.now() - started;
  await page.waitForTimeout(1500); // past the opening burst: the model, drawn by the reused renderer
  await shot("boxes-open");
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
  // PERF_ITEMS=<old items.json>: pick the scene from another catalog, to compare runs fairly.
  const { items } = JSON.parse(
    fs.readFileSync(process.env.PERF_ITEMS ?? path.join(ROOT, "data/items.json"), "utf8"),
  );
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

/**
 * What the app costs on a weak PC (`--only cost`, best with `--prod`): bytes
 * downloaded to open the hub and the collection on an empty cache, and CPU
 * time per second (all of Chrome's processes; the GPU process draws in
 * software here, so it stands for the graphics card) with the hub alone,
 * behind the menu and during a round.
 */
async function cost(browser, mainPage, saveText) {
  await mainPage.goto("about:blank"); // its hub would draw alongside
  const cdp = await browser.newBrowserCDPSession();
  // No service worker: what a first visit downloads (the worker's own fetches aren't the page's).
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  await context.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    saveText,
  );
  const page = await context.newPage();
  const net = await context.newCDPSession(page);
  await net.send("Network.enable");
  await net.send("Performance.enable");
  const main = async () => {
    const { metrics } = await net.send("Performance.getMetrics");
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    return { task: m.TaskDuration, layouts: m.LayoutCount, styles: m.RecalcStyleCount };
  };
  await net.send("Network.setCacheDisabled", { cacheDisabled: false });
  let bytes = 0,
    files = 0;
  net.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
    files++;
  });
  const download = () => {
    const out = `${(bytes / 1048576).toFixed(1)} MB in ${files} files`;
    bytes = files = 0;
    return out;
  };
  const cpu = async () => {
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    const by = {};
    for (const p of processInfo) by[p.type] = (by[p.type] ?? 0) + p.cpuTime;
    return by;
  };
  const busy = async (label, ms = 6000) => {
    await page.waitForTimeout(1500); // let it settle
    const a = await cpu(),
      ma = await main();
    const t = Date.now();
    await page.waitForTimeout(ms);
    const b = await cpu(),
      mb = await main();
    const s = (Date.now() - t) / 1000;
    const thread = Math.round((100 * (mb.task - ma.task)) / s);
    const layouts = Math.round((mb.layouts - ma.layouts) / s);
    const pct = (k) => Math.round((100 * ((b[k] ?? 0) - (a[k] ?? 0))) / s);
    const total = Object.keys(b).reduce((n, k) => n + pct(k), 0);
    const other = Object.keys(b)
      .filter((k) => !["renderer", "GPU", "browser"].includes(k) && pct(k) > 0)
      .map((k) => `${k} ${pct(k)}%`);
    const [fps, quality] = await page.evaluate(() => [
      (window.__hub?.scene.stats.frames ?? []).filter((t) => t > performance.now() - 1000).length,
      window.__hub?.scene.quality ?? 0,
    ]);
    console.log(
      `cost ${label}: main thread busy ${thread}%, ${layouts} layouts/s; ${total}% of a core (page ${pct("renderer")}%, graphics ${pct("GPU")}%, browser ${pct("browser")}%${other.map((o) => ", " + o).join("")}), hub ${fps} fps, resolution step ${quality}`,
    );
    return total;
  };

  const t0 = Date.now();
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForLoadState("networkidle");
  console.log(`cost load: world ready in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${download()}`);
  await busy("hub");
  await page.evaluate(() => (location.hash = "#/menu"));
  await busy("menu open");
  await page.evaluate(() => (location.hash = "#/play/maths/run?d=1"));
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__answer !== undefined && !document.querySelector(".countdown"));
  await busy("maths round");
  await page.keyboard.press("Escape");
  await page.evaluate(() => (location.hash = "#/"));
  await page.waitForTimeout(1500);
  download();
  // The collection: every card on screen, then scrolled to the end.
  const t1 = Date.now();
  await page.evaluate(() => (location.hash = "#/collection"));
  await page.waitForSelector(".win");
  const pictures = () => page.evaluate(() => document.querySelectorAll(".win img").length);
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll(".win, .win *")].find(
        (e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      );
      b?.scrollBy(0, 600);
    });
    await page.waitForTimeout(250);
  }
  await page.waitForLoadState("networkidle");
  let n = await pictures();
  const cards = await page.evaluate(() => document.querySelectorAll(".win .grid-cards > button").length);
  for (let i = 0; i < 120 && n < cards; i++) {
    await page.waitForTimeout(500);
    n = await pictures();
  }
  console.log(
    `cost collection: ${n} of ${cards} pictures in ${((Date.now() - t1) / 1000).toFixed(1)} s; ${download()}`,
  );
  await context.close();
}

/**
 * What to practise (`--only practice`, DESIGN.md §8.7): plays each game badly
 * on purpose, in Norwegian (PRACTICE_LOCALE=en for English), and takes
 * pictures of the ready-screen tip, the in-round hint, the origin tip, the
 * "practise these" list and the maths weak spots. Each check prints OK or FAILED.
 */
async function practice(browser, saveText) {
  const save = JSON.parse(saveText);
  save.settings.locale = process.env.PRACTICE_LOCALE ?? "nb";
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript((t) => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("lg.save", t);
    localStorage.setItem("lg.fullres", "1");
  }, JSON.stringify(save));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`shots/${name}.png`);
  };
  const check = (name, ok, detail = "") => {
    console.log(`practice ${name}: ${ok ? "OK" : "FAILED"}${detail ? ` (${detail})` : ""}`);
    if (!ok) failed = true;
  };
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
  const start = async (game, d) => {
    await page.goto("about:blank");
    await page.goto(BASE + `?dev#/play/${game}/run?d=${d}`);
    await page.waitForTimeout(1000);
    const tip = await text(".ready-tip");
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => window.__answer !== undefined && !document.querySelector(".countdown"),
      null,
      { timeout: 10000 },
    );
    await page.waitForTimeout(300);
    return tip;
  };
  const results = async (game, timeout) => {
    await page.waitForSelector(".result-big", { timeout });
    await page.waitForTimeout(400);
    await shot(`practice-${game}-results`);
    return page.evaluate(() => ({
      lines: [...document.querySelectorAll(".practice li")].map((l) => l.innerText.replace(/\n/g, " | ")),
      tip: document.querySelector(".practice-tip")?.textContent ?? null,
    }));
  };
  const wrongFor = (answer) => {
    const a = String(answer).replace("-", "");
    const w = a.replace(/\d$/, (c) => String((Number(c) + 1) % 10));
    return String(answer).startsWith("-") ? "-" + w : w;
  };

  // Maths, level 1: two misses on the first task (the hint), one on the third,
  // then five right and wait for the clock: the sixth is the one not reached.
  const mathsTip = await start("maths", 1);
  check("maths ready tip", !!mathsTip, mathsTip ?? "none");
  let answer = await page.evaluate(() => window.__answer);
  await page.keyboard.type(wrongFor(answer), { delay: 15 });
  await page.waitForTimeout(150);
  const noHint = !(await page.$(".round-hint"));
  await page.keyboard.type(wrongFor(answer), { delay: 15 });
  await page.waitForTimeout(400);
  const hint = await text(".round-hint");
  check("maths hint after two misses", noHint && !!hint && !hint.includes(` ${answer}`), hint ?? "none");
  await shot("practice-maths-hint");
  for (let k = 0; k < 5; k++) {
    answer = await page.evaluate(() => window.__answer);
    if (k === 2) {
      await page.keyboard.type(wrongFor(answer), { delay: 15 });
      await page.waitForTimeout(150);
    }
    await page.keyboard.type(String(answer), { delay: 15 });
    await page.waitForTimeout(250);
    if (k === 0) check("maths hint gone on the next task", !(await page.$(".round-hint")));
  }
  const maths = await results("maths", 50000);
  check(
    "maths practise list",
    maths.lines.length === 3 && maths.lines.every((l) => / = /.test(l)),
    maths.lines.join(" / "),
  );
  // The game's page, in the same session: the misses are in the save now.
  await page.evaluate(() => (location.hash = "#/play/maths"));
  await page.waitForTimeout(1200);
  const weak = await page.evaluate(() =>
    [...document.querySelectorAll(".weak-spots li")].map((l) => l.innerText.replace(/\n/g, " | ")),
  );
  check("maths weak spots", weak.length > 0, weak.join(" / "));
  await page.evaluate(() => document.querySelector(".weak-spots")?.scrollIntoView({ block: "center" }));
  await shot("practice-maths-home");

  // Elements, level 1: skip every symbol; the first one with an origin tip gets a picture.
  await start("elements", 1);
  let origin = null;
  for (let k = 0; k < 12 && (await page.$(".answer, .answer-shown")); k++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(350);
    const o = await text(".answer-origin");
    if (o && !origin) {
      origin = o;
      await shot("practice-elements-origin");
    }
    await page.waitForTimeout(900);
  }
  check("elements origin tip", !!origin, origin ?? "no symbol with an origin came up");
  const elements = await results("elements", 10000);
  check("elements practise list", elements.lines.length === 3, elements.lines.join(" / "));

  // Typing, level 1: every "e" typed as "r", then wait for the clock.
  await start("typing", 1);
  answer = await page.evaluate(() => window.__answer);
  await page.keyboard.type(answer.slice(0, 120).replace(/e/g, "r"), { delay: 20 });
  const typing = await results("typing", 40000);
  check(
    "typing missed keys",
    typing.lines.some((l) => /^e\b/.test(l)) && !!typing.tip,
    `${typing.lines.join(" / ")} · ${typing.tip}`,
  );

  // Target, level 1: no answer; the clock runs out.
  await start("target", 1);
  const target = await results("target", 40000);
  check("target one way", target.lines.length === 1 && !!target.tip, `${target.lines[0]} · ${target.tip}`);

  check("practice page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await context.close();
}

/**
 * Offline (`--prod --only offline`): the service worker stores the app on the
 * first visit and the models as they load, so with the network gone the hub,
 * the menu and a round still open.
 */
async function offline(browser, saveText) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript((t) => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("lg.save", t);
    localStorage.setItem("lg.fullres", "1");
  }, saveText);
  const page = await context.newPage();
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`shots/${name}.png`);
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "?dev#/");
  const worker = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++)
      await new Promise((r) => setTimeout(r, 100));
    return !!navigator.serviceWorker.controller;
  });
  // Models that loaded before the worker took over weren't stored: once more, through it.
  await page.reload();
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForLoadState("networkidle");
  const stored = await page.evaluate(async () => {
    const out = {};
    for (const k of await caches.keys())
      out[k.replace(/-[0-9a-f]+$/, "")] = (await (await caches.open(k)).keys()).length;
    return out;
  });
  await context.setOffline(true);
  await page.reload();
  const hub = await page
    .waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(1500);
  await shot("offline-hub");
  await page.evaluate(() => (location.hash = "#/menu"));
  const menu = await page
    .waitForSelector(".win", { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  await page.evaluate(() => (location.hash = "#/play/maths/run?d=1"));
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  const round = await page
    .waitForFunction(() => window.__answer !== undefined && !document.querySelector(".countdown"), null, {
      timeout: 10000,
    })
    .then(() => true)
    .catch(() => false);
  await shot("offline-round");
  const ok = worker && hub && menu && round && !errors.length;
  console.log(
    `offline: ${ok ? "OK" : "FAILED"} (worker ${worker}, stored ${JSON.stringify(stored)}; offline: hub ${hub}, menu ${menu}, round ${round}${errors.length ? `, errors: ${errors.join("; ")}` : ""})`,
  );
  if (!ok) failed = true;
  await context.close();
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

/**
 * Menu and box animations (DESIGN.md §14 "Motion", §7.6): the Play window grows out of its
 * button and shrinks back; a box drops, shakes and bursts open; with
 * animations off nothing moves and windows close at once. Shots of the
 * moments in between: anim-*.png.
 */
async function guiMotion(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  const setMotion = (v) =>
    page.evaluate(async (v) => {
      const { updateSave } = await import("/src/storage/save.ts");
      updateSave((s) => void (s.settings.reducedMotion = v));
    }, v);
  await setMotion("off");
  await page.evaluate(async () => {
    const { updateSave } = await import("/src/storage/save.ts");
    const box = (id, item, rarity, tier) => ({
      id,
      tierId: tier,
      item,
      qty: 1,
      rarity,
      pity: false,
      bonus: false,
      at: new Date().toISOString(),
    });
    updateSave((s) => {
      s.boxes = [
        box("anim-1", "creatures.cat", "legendary", "maths.d5"),
        box("anim-2", "basic.dirt", "common", "maths.d1"),
      ];
    });
  });
  await page.waitForTimeout(300);
  const win = () =>
    page.evaluate(() => {
      const w = document.querySelector(".win");
      return w
        ? {
            anim: getComputedStyle(w).animationName,
            leaving: w.classList.contains("leaving"),
            fromX: w.style.getPropertyValue("--from-x"),
            tile: getComputedStyle(document.querySelector(".game-tile") ?? w).animationName,
          }
        : null;
    });
  // A screenshot takes longer than these animations: stop them all at a moment for the picture.
  const frozen = async (ms, name) => {
    await page.evaluate(
      (ms) =>
        document.getAnimations().forEach((a) => {
          a.pause();
          a.currentTime = ms;
        }),
      ms,
    );
    await shot(name);
    await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
  };
  // Pauses every animation the moment `sel` appears (before any frame of it is drawn).
  const pauseWhen = (sel) =>
    page.evaluate((sel) => {
      window.__paused = false;
      const check = () => {
        if (!document.querySelector(sel)) return false;
        mo.disconnect();
        document.getAnimations().forEach((a) => a.pause());
        window.__paused = true;
        return true;
      };
      const mo = new MutationObserver(check);
      // Already there (a slow page): pause now.
      if (!check()) mo.observe(document.body, { subtree: true, childList: true, attributes: true });
    }, sel);
  const paused = () => page.waitForFunction(() => window.__paused, null, { timeout: 5000 });
  const problems = [];
  // Play: grows out of the button, tiles pop in, then shrinks back on Esc.
  await pauseWhen(".win");
  await page.click(".hud-play", { force: true });
  await paused();
  const opening = await win();
  await frozen(90, "anim-play-opening");
  await frozen(330, "anim-play-tiles");
  if (opening?.anim !== "win-in" || !opening.fromX) problems.push(`opening ${JSON.stringify(opening)}`);
  if (opening?.tile !== "tile-in") problems.push(`tiles ${opening?.tile}`);
  await page.waitForTimeout(600);
  await shot("anim-play-open");
  await page.keyboard.press("Escape");
  const closing = await page
    .waitForSelector(".win.leaving", { timeout: 3000 })
    .then(win)
    .catch(() => null);
  if (closing?.anim !== "win-out") problems.push(`closing ${JSON.stringify(closing)}`);
  const gone = await page
    .waitForSelector(".win", { state: "detached", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!gone) problems.push("still open after closing");
  // Boxes: drop, shake, burst (a legendary find: confetti).
  await pauseWhen(".box.shake");
  await page.click(".hud-boxes", { force: true });
  await paused();
  // Watch for the reveal before the drop's picture: the box opens 1.3 s in, picture or not.
  await pauseWhen(".reveal");
  await frozen(140, "anim-box-drop");
  await paused();
  await frozen(260, "anim-box-burst");
  const confetti = await page.$$eval(".burst i", (b) => b.length);
  if (confetti !== 28) problems.push(`confetti ${confetti} (28 for a legendary)`);
  await page.waitForTimeout(1000);
  await shot("anim-box-reveal");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  // Animations off: nothing animates, and a window closes at once.
  await setMotion("on");
  await page.waitForTimeout(100);
  await page.click(".hud-play", { force: true });
  await page.waitForSelector(".win");
  const still = await win();
  if (still?.anim !== "none" || still?.tile !== "none") problems.push(`reduced ${JSON.stringify(still)}`);
  // It mustn't linger to animate out: watch for a "leaving" window.
  await page.evaluate(() => {
    window.__sawLeaving = false;
    new MutationObserver(
      () => document.querySelector(".win.leaving") && (window.__sawLeaving = true),
    ).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".win", { state: "detached", timeout: 3000 }).catch(() => undefined);
  if (await page.evaluate(() => window.__sawLeaving)) problems.push("reduced: the window animated out");
  if (await win()) problems.push("reduced: still open after Esc");
  await setMotion("system");
  console.log(`gui motion: ${problems.length ? "FAILED " + problems.join("; ") : "OK"}`);
}

/**
 * Sound (DESIGN.md §10.10). Every recipe is rendered offline to
 * shots/sounds/*.wav (listen to them), with its peak and loudness; then, in
 * the test world, the live mix: what plays, and that a car is louder with the
 * camera close than far.
 */
async function sounds(page) {
  const dir = path.join(OUT, "sounds");
  fs.mkdirSync(dir, { recursive: true });
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/menu");
  await page.waitForTimeout(800);
  const rendered = await page.evaluate(async () => {
    const R = await import("/src/audio/recipes.ts");
    const S = await import("/src/audio/synth.ts");
    const SR = 22050;
    // Mono 16-bit WAV, base64.
    const wav = (d) => {
      const b = new DataView(new ArrayBuffer(44 + d.length * 2));
      const str = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
      str(0, "RIFF");
      b.setUint32(4, 36 + d.length * 2, true);
      str(8, "WAVEfmt ");
      b.setUint32(16, 16, true);
      b.setUint16(20, 1, true);
      b.setUint16(22, 1, true);
      b.setUint32(24, SR, true);
      b.setUint32(28, SR * 2, true);
      b.setUint16(32, 2, true);
      b.setUint16(34, 16, true);
      str(36, "data");
      b.setUint32(40, d.length * 2, true);
      d.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
      let s = "";
      const u = new Uint8Array(b.buffer);
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    // Heard up close (loudness 1), through the master volume.
    const render = async (len, build) => {
      const ctx = new OfflineAudioContext(1, Math.ceil(SR * len), SR);
      const master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
      build(ctx, master);
      const d = (await ctx.startRendering()).getChannelData(0);
      let peak = 0,
        sum = 0;
      for (const v of d) {
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      return { peak, rms: Math.sqrt(sum / d.length), wav: wav(d) };
    };
    const one = {
      ...Object.fromEntries(Object.entries(R.CALLS).map(([k, r]) => [`call-${k}`, r])),
      ...Object.fromEntries(Object.entries(R.STEPS).map(([k, r]) => [`step-${k}`, r])),
      ...Object.fromEntries(Object.entries(R.TALK).map(([k, r]) => [`talk-${k}`, r])),
      "talk-babble": R.babble("Well met, friend! How are you?", 1, Math.random),
      "talk-babble-high": R.babble("Oobi oobi doo?", 1.7, Math.random),
      "talk-radio": R.radio(R.babble("Ground control, all good", 1, Math.random)),
    };
    const out = [];
    for (const [name, r] of Object.entries(one))
      out.push({ name, ...(await render(R.duration(r) + 0.2, (ctx, m) => S.play(ctx, m, r))) });
    // Loops: 1.5 s standing still, then 1.5 s at full speed.
    for (const [name, spec] of Object.entries(R.LOOPS))
      out.push({
        name: `loop-${name}`,
        ...(await render(3, (ctx, m) => {
          const v = S.startLoop(ctx, m, spec);
          v.set(0, 1, 0);
          void ctx.suspend(1.5).then(() => (v.set(1, 1, 0), ctx.resume()));
        })),
      });
    return out;
  });
  const db = (v) => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(0).padStart(4);
  const bad = [];
  for (const r of rendered) {
    fs.writeFileSync(path.join(dir, `${r.name}.wav`), Buffer.from(r.wav, "base64"));
    if (r.peak > 0.99 || r.rms < 0.003) bad.push(r.name);
  }
  console.log(
    `sound recipes: ${bad.length ? "FAILED " + bad.join(", ") : "OK"} (${rendered.length} rendered to shots/sounds/; peak/rms dBFS)\n` +
      rendered.map((r) => `  ${r.name.padEnd(18)} ${db(r.peak)} ${db(r.rms)}`).join("\n"),
  );

  // Live, in the test world.
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.debugState().length > 0, null, { timeout: 20000 });
  // Sound starts with the first click or key (browsers' rule): click the sky.
  await page.mouse.click(640, 120);
  await page.waitForTimeout(8000);
  const live = await page.evaluate(async () => {
    const { audio } = await import("/src/audio/context.ts");
    const a = audio();
    const s = window.__hub.creatures.sound;
    return { state: a?.ctx.state, loops: s.debug().loops, recent: s.recent.map((r) => r.what) };
  });
  console.log(
    `sound live: ${live.state === "running" && live.loops.length ? "OK" : "FAILED"} (context ${live.state}; ` +
      `loops ${live.loops.map((l) => `${l.kind} ${l.level.toFixed(3)}`).join(", ")}; ` +
      `played ${[...new Set(live.recent)].join(", ") || "nothing yet"})`,
  );

  // Behind a menu window the world is muffled; during a round it is silent.
  const mixNow = () =>
    page.evaluate(async () => {
      const a = (await import("/src/audio/context.ts")).audio();
      return { gain: +a.world.gain.value.toFixed(2), hz: Math.round(a.muffle.frequency.value) };
    });
  const open = await mixNow();
  await page.evaluate(() => (location.hash = "#/play"));
  await page.waitForTimeout(800);
  const menu = await mixNow();
  await page.evaluate(() => (location.hash = "#/play/maths/run?d=1"));
  await page.waitForTimeout(800);
  const round = await mixNow();
  await page.evaluate(() => (location.hash = "#/"));
  await page.waitForTimeout(800);
  const back = await mixNow();
  const mixOk = menu.gain < open.gain && menu.hz < 2000 && round.gain < 0.01 && back.gain === open.gain;
  console.log(
    `sound behind windows: ${mixOk ? "OK" : "FAILED"} (world ${open.gain}, menu ${menu.gain} under ${menu.hz} Hz, ` +
      `round ${round.gain}, back ${back.gain})`,
  );

  // A car, the camera close and then far: the same engine, louder up close.
  const levelAt = (d) =>
    page.evaluate(async (d) => {
      const { scene, creatures } = window.__hub;
      const car = [...creatures.movers.values()].find((m) => m.item.movement === "drive");
      const at = () => {
        scene.controls.target.set(car.body.x, 0, car.body.z);
        scene.camera.position.set(car.body.x + d * 0.6, d * 0.8, car.body.z + d);
        scene.controls.update();
        scene.render();
      };
      // Follow it for a moment so the level settles.
      for (let i = 0; i < 12; i++) {
        at();
        await new Promise((r) => setTimeout(r, 50));
      }
      const { audio } = await import("/src/audio/context.ts");
      const a = audio();
      const an = a.ctx.createAnalyser();
      a.world.connect(an);
      const buf = new Float32Array(an.fftSize);
      let sum = 0;
      for (let i = 0; i < 8; i++) {
        at();
        await new Promise((r) => setTimeout(r, 50));
        an.getFloatTimeDomainData(buf);
        sum += buf.reduce((s, v) => s + v * v, 0) / buf.length;
      }
      a.world.disconnect(an);
      const loop = creatures.sound.debug().loops.find((l) => l.id === car.pieceKey);
      const heard = creatures.sound.hear(car.body.x, car.body.y + 0.3, car.body.z).gain;
      return { level: loop?.level ?? 0, heard, rms: Math.sqrt(sum / 8), id: car.item.id };
    }, d);
  // Animals call now and then (each every 10–28 s, one call in the world at a time).
  const kinds = await page.evaluate(async () => Object.keys((await import("/src/audio/recipes.ts")).CALLS));
  let calls = null;
  for (let t = 0; t < 120 && !calls; t++) {
    const heard = await page.evaluate(
      (kinds) =>
        window.__hub.creatures.sound.recent
          .filter((r) => kinds.includes(r.what))
          .map((r) => `${r.what} ${r.gain.toFixed(2)}`),
      kinds,
    );
    if (heard.length >= 2) calls = heard;
    else await page.waitForTimeout(500);
  }
  console.log(`sound calls: ${calls ? "OK" : "FAILED"} (${calls?.join(", ") ?? "no animal called in 60 s"})`);

  const near = await levelAt(4);
  const far = await levelAt(40);
  // Its engine also follows its speed, so compare how loud it is heard, and that the mix is louder.
  const ok = near.heard > far.heard * 3 && near.level > far.level && near.rms > far.rms;
  console.log(
    `sound distance: ${ok ? "OK" : "FAILED"} (${near.id}: heard ${near.heard.toFixed(2)} close vs ${far.heard.toFixed(2)} far, engine ${near.level.toFixed(3)} vs ${far.level.toFixed(3)}; ` +
      `world mix rms ${db(near.rms)} vs ${db(far.rms)} dBFS)`,
  );
}

/**
 * Clicks in the world (`--only clicks`): left click on empty ground and on a
 * piece, right click, right drag, placing. The world must go on drawing after
 * each, with no page errors: frames in the last second, main-thread busy %,
 * the longest task and the world's sound loops are printed per step.
 *
 * Sound starts at the first click, as in a normal browser, and start/stop
 * times are checked as strictly as Firefox does (a far-off stop time like
 * 1e9 throws there). Last, the sounds are broken on purpose: the world must
 * go quiet and keep drawing.
 */
async function clicks(browser, saveText) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript((t) => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("lg.save", t);
    localStorage.setItem("lg.fullres", "1");
    // As strict as Firefox about when a sound starts or stops.
    for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype])
      for (const name of ["start", "stop"]) {
        if (!Object.prototype.hasOwnProperty.call(proto, name)) continue;
        const real = proto[name];
        proto[name] = function (when = 0, ...rest) {
          if (window.__breakAudio) throw new Error("sound broken on purpose (harness)");
          if (!(when >= 0 && when <= 1e6)) throw new RangeError(`${name}(${when}): outside the valid range`);
          return real.call(this, when, ...rest);
        };
      }
  }, saveText);
  const page = await context.newPage();
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log(`shots/${name}.png`);
  };
  const errors = [];
  let soundOff = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (m.text().startsWith("World sounds failed")) soundOff++;
    else errors.push(m.text());
  });
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const cdp = await context.newCDPSession(page).catch(() => null);
  await cdp?.send("Performance.enable");
  await page.evaluate(() => {
    window.__long = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__long = Math.max(window.__long, e.duration);
    }).observe({ type: "longtask", buffered: false });
  });
  const task = async () =>
    cdp ? (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value : 0;
  const measure = async (label) => {
    const a = await task();
    await page.evaluate(() => (window.__long = 0));
    await page.waitForTimeout(2000);
    const busy = Math.round((((await task()) - a) / 2) * 100);
    const r = await page.evaluate(() => {
      const f = window.__hub.scene.stats.frames;
      const now = performance.now();
      const sound = window.__hub.creatures?.sound;
      return {
        fps: f.filter((t) => t > now - 1000).length,
        long: Math.round(window.__long),
        loops: sound?.debug().loops.length ?? 0,
        broken: !!sound?.broken,
      };
    });
    console.log(
      `clicks ${label}: ${r.fps} frames last s, main thread ${busy}%, longest task ${r.long} ms, ${r.loops} sound loops${r.broken ? ", sounds off" : ""}`,
    );
    return r;
  };
  const box = await page.locator(".hub-canvas").boundingBox();
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const base = await measure("before (no sound yet)");
  await page.mouse.click(cx + 200, cy + 150);
  const left = await measure("after a left click (nothing in hand)");
  await page.mouse.click(cx, cy);
  const centre = await measure("after a left click in the middle");
  await page.mouse.click(cx + 120, cy - 80, { button: "right" });
  const right = await measure("after a right click");
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: "right" });
  for (let k = 1; k <= 10; k++) await page.mouse.move(cx + k * 20, cy, { steps: 2 });
  await page.mouse.up({ button: "right" });
  const drag = await measure("after a right drag");
  await page.keyboard.press("1");
  await page.mouse.click(cx - 150, cy + 60);
  const placed = await measure("after placing from slot 1");
  await shot("clicks");
  const low = Math.max(1, Math.floor(base.fps / 2));
  const steps = [left, centre, right, drag, placed];
  const ok =
    steps.every((r) => r.fps >= low && !r.broken) &&
    steps.some((r) => r.loops > 0) &&
    !errors.length &&
    !soundOff;
  console.log(
    `clicks: ${ok ? "OK" : "FAILED"} (sound loops ${steps.some((r) => r.loops > 0) ? "playing" : "NONE"}${errors.length ? `; errors: ${errors.slice(0, 3).join(" | ")}` : ""}${soundOff ? "; the sounds failed" : ""})`,
  );
  if (!ok) failed = true;

  // Sounds broken on purpose: every loop is dropped, and starting them again fails.
  await page.evaluate(() => {
    window.__hub.creatures.sound.silence();
    window.__breakAudio = true;
  });
  const broken = await measure("with the sounds broken on purpose");
  const goesOn = broken.fps >= low && broken.broken && soundOff === 1 && !errors.length;
  console.log(
    `clicks, sounds broken: ${goesOn ? "OK" : "FAILED"} (world drawing ${broken.fps >= low}, sounds off ${broken.broken}, told ${soundOff} time(s)${errors.length ? `; errors: ${errors.slice(0, 3).join(" | ")}` : ""})`,
  );
  if (!goesOn) failed = true;
  await context.close();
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
  // Bag search: "/" opens the bag in the search field; only matching cards
  // show; Enter takes the first one into your hand.
  await page.waitForTimeout(300);
  await page.keyboard.press("/");
  await page.waitForTimeout(300);
  await page.keyboard.type("boat");
  await page.waitForTimeout(300);
  const found = await page.$$eval(".hud-bag .hub-card", (b) => b.map((x) => x.title));
  await shot("bag-search");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  const hand = await page.$$eval(".hud-slot.on", (b) => b.map((x) => x.title));
  const good = found.length > 0 && found.every((n) => /boat/i.test(n)) && hand[0] === found[0];
  console.log(
    `bag search: ${good ? "OK" : "FAILED"} ("boat": ${found.length} cards, ${found.slice(0, 3).join(", ")}…; in hand: ${hand[0] ?? "nothing"})`,
  );
  await page.keyboard.press("Escape"); // closes the bag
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
    ["ground-room", 14.5, 10.5, 5, -1],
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
    ["ground-belt-marks", 10.5, 26.5, 4],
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
  // The save in memory (localStorage is written 300 ms later).
  const ground = () =>
    page.evaluate(async () => {
      const s = (await import("/src/storage/save.ts")).getSave();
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
  const undone = (await ground()) === before;
  if (!undone) await shot("ground-paint-undo");
  console.log(`paint undo: ${undone ? "restored" : "NOT restored"}`);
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
    // Round 2: a little room (furniture walls stretched to one level, a wooden
    // floor, a rug and furniture) and factory pieces (DECISIONS.md 66).
    P("home.wall", 13, 0, 9, 0, "n"),
    P("home.wall_window", 14, 0, 9, 0, "n"),
    P("home.wall", 15, 0, 9, 0, "n"),
    P("home.wall", 13, 0, 9, 0, "w"),
    P("home.wall_door", 13, 0, 10, 0, "w"),
    P("home.wood_floor", 13, 0, 9),
    P("home.wood_floor", 14, 0, 9),
    P("home.wood_floor", 15, 0, 9),
    P("home.wood_floor", 13, 0, 10),
    P("home.wood_floor", 15, 0, 10),
    P("home.sofa", 14, 0, 9),
    P("home.rug_round", 14, 0, 10),
    P("home.floor_lamp", 15, 0, 9),
    P("home.giant_cake", 15, 0, 11),
    P("tech.robot_arm", 17, 0, 9),
    P("fantasy.statue", 17, 0, 12),
    P("city.grandstand", 13, 0, 12),
    P("space.planet_table", 15, 0, 13), // 2×2 (catalog scale 3)
    // A conveyor running east (its belt runs "e" at rot 0), the gamer on it.
    ...[8, 9, 10, 11, 12].map((x) => P("tech.conveyor", x, 0, 26)),
    P("characters.gamer", 8, 0, 26),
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
    // Round 2 movers: mini-kit figures (the mini-characters rig) and a UFO.
    P("characters.orc", 13, 0, 22),
    P("characters.shopkeeper", 9, 0, 21),
    P("space.ufo", 18, 0, 10),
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
  // The conveyor: the gamer, made to stand still at the start of the belt,
  // is carried east at the belt's speed (0.6 cells/s).
  const ride = async () =>
    page.evaluate(() => {
      const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "characters.gamer");
      return m && { x: m.body.x, y: m.body.y, z: m.body.z };
    });
  const placed = await page.evaluate(() => {
    const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "characters.gamer");
    if (!m) return false;
    Object.assign(m.body, { x: 8.5, y: 0.4, z: 26.5 });
    Object.assign(m, { goal: [], idle: 100, v: 0, vy: 0, onGround: true, talk: 0, cooldown: 100 });
    return true;
  });
  if (!placed) console.log("conveyor: FAILED (no gamer in the test world)");
  else {
    const a = await ride();
    // 3 s of game time in 1/60 s steps, in one go (the headless browser's frame rate varies).
    await page.evaluate(() => {
      const c = window.__hub.creatures;
      const m = [...c.movers.values()].find((m) => m.item.id === "characters.gamer");
      for (let i = 0; i < 180; i++) c.step(m, 1 / 60);
    });
    const b = await ride();
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const ok = dx > 1.6 && dx < 2.0 && Math.abs(dz) < 0.1 && Math.abs(b.y - 0.4) < 0.02;
    console.log(
      `conveyor: ${ok ? "OK" : "FAILED"} (carried ${dx.toFixed(2)} east, ${dz.toFixed(2)} south in 3 s of game time, at y ${b.y.toFixed(2)}; 1.8 expected)`,
    );
    await look(10.5, 26.5, 3.5);
    await shot("move-conveyor");
    // Stepping onto it: a long animal and a figure walk across the belt (north
    // to south). Neither may be drawn down inside the belt with its nose well in.
    const inside = await page.evaluate(async () => {
      const ms = [...window.__hub.creatures.movers.values()];
      const out = [];
      for (const id of ["creatures.cat", "characters.orc"]) {
        const m = ms.find((m) => m.item.id === id);
        if (!m) {
          out.push(`${id} missing`);
          continue;
        }
        Object.assign(m.body, { x: 11.5, y: 0, z: 24.4 });
        Object.assign(m, {
          goal: [{ x: 11.5, y: 0, z: 27.7 }],
          ...{
            idle: 0,
            v: 0,
            vy: 0,
            onGround: true,
            talk: 0,
            cooldown: 100,
            yaw: 0,
            best: Infinity,
            stuck: 0,
          },
        });
        let bad = 0;
        for (let i = 0; i < 90; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const nose = m.body.z + m.front;
          if (nose > 26.1 && m.body.z < 26.5 && m.shownY < 0.2) bad++;
        }
        m.idle = 0;
        if (bad) out.push(`${id} ${bad} frames inside`);
      }
      return out;
    });
    console.log(
      `conveyor step-up: ${inside.length ? "FAILED (" + inside.join(", ") + ")" : "OK (cat and orc step up as their nose gets there)"}`,
    );
    await page.evaluate(() => {
      const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "characters.gamer");
      if (m) m.idle = 0;
    });
  }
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
  // GALLERY_PICKS=scripts/picker/picks/<file>.mjs: only that round's items.
  const picks = process.env.GALLERY_PICKS;
  const ids = picks
    ? (await import(pathToFileURL(path.resolve(ROOT, picks)).href)).PICKS.map((p) => p[1])
    : JSON.parse(fs.readFileSync(path.join(ROOT, "data/review.json"), "utf8")).items;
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
    await page.waitForTimeout(10000); // 64 models to load before the first view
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

// --prod: build the site and serve the build (vite preview), as it is deployed.
const PROD = process.argv.includes("--prod");
const VITE = path.join(ROOT, "node_modules/vite/bin/vite.js");
const PROD_DIR = path.join(ROOT, "node_modules/.cache/shots-dist");
if (PROD) {
  const built = spawnSync(process.execPath, [VITE, "build", "--outDir", PROD_DIR, "--emptyOutDir"], {
    cwd: ROOT,
    stdio: "ignore",
  });
  if (built.status !== 0) throw new Error("vite build failed");
}
const server = spawn(
  process.execPath,
  PROD
    ? [VITE, "preview", "--outDir", PROD_DIR, "--port", String(PORT), "--strictPort"]
    : [VITE, "--port", String(PORT), "--strictPort", "--bypass-lock"],
  {
    cwd: ROOT,
    stdio: "ignore",
  },
);
let failed = false;
try {
  await waitForServer(BASE);
  fs.mkdirSync(OUT, { recursive: true });
  // REAL_GPU=1: the machine's graphics card instead of software drawing, and
  // sound only after a click, as in a normal browser (closer to a player's PC).
  const real = process.env.REAL_GPU === "1";
  const browser = await chromium.launch({
    channel: "chrome",
    // Sound plays without a click first (the live sound check).
    args: real
      ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"]
      : [
          "--enable-unsafe-swiftshader",
          "--use-angle=swiftshader",
          "--autoplay-policy=no-user-gesture-required",
        ],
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
  // Full resolution: software drawing here is slow, and the hub would step down (§10.7).
  await page.addInitScript((text) => {
    if (!location.protocol.startsWith("http")) return;
    localStorage.setItem("lg.save", text);
    localStorage.setItem("lg.fullres", "1");
  }, saveText);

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
  if (only?.includes("practice")) await practice(browser, saveText);
  if (only?.includes("clicks")) await clicks(browser, saveText);
  if (want("motion")) await guiMotion(page, shot);
  if (only?.includes("sounds")) await sounds(page);
  if (only?.includes("perf")) await perf(page, shot, saveText);
  if (only?.includes("cost")) await cost(browser, page, saveText);
  if (only?.includes("offline")) {
    if (!PROD) throw new Error("--only offline needs --prod (the service worker is only in the build)");
    await page.goto("about:blank");
    await offline(browser, saveText);
  }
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
