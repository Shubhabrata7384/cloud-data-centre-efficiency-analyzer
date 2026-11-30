import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

const REPO_ROOT = resolve(process.cwd(), "..");
const VENV_PYTHON_POSIX = resolve(REPO_ROOT, ".venv/bin/python");
const VENV_PYTHON_WIN = resolve(REPO_ROOT, ".venv/Scripts/python.exe");
const PYTHON_BIN = existsSync(VENV_PYTHON_POSIX)
  ? VENV_PYTHON_POSIX
  : existsSync(VENV_PYTHON_WIN)
    ? VENV_PYTHON_WIN
    : "python3";

export interface TestServerHandle {
  baseUrl: string;
  stop: () => Promise<void>;
}

export function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (!address || typeof address === "string") {
        srv.close(() => reject(new Error("Failed to allocate TCP port")));
        return;
      }
      const { port } = address;
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

export async function startFastApiServer(
  envOverrides: Record<string, string>
): Promise<TestServerHandle> {
  const port = await getFreePort();
  const tempDir = mkdtempSync(join(tmpdir(), "dce-e2e-"));
  const dbPath = join(tempDir, "test.db");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    ENABLE_HISTORY_DB: "true",
    DATABASE_PATH: dbPath,
    ENABLE_SPA: "true",
    SERVE_SPA_AT_ROOT: "true",
    LOG_LEVEL: "warning",
    ...envOverrides,
  };

  const proc: ChildProcess = spawn(
    PYTHON_BIN,
    ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(port)],
    {
      cwd: REPO_ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let stderrBuf = "";
  proc.stderr?.on("data", (chunk: Buffer) => {
    stderrBuf += chunk.toString("utf8");
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Uvicorn exited early (${proc.exitCode}): ${stderrBuf}`);
    }
    try {
      const res = await fetch(`${baseUrl}/health/live`);
      if (res.ok) {
        return {
          baseUrl,
          stop: async () => {
            if (proc.exitCode === null) {
              proc.kill("SIGTERM");
              await new Promise<void>((resStop) => {
                const timeout = setTimeout(() => {
                  if (proc.exitCode === null) proc.kill("SIGKILL");
                  resStop();
                }, 4000);
                proc.once("exit", () => {
                  clearTimeout(timeout);
                  resStop();
                });
              });
            }
            rmSync(tempDir, { recursive: true, force: true });
          },
        };
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  proc.kill("SIGKILL");
  rmSync(tempDir, { recursive: true, force: true });
  throw new Error(`Timed out waiting for FastAPI on ${baseUrl}. stderr: ${stderrBuf}`);
}

export interface BrowserGuards {
  consoleErrors: string[];
  pageErrors: string[];
  failedStaticAssets: string[];
  assertClean: (opts?: { allowHttpConsoleErrors?: boolean }) => Promise<void>;
}

export async function attachBrowserGuards(page: Page): Promise<BrowserGuards> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedStaticAssets: string[] = [];

  await page.addInitScript(() => {
    const win = window as unknown as { __cspViolations?: string[] };
    win.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      win.__cspViolations?.push(`${event.violatedDirective}:${event.blockedURI || "inline"}`);
    });
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err));
  });
  page.on("response", (res) => {
    if (res.url().includes("/static/dist/") && res.status() >= 400) {
      failedStaticAssets.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    failedStaticAssets,
    assertClean: async (opts) => {
      const violations = await page.evaluate(() => {
        const win = window as unknown as { __cspViolations?: string[] };
        return win.__cspViolations ?? [];
      });
      expect(violations, `Unexpected CSP violations: ${JSON.stringify(violations)}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${JSON.stringify(pageErrors)}`).toEqual([]);
      expect(
        failedStaticAssets,
        `Failed static assets: ${JSON.stringify(failedStaticAssets)}`
      ).toEqual([]);
      if (!opts?.allowHttpConsoleErrors) {
        expect(
          consoleErrors,
          `Unexpected browser console errors: ${JSON.stringify(consoleErrors)}`
        ).toEqual([]);
      }
    },
  };
}
