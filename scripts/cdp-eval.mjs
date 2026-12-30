import fs from "node:fs";

const expr = process.argv[2]?.startsWith("@")
  ? fs.readFileSync(process.argv[2].slice(1), "utf8")
  : process.argv[2];
if (!expr) {
  console.error("usage: node cdp-eval.mjs <expression|@file>");
  process.exit(1);
}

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
const result = await send("Runtime.evaluate", {
  expression: expr,
  awaitPromise: true,
  returnByValue: true,
});
if (result.exceptionDetails) {
  console.error(JSON.stringify(result.exceptionDetails, null, 2));
  process.exit(1);
}
console.log(JSON.stringify(result.result?.value ?? result, null, 2));
ws.close();
