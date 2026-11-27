/**
 * Standalone Zero-Dependency HTTP Server for Solana Escrow Blink
 * Serves /actions.json and /api/actions/escrow with full CORS headers
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GET, POST, OPTIONS } from "./app/api/actions/escrow/route.js";
import { ACTIONS_CORS_HEADERS } from "@solana/actions";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const ACTIONS_JSON_PATH = path.resolve(__dirname, "./app/actions.json");

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  // Handle CORS pre-flight
  if (req.method === "OPTIONS") {
    const corsRes = await OPTIONS();
    const headers: Record<string, string> = { ...ACTIONS_CORS_HEADERS };
    corsRes.headers.forEach((v, k) => {
      headers[k] = v;
    });
    res.writeHead(corsRes.status, headers);
    res.end();
    return;
  }

  // Serve actions.json
  if (url.pathname === "/actions.json") {
    try {
      const content = fs.readFileSync(ACTIONS_JSON_PATH, "utf-8");
      res.writeHead(200, {
        "Content-Type": "application/json",
        ...ACTIONS_CORS_HEADERS,
      });
      res.end(content);
      return;
    } catch {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "actions.json not found" }));
      return;
    }
  }

  // Serve /api/actions/escrow
  if (url.pathname === "/api/actions/escrow") {
    try {
      let body: string | undefined;
      if (req.method === "POST" || req.method === "PUT") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        }
        body = Buffer.concat(chunks).toString("utf-8");
      }

      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value) {
          if (Array.isArray(value)) {
            for (const v of value) headers.append(key, v);
          } else {
            headers.set(key, value);
          }
        }
      }

      const webRequest = new Request(url.toString(), {
        method: req.method,
        headers,
        body: body && body.length > 0 ? body : undefined,
      });

      let response: Response;
      if (req.method === "GET") {
        response = await GET(webRequest);
      } else if (req.method === "POST") {
        response = await POST(webRequest);
      } else {
        response = new Response("Method Not Allowed", { status: 405 });
      }

      const responseHeaders: Record<string, string> = {
        ...ACTIONS_CORS_HEADERS,
      };
      response.headers.forEach((val, key) => {
        responseHeaders[key] = val;
      });

      const responseBody = await response.text();
      res.writeHead(response.status, responseHeaders);
      res.end(responseBody);
      return;
    } catch (err: any) {
      res.writeHead(500, {
        "Content-Type": "application/json",
        ...ACTIONS_CORS_HEADERS,
      });
      res.end(JSON.stringify({ error: err.message || "Internal Server Error" }));
      return;
    }
  }

  // Health check / index route
  if (url.pathname === "/" || url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        protocol: "Solana Escrow Blink",
        spec: "Solana Actions Spec v2.1",
        routes: {
          discovery: "/actions.json",
          action: "/api/actions/escrow",
        },
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found" }));
});

if (process.env.NODE_ENV !== "test") {
  server.listen(PORT, () => {
    console.log(`[Solana Escrow Blink] Server listening on http://localhost:${PORT}`);
    console.log(`[Discovery] Actions Spec: http://localhost:${PORT}/actions.json`);
    console.log(`[Action Endpoint] http://localhost:${PORT}/api/actions/escrow`);
  });
}
