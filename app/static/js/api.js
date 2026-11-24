/**
 * Fetch API client module for communicating with the FastAPI backend.
 */

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload && typeof payload.detail === "string" && payload.detail) ||
      `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}

export function fetchHealth() {
  return requestJson("/health", { method: "GET" });
}

export function calculateEfficiency(body) {
  return requestJson("/api/calculate", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function compareConfigurations(configurations) {
  return requestJson("/api/compare", {
    method: "POST",
    body: JSON.stringify({ configurations }),
  });
}

export function listSavedConfigurations() {
  return requestJson("/api/configurations", { method: "GET" });
}

export function saveConfiguration(body) {
  return requestJson("/api/configurations", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteSavedConfiguration(id) {
  return requestJson(`/api/configurations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
