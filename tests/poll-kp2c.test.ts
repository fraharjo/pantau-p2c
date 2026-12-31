import { describe, it, expect } from "vitest";
import { shouldPollNow } from "../scripts/poll-kp2c-tesseract.mjs";

const NOW = Date.parse("2026-12-25T10:00:00.000Z");

function minsAgo(m: number): string {
  return new Date(NOW - m * 60_000).toISOString();
}

describe("shouldPollNow (tiered polling)", () => {
  it("respects 14-minute cooldown unless forcePoll is true", () => {
    const statusData = {
      lastCheckedAt: minsAgo(10),
      effectiveP2CLevel: "SIAGA_1",
      latestReport: {
        tweetId: "123",
        summaryLevel: "SIAGA_1",
        readings: [{ stationId: "p2c", tmaCm: 600, weather: "hujan" }],
      },
    };
    expect(shouldPollNow(statusData, NOW, false)).toMatchObject({
      poll: false,
      tier: "cooldown",
    });
    expect(shouldPollNow(statusData, NOW, true)).toMatchObject({
      poll: true,
      tier: "force",
    });
  });

  it("polls every 15m (high tier) when TMA >= 80% of normal limit", () => {
    const statusData = {
      lastCheckedAt: minsAgo(16),
      effectiveP2CLevel: "NORMAL",
      latestReport: {
        tweetId: "123",
        summaryLevel: "NORMAL",
        readings: [
          { stationId: "cileungsi", tmaCm: 80, weather: "terang" }, // 80% of 100
          { stationId: "p2c", tmaCm: 200, weather: "terang" },
        ],
      },
    };
    expect(shouldPollNow(statusData, NOW, false)).toMatchObject({
      poll: true,
      tier: "high",
    });
  });

  it("polls every ~60m (rain tier) when upstream has rain but TMA < 80% normal", () => {
    const baseReport = {
      tweetId: "123",
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", tmaCm: 40, weather: "gerimis" },
        { stationId: "p2c", tmaCm: 150, weather: "terang" },
      ],
    };

    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(20), effectiveP2CLevel: "NORMAL", latestReport: baseReport }, NOW, false)
    ).toMatchObject({ poll: false, tier: "rain" });

    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(56), effectiveP2CLevel: "NORMAL", latestReport: baseReport }, NOW, false)
    ).toMatchObject({ poll: true, tier: "rain" });
  });

  it("polls every ~3h (normal tier) when all stations < 80% and clear", () => {
    const baseReport = {
      tweetId: "123",
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", tmaCm: 40, weather: "terang" },
        { stationId: "p2c", tmaCm: 150, weather: "terang" },
      ],
    };

    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(90), effectiveP2CLevel: "NORMAL", latestReport: baseReport }, NOW, false)
    ).toMatchObject({ poll: false, tier: "normal" });

    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(176), effectiveP2CLevel: "NORMAL", latestReport: baseReport }, NOW, false)
    ).toMatchObject({ poll: true, tier: "normal" });
  });

  it("treats Twitter as secondary backup when WA/manual report is still fresh", () => {
    const waHighRisk = {
      tweetId: "kp2c-2026-12-31-1745",
      postedAt: minsAgo(25),
      summaryLevel: "SIAGA_3",
      readings: [{ stationId: "p2c", tmaCm: 400, weather: "hujan" }],
    };
    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(20), effectiveP2CLevel: "SIAGA_3", latestReport: waHighRisk }, NOW, false)
    ).toMatchObject({ poll: false, tier: "wa-fresh" });

    // Once WA data is >= 35m old in high-risk mode, Twitter fallback activates
    expect(
      shouldPollNow(
        {
          lastCheckedAt: minsAgo(20),
          effectiveP2CLevel: "SIAGA_3",
          latestReport: { ...waHighRisk, postedAt: minsAgo(36) },
        },
        NOW,
        false
      )
    ).toMatchObject({ poll: true, tier: "high" });

    // Normal mode skips Twitter while WA data < 180m old, even if lastCheckedAt was 176m ago
    const waNormal = {
      tweetId: "kp2c-2026-12-31-1500",
      postedAt: minsAgo(120),
      summaryLevel: "NORMAL",
      readings: [
        { stationId: "cileungsi", tmaCm: 40, weather: "terang" },
        { stationId: "p2c", tmaCm: 150, weather: "terang" },
      ],
    };
    expect(
      shouldPollNow({ lastCheckedAt: minsAgo(176), effectiveP2CLevel: "NORMAL", latestReport: waNormal }, NOW, false)
    ).toMatchObject({ poll: false, tier: "wa-fresh" });
  });
});
