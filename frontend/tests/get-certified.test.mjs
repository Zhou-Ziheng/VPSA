import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to acquire free port")));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForServer(url, child, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Next.js server exited prematurely with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

describe("Home page Get Certified button (#27)", () => {
  let port;
  let baseUrl;
  let serverProc;

  before(async () => {
    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    const nextBin = path.join(frontendDir, "node_modules", ".bin", "next");
    serverProc = spawn(nextBin, ["start", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: frontendDir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForServer(baseUrl, serverProc);
  });

  after(async () => {
    if (serverProc && serverProc.exitCode === null) {
      serverProc.kill("SIGTERM");
      await new Promise((resolve) => {
        serverProc.once("exit", resolve);
        setTimeout(() => {
          if (serverProc.exitCode === null) serverProc.kill("SIGKILL");
          resolve();
        }, 3000);
      });
    }
  });

  it("renders a Get Certified link to /pocket-sage-quiz next to Sign in With Riot on the home page", async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();

    const strippedHtml = html.replace(/<style[^>]*>.*?<\/style>/gs, "");

    const getCertifiedLinkMatch = strippedHtml.match(
      /<a[^>]*href="\/pocket-sage-quiz"[^>]*>.*?Get Certified.*?<\/a>/s
    );
    assert.ok(
      getCertifiedLinkMatch,
      'Expected an <a href="/pocket-sage-quiz"> link containing "Get Certified" on the home page'
    );

    const getCertifiedEndIdx =
      strippedHtml.indexOf(getCertifiedLinkMatch[0]) +
      getCertifiedLinkMatch[0].length;
    const riotIdx = strippedHtml.indexOf("Sign in With Riot");
    assert.ok(riotIdx > -1, 'Expected "Sign in With Riot" button on the home page');

    const between = strippedHtml.slice(getCertifiedEndIdx, riotIdx);
    assert.ok(
      !between.includes("<a ") && !between.includes("</button>"),
      `Expected "Get Certified" button to be directly adjacent to "Sign in With Riot", found: ${between}`
    );
  });

  it("serves /pocket-sage-quiz and /login routes cleanly", async () => {
    const quizRes = await fetch(`${baseUrl}/pocket-sage-quiz`);
    assert.equal(quizRes.status, 200);

    const loginRes = await fetch(`${baseUrl}/login`);
    assert.equal(loginRes.status, 200);
  });
});
