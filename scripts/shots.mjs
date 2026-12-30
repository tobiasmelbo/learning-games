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
import { chromium, firefox } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// `--firefox`: Playwright's Firefox (`npx playwright install firefox`), as the player uses; pictures in shots/firefox.
const FIREFOX = process.argv.includes("--firefox");
const OUT = path.join(ROOT, "shots", ...(FIREFOX ? ["firefox"] : []));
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
  ["game-magic", "#/play/magic"],
  ["game-griblo", "#/play/griblo"],
  ["game-units", "#/play/units"],
  ["run-units", "#/play/units/run?d=1"],
  ["game-advmath", "#/play/advmath"],
  ["run-advmath", "#/play/advmath/run?d=1"],
  ["game-astronomy", "#/play/astronomy"],
  ["run-astronomy", "#/play/astronomy/run?d=1"],
  ["game-binary", "#/play/binary"],
  ["run-binary", "#/play/binary/run?d=1"],
  ["game-graphs", "#/play/graphs"],
  ["run-graphs", "#/play/graphs/run?d=1"],
  ["game-cloze", "#/play/cloze"],
  ["run-cloze", "#/play/cloze/run?d=1"],
  ["game-typing", "#/play/typing"],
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
/**
 * The school texts in the typing game (`--only typingtexts`, DECISIONS.md
 * 141): a level 3 and a level 4 round in Norwegian and in English, each
 * typed through in full. Every character must be typable and count as
 * right (100 % accuracy, the round cleared).
 */
async function typingTexts(browser, saveText) {
  let ok = true;
  const out = [];
  for (const locale of ["nb", "en"])
    for (const d of [3, 4]) {
      const save = JSON.parse(saveText);
      save.settings.locale = locale;
      save.games.typing.unlocked = 4;
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await context.addInitScript((t) => {
        if (location.protocol.startsWith("http")) localStorage.setItem("lg.save", t);
      }, JSON.stringify(save));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(BASE + `?dev#/play/typing/run?d=${d}`);
      await page.waitForTimeout(1000);
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () => window.__answer !== undefined && !document.querySelector(".countdown"),
        null,
        { timeout: 10000 },
      );
      const answer = await page.evaluate(() => window.__answer);
      await page.keyboard.type(answer.slice(0, 120), { delay: 4 });
      await page.screenshot({ path: path.join(OUT, `typingtexts-${locale}-${d}.png`) });
      await page.keyboard.type(answer.slice(120), { delay: 4 });
      await page.waitForTimeout(1200);
      const body = await page.evaluate(() => document.body.innerText);
      const good = /100\s?%/.test(body) && !errors.length;
      ok &&= good;
      const odd = [...new Set(answer.replace(/[\p{L}\d\s]/gu, ""))].join("");
      out.push(
        `${locale} ${d}: ${answer.length} chars, symbols "${odd}"${good ? "" : " NOT 100 %"}${errors.length ? ` errors ${errors.join("; ")}` : ""}`,
      );
      await context.close();
    }
  console.log(`typing texts: ${ok ? "OK" : "FAILED"} (${out.join("; ")})`);
}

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
  // Seven more copies of the first box in other tiers, to click through
  // quickly (DECISIONS.md 117). The first one is legendary, for its glow.
  await page.evaluate(async () => {
    const { updateSave } = await import("/src/storage/save.ts");
    const tiers = ["maths.d2", "maths.d4", "typing.t5", "daily.crate", "maths.d1", "maths.d3", "typing.t2"];
    const rarities = ["uncommon", "rare", "epic", "common", "legendary", "common", "rare"];
    updateSave((s) => {
      s.boxes[0].rarity = "legendary";
      for (let k = 0; k < 7; k++)
        s.boxes.push({ ...s.boxes[0], id: `harness-${k}`, tierId: tiers[k], rarity: rarities[k] });
    });
  });
  const total = before + 7;
  await page.waitForTimeout(300);
  await page.click(".hud-boxes", { force: true }); // it bobs, so never "stable"
  // The first box shakes, its legendary light leaking out; a click anywhere opens it.
  await page.waitForSelector(".box-stage .box");
  const stars = await page.$eval(".box .tier-mark", (e) => e.textContent).catch(() => "");
  await page.waitForTimeout(1000);
  await shot("boxes-shake");
  await page.click(".box-stage");
  await page.waitForSelector(".reveal", { timeout: 2000 });
  // Then "Next" at once: each following box should open with no shake.
  // No picture in between: it takes a while with software drawing, and "Next"
  // counts as quick only within 1.5 s of a reveal.
  const started = Date.now();
  let shook = 0;
  const rushed = 3;
  for (let i = 1; i <= rushed; i++) {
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
  // A rushed box still shows its tier, on the split box; the find has no stars (DECISIONS.md 123).
  const shown = await page.evaluate(() => ({
    half: !!document.querySelector(".burst .half"),
    mark: document.querySelector(".reveal .tier-mark")?.textContent ?? "",
    queue: document.querySelectorAll(".box-queue > *").length,
  }));
  await shot("boxes-rush");
  console.log(
    `box rush: ${shook === 0 && rushMs < 3000 ? "OK" : "FAILED"} (${rushed} boxes after the first in ${rushMs} ms, ${shook} shook)`,
  );
  const tierOk = !!stars && shown.half && !shown.mark && shown.queue === total;
  console.log(
    `box tiers: ${tierOk ? "OK" : "FAILED"} (shaking box "${stars}", stars on the find "${shown.mark}", split box ${shown.half}, row of ${shown.queue} for ${total})`,
  );
  if (shook || !tierOk) failed = true;
  // "Open all": the rest at once, best first.
  const rest = total - 1 - rushed;
  await page.click(".box-stage .row .btn:not(.good)", { force: true });
  await page.waitForSelector(".finds", { timeout: 3000 });
  await page.waitForTimeout(1500);
  const finds = await page.$$eval(".finds .find", (f) => f.map((x) => x.className.split(" ").at(-1)));
  await shot("boxes-all");
  const order = ["common", "uncommon", "rare", "epic", "legendary"];
  const sorted = finds.every((r, k) => k === 0 || order.indexOf(finds[k - 1]) >= order.indexOf(r));
  console.log(
    `box open all: ${finds.length === total && sorted ? "OK" : "FAILED"} (${rest} opened at once, ${finds.length} finds shown of ${total}, best first ${sorted})`,
  );
  if (finds.length !== total || !sorted) failed = true;
  await page.keyboard.press("Enter"); // Done
  await page.waitForTimeout(800);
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

  // Maths, level 1: two misses on the first task with a hint (some, like
  // 10 × 6, have none), one on the third, then five right and wait for the
  // clock: the sixth is the one not reached.
  const mathsTip = await start("maths", 1);
  check("maths ready tip", !!mathsTip, mathsTip ?? "none");
  let answer = await page.evaluate(() => window.__answer);
  // At most 3 skipped, so 4 tasks are still left after the five below.
  for (let skip = 0; skip < 3 && !(await page.evaluate(() => window.__hasHint)); skip++) {
    await page.keyboard.type(answer, { delay: 15 });
    await page.waitForTimeout(150);
    answer = await page.evaluate(() => window.__answer);
  }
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
/**
 * The testing notes of DECISIONS.md 83 (`--only liveprops`): a small world
 * with the gate, the planet hologram, the dish, the tree, the jewel and the
 * star, things on tables, a lily and a buoy on a pond, the log walls, snow
 * steps, the banner on its stand, and an arcade with figures to play it.
 * Shots of each, and a report of who played what.
 */
async function liveProps(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0, edge) => pieces.push({ item, x, y, z, rot, ...(edge ? { edge } : {}) });
  // A pond at x 2..7, z 2..5 (ground below), lilies and a buoy, a rowboat.
  P("nature.lily", 3, 0, 3);
  P("nature.lily", 4, 0, 4);
  P("nature.lily", 6, 0, 3);
  P("tech.buoy", 5, 0, 3);
  P("tech.rowboat", 3, 0, 5);
  // Tables with things on them.
  P("home.table_round", 10, 0, 3);
  P("spooky.candles", 10, 1, 3);
  P("basic.crate", 12, 0, 3);
  P("basic.jewel", 12, 1, 3);
  P("basic.barrel", 13, 0, 3);
  P("nature.flower_red", 13, 1, 3);
  P("basic.star", 15, 0, 3);
  P("basic.jewel", 16, 0, 3);
  // Glowing and turning things.
  P("space.planet_table", 10, 0, 6);
  P("space.satellite_dish", 13, 0, 6);
  P("winter.christmas_tree", 16, 0, 6);
  // Log walls in a row: plain, wreath, window, door; snow steps; the banner.
  P("winter.cabin_wall", 3, 0, 10, 0, "n");
  P("winter.cabin_wall_wreath", 4, 0, 10, 0, "n");
  P("winter.cabin_window", 5, 0, 10, 0, "n");
  P("winter.cabin_door", 6, 0, 10, 0, "n");
  P("winter.cabin_wall", 7, 0, 10, 0, "n");
  P("basic.snow_steps", 9, 0, 10, 1);
  P("basic.block_snow", 10, 0, 10);
  P("fantasy.banner", 12, 0, 10);
  P("spooky.bench", 14, 0, 10);
  // A fence with a gate, a walker penned beside it.
  for (let x = 3; x < 9; x++) if (x !== 6) P("nature.fence", x, 0, 13, 0, "n");
  P("nature.fence_gate", 6, 0, 13, 0, "n");
  // The arcade: machines facing south (their front), figures around.
  const machines = [
    "city.arcade_machine",
    "city.prize_wheel",
    "city.dance_machine",
    "city.claw_machine",
    "city.pinball",
    "city.basketball_game",
    "city.air_hockey",
    "city.vending_machine",
    "city.gacha_machine",
  ];
  machines.forEach((m, i) => P(m, 3 + i * 2, 0, 17));
  for (const [i, c] of [
    "characters.villager_a",
    "characters.knight",
    "characters.gamer",
    "characters.orc",
  ].entries())
    P(c, 4 + i * 4, 0, 20);
  P("creatures.pig", 5, 0, 14);
  const ground = [];
  for (let z = 0; z < 32; z++)
    for (let x = 0; x < 32; x++)
      ground.push(
        x >= 2 && x <= 7 && z >= 2 && z <= 5 ? "w" : x >= 1 && x <= 27 && z >= 1 && z <= 27 ? "g" : ".",
      );
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      for (const p of pieces) s.discovered[p.item] ??= new Date().toISOString();
      return JSON.stringify(s);
    },
    [saveText, pieces, ground.join("")],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const kept = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("lg.save"));
    return s.worlds.find((w) => w.id === s.activeWorldId).pieces.length;
  });
  console.log(`liveprops: ${kept}/${pieces.length} pieces kept`);
  const look = (x, z, d = 4) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.5, z);
        scene.camera.position.set(x + d * 0.5, d * 0.75, z + d);
        scene.controls.update();
        scene.render();
      },
      [x, z, d],
    );
  for (const [name, x, z, d] of [
    ["pond", 5, 4, 5],
    ["tables", 12.5, 3.5, 4],
    ["glow", 13.5, 6.5, 5],
    ["walls", 6, 10, 4.5],
    ["steps-banner", 11.5, 10.5, 4],
    ["gate", 6.5, 13, 4],
  ]) {
    await look(x, z, d);
    await page.waitForTimeout(700);
    await shot(`liveprops-${name}`);
  }
  // Someone at the gate: it swings open.
  await page.evaluate(() => {
    const { creatures, scene } = window.__hub;
    for (let i = 0; i < 20; i++) creatures.props.tick(0.05, [{ x: 6.5, y: 0, z: 13.2 }]);
    scene.render();
  });
  await page.waitForTimeout(300);
  await shot("liveprops-gate-open");
  // At night the glows show best (dev ?time=).
  await page.goto(BASE + "?dev&time=22#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await look(13.5, 5.5, 5);
  await page.waitForTimeout(700);
  await shot("liveprops-night");
  // The arcade: watch who plays what for 40 s.
  await look(11, 18.5, 8);
  const played = new Map();
  for (let t = 0; t < 40; t++) {
    const st = await page.evaluate(() =>
      window.__hub.creatures
        .debugState()
        .filter((m) => m.say)
        .map((m) => `${m.id}: ${m.say}`),
    );
    for (const s of st) played.set(s, (played.get(s) ?? 0) + 1);
    // Someone dancing on the dance machine: a close look, then back.
    if (!played.has("danced")) {
      const d = await page.evaluate(() => window.__hub.creatures.debugState().find((m) => m.dancing) ?? null);
      if (d) {
        played.set("danced", 1);
        await look(d.x, d.z, 2.5);
        await page.waitForTimeout(900);
        await shot("liveprops-dance");
        const y = await page.evaluate(
          () => window.__hub.creatures.debugState().find((m) => m.dancing)?.y ?? null,
        );
        console.log(
          `liveprops dance: ${y !== null && y > 0.05 ? "OK" : "FAILED"} (on the pad at y ${y?.toFixed(2)})`,
        );
        await look(11, 18.5, 8);
      }
    }
    if (t === 20 || [...played.keys()].some((k) => /🕹️|🥤|🎁/.test(k))) {
      if (!played.has("shot")) {
        played.set("shot", 1);
        await page.waitForTimeout(600);
        await shot("liveprops-arcade");
      }
    }
    await page.waitForTimeout(1000);
  }
  played.delete("shot");
  played.delete("danced");
  const games = [...played.keys()].filter((k) => /🕹️|🥤|🎁/.test(k));
  console.log(
    `liveprops arcade: ${games.length ? "OK" : "FAILED"} (${[...played.keys()].join(" | ") || "nobody said anything"})`,
  );
}

/**
 * A small castle (`--only castle`, DECISIONS.md 87): walls with corners, the
 * gate and the bridge in the wall line, stairs, wall torches, towers built
 * from their parts, and a catapult and a trebuchet with animals about.
 * Shots of each (the torches at night), and a report of who was thrown.
 */
/**
 * How castle pieces fit together, close up (`--only castlefit`): a tower base
 * beside a wall, tower middles on bases, the gate, bridge and tower arch in a
 * wall. For comparing the joins by eye.
 */
