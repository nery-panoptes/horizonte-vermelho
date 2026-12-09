/**
 * Cliente mínimo do protocolo DevTools para os ensaios de navegador (sem dependências).
 * Dirige o Google Chrome instalado no Mac.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    this.ws.onmessage = (message) => {
      const data = JSON.parse(message.data);
      if (data.id && this.pending.has(data.id)) {
        const { resolve, reject } = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) reject(new Error(`${data.error.message} ${data.error.data || ""}`));
        else resolve(data.result);
      } else if (data.method) {
        for (const listener of this.listeners) listener(data);
      }
    };
  }
  open() { return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; }); }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  waitFor(method, sessionId, timeout = 20_000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${method}`)), timeout);
      const listener = (event) => {
        if (event.method === method && (!sessionId || event.sessionId === sessionId)) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((item) => item !== listener);
          resolve(event.params);
        }
      };
      this.listeners.push(listener);
    });
  }
}

export class Page {
  constructor(cdp, sessionId, outDir) { this.cdp = cdp; this.sid = sessionId; this.outDir = outDir; }
  send(method, params) { return this.cdp.send(method, params, this.sid); }
  async goto(url, settle = 700) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", this.sid);
    await this.send("Page.navigate", { url });
    await loaded;
    await sleep(settle);
  }
  async reload(settle = 900) {
    const loaded = this.cdp.waitFor("Page.loadEventFired", this.sid);
    await this.send("Page.reload", { ignoreCache: false });
    await loaded;
    await sleep(settle);
  }
  async eval(expression) {
    const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async viewport(width, height, scale = 1) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  }
  async shot(file, clip) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    writeFileSync(join(this.outDir, file), Buffer.from(data, "base64"));
  }
  async key(key, modifiers = 0) {
    const codes = { Tab: [9, "Tab"], Enter: [13, "Enter"], Escape: [27, "Escape"], " ": [32, "Space"], ArrowRight: [39, "ArrowRight"], ArrowLeft: [37, "ArrowLeft"], ArrowDown: [40, "ArrowDown"], ArrowUp: [38, "ArrowUp"], Home: [36, "Home"], End: [35, "End"], e: [69, "KeyE"], l: [76, "KeyL"] };
    const [vk, code] = codes[key];
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, modifiers, windowsVirtualKeyCode: vk, text: key === "Enter" ? "\r" : key.length === 1 ? key : undefined });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode: vk });
    await sleep(160);
  }
  async mouse(type, x, y) {
    await this.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  }
  async click(x, y) { await this.mouse("mouseMoved", x, y); await this.mouse("mousePressed", x, y); await this.mouse("mouseReleased", x, y); await sleep(200); }
}

export async function launch(outDir, { port = 9300 + Math.floor(Math.random() * 400), profileDir } = {}) {
  const profile = profileDir || mkdtempSync(join(tmpdir(), "hv-mapa-"));
  const chrome = spawn(CHROME, ["--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--autoplay-policy=no-user-gesture-required", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
  let browserWs;
  for (let attempt = 0; attempt < 80 && !browserWs; attempt += 1) {
    try { browserWs = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl; } catch { await sleep(250); }
  }
  const cdp = new Cdp(browserWs);
  await cdp.open();
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const page = new Page(cdp, sessionId, outDir);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Accessibility.enable");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "no-preference" }, { name: "prefers-reduced-motion", value: "no-preference" }] });
  const errors = [];
  cdp.listeners.push((event) => {
    if (event.sessionId === sessionId && event.method === "Runtime.exceptionThrown") errors.push(event.params.exceptionDetails.exception?.description || "exceção");
    if (event.sessionId === sessionId && event.method === "Runtime.consoleAPICalled" && event.params.type === "error") errors.push(event.params.args.map((arg) => arg.value ?? arg.description).join(" "));
  });
  return { chrome, cdp, page, errors, profile };
}
