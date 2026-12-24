import { createServer } from "node:http";

const channels = new Map();

const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ status: "ok" }));
    return;
  }

  const match = request.url?.match(/^\/relay\/([^?]+)$/);
  if (!match) {
    response.writeHead(404).end("Not found");
    return;
  }

  const channel = decodeURIComponent(match[1]);
  if (request.method === "GET") {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify((channels.get(channel) ?? []).map(({ payload }) => ({ payload }))));
    return;
  }

  if (request.method !== "POST") {
    response.writeHead(405).end("Method not allowed");
    return;
  }

  const chunks = [];
  let bytesReceived = 0;
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    bytesReceived = chunks.reduce((total, chunk) => total + chunk.length, 0);
    if (bytesReceived > 4 * 1024 * 1024) {
      response.writeHead(413).end("Packet too large");
      return;
    }
    const payload = Buffer.concat(chunks).toString("base64");
    const entries = channels.get(channel) ?? [];
    entries.push({ payload });
    channels.set(channel, entries);
    response.writeHead(201, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ accepted: true }));
  });
});

server.listen(4174, "127.0.0.1", () => {
  console.log("Local test relay listening on http://127.0.0.1:4174");
});

