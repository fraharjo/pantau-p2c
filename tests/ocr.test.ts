import { describe, it, expect } from "vitest";
import { NonReportImageError, parseOcrPayload } from "@/lib/ocr";

const meta = {
  tweetId: "999",
  tweetUrl: "https://x.com/kp2c_info/status/999",
  postedAt: "2026-12-21T14:00:00.000Z",
};

describe("parseOcrPayload", () => {
  it("parses valid KP2C OCR JSON and preserves rawText verbatim", () => {
    const rawText = "Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)\nJam 21.00 tma 560 (hujan deras)";
    const report = parseOcrPayload(
      {
        rawText,
        readings: [
          { stationId: "cileungsi", normalLimitCm: 100, observedTime: "21.00", tmaCm: 350, weather: "hujan deras" },
          { stationId: "cikeas", normalLimitCm: 200, observedTime: "21.00", tmaCm: 360, weather: "hujan deras" },
          { stationId: "p2c", normalLimitCm: 350, observedTime: "21.00", tmaCm: 560, weather: "hujan deras" },
          { stationId: "bekasi", normalLimitCm: 250, observedTime: "21.00", tmaCm: 380, weather: "hujan deras" },
        ],
      },
      meta
    );

    expect(report.tweetId).toBe("999");
    expect(report.rawText).toBe(rawText);
    expect(report.summaryLevel).toBe("SIAGA_1");
    expect(report.readings).toHaveLength(4);
  });

  it("throws NonReportImageError when readings array is empty", () => {
    expect(() =>
      parseOcrPayload(
        {
          rawText: "Foto kondisi sungai tanpa tabel TMA",
          readings: [],
        },
        meta
      )
    ).toThrow(NonReportImageError);
  });

  it("throws NonReportImageError when p2c station reading is missing", () => {
    expect(() =>
      parseOcrPayload(
        {
          rawText: "Incomplete",
          readings: [
            { stationId: "cileungsi", normalLimitCm: 100, observedTime: "21.00", tmaCm: 50, weather: "mendung" },
          ],
        },
        meta
      )
    ).toThrow(/p2c/i);
  });

  it("throws when tmaCm is non-numeric", () => {
    expect(() =>
      parseOcrPayload(
        {
          rawText: "Bad OCR",
          readings: [
            { stationId: "p2c", normalLimitCm: 350, observedTime: "21.00", tmaCm: "abc", weather: "mendung" },
          ],
        },
        meta
      )
    ).toThrow();
  });
});
