export interface FetchJsonOptions extends RequestInit {
  maxWarmupRetries?: number;
  retryDelayMs?: number;
  onWarmupRetry?: (attempt: number, maxRetries: number) => void;
}

function isServerStartingResponse(status: number, rawText: string, contentType: string | null): boolean {
  const lower = rawText.toLowerCase();
  if (lower.includes("starting server...") || lower.includes("starting server")) {
    return true;
  }
  const looksHtml =
    (contentType && contentType.includes("text/html")) ||
    lower.trimStart().startsWith("<!doctype") ||
    lower.trimStart().startsWith("<html");
  if (looksHtml && (status === 200 || status === 502 || status === 503 || status === 504)) {
    return true;
  }
  return false;
}

async function waitForHealthReady(
  maxWaitAttempts: number,
  delayMs: number,
  onWarmupRetry?: (attempt: number, maxRetries: number) => void
): Promise<boolean> {
  for (let i = 1; i <= maxWaitAttempts; i++) {
    onWarmupRetry?.(i, maxWaitAttempts);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      const resp = await fetch("/health", { cache: "no-store" });
      const raw = await resp.text();
      const ct = resp.headers.get("content-type");
      if (resp.ok && !isServerStartingResponse(resp.status, raw, ct)) {
        const parsed = JSON.parse(raw) as { status?: string };
        if (parsed && parsed.status === "healthy") {
          return true;
        }
      }
    } catch {
      // keep polling until server binds port 3000
    }
  }
  return false;
}

export async function fetchJsonWithWarmup<T = Record<string, any>>(
  url: string,
  options: FetchJsonOptions = {}
): Promise<{ status: number; ok: boolean; data: T }> {
  const { maxWarmupRetries = 36, retryDelayMs = 1500, onWarmupRetry, ...init } = options;

  let waitedForHealth = false;

  for (let attempt = 0; attempt <= 2; attempt++) {
    let resp: Response;
    try {
      resp = await fetch(url, init);
    } catch (err) {
      if (!waitedForHealth) {
        waitedForHealth = true;
        const ready = await waitForHealthReady(maxWarmupRetries, retryDelayMs, onWarmupRetry);
        if (ready) continue;
      }
      throw err;
    }

    const raw = await resp.text();
    const contentType = resp.headers.get("content-type");

    if (isServerStartingResponse(resp.status, raw, contentType)) {
      if (!waitedForHealth) {
        waitedForHealth = true;
        const ready = await waitForHealthReady(maxWarmupRetries, retryDelayMs, onWarmupRetry);
        if (ready) continue;
      } else if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
      }
      throw new Error(
        "The app server is still finishing startup. Please wait a few seconds and click Send again."
      );
    }

    let parsed: T;
    try {
      parsed = (raw ? JSON.parse(raw) : {}) as T;
    } catch {
      const snippet = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
      throw new Error(
        `Server returned a non-JSON response (HTTP ${resp.status})${snippet ? `: ${snippet}` : ""}`
      );
    }

    return { status: resp.status, ok: resp.ok, data: parsed };
  }

  throw new Error("The app server is still finishing startup. Please wait a few seconds and click Send again.");
}