async function castleFit(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0) => pieces.push({ item, x, y, z, rot });
  // Row 1 (z 4): wall, base, wall, base+mid, base+window, base+door, wall.
  P("fantasy.castle_wall", 2, 0, 4);
  P("fantasy.tower_base", 3, 0, 4);
  P("fantasy.castle_wall", 4, 0, 4);
  P("fantasy.tower_base", 6, 0, 4);
  P("fantasy.tower_mid", 6, 1, 4);
  P("fantasy.tower_base", 8, 0, 4);
  P("fantasy.tower_window", 8, 1, 4);
  P("fantasy.tower_base", 10, 0, 4);
  P("fantasy.tower_door", 10, 1, 4);
  P("fantasy.tower_mid", 10, 2, 4);
  P("fantasy.tower_battlement", 10, 3, 4);
  // Row 2 (z 10): walls with the gate, the bridge and the tower arch between.
  for (const x of [2, 3, 5, 7, 9, 10]) P("fantasy.castle_wall", x, 0, 10);
  P("fantasy.castle_gate", 4, 0, 10);
  P("fantasy.castle_bridge", 6, 0, 10);
  P("fantasy.tower_arch", 8, 0, 10);
  // Row 3 (z 16): stairs up onto a wall from the west (rot 0, uphill east),
  // and a second set at the east end turned round.
  P("fantasy.castle_stairs", 2, 0, 16);
  for (const x of [3, 4, 5]) P("fantasy.castle_wall", x, 0, 16);
  P("fantasy.castle_stairs", 6, 0, 16, 2);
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
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => !!window.__hub, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  for (const [name, [x, y, z, dx, dy, dz]] of [
    ["basewall", [3.5, 0.5, 4.5, 0.6, 0.9, 2.6]],
    ["towers", [8, 1.2, 4.5, 0.8, 1.6, 5.5]],
    ["midjoin", [6.5, 1, 4.5, 1.2, 0.5, 1.8]],
    ["gate", [5, 0.5, 10.5, 0.8, 1.2, 3.6]],
    ["gateside", [4, 0.5, 10.5, 1.6, 0.6, 1.2]],
    ["arch", [8, 0.5, 10.5, 0.8, 1.2, 3.6]],
    ["stairs", [4, 0.5, 16.5, 0.5, 1.6, 4]],
    ["stairs-west", [2.5, 0.5, 16.5, -2.2, 1.2, 1.4]],
    ["stairs-back", [4, 0.5, 16.5, 0.5, 1.8, -4]],
  ]) {
    await page.evaluate(
      ([x, y, z, dx, dy, dz]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, y, z);
        scene.camera.position.set(x + dx, y + dy, z + dz);
        scene.controls.update();
        scene.render();
      },
      [x, y, z, dx, dy, dz],
    );
    await page.waitForTimeout(700);
    await shot(`castlefit-${name}`);
  }
}

async function castle(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0, edge) => pieces.push({ item, x, y, z, rot, ...(edge ? { edge } : {}) });
  // The wall along z = 10: a corner at each end, the gate, the bridge.
  P("fantasy.castle_wall_corner", 3, 0, 10);
  for (const x of [4, 5, 7, 9, 10]) P("fantasy.castle_wall", x, 0, 10);
  P("fantasy.castle_gate", 6, 0, 10); // through north-south, like the bridge
  P("fantasy.castle_bridge", 8, 0, 10);
  P("fantasy.castle_wall_corner", 11, 0, 10, 1);
  P("fantasy.castle_stairs", 2, 0, 10); // up east onto the corner
  P("fantasy.wall_torch", 5, 0, 11, 0, "n");
  P("fantasy.wall_torch", 7, 0, 11, 0, "n");
  P("fantasy.wall_torch", 10, 0, 11, 0, "n");
  // Towers from their parts.
  P("fantasy.tower_base", 14, 0, 10);
  P("fantasy.tower_window", 14, 1, 10);
  P("fantasy.tower_mid", 14, 2, 10);
  P("fantasy.tower_battlement", 14, 3, 10);
  P("fantasy.tower_base", 16, 0, 10);
  P("fantasy.tower_door", 16, 1, 10);
  P("fantasy.tower_roof", 16, 2, 10);
  P("fantasy.tower_base", 18, 0, 10);
  P("fantasy.tower_mid", 18, 1, 10);
  P("fantasy.tower_roof", 18, 2, 10);
  P("fantasy.tower_base", 20, 0, 10);
  P("fantasy.tower_mid", 20, 1, 10);
  P("fantasy.tower_roof", 20, 2, 10);
  // Through the gate: figures on both sides.
  P("characters.villager_a", 6, 0, 13);
  P("characters.knight", 6, 0, 7);
  // Siege machines and animals.
  P("fantasy.catapult", 5, 0, 16);
  P("fantasy.trebuchet", 13, 0, 16);
  for (const [i, a] of [
    "creatures.pig",
    "creatures.cat",
    "creatures.cow",
    "creatures.dog",
    "creatures.fox",
    "creatures.penguin",
  ].entries())
    P(a, 4 + i * 2, 0, 19 + (i % 2));
  const ground = "g".repeat(32 * 32);
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [saveText, pieces, ground],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  const open = async (time) => {
    await page.goto("about:blank");
    await page.goto(BASE + `?dev${time ? `&time=${time}` : ""}#/`);
    await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
    await page.waitForTimeout(2000);
  };
  const look = (x, y, z, dx, dy, dz) =>
    page.evaluate(
      ([x, y, z, dx, dy, dz]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, y, z);
        scene.camera.position.set(x + dx, y + dy, z + dz);
        scene.controls.update();
        scene.render();
      },
      [x, y, z, dx, dy, dz],
    );
  await open();
  const kept = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("lg.save"));
    return s.worlds.find((w) => w.id === s.activeWorldId).pieces.length;
  });
  console.log(`castle: ${kept}/${pieces.length} pieces kept`);
  for (const [name, view] of [
    ["walls", [7, 0.5, 10.5, 2.5, 3.5, 6]],
    ["gate", [6.5, 0.5, 10.5, 1.5, 1.4, 3]],
    ["towers", [17.5, 1.5, 10.5, 1, 2.5, 8]],
    ["siege", [10, 0.5, 17, 1, 6, 8]],
  ]) {
    await look(...view);
    await page.waitForTimeout(700);
    await shot(`castle-${name}`);
  }
  // Someone at the gate: the portcullis lifts.
  await page.evaluate(() => {
    const { creatures, scene } = window.__hub;
    for (let i = 0; i < 20; i++) creatures.props.tick(0.05, [{ x: 6.5, y: 0, z: 10.5 }]);
    scene.render();
  });
  await look(6.5, 0.5, 10.5, 1.5, 1.4, 3);
  await page.waitForTimeout(300);
  await shot("castle-gate-open");
  // Watch the siege machines for a minute: a shot of the first one in the air.
  await look(10, 1, 18, 0, 9, 11);
  let flew = false;
  for (let t = 0; t < 120 && !flew; t++) {
    const st = await page.evaluate(() => window.__hub.creatures.debugState().map((m) => m.ride));
    if (st.includes("fly")) {
      flew = true;
      await page.waitForTimeout(150);
      await shot("castle-launch");
    } else await page.waitForTimeout(500);
  }
  await page.waitForTimeout(15000);
  const launches = await page.evaluate(() => window.__hub.creatures.launches);
  console.log(
    `castle launches: ${launches.length ? "OK" : "FAILED"} (${
      launches
        .map((l) => `${l.id} ${Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]).toFixed(1)} cells`)
        .join(", ") || "nobody thrown in a minute"
    })`,
  );
  // The torches at night.
  await open(22);
  await look(7, 0.5, 10.5, 2, 3, 6);
  await page.waitForTimeout(700);
  await shot("castle-night");
}

/**
 * A world's name (`--only worldname`): cleared with Backspace to the last
 * letter and typed anew it is saved; left empty it gets its old name back.
 */
async function worldName(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/worlds");
  const input = page.locator("input[aria-label]").first();
  await input.waitFor({ timeout: 20000 });
  const before = await input.inputValue();
  await input.click();
  await page.keyboard.press("End");
  for (let i = 0; i < before.length; i++) await page.keyboard.press("Backspace");
  const emptied = await input.inputValue();
  await page.keyboard.type("Castle");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const saved = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("lg.save"));
    return s.worlds.find((w) => w.id === s.activeWorldId)?.name ?? s.worlds[0].name;
  });
  // Emptied and left: the name comes back.
  await input.click();
  await page.keyboard.press("End");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Backspace");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  const back = await input.inputValue();
  await shot("world-name");
  const ok = emptied === "" && saved === "Castle" && back === "Castle";
  console.log(
    `world name: ${ok ? "OK" : "FAILED"} ("${before}" → "${emptied}" → saved "${saved}"; emptied and left: "${back}")`,
  );
}

/**
 * TVs (`--only tv`, DECISIONS.md 88): one on the floor, one on a table, and
 * figures about. A picture of each programme, then who came to watch.
 */
async function tvShows(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0) => pieces.push({ item, x, y, z, rot });
  P("home.tv", 6, 0, 6);
  P("home.table_round", 9, 0, 6);
  P("home.tv", 9, 1, 6);
  P("home.sofa", 7, 0, 9, 2);
  for (const [i, c] of ["characters.villager_a", "characters.knight", "characters.gamer"].entries())
    P(c, 5 + i * 2, 0, 11);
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
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(7.5, 0.6, 6.5);
    scene.camera.position.set(7.8, 1.6, 9.2);
    scene.controls.update();
    scene.render();
  });
  for (const show of ["news", "animals", "cartoon", "sport", "music"]) {
    await page.evaluate((show) => window.__hub.creatures.props.tvOn(show, 30), show);
    await page.waitForTimeout(1500);
    await shot(`tv-${show}`);
  }
  await page.evaluate(() => window.__hub.creatures.props.tvOn("news", 0.01));
  // Who comes to watch, over 50 s.
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.camera.position.set(8, 6, 14);
    scene.controls.update();
  });
  const said = new Set();
  let pictured = false;
  for (let t = 0; t < 50; t++) {
    const st = await page.evaluate(() =>
      window.__hub.creatures
        .debugState()
        .filter((m) => m.say)
        .map((m) => `${m.id}: ${m.say}`),
    );
    for (const s of st) said.add(s);
    if (!pictured && st.some((s) => s.includes("📺"))) {
      pictured = true;
      await page.waitForTimeout(1500);
      await shot("tv-watching");
    }
    await page.waitForTimeout(1000);
  }
  const heard = await page.evaluate(() => [
    ...new Set(window.__hub.creatures.sound.recent.map((r) => r.what)),
  ]);
  const watched = [...said].filter((s) => s.includes("📺"));
  console.log(
    `tv: ${watched.length ? "OK" : "FAILED"} (${watched.join(" | ") || "nobody watched"}; heard ${heard.join(", ") || "nothing"})`,
  );
}

/**
 * The puzzle games (`--only puzzles`, DECISIONS.md 112–113): every level of
 * Magic squares and Griblo's Greed, a picture mid-way, then solved with what
 * the round exposes in dev mode. Fails if a round isn't cleared.
 */
/**
 * The quiz games (`--only quiz`, DECISIONS.md 130): every level of each,
 * answered right but for one miss (shown: the answer and how); must clear.
 * QUIZ_GAMES=binary,units picks some.
 */
