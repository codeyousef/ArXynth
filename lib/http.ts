export async function safeParseJson<T>(res: Response): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Server returned empty HTTP ${res.status} response. Please retry.`);
    }
    return {} as T;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (trimmed.startsWith("<")) {
      const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
      const htmlTitle = titleMatch ? titleMatch[1].trim() : `HTTP ${res.status}`;
      throw new Error(
        `Server gateway returned an HTML error (${htmlTitle}). The upstream request likely timed out — please retry.`
      );
    }
    throw new Error(
      `Unexpected non-JSON response (HTTP ${res.status}): ${trimmed.slice(0, 140)}`
    );
  }
}
