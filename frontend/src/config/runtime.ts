export interface RuntimeConfig {
  appName: string;
  appVersion: string;
  buildId: string;
  basePath: "/" | "/app";
  historyAuthRequired: boolean;
  docsEnabled: boolean;
}

function readMetaContent(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  return el?.getAttribute("content") ?? null;
}

function parseBoolFlag(raw: string | null | undefined, fallback = false): boolean {
  if (!raw) return fallback;
  return raw.trim().toLowerCase() === "true";
}

export function getRuntimeConfig(): RuntimeConfig {
  if (typeof document === "undefined") {
    return {
      appName: "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer",
      appVersion: "2.0.0",
      buildId: "ssr",
      basePath: "/",
      historyAuthRequired: false,
      docsEnabled: false,
    };
  }

  const dataset = document.body?.dataset;
  const authMeta = readMetaContent("history-auth-required");
  const docsMeta = readMetaContent("docs-enabled");

  return {
    appName:
      dataset?.appName || "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer",
    appVersion: dataset?.appVersion || "2.0.0",
    buildId: dataset?.buildId || "local",
    basePath: dataset?.basePath === "/app" ? "/app" : "/",
    historyAuthRequired: parseBoolFlag(authMeta ?? dataset?.historyAuthRequired, false),
    docsEnabled: parseBoolFlag(docsMeta ?? dataset?.docsEnabled, false),
  };
}
