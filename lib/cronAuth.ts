import crypto from "node:crypto";

export interface CronAuthResult {
  authorized: boolean;
  statusCode: number;
  reason: string;
}

export function verifyCronBearerAuth(
  authorizationHeader: string | null | undefined,
  configuredSecret: string | undefined
): CronAuthResult {
  if (!configuredSecret || configuredSecret.trim().length < 8) {
    return {
      authorized: false,
      statusCode: 503,
      reason: "CRON_SECRET is not configured on the server.",
    };
  }

  if (!authorizationHeader || !authorizationHeader.startsWith("Bearer ")) {
    return {
      authorized: false,
      statusCode: 401,
      reason: "Missing Authorization: Bearer <CRON_SECRET> header.",
    };
  }

  const provided = authorizationHeader.slice("Bearer ".length).trim();
  const expected = configuredSecret.trim();

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return {
      authorized: false,
      statusCode: 403,
      reason: "Invalid cron bearer token.",
    };
  }

  const match = crypto.timingSafeEqual(providedBuf, expectedBuf);
  if (!match) {
    return {
      authorized: false,
      statusCode: 403,
      reason: "Invalid cron bearer token.",
    };
  }

  return {
    authorized: true,
    statusCode: 200,
    reason: "Authorized",
  };
}

export function sliceCronBatch<T>(
  items: T[],
  offset = 0,
  maxItems = 3
): {
  batch: T[];
  nextOffset: number | null;
  total: number;
} {
  const safeOffset = Math.max(0, Math.floor(offset));
  const safeLimit = Math.max(1, Math.min(5, Math.floor(maxItems)));
  const batch = items.slice(safeOffset, safeOffset + safeLimit);
  const nextOffset = safeOffset + batch.length < items.length ? safeOffset + batch.length : null;
  return {
    batch,
    nextOffset,
    total: items.length,
  };
}