const QUIZ = (process.env.QUIZ_GAMES ?? "binary,astronomy,advmath,units,graphs,cloze").split(",");
async function quiz(page, shot, saveText) {
  const text = await page.evaluate(
    ([saveText, games]) => {
      const s = JSON.parse(saveText);
      for (const g of games) {
        s.games[g] ??= {
          unlocked: 1,
          firstClears: [],
          best: {},
          stats: { played: 0, cleared: 0, playTimeMs: 0, boxesByTier: {}, dropsByRarity: {} },
        };
        s.games[g].unlocked = 5;
      }
      return JSON.stringify(s);
    },
    [saveText, QUIZ],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  const results = [];
  let failed = false;
  for (const game of QUIZ)
    for (let d = 1; d <= 5; d++) {
      await page.goto("about:blank");
      await page.goto(BASE + `?dev#/play/${game}/run?d=${d}`);
      await page.waitForTimeout(800);
      await page.keyboard.press("Enter");
      const ready = await page
        .waitForFunction(() => window.__quiz !== undefined && !document.querySelector(".countdown"), null, {
          timeout: 10000,
        })
        .catch(() => null);
      if (!ready) {
        await shot(`quiz-${game}-d${d}-stuck`);
        results.push(`${game} d${d}: didn't start`);
        failed = true;
        continue;
      }
      await page.waitForTimeout(300);
      const seen = [];
      let pictured = false;
      for (let k = 0; k < 10; k++) {
        const q = await page.evaluate(() => window.__quiz);
        if (!q) break;
        seen.push(q.sky ? "sky" : q.choices ? `[${q.choices.length}]` : "typed");
        if (k === 1) await shot(`quiz-${game}-d${d}`);
        if (q.sky && !pictured) {
          pictured = true;
          await shot(`quiz-${game}-d${d}-sky`);
        }
        if (k === 3) {
          // One miss: a wrong pick, or Enter on an empty answer.
          if (q.choices) await page.keyboard.press(String(((q.correct + 1) % q.choices.length) + 1));
          else await page.keyboard.press("Enter");
          await page.waitForTimeout(250);
          if (d === 1 || d === 5) await shot(`quiz-${game}-d${d}-missed`);
          await page.waitForTimeout(400);
          await page.keyboard.press("Enter");
        } else if (q.choices) await page.keyboard.press(String(q.correct + 1));
        else await page.locator("input.answer").fill(q.answers[0]);
        await page.waitForTimeout(200);
      }
      await page.waitForSelector(".result-big", { timeout: 15000 }).catch(() => null);
      const result = await page.evaluate(
        () => document.querySelector(".result-big")?.textContent ?? "no result",
      );
      results.push(`${game} d${d}: ${result} (${seen.join(" ")})`);
      if (!/cleared/i.test(result)) failed = true;
      if (d === 5) await shot(`quiz-${game}-results`);
    }
  console.log(`quiz: ${failed ? "FAILED" : "OK"}\n  ${results.join("\n  ")}`);
}

async function puzzles(page, shot, saveText) {
  const text = await page.evaluate((saveText) => {
    const s = JSON.parse(saveText);
    for (const g of ["magic", "griblo"]) {
      s.games[g] ??= {
        unlocked: 1,
        firstClears: [],
        best: {},
        stats: { played: 0, cleared: 0, playTimeMs: 0, boxesByTier: {}, dropsByRarity: {} },
      };
      s.games[g].unlocked = 5;
    }
    return JSON.stringify(s);
  }, saveText);
  // After the harness's own seeding (it runs first), on every page: all levels open.
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  const results = [];
  for (const game of ["magic", "griblo"])
    for (let d = 1; d <= 5; d++) {
      await page.goto("about:blank");
      await page.goto(BASE + `?dev#/play/${game}/run?d=${d}`);
      await page.waitForTimeout(800);
      await page.keyboard.press("Enter");
      const ready = await page
        .waitForFunction(() => window.__answer !== undefined && !document.querySelector(".countdown"), null, {
          timeout: 10000,
        })
        .catch(() => null);
      if (!ready) {
        await shot(`puzzles-${game}-d${d}-stuck`);
        results.push(`${game} d${d}: didn't start`);
        failed = true;
        continue;
      }
      await page.waitForTimeout(300);
      if (game === "magic") {
        const pz = await page.evaluate(() => window.__magic);
        const empty = pz.given.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
        for (const [k, i] of empty.entries()) {
          if (k === Math.floor(empty.length / 2)) await shot(`puzzles-magic-d${d}`);
          await page.locator(".mcell").nth(i).click();
          await page.keyboard.type(String(pz.solution[i]), { delay: 20 });
          // 1 among 1…16 waits for a second digit: Enter puts it in.
          if (pz.numbers.some((x) => x !== pz.solution[i] && String(x).startsWith(String(pz.solution[i]))))
            await page.keyboard.press("Enter");
          await page.waitForTimeout(120);
        }
      } else {
        await page.evaluate(() => window.__solve());
        await page.waitForTimeout(300);
        await shot(`puzzles-griblo-d${d}`);
        await page.locator(".gr-run").click();
        await page.waitForTimeout(1500);
        await shot(`puzzles-griblo-d${d}-run`);
      }
      await page.waitForSelector(".result-big", { timeout: 60000 }).catch(() => null);
      const result = await page.evaluate(
        () => document.querySelector(".result-big")?.textContent ?? "no result",
      );
      results.push(`${game} d${d}: ${result}`);
      if (!/cleared/i.test(result)) failed = true;
      if (d === 5) await shot(`puzzles-${game}-results`);
    }
  console.log(results.join("\n"));
}

/**
 * Griblo's editor by hand (`--only gribloui`, DECISIONS.md 121): keys and
 * clicks build a program, with the clock redrawing all the while. Fails when
 * a key or click doesn't do what it should.
 */
async function gribloUi(page, shot, saveText) {
  const s = JSON.parse(saveText);
  s.games.griblo ??= {
    unlocked: 1,
    firstClears: [],
    best: {},
    stats: { played: 0, cleared: 0, playTimeMs: 0, boxesByTier: {}, dropsByRarity: {} },
  };
  s.games.griblo.unlocked = 5;
  const text = JSON.stringify(s);
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  const problems = [];
  const expect = async (what, want) => {
    const got = await page.evaluate(() => {
      const list = (el) =>
        [...el.children]
          .map((c) =>
            c.classList.contains("tile")
              ? c.firstChild.textContent.trim()
              : c.classList.contains("cblk")
                ? `${c.querySelector(".times")?.textContent ?? "W"}(${list(c.querySelector(".cblk-body > .blist"))})`
                : c.classList.contains("caret")
                  ? "|"
                  : "",
          )
          .join("");
      return [...document.querySelectorAll(".area > .blist")].map(list).join(" / ");
    });
    if (got !== want) problems.push(`${what}: wanted ${want}, got ${got}`);
  };
  const open = async (d) => {
    await page.goto("about:blank");
    await page.goto(BASE + `?dev#/play/griblo/run?d=${d}`);
    await page.waitForTimeout(800);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__answer !== undefined && !document.querySelector(".countdown"));
    await page.waitForTimeout(300);
  };
  const keys = async (...ks) => {
    for (const k of ks) {
      await page.keyboard.press(k);
      await page.waitForTimeout(40);
    }
  };

  // Level 2: a repeat by keys.
  await open(2);
  await keys("ArrowUp", "r", "3", "ArrowRight", "ArrowDown", "Escape", "ArrowLeft");
  await expect("keys", "↑3×(→↓)←|");
  await keys("Backspace");
  await expect("backspace", "↑3×(→↓)|");
  await keys("Control+z");
  await expect("undo", "↑3×(→↓)←|");
  // Clicks: slowly, so the clock redraws between press and release.
  await page.locator(".tile").first().hover();
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  await expect("click a tile", "↑|3×(→↓)←");
  await page.locator(".cblk .mini").last().click({ delay: 300 });
  await expect("+ on repeat", "↑|4×(→↓)←");
  await page.locator(".cblk-body").click({ delay: 300, position: { x: 200, y: 20 } });
  await keys("ArrowUp");
  await expect("click into a loop", "↑4×(→↓↑|)←");
  await page.locator(".tile .tx").nth(1).click({ force: true, delay: 300 });
  await expect("× on a tile", "↑4×(↓↑|)←");
  await shot("gribloui-d2");
  await page.locator(".gr-step").click();
  await page.waitForTimeout(200);
  if (!(await page.locator(".tile.now, .tile.bad").count())) problems.push("step: no block lit");
  await page.locator(".gr-tools .btn").last().click();
  await expect("clear", "|");

  // Level 4: the spell by Tab, then the program.
  await open(4);
  await keys("Tab", "ArrowRight", "ArrowDown", "Tab", "z", "z");
  await expect("spell", "→↓ / ✨ zap✨ zap|");
  await shot("gribloui-d4");
  // Run the recipe and see it through.
  await page.evaluate(() => window.__solve());
  await page.waitForTimeout(200);
  await page.locator(".gr-speed").click();
  await page.keyboard.press("Enter");
  const done = await page.waitForSelector(".result-big", { timeout: 30000 }).catch(() => null);
  if (!done) problems.push("level 4 fast run didn't finish");

  if (problems.length) {
    failed = true;
    console.log("gribloui problems:\n  " + problems.join("\n  "));
  } else console.log("gribloui: all keys and clicks OK");
}

/**
 * Griblo (`--only griblo`): the goblin wizard beside the purple wizard and a
 * villager, from the front and close up.
 */
async function griblo(page, shot, saveText) {
  const pieces = ["griblo", "wizard_purple", "villager_a"].map((c, i) => ({
    item: `characters.${c}`,
    x: 10 + i * 2,
    y: 0,
    z: 10,
    rot: 0,
  }));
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count >= 3, null, { timeout: 60000 });
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  await page.waitForTimeout(1500);
  // From in front of a figure: yaw 0 faces +z.
  const look = (x, z, d, yaw = 0) =>
    page.evaluate(
      ([x, z, d, yaw]) => {
        const { scene } = window.__hub;
        scene.controls.minDistance = 0.5;
        scene.controls.target.set(x, 0.35, z);
        const sx = Math.sin(yaw + 0.3),
          sz = Math.cos(yaw + 0.3);
        scene.camera.position.set(x + d * sx, 0.35 + d * 0.35, z + d * sz);
        scene.controls.update();
        scene.render();
      },
      [x, z, d, yaw],
    );
  const at = await page.evaluate(() =>
    window.__hub.creatures.debugState().map((m) => ({ id: m.id, x: m.x, z: m.z, yaw: m.yaw })),
  );
  console.log("griblo:", JSON.stringify(at));
  const g = at.find((m) => m.id === "characters.griblo");
  await look(12.5, 10.5, 4.5);
  await shot("griblo-row");
  await look(g.x, g.z, 1.6, g.yaw);
  await shot("griblo-close");
}

/**
 * Things figures use (`--only uses`, DECISIONS.md 90): seats, the stove, the
 * cash register, a potion, springs. Each in turn, with a picture.
 */
async function uses(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0) => pieces.push({ item, x, y, z, rot });
  const USE = [
    ["home.armchair", 4],
    ["home.sofa", 7],
    ["spooky.bench", 10],
    ["home.toilet", 13],
    ["home.stove", 16],
    ["city.cash_register", 19],
    ["fantasy.potion", 22],
    ["basic.chest", 25],
    ["fantasy.treasure_chest", 28],
    ["home.fridge", 1],
    ["home.bathtub", 30],
    ["space.computer", 2],
  ];
  for (const [id, x] of USE) P(id, x, 0, 6);
  P("basic.spring", 6, 0, 13);
  P("basic.spring", 10, 0, 13);
  const figures = ["wizard_blue", "knight", "gamer", "robot", "wizard_purple", "villager_a"];
  for (const [i, c] of figures.entries()) P(`characters.${c}`, Math.round(4 + i * 4.5), 0, 9);
  for (const [i, c] of ["creatures.fox", "creatures.pig", "creatures.dog"].entries()) P(c, 5 + i * 3, 0, 15);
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
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const look = (x, z, d = 3) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.4, z);
        scene.camera.position.set(x + d * 0.4, d * 0.7, z + d);
        scene.controls.update();
        scene.render();
      },
      [x, z, d],
    );
  // Nobody off to use anything of its own accord, nor still on a seat it took before (it kept the sofa, now and then).
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    c.devCalm = true;
    for (const m of c.movers.values()) if (m.visit) c.leaveMachine(m);
  });
  await page.waitForTimeout(1500);
  const results = [];
  for (const [id, x] of USE) {
    const sent = await page.evaluate((id) => window.__hub.creatures.devUse(id), id);
    let got = null;
    const trail = [];
    for (let t = 0; t < 32 && !got; t++) {
      await page.waitForTimeout(500);
      trail.push(
        await page.evaluate((who) => {
          const m = window.__hub.creatures.debugState().find((m) => m.id === who);
          return m ? `${m.x.toFixed(1)},${m.z.toFixed(1)} ${m.visit ?? "-"} ${m.stuck.toFixed(1)}` : "?";
        }, sent),
      );
      // Anyone using it: sitting on it, or saying so beside it.
      got = await page.evaluate(
        ([x]) =>
          window.__hub.creatures
            .debugState()
            .find(
              (m) =>
                Math.abs(m.x - (x + 0.5)) < 1.6 &&
                Math.abs(m.z - 6.5) < 1.6 &&
                (m.sitting || (m.say && /💸|🍴|❤|🪎|🥛|💻/u.test(m.say))),
            ) ?? null,
        [x],
      );
    }
    if (!got && sent) console.log("  trail:", trail.join(" | "));
    if (!got && sent)
      console.log(
        "  not there:",
        JSON.stringify(
          await page.evaluate((who) => window.__hub.creatures.debugState().find((m) => m.id === who), sent),
        ),
      );
    if (got?.sitting)
      console.log(
        `  ${id} sat at ${got.x.toFixed(2)},${got.y.toFixed(2)},${got.z.toFixed(2)} yaw ${got.yaw.toFixed(2)}`,
      );
    await look(x + 0.5, 6.5);
    await page.waitForTimeout(600);
    await shot(`uses-${id.split(".")[1]}`);
    results.push(
      `${id.split(".")[1]}: ${got ? (got.sitting ? "sat" : got.say) : sent ? "went, not seen" : "nobody went"}`,
    );
    // Wait for them to finish before the next.
    await page.waitForTimeout(got?.sitting ? 9000 : 2500);
  }
  console.log(
    `uses: ${results.every((r) => /sat|💸|🍴|❤|🪎|🥛|💻/u.test(r)) ? "OK" : "FAILED"} (${results.join(", ")})`,
  );
  await page.evaluate(() => (window.__hub.creatures.devCalm = false));
  // Springs: who bounces, over 40 s.
  await look(8, 13, 6);
  const boings = new Set();
  let pictured = false;
  for (let t = 0; t < 80; t++) {
    const ids = await page.evaluate(() =>
      window.__hub.creatures.sound.recent.filter((r) => r.id.startsWith("spring@")).map((r) => r.id),
    );
    for (const i of ids) boings.add(i);
    if (ids.length && !pictured) {
      pictured = true;
      await page.waitForTimeout(250);
      await shot("uses-spring");
    }
    if (boings.size >= 2) break;
    await page.waitForTimeout(500);
  }
  console.log(`uses springs: ${boings.size ? "OK" : "FAILED"} (${[...boings].join(", ") || "no bounce"})`);
}

/**
 * Sleep (`--only sleep`, DECISIONS.md 97): beds and a tent at night. Each is
 * slept in when a figure is sent; then who goes to bed by themselves.
 */
async function sleepCheck(page, shot, saveText) {
  const pieces = [];
  const P = (item, x, y, z, rot = 0) => pieces.push({ item, x, y, z, rot });
  const BEDS = [
    ["home.bed", 5],
    ["home.bed_double", 8],
    ["nature.camp_tent", 11],
  ];
  for (const [id, x] of BEDS) P(id, x, 0, 6);
  P("nature.campfire", 14, 0, 6);
  for (const [i, c] of ["villager_b", "wizard_blue", "knight", "robot", "archer"].entries())
    P(`characters.${c}`, 4 + i * 3, 0, 10);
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
  await page.goto(BASE + "?dev&time=22#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const look = (x, z, d = 3) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.3, z);
        scene.camera.position.set(x + d * 0.5, d * 0.9, z + d);
        scene.controls.update();
        scene.render();
      },
      [x, z, d],
    );
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  const results = [];
  for (const [id, x] of BEDS) {
    await page.evaluate((id) => window.__hub.creatures.devUse(id), id);
    let got = null;
    for (let t = 0; t < 30 && !got; t++) {
      await page.waitForTimeout(500);
      got = await page.evaluate(
        ([x]) =>
          window.__hub.creatures.debugState().find((m) => m.sleeping && Math.abs(m.x - (x + 0.5)) < 1.2) ??
          null,
        [x],
      );
    }
    await look(x + 0.5, 6.5);
    await page.waitForTimeout(800);
    await shot(`sleep-${id.split(".")[1]}`);
    results.push(`${id.split(".")[1]}: ${got ? "asleep" : "nobody"}`);
  }
  console.log(
    `sleep: ${results.every((r) => r.endsWith("asleep")) ? "OK" : "FAILED"} (${results.join(", ")})`,
  );
  // The campfire (DECISIONS.md 98): lit by a figure, it burns on by itself.
  await page.evaluate(() => window.__hub.creatures.devUse("nature.campfire"));
  let burning = 0;
  for (let t = 0; t < 60 && !burning; t++) {
    await page.waitForTimeout(500);
    burning = await page.evaluate(
      () =>
        [...window.__hub.creatures.props.live.values()].find((l) => l.item.id === "nature.campfire")?.burn ??
        0,
    );
  }
  await page.waitForTimeout(2500);
  await look(14.5, 6.5, 3.5);
  await page.waitForTimeout(600);
  await shot("campfire");
  console.log(
    `campfire: ${burning > 0 ? "OK" : "FAILED"} (${burning > 0 ? `lit, burns ${burning.toFixed(0)} s` : "not lit"})`,
  );
}

/**
 * Air hockey for two (`--only hockey`, DECISIONS.md 99): one is sent to the
 * table and waits; a passer-by joins; they play; the winner cheers.
 */
