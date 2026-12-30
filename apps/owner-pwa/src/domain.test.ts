import { describe, expect, test } from "bun:test";
import { ink, money, utcTime, localTime, sessionTimeRange, moveSessionStart, sessionEndAfter } from "./domain";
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
  test("currencies format the actual value without decimals", () => {
    expect(money(1800, "KES")).toContain("1,800");
    expect(money(1800, "KES")).not.toContain(".");
    expect(money(123, "JPY")).toContain("123");
  });
  test("extreme branding colors get contrasting text", () => {
    expect(ink("#000000")).toBe("#ffffff");
    expect(ink("#ffffff")).toBe("#000000");
    expect(ink("#ffff00")).toBe("#000000");
  });
});


describe("session datetime input", () => {
  test("accepts minute, second and fractional-second precision in Addis Ababa", () => {
    expect(utcTime("2026-12-30T21:43", "Africa/Addis_Ababa")).toBe("2026-12-30T18:43:00.000Z");
    expect(utcTime("2026-12-30T21:43:13", "Africa/Addis_Ababa")).toBe("2026-12-30T18:43:13.000Z");
    expect(utcTime("2026-12-30T21:43:13.5", "Africa/Addis_Ababa")).toBe("2026-12-30T18:43:13.500Z");
  });
  test("reports reversed and equal session dates clearly, while accepting overnight sessions", () => {
    expect(() => sessionTimeRange("2026-12-30T21:43:13", "2026-12-29T22:43:26", "Africa/Addis_Ababa"))
      .toThrow("End date and time must be after start date and time.");
    expect(() => sessionTimeRange("2026-12-30T21:43", "2026-12-30T21:43:00", "Africa/Addis_Ababa"))
      .toThrow("End date and time must be after start date and time.");
    expect(sessionTimeRange("2026-12-30T23:43:13", "2026-12-31T00:43:26", "Africa/Addis_Ababa"))
      .toEqual({ startsAt: "2026-12-30T20:43:13.000Z", endsAt: "2026-12-30T21:43:26.000Z" });
  });
  test("still rejects invalid dates, offsets in local input, and daylight-saving gaps with seconds", () => {
    expect(() => utcTime("2026-02-30T12:00:00", "Africa/Addis_Ababa")).toThrow("Enter a valid date and time.");
    expect(() => utcTime("2026-12-30T12:00:00Z", "Africa/Addis_Ababa")).toThrow();
    expect(() => utcTime("2026-03-08T02:30:13", "America/New_York")).toThrow("This local time does not exist");
    expect(() => utcTime("2026-11-01T01:30:13", "America/New_York")).toThrow("This time occurs twice");
  });
});


test("moving the session start preserves duration and defaults new sessions to one hour", () => {
  const zone = "Africa/Addis_Ababa";
  expect(moveSessionStart("2026-12-30T21:43:13", "2026-12-29T21:43:13", "2026-12-29T22:43:26", zone))
    .toBe("2026-12-30T22:43:26");
  expect(moveSessionStart("2026-12-30T23:30", "", "", zone)).toBe("2026-12-31T00:30:00");
  expect(moveSessionStart("2026-12-28T09:00", "2026-12-29T09:00", "2026-12-29T10:30", zone))
    .toBe("2026-12-28T10:30:00");
  expect(sessionEndAfter("2026-12-30T23:59:59", 1000, zone)).toBe("2026-12-31T00:00:00");
});
