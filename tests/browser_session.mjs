// 官网浏览器回归共用的无依赖 CDP 会话。仅使用本次运行创建的临时浏览器配置。
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const target = argv.includes("--target") ? argv[argv.indexOf("--target") + 1] : "site";

function findChrome() {
  const cands = [];
  if (process.env.CHROME) cands.push(process.env.CHROME);
  const pw = join(homedir(), "AppData", "Local", "ms-playwright");
  if (existsSync(pw)) {
    for (const d of readdirSync(pw).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
      cands.push(join(pw, d, "chrome-win64", "chrome.exe"));
      cands.push(join(pw, d, "chrome-win", "chrome.exe"));
      cands.push(join(pw, d, "chrome-linux", "chrome"));
      cands.push(join(pw, d, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"));
    }
  }
  cands.push(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  );
  return cands.find((p) => existsSync(p)) || "";
}

const CHROME = findChrome();
const PAGE_PATH = target === "single"
  ? resolve(ROOT, "Meow Star Map 官网.html")
  : resolve(ROOT, "site", "index.html");
const BASE_URL = pathToFileURL(PAGE_PATH).href;

if (!CHROME) {
  console.error("FAIL 找不到 Chromium/Chrome（用 CHROME= 指定路径）");
  process.exit(1);
}
if (!existsSync(PAGE_PATH)) {
  console.error("FAIL 找不到页面：" + PAGE_PATH);
  process.exit(1);
}

/* ── 最小 CDP 客户端 ── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let profile;
let chrome, ws, seq = 0;
const pending = new Map();

function send(method, params = {}) {
  return new Promise((res, rej) => {
    const i = ++seq;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || "evaluate failed");
  }
  return r.result?.result?.value;
}

async function launch({webgl = false} = {}) {
  profile = mkdtempSync(join(tmpdir(), "msm-cdp-"));
  chrome = spawn(
    CHROME,
    [
      "--headless=new", "--no-sandbox", "--hide-scrollbars",
      ...(webgl ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--disable-gpu"]),
      "--disable-extensions", "--allow-file-access-from-files",
      "--window-size=1440,900", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  chrome.stderr.on("data", () => {});
  const activePort = join(profile, "DevToolsActivePort");
  // Windows 上文件创建后 Chromium 可能尚未写完并释放句柄。
  let PORT;
  for (let i = 0; i < 100 && !PORT; i++) {
    try {
      const [port, endpoint] = readFileSync(activePort, "utf8").split(/\r?\n/);
      if (endpoint?.startsWith("/devtools/")) PORT = Number(port);
    } catch (e) {
      if (!["ENOENT", "EBUSY", "EPERM"].includes(e.code)) throw e;
    }
    if (!PORT) await sleep(120);
  }
  if (!PORT) throw new Error("等待 Chromium 调试端口超时");
  const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r, reject) => {
    ws.addEventListener("open", r, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m);
    }
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
window.__pageErrors = [];
window.addEventListener('error', function(e){ window.__pageErrors.push(String(e.message || e.error || 'error')); });
window.addEventListener('unhandledrejection', function(e){ window.__pageErrors.push('rejection:' + String(e.reason)); });
`,
  });
}

async function viewport(width, height = 900) {
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 700,
  });
}

const EXPECTED_VIEW = (hash) => {
  hash = hash.split("@")[0];
  if (hash === "#/identity") return "identity";
  if (hash === "#/dev" || hash.startsWith("#/dev/")) return "dev";
  return "landing";
};

async function waitRoute(hash, timeout = 9000) {
  const t0 = Date.now();
  const view = EXPECTED_VIEW(hash);
  const route = hash.split("@")[0];
  const expected = ({
    "#/": ".tour-home", "#/features": ".tour-full", "#/faq": ".pg-faq-item",
    "#/identity": ".gate", "#/dev": ".wrap-dev",
    "#/download": ".pg-hero", "#/download/start": ".pg-hero", "#/privacy": ".pg-hero", "#/resonance": ".pg-hero"
  })[route] || (/^#\/dev\/.+\/doc\d+$/.test(route) ? ".doc-article" : "*");
  while (Date.now() - t0 < timeout) {
    const st = await evaluate(`(() => {
      const app = document.getElementById('app');
      return {
        ready: document.readyState,
        h: location.hash || '#/',
        view: document.body ? document.body.dataset.view : '',
        appReady: !!app && !app.querySelector('.skel, .dev-load') && !!app.querySelector(${JSON.stringify(expected)})
      };
    })()`);
    if (st.ready === "complete" && st.h === hash && st.view === view && st.appReady) {
      await sleep(180);
      return;
    }
    await sleep(80);
  }
  const diag = await evaluate(`JSON.stringify({h:location.hash,view:document.body&&document.body.dataset.view,text:(document.getElementById('app')||{}).textContent&&document.getElementById('app').textContent.slice(0,120)})`);
  throw new Error(`waitRoute 超时 ${hash} ${diag}`);
}

async function goto(hash) {
  await send("Page.navigate", { url: BASE_URL + hash });
  await waitRoute(hash);
}

async function closeBrowser() {
  if (!chrome) return;
  const stopped = new Promise(r => {
    if (chrome.exitCode !== null || chrome.signalCode) r();
    else chrome.once("exit", r);
  });
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({id: ++seq, method: "Browser.close"}));
    await Promise.race([stopped, sleep(800)]);
    ws.close();
  }
  if (chrome.exitCode === null && !chrome.signalCode) chrome.kill();
  await stopped;
  if (profile && dirname(profile) === resolve(tmpdir()) && profile.startsWith(join(tmpdir(), "msm-cdp-"))) {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
    catch (e) { console.warn("临时浏览器目录清理失败", e.message); }
  }
}

export { argv, target, BASE_URL, CHROME, sleep, launch, closeBrowser, send, evaluate, viewport, goto, waitRoute };