async function hockey(page, shot, saveText) {
  const pieces = [{ item: "city.air_hockey", x: 8, y: 0, z: 8, rot: 0 }];
  for (const [c, x, z] of [
    ["gamer", 8, 11],
    ["wizard_purple", 11, 6],
  ])
    pieces.push({ item: `characters.${c}`, x, y: 0, z, rot: 0 });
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const { scene, creatures } = window.__hub;
    creatures.devCalm = true;
    scene.controls.target.set(8.5, 0.3, 8.5);
    scene.camera.position.set(8.5, 3.2, 12);
    scene.controls.update();
    creatures.devUse("city.air_hockey");
  });
  const seen = new Set();
  let shotPlay = false;
  for (let t = 0; t < 120 && !(seen.has("🏆") && seen.has("👏")); t++) {
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => window.__hub.creatures.debugState());
    // A passer-by: the other figure walks past the table once someone waits.
    if (!seen.has("waiting") && st.some((m) => m.visit?.includes("(waiting)")))
      await page.evaluate(() => {
        const m = [...window.__hub.creatures.movers.values()].find((m) => !m.visit);
        if (m) Object.assign(m.body, { x: 11.5, z: 10.5 });
      });
    for (const m of st) {
      if (m.visit?.includes("(waiting)")) seen.add("waiting");
      if (m.visit?.includes("(joining)")) seen.add("joining");
      if (m.say) seen.add(m.say);
    }
    if (st.filter((m) => m.visit?.includes("(using)")).length === 2) {
      seen.add("both");
      if (!shotPlay) {
        shotPlay = true;
        await page.waitForTimeout(1200);
        await shot("hockey-play");
      }
    }
    if (seen.has("🏆") && !seen.has("shot")) {
      seen.add("shot");
      await shot("hockey-win");
    }
  }
  const want = ["waiting", "⏳", "joining", "both", "🏆", "👏"];
  const missing = want.filter((w) => !seen.has(w));
  console.log(
    `hockey: ${missing.length ? "FAILED" : "OK"} (${missing.length ? `missing ${missing.join(", ")}` : want.join(", ")})`,
  );
}

/**
 * Weapons (`--only weapons`, DECISIONS.md 100): a figure takes a weapon from
 * the rack, carries it, puts it back; another makes one at the anvil and
 * brings it to the rack.
 */
async function weapons(page, shot, saveText) {
  const pieces = [
    { item: "fantasy.weapon_rack", x: 8, y: 0, z: 8, rot: 0 },
    { item: "nature.anvil", x: 12, y: 0, z: 8, rot: 0 },
    { item: "characters.knight", x: 8, y: 0, z: 11, rot: 0 },
    { item: "characters.villager_a", x: 12, y: 0, z: 11, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const look = (x, z, d = 2.6) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.35, z);
        scene.camera.position.set(x + d * 0.4, d * 0.7, z + d);
        scene.controls.update();
      },
      [x, z, d],
    );
  const state = () =>
    page.evaluate(() => ({
      movers: window.__hub.creatures.debugState(),
      racks: window.__hub.creatures.props.racks(),
    }));
  const until = async (ok, secs) => {
    for (let t = 0; t < secs * 2; t++) {
      const st = await state();
      const got = ok(st);
      if (got) return got;
      await page.waitForTimeout(500);
    }
    return null;
  };
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  const filled = (st) => st.racks[0]?.rack.filter(Boolean).length ?? -1;
  const start = filled(await state());
  await look(8.5, 8.5);
  await shot("weapons-rack-start");
  const results = [`rack ${start}/3`];
  // Take one.
  await page.evaluate(() => window.__hub.creatures.devUse("fantasy.weapon_rack"));
  const taker = await until((st) => st.movers.find((m) => m.held && m.carry), 25);
  results.push(taker ? `${taker.id.split(".")[1]} took a ${taker.carry}` : "nobody took one");
  if (taker) {
    await page.waitForTimeout(1500);
    const m = (await state()).movers.find((m) => m.id === taker.id);
    await look(m.x, m.z, 1.8);
    await page.waitForTimeout(300);
    await shot("weapons-carry");
    // Back: it's done carrying.
    await page.evaluate((id) => {
      const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === id);
      m.carry.left = 0;
      m.goal = [];
      m.idle = 0;
    }, taker.id);
    const back = await until(
      (st) => !st.movers.find((m) => m.id === taker.id).carry && filled(st) === start,
      30,
    );
    results.push(back ? "put it back" : "didn't put it back");
  }
  // Make one.
  await page.evaluate(() => window.__hub.creatures.devUse("nature.anvil"));
  const smith = await until((st) => st.movers.find((m) => m.held === "hammer"), 25);
  results.push(smith ? `${smith.id.split(".")[1]} at the anvil` : "nobody at the anvil");
  if (smith) {
    await look(12.5, 8.5, 2);
    let sparks = false;
    for (let i = 0; i < 8 && !sparks; i++) {
      await page.waitForTimeout(90);
      sparks = await page.evaluate(() =>
        [...window.__hub.creatures.props.live.values()].some((l) => l.sparks?.visible),
      );
    }
    await shot("weapons-forge");
    results.push(sparks ? "sparks" : "no sparks");
    const done = await until((st) => filled(st) === start + 1, 40);
    results.push(done ? `brought it: rack ${start + 1}/3` : "didn't bring it");
    // Close, from the front, once the smith has stepped away.
    await page.evaluate(() => {
      const { scene, creatures } = window.__hub;
      for (const m of creatures.movers.values()) Object.assign(m.body, { x: 4.5, z: 14.5 });
      scene.controls.target.set(8.5, 0.25, 8.5);
      scene.camera.position.set(8.7, 0.7, 9.9);
      scene.controls.update();
    });
    await page.waitForTimeout(600);
    await shot("weapons-rack-full");
  }
  const ok =
    start === 2 &&
    results.includes("put it back") &&
    results.includes("sparks") &&
    results.some((r) => r.startsWith("brought it"));
  console.log(`weapons: ${ok ? "OK" : "FAILED"} (${results.join(", ")})`);
}

/**
 * The ballista and the cannon (`--only siege`, DECISIONS.md 101): a figure
 * fires each; the shot hits a character standing in the way, which is
 * knocked along the shot.
 */
/**
 * How far a shot flies with nobody in the way (`--only siegerange`): it
 * should go on until it lands, hits something or leaves the world.
 */
/**
 * Moving the view with the keys (`--only pan`, DECISIONS.md 126): holding W
 * for a second moves it a few cells, steadily (not 20 a second, and not in
 * fits and starts), and a tap only nudges it.
 */
async function panKeys(page) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => !!window.__hub, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  await page.mouse.click(5, 400); // focus the page (on the sky, not a button)
  const at = () => page.evaluate(() => window.__hub.scene.controls.target.toArray());
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const a = await at();
  await page.keyboard.down("w");
  const marks = [];
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(200);
    marks.push(dist(await at(), a));
  }
  await page.keyboard.up("w");
  await page.waitForTimeout(200);
  const held = dist(await at(), a);
  const b = await at();
  await page.keyboard.press("d");
  await page.waitForTimeout(200);
  const tap = dist(await at(), b);
  const steps = marks.map((m, i) => m - (marks[i - 1] ?? 0));
  const steady = steps.slice(1).every((s) => s > 0.2);
  const ok = held > 1 && held < 10 && tap < 0.5 && steady;
  console.log(
    `pan keys: ${ok ? "OK" : "FAILED"} (W held 1 s: ${held.toFixed(2)} cells, by 0.2 s ${steps.map((s) => s.toFixed(2)).join(" ")}; a tap of D: ${tap.toFixed(2)})`,
  );
}

async function siegeRange(page, shot, saveText) {
  const pieces = [
    { item: "fantasy.ballista", x: 4, y: 0, z: 8, rot: 0 },
    { item: "fantasy.cannon", x: 4, y: 0, z: 16, rot: 0 },
    { item: "characters.gamer", x: 4, y: 0, z: 12, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  await page.waitForTimeout(1500);
  const out = [];
  let ok = true;
  for (const machine of ["fantasy.ballista", "fantasy.cannon"]) {
    await page.evaluate((id) => window.__hub.creatures.devUse(id), machine);
    let first = null;
    let last = null;
    for (let t = 0; t < 80; t++) {
      await page.waitForTimeout(150);
      const s = await page.evaluate(() =>
        window.__hub.creatures.shots.shots.map((s) => ({
          x: s.p.x,
          y: s.p.y,
          z: s.p.z,
          stopped: s.stopped,
          why: s.why,
          start: s.fired.from.x,
        })),
      );
      const cur = s.at(-1);
      if (!cur) continue;
      first ??= cur;
      last = cur;
      if (cur.stopped >= 0) break;
    }
    // Nothing in the way: it should fly well out, not stop by its machine.
    ok &&= !!last && Math.hypot(last.x - first.x, last.z - first.z) > 15;
    if (!last) out.push(`${machine.split(".")[1]}: didn't fire`);
    else
      out.push(
        `${machine.split(".")[1]}: flew ${Math.hypot(last.x - first.x, last.z - first.z).toFixed(1)} cells, stopped by ${last.why || "nothing"} at ${last.x.toFixed(1)},${last.y.toFixed(2)},${last.z.toFixed(1)}`,
      );
    await page.waitForTimeout(3000);
  }
  console.log(`siege range: ${ok ? "OK" : "FAILED"} (${out.join("; ")})`);
}

async function siege(page, shot, saveText) {
  const pieces = [
    { item: "fantasy.ballista", x: 6, y: 0, z: 8, rot: 0 },
    { item: "fantasy.cannon", x: 6, y: 0, z: 16, rot: 0 },
    { item: "characters.gamer", x: 6, y: 0, z: 10, rot: 0 },
    { item: "characters.villager_b", x: 11, y: 0, z: 8, rot: 0 },
    { item: "characters.knight", x: 8, y: 0, z: 14, rot: 0 },
    { item: "characters.robot", x: 6, y: 0, z: 20, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  // Nobody off to use anything of its own accord (they may already be on the way).
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    c.devCalm = true;
    for (const m of c.movers.values()) if (m.visit) c.leaveMachine(m);
  });
  await page.waitForTimeout(1500);
  const results = [];
  let ok = true;
  for (const [machine, target, at, look] of [
    ["fantasy.ballista", "characters.villager_b", { x: 11.5, z: 8.5 }, [9.5, 8.5, 9.5, 2.6, 12.6]],
    ["fantasy.cannon", "characters.robot", { x: 6.5, z: 20.5 }, [6.5, 18.6, 10.6, 2.6, 18.6]],
  ]) {
    await page.evaluate(([x, z, cx, cy, cz]) => {
      const { scene } = window.__hub;
      scene.controls.target.set(x, 0.3, z);
      scene.camera.position.set(cx, cy, cz);
      scene.controls.update();
    }, look);
    // The target stands still where the shot goes.
    const still = () =>
      page.evaluate(
        ([id, at]) => {
          const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === id);
          if (!m || m.knock || m.say?.text === "😵") return;
          Object.assign(m.body, { x: at.x, z: at.z });
          m.goal = [];
          m.idle = 100;
          m.v = 0;
        },
        [target, at],
      );
    await still();
    await page.evaluate((id) => window.__hub.creatures.devUse(id), machine);
    let hit = null;
    let flying = false;
    for (let t = 0; t < 60 && !hit; t++) {
      await page.waitForTimeout(200);
      await still();
      const st = await page.evaluate(
        (id) => ({
          m: window.__hub.creatures.debugState().find((m) => m.id === id),
          shots: window.__hub.creatures.shots.shots
            .filter((s) => s.stopped < 0)
            .map((s) => `${s.fired.kind} ${s.p.x.toFixed(2)},${s.p.y.toFixed(2)},${s.p.z.toFixed(2)}`),
        }),
        target,
      );
      if (st.shots.length && !flying) {
        flying = true;
        await shot(`siege-${machine.split(".")[1]}-fire`);
      }
      if (st.m?.say === "😵") hit = st.m;
    }
    await page.waitForTimeout(700);
    const after = await page.evaluate(
      (id) => window.__hub.creatures.debugState().find((m) => m.id === id),
      target,
    );
    await shot(`siege-${machine.split(".")[1]}-hit`);
    const moved = Math.hypot(after.x - at.x, after.z - at.z);
    const along = machine === "fantasy.ballista" ? after.x - at.x : after.z - at.z;
    const good = !!hit && along > 0.4;
    ok &&= good;
    results.push(
      `${machine.split(".")[1]}: ${hit ? `hit ${target.split(".")[1]}, knocked ${along.toFixed(2)} along (${moved.toFixed(2)} in all)` : flying ? "missed" : "didn't fire"}`,
    );
  }
  console.log(`siege: ${ok ? "OK" : "FAILED"} (${results.join("; ")})`);
}

/**
 * Fighting (`--only battle`, DECISIONS.md 135): two sides meet on open
 * ground, with a weapon rack by the light side. Watches for blows and
 * arrows landing, someone knocked out and then back at its home, a
 * fighter with a weapon, and bystanders left alone. Then a cannon knocks
 * out a villager, who comes back too.
 */
async function battle(page, shot, saveText) {
  const pieces = [
    { item: "spooky.zombie", x: 10, y: 0, z: 12, rot: 0 },
    { item: "spooky.skeleton", x: 10, y: 0, z: 14, rot: 0 },
    { item: "characters.wizard_purple", x: 9, y: 0, z: 13, rot: 0 },
    { item: "characters.knight", x: 14, y: 0, z: 12, rot: 0 },
    { item: "characters.archer", x: 16, y: 0, z: 14, rot: 0 },
    { item: "characters.guard", x: 14, y: 0, z: 15, rot: 0 },
    { item: "fantasy.weapon_rack", x: 15, y: 0, z: 10, rot: 0 },
    { item: "characters.villager_a", x: 12, y: 0, z: 19, rot: 0 },
    { item: "fantasy.cannon", x: 4, y: 0, z: 22, rot: 0 },
    { item: "characters.worker", x: 6, y: 0, z: 21, rot: 0 },
    { item: "characters.villager_c", x: 4, y: 0, z: 26, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(12.5, 0.3, 13.5);
    scene.camera.position.set(12.5, 6, 21);
    scene.controls.update();
  });
  const seen = {
    hurt: new Set(),
    down: new Map(),
    back: new Set(),
    arrows: 0,
    magic: 0,
    armed: new Set(),
    bystanderHurt: false,
  };
  let pictured = { fight: false, down: false, back: false, archer: false };
  for (let t = 0; t < 150; t++) {
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => ({
      ms: window.__hub.creatures.debugState(),
      shots: window.__hub.creatures.shots.shots.filter((s) => s.stopped < 0).map((s) => s.fired.kind),
    }));
    seen.arrows += st.shots.filter((k) => k === "arrow").length ? 1 : 0;
    seen.magic += st.shots.filter((k) => k === "magic").length ? 1 : 0;
    for (const m of st.ms) {
      if (m.hp !== null && m.hp < m.maxHp) {
        if (m.side) seen.hurt.add(m.id);
        else if (m.id === "characters.villager_a") seen.bystanderHurt = true;
      }
      if (m.carry && m.side) seen.armed.add(`${m.id} ${m.carry}`);
      if (m.down >= 0 && !seen.down.has(m.id)) seen.down.set(m.id, m.home);
      if (m.down < 0 && seen.down.has(m.id) && !seen.back.has(m.id)) {
        const h = seen.down.get(m.id);
        if (Math.hypot(m.x - h.x - 0.5, m.z - h.z - 0.5) < 0.8) seen.back.add(m.id);
      }
    }
    if (!pictured.fight && (st.shots.length || seen.hurt.size)) {
      pictured.fight = true;
      await shot("battle-fight");
    }
    if (!pictured.archer && st.shots.includes("arrow")) {
      pictured.archer = true;
      const a = st.ms.find((m) => m.id === "characters.archer");
      // From in front of it, a little to its right (the bow hand).
      await page.evaluate(
        ([x, z, yaw]) => {
          const { scene } = window.__hub;
          scene.controls.target.set(x, 0.4, z);
          const fx = Math.sin(yaw),
            fz = Math.cos(yaw);
          scene.camera.position.set(x + fx * 1.5 - fz * 0.8, 1.0, z + fz * 1.5 + fx * 0.8);
          scene.controls.update();
        },
        [a.x, a.z, a.yaw],
      );
      await page.waitForTimeout(100);
      await shot("battle-archer");
      await page.evaluate(() => {
        const { scene } = window.__hub;
        scene.controls.target.set(12.5, 0.3, 13.5);
        scene.camera.position.set(12.5, 6, 21);
        scene.controls.update();
      });
    }
    if (!pictured.down && st.ms.some((m) => m.down > 0.5 && m.down < 1.5)) {
      pictured.down = true;
      await shot("battle-down");
    }
    if (seen.back.size && seen.arrows && seen.hurt.size >= 3 && t > 40) break;
  }
  await shot("battle-after");
  // The cannon at a villager (everyone else told to keep the peace meanwhile, and
  // off what they were using: the villager had now and then gone to the cannon itself).
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    c.devCalm = true;
    for (const m of c.movers.values()) if (m.visit) c.leaveMachine(m);
  });
  await page.waitForTimeout(500);
  const target = "characters.villager_c";
  const still = () =>
    page.evaluate((id) => {
      const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === id);
      if (!m || m.knock || m.fight?.down >= 0) return;
      Object.assign(m.body, { x: 4.5, z: 26.5 });
      m.goal = [];
      m.idle = 100;
      m.v = 0;
    }, target);
  await still();
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(4.5, 0.3, 24.5);
    scene.camera.position.set(8.5, 3.5, 27.5);
    scene.controls.update();
  });
  const gunner = await page.evaluate(() =>
    window.__hub.creatures.devUse("fantasy.cannon", "characters.worker"),
  );
  const workerWas = gunner
    ? ""
    : JSON.stringify(
        await page.evaluate(() => {
          const c = window.__hub.creatures;
          const w = c.debugState().find((m) => m.id === "characters.worker");
          const l = [...c.props.live.values()].find((l) => l.item.id === "fantasy.cannon");
          return { w, cannon: l && { taken: l.taken, play: l.play, piece: l.piece } };
        }),
      );
  let cannon = `didn't fire (${gunner ?? "nobody"} sent ${workerWas})`;
  let shotDown = false;
  for (let t = 0; t < 240; t++) {
    await page.waitForTimeout(250);
    await still();
    // A miss now and then (Firefox's slower headless frames): fire again.
    if (!shotDown && t % 60 === 59)
      await page.evaluate(() => window.__hub.creatures.devUse("fantasy.cannon", "characters.worker"));
    const m = await page.evaluate(
      (id) => window.__hub.creatures.debugState().find((m) => m.id === id),
      target,
    );
    if (process.env.BATTLE_TRACE && t % 4 === 0)
      console.log(
        "  ",
        JSON.stringify(
          await page.evaluate(() =>
            window.__hub.creatures
              .debugState()
              .filter((m) => /worker|villager_c/.test(m.id))
              .map((m) => [m.id, m.x.toFixed(1), m.z.toFixed(1), m.visit, m.down, m.say]),
          ),
        ),
        await page.evaluate(() =>
          window.__hub.creatures.shots.shots.map((s) => s.why || s.fired.kind).join(","),
        ),
      );
    if (m.down >= 0 && !shotDown) {
      shotDown = true;
      cannon = "knocked out";
      await page.waitForTimeout(600);
      await shot("battle-cannon");
    }
    if (shotDown && m.down < 0) {
      cannon =
        Math.hypot(m.x - 4.5, m.z - 26.5) < 0.8
          ? "knocked out, back home"
          : `back at ${m.x.toFixed(1)},${m.z.toFixed(1)}?`;
      break;
    }
  }
  // Fighting switched off in Settings (DECISIONS.md 136): 10 s with the two sides near, nobody hurt or after anyone.
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    c.devCalm = false;
    c.peace = true;
  });
  let peace = "kept";
  const hpAt = async () =>
    page.evaluate(() =>
      window.__hub.creatures
        .debugState()
        .filter((m) => m.side)
        .map((m) => [m.id, m.hp, m.target]),
    );
  await page.waitForTimeout(1500); // arrows and spells already in the air land first
  let before = await hpAt();
  for (let t = 0; t < 40 && peace === "kept"; t++) {
    await page.waitForTimeout(250);
    const now = await hpAt();
    for (const [id, hp, target] of now) {
      const was = before.find((b) => b[0] === id);
      if (target) peace = `${id} went after ${target}`;
      else if (was && hp < was[1] - 0.01) peace = `${id} was hurt`;
    }
    before = now;
  }
  await page.evaluate(() => (window.__hub.creatures.peace = false));
  const ok =
    seen.hurt.size >= 3 &&
    seen.down.size >= 1 &&
    seen.back.size >= 1 &&
    seen.arrows > 0 &&
    !seen.bystanderHurt &&
    cannon === "knocked out, back home" &&
    peace === "kept";
  console.log(
    `battle: ${ok ? "OK" : "FAILED"} (hurt: ${[...seen.hurt].join(", ")}; down: ${[...seen.down.keys()].join(", ") || "none"}; back home: ${[...seen.back].join(", ") || "none"}; arrows ${seen.arrows ? "yes" : "no"}, spells ${seen.magic ? "yes" : "no"}; armed: ${[...seen.armed].join(", ") || "nobody"}; villager ${seen.bystanderHurt ? "HURT" : "left alone"}; cannon: ${cannon}; fighting off: ${peace})`,
  );
}

