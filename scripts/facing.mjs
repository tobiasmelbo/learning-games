import { spawn } from "node:child_process";
import { chromium } from "playwright";
// npm run facing [-- --top] [-- --filter=space]: writes shots/facing.png (see scripts/facing/index.html).
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const top = process.argv.includes("--top");
const filter = process.argv.find((a) => a.startsWith("--filter="))?.slice(9) ?? "";
// --clip=walk --t=0.18: pose animated movers.
const clip = process.argv.find((a) => a.startsWith("--clip="))?.slice(7) ?? "";
const at = process.argv.find((a) => a.startsWith("--t="))?.slice(4) ?? "0";
const server = spawn(
  process.execPath,
  [root + "/node_modules/vite/bin/vite.js", "--port", "5197", "--strictPort", "--bypass-lock"],
  { cwd: root, stdio: "ignore" },
);
try {
  const base = "http://localhost:5197/";
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on("pageerror", (e) => console.log("pageerror", e.message));
  await p.goto(
    `${base}scripts/facing/index.html?top=${top ? 1 : 0}&filter=${encodeURIComponent(filter)}&clip=${clip}&t=${at}&all=${process.argv.includes("--all") ? 1 : 0}&side=${process.argv.includes("--side") ? 1 : 0}`,
  );
  await p.waitForFunction(() => document.title === "done", null, { timeout: 120000 });
  await p.screenshot({ path: root + "/shots/facing.png", fullPage: true });
  await b.close();
  console.log("shots/facing.png");
} finally {
  server.kill();
}
