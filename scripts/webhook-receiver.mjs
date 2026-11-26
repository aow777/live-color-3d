import http from "node:http";
import { appendFileSync } from "node:fs";

const port = Number(process.argv[2] || 47232);
const logFile = process.argv[3] || "/tmp/stlwkr-hooks.jsonl";

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf8");
    appendFileSync(logFile, body + "\n");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`webhook receiver on http://127.0.0.1:${port}/hook`);
});