/**
 * Fighting in a busy world (`--only brawl`, DECISIONS.md 136): both whole
 * sides, villagers, a pond with two boats, beds, seats, a campfire, two
 * weapon racks, an anvil, a robot arm on a belt and the siege engines, all
 * close together, for 90 s. Fails on anyone down for good, lost (fallen
 * out, no position), fighting from a bed, seat, boat or arm, or standing
 * frozen with a foe for 20 s. Also says how many frames a second it drew.
 */
async function brawl(page, shot, saveText) {
  const W = 32;
  // A pond: x 2..9, z 2..9.
  const ground = [...Array(W * W)].map((_, i) => {
    const x = i % W,
      z = Math.floor(i / W);
    return x >= 2 && x <= 9 && z >= 2 && z <= 9 ? "w" : "g";
  });
  const P = (item, x, z, rot = 0) => ({ item, x, y: 0, z, rot });
  const pieces = [
    P("tech.rowboat", 3, 4),
    P("fantasy.pirate_ship", 6, 7),
    P("home.bed", 12, 4),
    P("nature.camp_tent", 15, 4),
    P("home.sofa", 18, 4),
    P("spooky.bench", 21, 4),
    P("nature.campfire", 16, 8),
    P("fantasy.weapon_rack", 12, 12),
    P("fantasy.weapon_rack", 22, 12),
    P("nature.anvil", 14, 12),
    P("tech.robot_arm", 17, 16),
    ...[18, 19, 20, 21].map((x) => P("tech.conveyor", x, 16)),
    P("fantasy.catapult", 12, 20),
    P("fantasy.cannon", 20, 22),
    P("fantasy.ballista", 24, 20),
    P("city.arcade_machine", 24, 8),
    // Dark side to the west, light to the east, villagers between.
    P("characters.wizard_purple", 11, 9),
    P("spooky.skeleton", 12, 14),
    P("spooky.vampire", 11, 17),
    P("spooky.zombie", 13, 22),
    P("characters.orc", 12, 25),
    P("characters.pirate", 10, 11),
    P("characters.knight", 22, 9),
    P("characters.wizard_blue", 23, 14),
    P("characters.hero", 22, 18),
    P("characters.guard", 24, 24),
    P("characters.archer", 25, 11),
    P("characters.villager_a", 17, 11),
    P("characters.villager_b", 16, 15),
    P("characters.worker", 19, 20),
    P("characters.villager_c", 18, 25),
  ];
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [saveText, pieces, ground.join("")],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(16, 0.3, 14);
    scene.camera.position.set(16, 16, 32);
    scene.controls.update();
  });
  const problems = new Set();
  const downSince = new Map();
  const still = new Map();
  const seen = {
    out: new Set(),
    back: 0,
    aboard: new Set(),
    slept: new Set(),
    sat: new Set(),
    lifted: 0,
    hurt: new Set(),
  };
  const fps = [];
  let pictured = false;
  for (let t = 0; t < 180; t++) {
    const frames = await page.evaluate(
      () =>
        new Promise((done) => {
          let n = 0;
          const t0 = performance.now();
          const tick = () =>
            performance.now() - t0 < 500 ? (n++, requestAnimationFrame(tick)) : done(n * 2);
          requestAnimationFrame(tick);
        }),
    );
    fps.push(frames);
    const ms = await page.evaluate(() => window.__hub.creatures.debugState());
    const now = t * 0.5;
    for (const m of ms) {
      if (![m.x, m.y, m.z].every(Number.isFinite)) problems.add(`${m.id} has no position`);
      else if (m.y < -1) problems.add(`${m.id} fell out of the world`);
      if (m.aboard) seen.aboard.add(m.id);
      if (m.sleeping) seen.slept.add(m.id);
      if (m.sitting) seen.sat.add(m.id);
      if (m.lift) seen.lifted++;
      if (!m.side) continue;
      if (m.hp < m.maxHp) seen.hurt.add(m.id);
      if (m.down >= 0) {
        if (!downSince.has(m.id)) {
          downSince.set(m.id, now);
          seen.out.add(m.id);
          // Game time, not the clock: slow drawing runs the game slower (a knock-out is 5.2 s).
        } else if (m.down > 7) problems.add(`${m.id} down for good`);
      } else if (downSince.has(m.id)) {
        downSince.delete(m.id);
        seen.back++;
      }
      if (m.target && (m.sleeping || m.sitting || m.aboard || m.lift || m.ride))
        problems.add(
          `${m.id} fighting while ${m.sleeping ? "asleep" : m.sitting ? "seated" : m.aboard ? "in a boat" : m.lift ? "held by the arm" : "in a catapult"}`,
        );
      const s = still.get(m.id);
      if (m.target && m.down < 0 && s && Math.hypot(s.x - m.x, s.z - m.z) < 0.05) {
        if (now - s.t > 20) problems.add(`${m.id} frozen beside ${m.target}`);
      } else still.set(m.id, { x: m.x, z: m.z, t: now });
    }
    if (!pictured && seen.out.size) {
      pictured = true;
      await shot("brawl");
    }
  }
  await shot("brawl-after");
  fps.sort((a, b) => a - b);
  const ok = !problems.size && seen.out.size >= 2 && seen.back >= 1;
  console.log(
    `brawl: ${ok ? "OK" : "FAILED"} (${problems.size ? [...problems].join("; ") + "; " : ""}hurt ${seen.hurt.size}, knocked out ${seen.out.size}, back ${seen.back}; also seen: in a boat ${[...seen.aboard].join(", ") || "nobody"}, asleep ${[...seen.slept].join(", ") || "nobody"}, seated ${[...seen.sat].join(", ") || "nobody"}; frames a second ${fps[Math.floor(fps.length / 2)]} median, ${fps[Math.floor(fps.length / 10)]} low)`,
  );
}

/**
 * Fighters see and find their way (`--only sight`, DECISIONS.md 137): a
 * knight and a zombie 4 cells apart. With a castle wall between, neither
 * goes after the other. With a gate in the wall on their line, they see
 * each other through it and fight. With water between and a land crossing
 * 4 cells along, they see each other and the knight walks round by it.
 */
