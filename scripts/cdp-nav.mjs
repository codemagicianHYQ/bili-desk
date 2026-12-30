const hash = process.argv[2] || "#/";
const waitMs = Number(process.argv[3] || 2500);
const pages = await fetch("http://127.0.0.1:9222/json").then((r) => r.json());
const page = pages.find((item) => item.type === "page") ?? pages[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve);
  ws.addEventListener("error", reject);
});
let nextId = 1;
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const data = JSON.parse(String(event.data));
      if (data.id !== id) return;
      ws.removeEventListener("message", onMessage);
      if (data.error) reject(new Error(JSON.stringify(data.error)));
      else resolve(data.result);
    };
    ws.addEventListener("message", onMessage);
  });
}
await send("Runtime.enable");
await send("Runtime.evaluate", {
  expression: `location.hash = ${JSON.stringify(hash)}; "ok"`,
  returnByValue: true,
});
await new Promise((r) => setTimeout(r, waitMs));
const result = await send("Runtime.evaluate", {
  expression: `({
    hash: location.hash,
    text: (document.querySelector('.bili-page-layer.is-active') || document.body).innerText.slice(0, 220),
    clock: document.querySelector('.art-control-time')?.textContent || '',
    banner: document.querySelector('.m-profile img, .m-up-banner img')?.getAttribute('src') || '',
  })`,
  returnByValue: true,
});
console.log(JSON.stringify(result.result?.value ?? result, null, 2));
ws.close();
