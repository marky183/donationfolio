import type { NextRequest } from "next/server";

/**
 * "Now" for a request. Only when the server runs with DF_TEST_MODE=1 (the throwaway
 * test server) may a test pin the clock via the x-df-test-now header. The live server
 * never sets DF_TEST_MODE, so the header is ignored there.
 */
export function requestNow(req?: NextRequest | Request): Date {
  if (process.env.DF_TEST_MODE === "1" && req) {
    const h = req.headers.get("x-df-test-now");
    if (h) {
      const d = new Date(h);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}