async function sight(page, shot, saveText) {
  const run = async (kind) => {
    const pieces = [
      { item: "characters.knight", x: 10, y: 0, z: 10, rot: 0 },
      { item: "spooky.zombie", x: 10, y: 0, z: 14, rot: 0 },
    ];
    if (kind !== "water")
      for (let x = 4; x <= 20; x++)
        pieces.push({
          item: kind === "gate" && x === 10 ? "fantasy.castle_gate" : "fantasy.castle_wall",
          x,
          y: 0,
          z: 12,
          rot: 0,
        });
    const ground = [...Array(32 * 32)]
      .map((_, i) => {
        const x = i % 32,
          z = Math.floor(i / 32);
        return kind === "water" && z === 12 && x >= 2 && x <= 22 && x !== 14 ? "w" : "g";
      })
      .join("");
    const text = await page.evaluate(
      ([saveText, pieces, ground]) => {
        const s = JSON.parse(saveText);
        const w = s.worlds.find((w) => w.id === s.activeWorldId);
        w.pieces = pieces;
        w.ground = ground;
        return JSON.stringify(s);
      },
      [saveText, pieces, ground],
    );
    await page.addInitScript(
      (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
      text,
    );
    await page.goto("about:blank");
    await page.goto(BASE + "?dev&time=12#/");
    await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
    await page.evaluate(() => {
      const { scene } = window.__hub;
      scene.controls.target.set(12, 0.3, 12.5);
      scene.camera.position.set(12, 9, 21);
      scene.controls.update();
    });
    let after = null,
      hurt = false,
      wet = false,
      crossed = null;
    for (let t = 0; t < (kind === "wall" ? 48 : 100); t++) {
      await page.waitForTimeout(250);
      const ms = await page.evaluate(() => window.__hub.creatures.debugState().filter((m) => m.side));
      for (const m of ms) {
        if (m.target && !after) after = `${m.id} after ${m.target.split(".")[1]} at ${t / 4}s`;
        if (m.hp < m.maxHp) hurt = true;
        if (kind === "water" && m.z > 12 && m.z < 13 && !crossed)
          crossed = `${m.id.split(".")[1]} at x ${m.x.toFixed(1)}`;
        if (kind === "water" && m.z > 12 && m.z < 13 && Math.floor(m.x) !== 14) wet = true;
      }
      if (kind !== "wall" && hurt) break;
    }
    await shot(`sight-${kind}`);
    return { after, hurt, wet, crossed };
  };
  const wall = await run("wall");
  const gate = await run("gate");
  const water = await run("water");
  const ok = !wall.after && gate.after && gate.hurt && water.after && water.hurt && !water.wet;
  console.log(
    `sight: ${ok ? "OK" : "FAILED"} (wall: ${wall.after ?? "nobody went after anyone"}; gate: ${gate.after ?? "nobody noticed"}, ${gate.hurt ? "fought" : "no blows"}; water: ${water.after ?? "nobody noticed"}, crossed ${water.crossed ?? "nowhere"}${water.wet ? " (IN THE WATER)" : ""}, ${water.hurt ? "fought" : "no blows"})`,
  );
}

/**
 * The robot arm (`--only arm`, DECISIONS.md 102): it lifts a figure standing
 * beside it onto the conveyor on its other side, which carries it off.
 */
/**
 * A robot arm left to itself (`--only armwild`, DECISIONS.md 128): Oopi (a
 * hopper) starts a few cells off, nobody nudges anything; within 90 s it
 * should come to the arm and be lifted onto the belt.
 */
async function armWild(page, shot, saveText) {
  const pieces = [
    { item: "tech.robot_arm", x: 10, y: 0, z: 10, rot: 0 },
    ...[11, 12, 13, 14].map((x) => ({ item: "tech.conveyor", x, y: 0, z: 10, rot: 0 })),
    { item: "characters.oopi", x: 7, y: 0, z: 13, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  const t0 = Date.now();
  let when = null;
  while (Date.now() - t0 < 90000 && when === null) {
    await page.waitForTimeout(500);
    const lifted = await page.evaluate(() =>
      [...window.__hub.creatures.movers.values()].some((m) => m.item.id === "characters.oopi" && m.lift),
    );
    if (lifted) when = (Date.now() - t0) / 1000;
    if (process.env.ARM_TRACE)
      console.log(
        await page.evaluate(() => {
          const c = window.__hub.creatures;
          const m = [...c.movers.values()].find((m) => m.item.id === "characters.oopi");
          return `  ${m.body.x.toFixed(2)},${m.body.y.toFixed(2)},${m.body.z.toFixed(2)} wait ${JSON.stringify(m.armWait)} goals ${m.goal.length} idle ${m.idle.toFixed(1)} ground ${m.onGround} visit ${!!m.visit} talk ${m.talk} jobs ${c.armJobs.size}`;
        }),
      );
  }
  if (when !== null) {
    await page.waitForTimeout(1500);
    await shot("armwild-lift");
  }
  console.log(
    `arm left alone: ${when !== null ? `OK (Oopi lifted after ${when.toFixed(0)} s)` : "FAILED (not lifted in 90 s)"}`,
  );
}

async function arm(page, shot, saveText) {
  const pieces = [
    { item: "tech.robot_arm", x: 10, y: 0, z: 10, rot: 0 },
    ...[11, 12, 13, 14].map((x) => ({ item: "tech.conveyor", x, y: 0, z: 10, rot: 0 })),
    { item: "characters.villager_b", x: 9, y: 0, z: 10, rot: 0 },
  ];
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
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { scene, creatures } = window.__hub;
    creatures.devCalm = true;
    scene.controls.target.set(11, 0.8, 10.5);
    scene.camera.position.set(11.5, 2.6, 15);
    scene.controls.update();
  });
  // It stands beside the arm, to be picked up.
  const still = () =>
    page.evaluate(() => {
      const m = [...window.__hub.creatures.movers.values()][0];
      if (m.lift || window.__hub.creatures.armJobs.size) return;
      Object.assign(m.body, { x: 9.5, z: 10.5 });
      m.goal = [];
      m.idle = 30;
    });
  let lifted = null;
  let shotLift = false;
  let released = null;
  for (let t = 0; t < 120 && !released; t++) {
    await still();
    await page.waitForTimeout(250);
    const m = (await page.evaluate(() => window.__hub.creatures.debugState()))[0];
    if (m.lift && !lifted) lifted = m;
    if (m.lift && !shotLift && m.y > 0.8) {
      shotLift = true;
      await shot("arm-lift");
    }
    if (lifted && !m.lift) released = m;
  }
  await page.waitForTimeout(2000);
  const after = (await page.evaluate(() => window.__hub.creatures.debugState()))[0];
  await shot("arm-belt");
  const carried = released ? after.x - released.x : 0;
  const ok =
    !!lifted &&
    shotLift &&
    !!released &&
    Math.abs(released.z - 10.5) < 0.6 &&
    released.x > 10.6 &&
    carried > 0.5;
  console.log(
    `arm: ${ok ? "OK" : "FAILED"} (${lifted ? "lifted" : "not lifted"}${shotLift ? ", up high" : ""}${released ? `, let go at ${released.x.toFixed(2)},${released.y.toFixed(2)},${released.z.toFixed(2)}, carried ${carried.toFixed(2)} east` : ", not let go"})`,
  );
}

/**
 * Boats with a crew (`--only boats`, DECISIONS.md 103): a rowboat and the
 * pirate ship wait moored at a pond's edge; a character boards each, it
 * sails, then lands its crew at a shore and waits again.
 */
/**
 * Landing among props (`--only boatprops`, DECISIONS.md 129): a pond whose
 * shore is lined with barrels but for two gaps. Each time the boat comes
 * ashore its crew must step off into a gap, never into a barrel.
 */
async function boatProps(page, shot, saveText) {
  const W = 32;
  const ground = [...Array(W * W)].map((_, i) => {
    const x = i % W,
      z = Math.floor(i / W);
    return x >= 8 && x <= 13 && z >= 6 && z <= 11 ? "w" : "g";
  });
  const gaps = new Set(["7,8", "14,10"]);
  const barrels = [];
  for (let x = 7; x <= 14; x++)
    for (let z = 5; z <= 12; z++) {
      const shore = x === 7 || x === 14 || z === 5 || z === 12;
      if (shore && !gaps.has(`${x},${z}`)) barrels.push({ item: "basic.barrel", x, y: 0, z, rot: 0 });
    }
  const pieces = [
    ...barrels,
    { item: "tech.rowboat", x: 8, y: 0, z: 8, rot: 0 },
    { item: "characters.villager_b", x: 5, y: 0, z: 8, rot: 0 },
  ];
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [saveText, pieces, ground.join("")],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  const blocked = new Set(barrels.map((b) => `${b.x},${b.z}`));
  const landings = [];
  let ok = true;
  for (let trip = 0; trip < 3; trip++) {
    await page.evaluate(() => window.__hub.creatures.devUse("tech.rowboat"));
    let aboard = false;
    for (let t = 0; t < 60 && !aboard; t++) {
      await page.waitForTimeout(400);
      aboard = await page.evaluate(
        () =>
          window.__hub.creatures.debugState().find((m) => m.id === "characters.villager_b")?.aboard ===
          "tech.rowboat",
      );
    }
    if (!aboard) {
      landings.push("didn't board");
      ok = false;
      break;
    }
    await page.waitForTimeout(2500);
    await page.evaluate(() => {
      const boat = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "tech.rowboat");
      boat.crewT = 0;
      boat.goal = [];
      boat.idle = 0;
    });
    let off = null;
    for (let t = 0; t < 80 && !off; t++) {
      await page.waitForTimeout(400);
      const m = await page.evaluate(() =>
        window.__hub.creatures.debugState().find((m) => m.id === "characters.villager_b"),
      );
      if (!m.aboard) off = m;
    }
    if (!off) {
      landings.push("didn't land");
      ok = false;
      break;
    }
    const cell = `${Math.floor(off.x)},${Math.floor(off.z)}`;
    const good = !blocked.has(cell) && off.y < 0.2;
    ok &&= good;
    landings.push(`${cell}${good ? "" : " (IN A BARREL)"}`);
    if (trip === 0) await shot("boatprops-landed");
    await page.waitForTimeout(5000);
  }
  console.log(`boat among props: ${ok ? "OK" : "FAILED"} (landed at ${landings.join("; ")})`);
}

/** Puts `pieces` on `ground` in the active world and opens the hub (dev, midday). */
async function openWorld(page, saveText, pieces, ground) {
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [saveText, pieces, ground],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
}

/**
 * Siege engines in a fight (`--only volley`, DECISIONS.md 140) and the
 * knock-out (138): an orc beside a cannon, a knight in front of it and off
 * to one side, a villager well off the line. The orc should man the
 * cannon, turn it and fire; the knight reels and fades (pictures), and is
 * back home later. The villager must be left alone. Then the same with a
 * ballista, and a villager straight in its line: the gunner must hold fire.
 */
async function volley(page, shot, saveText) {
  const W = 32;
  const P = (item, x, z, rot = 0) => ({ item, x, y: 0, z, rot });
  const st = () => page.evaluate(() => window.__hub.creatures.debugState());
  const look = (x, z, d) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.3, z);
        scene.camera.position.set(x + d * 0.6, d * 0.7, z + d);
        scene.controls.update();
      },
      [x, z, d],
    );
  const out = [];
  let ok = true;
  // 1. The cannon (its muzzle +z), the knight 7 ahead and 2 aside.
  await openWorld(
    page,
    saveText,
    [
      P("fantasy.cannon", 10, 10),
      P("characters.orc", 9, 9),
      P("characters.knight", 12, 17),
      P("characters.villager_a", 4, 16),
    ],
    "g".repeat(W * W),
  );
  await look(11, 14, 7);
  let manned = false,
    knightDown = null,
    villager = false,
    pics = 0,
    back = false;
  for (let t = 0; t < 100 && !back; t++) {
    await page.waitForTimeout(150);
    const ms = await st();
    const orc = ms.find((m) => m.id === "characters.orc");
    const k = ms.find((m) => m.id === "characters.knight");
    const v = ms.find((m) => m.id === "characters.villager_a");
    if (orc.gun) manned = true;
    if (v.down >= 0) villager = true;
    if (k.down >= 0 && !knightDown) {
      knightDown = { x: k.x, z: k.z, t };
      await look(k.x, k.z, 3.5);
    }
    if (k.down >= 0 && pics < 4) {
      // Each picture at a set time into it (taking one takes a while).
      for (const at of [0.25, 0.65, 1.0, 1.35]) {
        await page.evaluate((at) => {
          const m = [...window.__hub.creatures.movers.values()].find(
            (m) => m.item.id === "characters.knight",
          );
          m.fight.down = at;
        }, at);
        await page.waitForTimeout(30);
        await shot(`volley-knockout-${pics++}`);
      }
    }
    if (knightDown && k.down < 0) back = true;
  }
  const good1 = manned && !!knightDown && !villager;
  ok &&= good1;
  out.push(
    `cannon: ${manned ? "manned" : "NOT MANNED"}, knight ${knightDown ? "knocked out" : "NOT HIT"}${back ? ", back home" : ""}, villager ${villager ? "HIT" : "left alone"}`,
  );
  // 2. A ballista (its bolt +x), a knight ahead, a villager straight between.
  await openWorld(
    page,
    saveText,
    [
      P("fantasy.ballista", 10, 10),
      P("characters.orc", 10, 11),
      P("characters.villager_b", 14, 10),
      P("characters.knight", 18, 10),
    ],
    "g".repeat(W * W),
  );
  // The villager and the knight stay where they are (else the knight walks
  // off the line, and then firing is right).
  const hold = () =>
    page.evaluate(() => {
      const c = window.__hub.creatures;
      for (const [id, x] of [
        ["characters.villager_b", 14.5],
        ["characters.knight", 18.5],
      ]) {
        const m = [...c.movers.values()].find((m) => m.item.id === id);
        if (!m) continue;
        m.body.x = x;
        m.body.z = 10.5;
        m.goal = [];
        m.v = 0;
      }
    });
  await look(13, 11, 7);
  let held = true;
  for (let t = 0; t < 60; t++) {
    await hold();
    await page.waitForTimeout(50);
    const ms = await st();
    if (ms.find((m) => m.id === "characters.orc").gun) held = false;
    if (ms.find((m) => m.id === "characters.villager_b").down >= 0) held = false;
  }
  await shot("volley-hold");
  ok &&= held;
  out.push(`ballista with a villager in the way: ${held ? "held fire" : "FIRED"}`);
  console.log(`volley: ${ok ? "OK" : "FAILED"} (${out.join("; ")})`);
}

/**
 * The ships' deck crew (`--only deckcrew`, DECISIONS.md 139): a pirate ship
 * moored, three figures. The first boards and takes the helm; the other two
 * join and sit on deck; it sails; all three step off on land at the end.
 */
async function deckCrew(page, shot, saveText) {
  const W = 32;
  const ground = [...Array(W * W)]
    .map((_, i) => {
      const x = i % W,
        z = Math.floor(i / W);
      return x >= 8 && x <= 19 && z >= 6 && z <= 17 ? "w" : "g";
    })
    .join("");
  const P = (item, x, z) => ({ item, x, y: 0, z, rot: 0 });
  const who = ["characters.knight", "characters.villager_a", "characters.villager_b"];
  await openWorld(
    page,
    saveText,
    [P("fantasy.pirate_ship", 12, 14), P(who[0], 12, 20), P(who[1], 14, 21), P(who[2], 10, 21)],
    ground,
  );
  await page.evaluate(() => (window.__hub.creatures.devCalm = true));
  const st = () => page.evaluate(() => window.__hub.creatures.debugState());
  const ship = (ms) => ms.find((m) => m.id === "fantasy.pirate_ship");
  await page.evaluate(() => window.__hub.creatures.devUse("fantasy.pirate_ship", "characters.knight"));
  let helm = false;
  for (let t = 0; t < 60 && !helm; t++) {
    await page.waitForTimeout(400);
    helm = ship(await st()).crew === "characters.knight";
  }
  // The others join while it waits (devCalm stops the call; they're sent).
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    const boat = [...c.movers.values()].find((m) => m.item.id === "fantasy.pirate_ship");
    boat.gather = 30;
    boat.idle = 30;
    for (const id of ["characters.villager_a", "characters.villager_b"]) {
      const m = [...c.movers.values()].find((m) => m.item.id === id);
      m.goal = [];
      m.idle = 0;
      c.goBoard(m, undefined, boat);
    }
  });
  let deck = [];
  for (let t = 0; t < 60 && deck.length < 2; t++) {
    await page.waitForTimeout(400);
    deck = ship(await st()).deck;
  }
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    const boat = [...c.movers.values()].find((m) => m.item.id === "fantasy.pirate_ship");
    boat.gather = 0;
    boat.idle = 0;
  });
  await page.waitForTimeout(4000);
  const s = ship(await st());
  await page.evaluate(
    ([x, z]) => {
      const { scene } = window.__hub;
      scene.controls.target.set(x, 0.8, z);
      scene.camera.position.set(x + 1.2, 4.6, z + 1.8);
      scene.controls.update();
    },
    [s.x, s.z],
  );
  await page.waitForTimeout(300);
  await shot("deckcrew-sailing");
  // From the side, at deck height.
  await page.evaluate(() => {
    const boat = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "fantasy.pirate_ship");
    const { scene } = window.__hub;
    const x = boat.body.x,
      z = boat.body.z,
      side = boat.yaw + Math.PI / 2;
    scene.controls.target.set(x, 0.9, z);
    scene.camera.position.set(x + Math.sin(side) * 3.2, 2.2, z + Math.cos(side) * 3.2);
    scene.controls.update();
  });
  await page.waitForTimeout(300);
  await shot("deckcrew-side");
  const sitting = (await st()).filter((m) => m.seat !== null).map((m) => m.clip);
  await page.evaluate(() => {
    const boat = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === "fantasy.pirate_ship");
    boat.crewT = 0;
    boat.goal = [];
    boat.idle = 0;
  });
  let off = null;
  for (let t = 0; t < 100 && !off; t++) {
    await page.waitForTimeout(400);
    const ms = await st();
    if (who.every((id) => !ms.find((m) => m.id === id).aboard)) off = ms.filter((m) => who.includes(m.id));
  }
  const onLand =
    !!off && off.every((m) => ground[Math.floor(m.z) * W + Math.floor(m.x)] === "g" && m.y < 0.2);
  if (off) {
    await page.evaluate(
      ([x, z]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.3, z);
        scene.camera.position.set(x + 3, 4, z + 5);
        scene.controls.update();
      },
      [off[0].x, off[0].z],
    );
    await page.waitForTimeout(300);
    await shot("deckcrew-landed");
  }
  const good = helm && deck.length === 2 && !!off && onLand;
  console.log(
    `deck crew: ${good ? "OK" : "FAILED"} (helm ${helm ? "knight" : "NOBODY"}; deck ${deck.join(", ") || "nobody"}; clips ${sitting.join(", ")}; ${off ? `off at ${off.map((m) => `${m.x.toFixed(1)},${m.z.toFixed(1)}`).join(" ")} ${onLand ? "(land)" : "(NOT ALL ON LAND)"}` : "NOT OFF"})`,
  );
}

