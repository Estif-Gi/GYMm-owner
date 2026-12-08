import { describe, expect, test } from "bun:test";
import { ink, money, utcTime, localTime } from "./domain";
describe("gym-local time and currency", () => {
  test("Nairobi input converts to UTC and round trips", () => {
    expect(utcTime("2026-12-04T09:30", "Africa/Nairobi")).toBe(
      "2026-12-04T06:30:00.000Z",
    );
    expect(localTime("2026-12-04T06:30:00Z", "Africa/Nairobi")).toBe(
      "2026-12-04T09:30",
    );
  });
  test("DST skipped and ambiguous times are rejected", () => {
    expect(() => utcTime("2026-03-08T02:30", "America/New_York")).toThrow();
    expect(() => utcTime("2026-11-01T01:30", "America/New_York")).toThrow();
  });
  test("zero and three-decimal currencies use their minor units", () => {
    expect(money(123, "JPY")).toContain("123");
    expect(money(1234, "KWD")).toContain("1.234");
  });
  test("extreme branding colors get contrasting text", () => {
    expect(ink("#000000")).toBe("#ffffff");
    expect(ink("#ffffff")).toBe("#000000");
    expect(ink("#ffff00")).toBe("#000000");
  });
});