async function boats(page, shot, saveText) {
  // A pond: water x 8..19, z 6..17.
  const W = 32;
  const ground = [...Array(W * W)].map((_, i) => {
    const x = i % W,
      z = Math.floor(i / W);
    return x >= 8 && x <= 19 && z >= 6 && z <= 17 ? "w" : "g";
  });
  const pieces = [
    { item: "tech.rowboat", x: 8, y: 0, z: 9, rot: 0 },
    { item: "fantasy.pirate_ship", x: 12, y: 0, z: 14, rot: 0 },
    { item: "characters.villager_b", x: 5, y: 0, z: 9, rot: 0 },
    { item: "characters.knight", x: 12, y: 0, z: 20, rot: 0 },
  ];
  const text = await page.evaluate(
    ([saveText, pieces, ground]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      w.ground = ground;
      return JSON.stringify(s);
    },
    [saveText, pieces, ground.join("")],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  await page.goto("about:blank");
  await page.goto(BASE + "?dev&time=12#/");
  await page.waitForFunction(() => window.__hub?.creatures.count > 0, null, { timeout: 60000 });
  await page.evaluate(() => {
    const c = window.__hub.creatures;
    c.devCalm = true;
    for (const m of c.movers.values()) if (m.visit) c.leaveMachine(m);
  });
  const state = () => page.evaluate(() => window.__hub.creatures.debugState());
  const find = (st, id) => st.find((m) => m.id === id);
  const look = (x, z, d) =>
    page.evaluate(
      ([x, z, d]) => {
        const { scene } = window.__hub;
        scene.controls.target.set(x, 0.3, z);
        scene.camera.position.set(x + d * 0.5, d * 0.8, z + d);
        scene.controls.update();
      },
      [x, z, d],
    );
  const results = [];
  let ok = true;
  for (const [boatId, who, d] of [
    ["tech.rowboat", "characters.villager_b", 3],
    ["fantasy.pirate_ship", "characters.knight", 7],
  ]) {
    const name = boatId.split(".")[1];
    // Moored: it waits.
    const a0 = find(await state(), boatId);
    await page.waitForTimeout(2500);
    const a1 = find(await state(), boatId);
    const waited = Math.hypot(a1.x - a0.x, a1.z - a0.z) < 0.2;
    // A character boards it.
    await page.evaluate((id) => window.__hub.creatures.devUse(id), boatId);
    let boarded = null;
    for (let t = 0; t < 60 && !boarded; t++) {
      await page.waitForTimeout(400);
      const m = find(await state(), who);
      if (process.env.BOAT_TRACE && t % 3 === 0)
        console.log(
          `  ${who} ${m.x.toFixed(2)},${m.z.toFixed(2)} boarding ${m.boarding} goals${m.goals} next ${JSON.stringify(m.next)} stuck${m.stuck.toFixed(1)} idle${m.idle.toFixed(1)}`,
        );
      if (m.aboard === boatId) boarded = find(await state(), boatId);
    }
    let sailed = 0;
    // A rower's arm: how far it turns from where it rests, over the trip
    // (rowing strokes swing it about half a turn each way; once they piled up
    // and spun it round, DECISIONS.md 126).
    let swing = 0;
    const armAngle = () =>
      page.evaluate((id) => {
        const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === id);
        const arm = m?.anim?.object.getObjectByName("arm-right");
        const base = arm?.userData.rowBase;
        return arm && base ? arm.quaternion.angleTo(base) : null;
      }, who);
    if (boarded) {
      // Out on the water: the furthest it gets from where it was boarded in 8 s.
      for (let i = 0; i < 16; i++) {
        await page.waitForTimeout(500);
        const a = await armAngle();
        if (a !== null) swing = Math.max(swing, a);
        const b = find(await state(), boatId);
        sailed = Math.max(sailed, Math.hypot(b.x - boarded.x, b.z - boarded.z));
        if (process.env.BOAT_TRACE)
          console.log(
            `  ${b.x.toFixed(2)},${b.z.toFixed(2)} v${b.v.toFixed(2)} idle${b.idle.toFixed(1)} goals${b.goals} next ${JSON.stringify(b.next)} stuck${b.stuck.toFixed(1)}`,
          );
      }
      const b = find(await state(), boatId);
      await look(b.x, b.z, d);
      await page.waitForTimeout(300);
      await shot(`boats-${name}`);
      // Out long enough: to a shore.
      await page.evaluate((id) => {
        const boat = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === id);
        boat.crewT = 0;
        boat.goal = [];
        boat.idle = 0;
      }, boatId);
    }
    let landed = null;
    for (let t = 0; t < 80 && boarded && !landed; t++) {
      await page.waitForTimeout(400);
      const m = find(await state(), who);
      if (!m.aboard) landed = m;
    }
    let onLand = false;
    if (landed) {
      const cx = Math.floor(landed.x),
        cz = Math.floor(landed.z);
      onLand = ground[cz * W + cx] === "g";
      await look(landed.x, landed.z, d);
      await page.waitForTimeout(1200);
      if (process.env.BOAT_TRACE)
        console.log(
          await page.evaluate((who) => {
            const m = [...window.__hub.creatures.movers.values()].find((m) => m.item.id === who);
            const leg = m.anim.object.getObjectByName("leg-left");
            return `  ${who} clip ${m.anim.clip} v ${m.v.toFixed(2)} onGround ${m.onGround} leg ${leg.quaternion.toArray().map((n) => n.toFixed(2))} carry ${m.carry?.kind}`;
          }, who),
        );
      await shot(`boats-${name}-landed`);
    }
    // And moored again: it waits for the next.
    const c0 = find(await state(), boatId);
    await page.waitForTimeout(3000);
    const c1 = find(await state(), boatId);
    const waits = !c1.crew && Math.hypot(c1.x - c0.x, c1.z - c0.z) < 0.3;
    const calmArms = swing < 1;
    const good = waited && !!boarded && sailed > 0.5 && !!landed && onLand && waits && calmArms;
    ok &&= good;
    results.push(
      `${name}: ${waited ? "waited" : "sailed off alone"}, ${boarded ? `${who.split(".")[1]} boarded` : "nobody boarded"}${boarded ? `, sailed ${sailed.toFixed(1)}` : ""}${swing ? `, arm swung ${swing.toFixed(2)} rad` : ""}${landed ? `, landed at ${landed.x.toFixed(1)},${landed.z.toFixed(1)} ${onLand ? "(land)" : "(WATER)"}` : boarded ? ", didn't land" : ""}${landed ? (waits ? ", waits again" : ", didn't wait") : ""}`,
    );
  }
  console.log(`boats: ${ok ? "OK" : "FAILED"} (${results.join("; ")})`);
}

/**
 * Conversations (`--only talk`, DECISIONS.md 104): pairs that have their own
 * exchange, a figure and an animal, and greetings by the time of day. Each
 * pair is made to meet, and what they say is read from the bubbles.
 */
async function talk(page, shot, saveText) {
  const pieces = [
    { item: "space.astronaut", x: 8, y: 0, z: 8, rot: 0 },
    { item: "space.alien", x: 9, y: 0, z: 8, rot: 0 },
    { item: "creatures.cat", x: 14, y: 0, z: 8, rot: 0 },
    { item: "creatures.dog", x: 15, y: 0, z: 8, rot: 0 },
    { item: "characters.villager_a", x: 20, y: 0, z: 8, rot: 0 },
    { item: "creatures.pig", x: 21, y: 0, z: 8, rot: 0 },
    { item: "characters.police_officer", x: 8, y: 0, z: 14, rot: 0 },
    { item: "characters.pirate", x: 9, y: 0, z: 14, rot: 0 },
    { item: "characters.villager_c", x: 14, y: 0, z: 14, rot: 0 },
    { item: "characters.villager_d", x: 15, y: 0, z: 14, rot: 0 },
    { item: "spooky.ghost", x: 20, y: 0, z: 14, rot: 0 },
    { item: "characters.villager_e", x: 21, y: 0, z: 14, rot: 0 },
  ];
  const pairs = [0, 2, 4, 6, 8, 10].map((i) => [pieces[i].item, pieces[i + 1].item]);
  const text = await page.evaluate(
    ([saveText, pieces]) => {
      const s = JSON.parse(saveText);
      const w = s.worlds.find((w) => w.id === s.activeWorldId);
      w.pieces = pieces;
      return JSON.stringify(s);
    },
    [saveText, pieces],
  );
  await page.addInitScript(
    (t) => location.protocol.startsWith("http") && localStorage.setItem("lg.save", t),
    text,
  );
  const results = [];
  let ok = true;
  for (const [hour, name] of [
    [12, "day"],
    [7, "morning"],
    [23, "night"],
  ]) {
    await page.goto("about:blank");
    await page.goto(BASE + `?dev&time=${hour}#/`);
    await page.waitForFunction((n) => window.__hub?.creatures.count >= n, pieces.length, { timeout: 60000 });
    await page.evaluate(() => (window.__hub.creatures.devCalm = true));
    const said = {};
    for (let round = 0; round < 3; round++) {
      // Each pair face to face, still, then talking.
      await page.evaluate((pairs) => {
        const c = window.__hub.creatures;
        const all = [...c.movers.values()];
        for (const m of all) if (m.visit) c.leaveMachine(m);
        pairs.forEach(([x, y], i) => {
          const a = all.find((m) => m.item.id === x),
            b = all.find((m) => m.item.id === y);
          const cx = 8 + (i % 3) * 6,
            cz = 8 + Math.floor(i / 3) * 6;
          Object.assign(a.body, { x: cx + 0.5, z: cz + 0.5 });
          Object.assign(b.body, { x: cx + 1.3, z: cz + 0.5 });
          for (const m of [a, b]) {
            m.goal = [];
            m.idle = 6;
            m.talk = 0;
            m.cooldown = 0;
            m.say?.el?.remove();
            m.say = null;
          }
          a.yaw = Math.PI / 2;
          b.yaw = -Math.PI / 2;
        });
      }, pairs);
      for (let k = 0; k < pairs.length; k += 2) {
        await page.evaluate(
          ([pairs, k]) => {
            const c = window.__hub.creatures;
            const all = [...c.movers.values()];
            for (const [x, y] of pairs.slice(k, k + 2))
              c.maybeChat(
                all.find((m) => m.item.id === x),
                all.find((m) => m.item.id === y),
              );
          },
          [pairs, k],
        );
        // Read the lines as they come (a third line comes later).
        for (let t = 0; t < 10; t++) {
          await page.waitForTimeout(450);
          const now = await page.evaluate(() =>
            [...window.__hub.creatures.movers.values()]
              .filter((m) => m.say?.el)
              .map((m) => [m.item.id, m.say.text]),
          );
          for (const [id, line] of now) {
            said[id] ??= new Set();
            said[id].add(line);
          }
          if (round === 0 && k === 0 && t === 3) {
            await page.evaluate(() => {
              const { scene } = window.__hub;
              scene.controls.target.set(12, 0.4, 9);
              scene.camera.position.set(12, 6, 16);
              scene.controls.update();
            });
            await page.waitForTimeout(200);
            await shot(`talk-${name}`);
          }
        }
      }
    }
    const lines = Object.fromEntries(Object.entries(said).map(([k, v]) => [k.split(".")[1], [...v]]));
    results.push(`${name}: ${JSON.stringify(lines)}`);
    const all = Object.values(lines).flat();
    // Everyone said something; the cat hissed at the dog; the pig answered the villager with its emoji.
    const good =
      pieces.every((p) => said[p.item]?.size) &&
      lines.cat?.some((l) => l.includes("😾")) &&
      lines.pig?.every((l) => l.startsWith("🐷")) &&
      (name !== "night" || lines.pig.every((l) => /💤|🌙|🥱/.test(l))) &&
      all.every((l) => !l.includes("hub.chatter") && !l.includes("{animal}"));
    ok &&= good;
  }
  console.log(`talk: ${ok ? "OK" : "FAILED"}`);
  for (const r of results) console.log(`  ${r}`);
}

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
  // Cars on the road loop at night: their headlights (DECISIONS.md 86).
  await page.evaluate(() => {
    const { scene } = window.__hub;
    scene.controls.target.set(7, 0, 7);
    scene.camera.position.set(12, 9, 15);
    scene.controls.update();
    scene.render();
  });
  await page.waitForTimeout(800);
  await shot("time-headlights");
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
 * The volume slider under the speaker button (`--only soundpanel`, DECISIONS.md 79):
 * hidden until the mouse is over the button, stays while the mouse moves onto
 * it, sets the Volume setting, and goes away after the mouse leaves.
 */
async function soundPanel(page, shot) {
  await page.goto("about:blank");
  await page.goto(BASE + "?dev#/");
  await page.waitForFunction(() => window.__hub?.scene, null, { timeout: 20000 });
  const panel = page.locator(".hud-sound-panel");
  const shown = () => panel.evaluate((e) => getComputedStyle(e).visibility === "visible");
  const volume = () =>
    page.evaluate(async () => (await import("/src/storage/save.ts")).getSave().settings.volume);
  const hidden0 = !(await shown());
  await page.locator(".hud-sound .hud-btn").hover();
  await page.waitForTimeout(300);
  const onHover = await shown();
  await shot("hud-sound-panel");
  const box = await page.locator(".hud-sound-panel input").boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const onPanel = await shown();
  const v = await volume();
  await page.mouse.move(300, 400, { steps: 3 });
  await page.waitForTimeout(700);
  const gone = !(await shown());
  // Put the volume back for the shots after this one.
  await page.evaluate(async () =>
    (await import("/src/storage/save.ts")).updateSave((s) => void (s.settings.volume = 0.8)),
  );
  const ok = hidden0 && onHover && onPanel && v < 0.5 && gone;
  console.log(
    `sound panel: ${ok ? "OK" : "FAILED"} (hidden ${hidden0}, on hover ${onHover}, on panel ${onPanel}, ` +
      `dragged to ${v}, gone after leaving ${gone})`,
  );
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
      ...Object.fromEntries(Object.entries(R.MACHINES).map(([k, r]) => [`machine-${k}`, r])),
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
  // From the view a world opens at it is all but silent (mix.ts): come in
  // closer over the middle, as a player would to listen.
  await page.evaluate(() => {
    const { scene } = window.__hub;
    const t = scene.controls.target;
    scene.camera.position.set(t.x + 6, 8, t.z + 9);
    scene.controls.update();
    scene.render();
  });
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
/**
 * Building with a finger (part of `--only mobile`, Chrome only: it sends raw
 * touches): a tap places the picked item, a two-finger pinch places nothing
 * and moves the camera, a long press on a piece picks up its item and places
 * nothing, and the bag opens and closes. Returns the problems found.
 */
async function touchBuild(page, dir, name) {
  const out = [];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })),
    });
  const pieces = () =>
    page.evaluate(() =>
      Number(document.querySelector(".hud-plaque-sub")?.textContent?.match(/\d+/)?.[0] ?? -1),
    );
  const camera = () =>
    page.evaluate(() =>
      window.__hub.scene.camera.position
        .toArray()
        .map((v) => v.toFixed(2))
        .join(","),
    );
  const { width: W, height: H } = page.viewportSize();
  await page.locator(".hud-slot").first().tap();
  await page.waitForTimeout(200);
  // A tap on the world: try a few spots until one is free to build on.
  let placedAt = null;
  const before = await pieces();
  for (const [fx, fy] of [
    [0.5, 0.55],
    [0.4, 0.5],
    [0.6, 0.45],
    [0.3, 0.6],
    [0.55, 0.65],
  ]) {
    const x = Math.round(W * fx),
      y = Math.round(H * fy);
    await touch("touchStart", [[x, y]]);
    await page.waitForTimeout(60);
    await touch("touchEnd", []);
    await page.waitForTimeout(250);
    if ((await pieces()) > before) {
      placedAt = [x, y];
      break;
    }
  }
  if (!placedAt) out.push("a tap placed nothing");
  // Two fingers: a pinch. Nothing placed, the camera moves.
  const n1 = await pieces(),
    c1 = await camera();
  const cx = W / 2,
    cy = H / 2;
  await touch("touchStart", [[cx - 40, cy]]);
  await touch("touchStart", [
    [cx - 40, cy],
    [cx + 40, cy],
  ]);
  for (let k = 1; k <= 6; k++) {
    await touch("touchMove", [
      [cx - 40 - k * 15, cy],
      [cx + 40 + k * 15, cy],
    ]);
    await page.waitForTimeout(16);
  }
  await touch("touchEnd", [[cx + 130, cy]]);
  await touch("touchEnd", []);
  await page.waitForTimeout(300);
  if ((await pieces()) !== n1) out.push("a pinch placed or removed a piece");
  if ((await camera()) === c1) out.push("a pinch didn't move the camera");
  await page.screenshot({ path: path.join(dir, `${name}-hub-pinched.png`) });
  // A long press on the piece just placed (after the pinch it may have moved: press where it was put, after a reset).
  if (placedAt) {
    await page.locator(".hud-tool").nth(5).tap(); // reset view
    await page.waitForTimeout(400);
    await page.locator(".hud-slot").nth(1).tap(); // something else in hand
    await page.waitForTimeout(200);
    const n2 = await pieces();
    const label0 = await page.locator(".hud-label").textContent();
    await touch("touchStart", [placedAt]);
    await page.waitForTimeout(750);
    await touch("touchEnd", []);
    await page.waitForTimeout(300);
    const label1 = await page.locator(".hud-label").textContent();
    if ((await pieces()) !== n2) out.push("a long press placed a piece");
    if (label1 === label0) out.push(`a long press picked nothing up (still "${label1}")`);
  }
  // The bag.
  await page.locator(".hud-tool.bag").tap();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, `${name}-hub-bag.png`) });
  if (!(await page.locator(".hud-bag").count())) out.push("the bag didn't open");
  await page.locator(".hud-tool.bag").tap();
  await page.waitForTimeout(400);
  // The ground palette.
  await page.locator(".hud-tool").nth(1).tap();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, `${name}-hub-ground.png`) });
  await page.locator(".hud-tool").nth(1).tap();
  await cdp.detach();
  return out;
}

/**
 * Phones and tablets (`--only mobile`): every screen and the hub at three
 * sizes with touch (a phone upright and on its side, a tablet), shot to
 * shots/mobile. Each page is measured: nothing may scroll sideways or stick
 * out of the screen, and every button must be big enough for a finger
 * (36 px; DECISIONS.md 145).
 */
async function mobile(browser, saveText) {
  const sizes = [
    ["phone", 390, 844],
    ["phoneland", 844, 390],
    ["tablet", 820, 1180],
  ];
  const pages = [["hub", "#/"], ...SCREENS, ["boxes", "#/boxes"]];
  // Three boxes waiting, for the box pile.
  const boxed = JSON.parse(saveText);
  const owned = Object.keys(boxed.inventory);
  boxed.boxes = ["rare", "common", "epic"].map((rarity, k) => ({
    id: `mobile-${k}`,
    tierId: "maths.d1",
    item: owned[k % owned.length],
    qty: 1,
    rarity,
    pity: false,
    bonus: false,
    at: new Date().toISOString(),
  }));
  saveText = JSON.stringify(boxed);
  const onlyPages = process.env.MOBILE_PAGES?.split(",");
  const dir = path.join(OUT, "mobile");
  fs.mkdirSync(dir, { recursive: true });
  let bad = 0;
  for (const [name, width, height] of sizes) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      ...(FIREFOX ? {} : { isMobile: true, deviceScaleFactor: 2 }),
    });
    await context.addInitScript((text) => {
      if (!location.protocol.startsWith("http")) return;
      localStorage.setItem("lg.save", text);
      localStorage.setItem("lg.fullres", "1");
    }, saveText);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    for (const [pname, hash] of pages) {
      if (onlyPages && !onlyPages.includes(pname)) continue;
      await page.goto("about:blank");
      await page.goto(BASE + "?dev&touch=1" + hash);
      await page.waitForTimeout(pname === "hub" ? 3000 : 1400);
      const check = async (shotName) => {
        const m = await page.evaluate(() => {
          const W = window.innerWidth,
            H = window.innerHeight;
          const out = [];
          const se = document.scrollingElement;
          if (se.scrollWidth > W + 1) out.push(`page scrolls sideways (${se.scrollWidth} > ${W})`);
          const label = (el) =>
            (el.getAttribute("aria-label") || el.title || el.textContent || el.className || el.tagName)
              .trim()
              .replace(/\s+/g, " ")
              .slice(0, 30);
          // Inside a box that scrolls (or is clipped) things may lie outside the screen.
          const clipped = (el) => {
            for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
              const o = getComputedStyle(p);
              if (/(auto|scroll|hidden|clip)/.test(o.overflowX + o.overflowY)) {
                const r = p.getBoundingClientRect();
                const e = el.getBoundingClientRect();
                if (e.right < r.left || e.left > r.right || e.bottom < r.top || e.top > r.bottom) return true;
              }
            }
            return false;
          };
          const small = [],
            outside = [];
          for (const el of document.querySelectorAll(
            "button, a[href], input, select, textarea, [role=button]",
          )) {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (
              !r.width ||
              !r.height ||
              cs.visibility === "hidden" ||
              el.closest("[inert], [aria-hidden=true]")
            )
              continue;
            if (clipped(el)) continue;
            if (
              (r.right > W + 1 || r.left < -1 || r.bottom > H + 1 || r.top < -1) &&
              !el.closest(".win-body, .hud-slots, .hub-items")
            )
              outside.push(label(el));
            // Links inside running text are exempt (WCAG 2.5.8), and so is the typing game's hidden field.
            if (el.disabled || el.type === "hidden" || el.closest("p, li") || el.matches(".typing-input"))
              continue;
            // A control inside a big label (a settings row) is tapped through the label.
            const lab = el.closest("label")?.getBoundingClientRect();
            if (lab && Math.min(lab.width, lab.height) >= 36) continue;
            // On-screen keyboard keys (the daily puzzle: 11 to a row in Norwegian) are as narrow
            // as a phone's own keys; tall enough, and past WCAG 2.5.8's 24 px, they pass.
            if (el.matches(".daily-key") && r.width >= 28 && r.height >= 36) continue;
            if (Math.min(r.width, r.height) < 36 && !(el.type === "range" && r.width >= 120))
              small.push(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
          }
          if (outside.length) out.push(`outside the screen: ${[...new Set(outside)].slice(0, 8).join(", ")}`);
          if (small.length)
            out.push(`small (${small.length}): ${[...new Set(small)].slice(0, 8).join(", ")}`);
          return out;
        });
        await page.screenshot({ path: path.join(dir, `${name}-${shotName}.png`) });
        if (m.length) {
          bad++;
          console.log(`  ${name} ${shotName}: ${m.join(" · ")}`);
        }
      };
      await check(pname);
      if (pname === "hub" && !FIREFOX) {
        const problems = await touchBuild(page, dir, name);
        if (problems.length) {
          bad++;
          console.log(`  ${name} building by touch: ${problems.join(" · ")}`);
        } else console.log(`  ${name} building by touch: OK`);
      }
      if (pname === "boxes") {
        await page.locator(".box-stage").tap({ force: true });
        await page.waitForTimeout(2500);
        await check("boxes-open");
      }
      if (hash.includes("/run")) {
        // The round itself, past its start screen and the countdown.
        const start = page.locator(".run .btn.primary.big").first();
        if (await start.count()) {
          await start.tap();
          await page.waitForTimeout(3800);
          await check(`${pname}-play`);
        }
      }
    }
    if (errors.length) {
      bad++;
      console.log(`  ${name}: errors ${[...new Set(errors)].join("; ")}`);
    }
    await context.close();
  }
  console.log(
    `mobile: ${bad ? `${bad} problem(s)` : "OK"} (pictures in shots/${FIREFOX ? "firefox/" : ""}mobile)`,
  );
}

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
  // From the view a world opens at it is all but silent (mix.ts, DECISIONS
  // 81): come in closer over the middle, so the engines are heard.
  await page.evaluate(() => {
    const { scene } = window.__hub;
    const t = scene.controls.target;
    scene.camera.position.set(t.x + 6, 8, t.z + 9);
    scene.controls.update();
    scene.render();
  });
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
  await page.locator(".hub-tabs button", { hasText: "Animals" }).click();
  await page.waitForTimeout(500);
  await shot("bag-animals");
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
    P("nature.bush_large", 6, 0, 22),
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
  // is carried east at the belt's speed (1.8 cells/s, DECISIONS.md 127; for 1 s, short of the belt's end).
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
    // 1 s of game time in 1/60 s steps, in one go (the headless browser's frame rate varies).
    await page.evaluate(() => {
      const c = window.__hub.creatures;
      const m = [...c.movers.values()].find((m) => m.item.id === "characters.gamer");
      for (let i = 0; i < 60; i++) c.step(m, 1 / 60);
    });
    const b = await ride();
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const ok = dx > 1.6 && dx < 2.0 && Math.abs(dz) < 0.1 && Math.abs(b.y - 0.4) < 0.02;
    console.log(
      `conveyor: ${ok ? "OK" : "FAILED"} (carried ${dx.toFixed(2)} east, ${dz.toFixed(2)} south in 1 s of game time, at y ${b.y.toFixed(2)}; 1.8 expected)`,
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
            // Not busy elsewhere: sitting, dancing, riding a catapult.
            visit: null,
            dance: null,
            ride: null,
            bounces: 0,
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
  const browser = FIREFOX
    ? await firefox.launch({
        firefoxUserPrefs: {
          "media.autoplay.default": 0,
          "media.autoplay.blocking_policy": 0,
          "webgl.force-enabled": true,
        },
      })
    : await chromium.launch({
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
  page.on(
    "console",
    (m) =>
      m.type() === "error" &&
      // Firefox, when a check leaves a page mid-load (goto about:blank): not the app's.
      !(FIREFOX && /Navigated away from page/.test(m.text())) &&
      errors.push(`${page.url()}: ${m.text()}`),
  );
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
  if (want("soundpanel")) await soundPanel(page, shot);
  if (want("liveprops")) await liveProps(page, shot, saveText);
  if (want("castle")) await castle(page, shot, saveText);
  if (only?.includes("castlefit")) await castleFit(page, shot, saveText);
  if (want("worldname")) await worldName(page, shot);
  if (want("tv")) await tvShows(page, shot, saveText);
  if (want("uses")) await uses(page, shot, saveText);
  if (want("sleep")) await sleepCheck(page, shot, saveText);
  if (want("hockey")) await hockey(page, shot, saveText);
  if (want("weapons")) await weapons(page, shot, saveText);
  if (want("siege")) await siege(page, shot, saveText);
  if (only?.includes("siegerange")) await siegeRange(page, shot, saveText);
  if (want("pan")) await panKeys(page);
  if (want("arm")) await arm(page, shot, saveText);
  if (only?.includes("armwild")) await armWild(page, shot, saveText);
  if (want("boats")) await boats(page, shot, saveText);
  if (only?.includes("boatprops")) await boatProps(page, shot, saveText);
  if (want("talk")) await talk(page, shot, saveText);
  if (want("ground")) await groundShots(page, shot);
  if (want("time")) await timeShots(page, shot);
  if (want("daily-play")) await dailyPlay(page, shot);
  if (only?.includes("games")) {
    await playGames(page, shot);
    await boxPile(page, shot);
  }
  if (only?.includes("games") || only?.includes("typing")) await typingMeter(page, shot);
  if (only?.includes("practice")) await practice(browser, saveText);
  if (only?.includes("typingtexts")) await typingTexts(browser, saveText);
  if (only?.includes("griblo")) await griblo(page, shot, saveText);
  if (only?.includes("puzzles")) await puzzles(page, shot, saveText);
  if (only?.includes("quiz")) await quiz(page, shot, saveText);
  if (only?.includes("battle")) await battle(page, shot, saveText);
  if (only?.includes("brawl")) await brawl(page, shot, saveText);
  if (only?.includes("volley")) await volley(page, shot, saveText);
  if (only?.includes("deckcrew")) await deckCrew(page, shot, saveText);
  if (only?.includes("sight")) await sight(page, shot, saveText);
  if (only?.includes("gribloui")) await gribloUi(page, shot, saveText);
  if (only?.includes("clicks")) await clicks(browser, saveText);
  if (only?.includes("mobile")) await mobile(browser, saveText);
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
