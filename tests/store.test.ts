import { describe, it, expect } from "vitest";
import { createMemoryStore } from "@/lib/store";
import type { Kp2cReport } from "@/lib/types";

const sampleReport = (tweetId: string, postedAt: string, p2cCm: number): Kp2cReport => ({
  tweetId,
  tweetUrl: `https://x.com/kp2c_info/status/${tweetId}`,
  postedAt,
  rawText: `Laporan KP2C ${tweetId}`,
  summaryLevel: p2cCm > 550 ? "SIAGA_1" : p2cCm > 450 ? "SIAGA_2" : p2cCm > 350 ? "SIAGA_3" : "NORMAL",
  readings: [
    { stationId: "cileungsi", normalLimitCm: 100, observedTime: "21.00", tmaCm: 50, weather: "mendung" },
    { stationId: "cikeas", normalLimitCm: 200, observedTime: "21.00", tmaCm: 140, weather: "mendung" },
    { stationId: "p2c", normalLimitCm: 350, observedTime: "21.00", tmaCm: p2cCm, weather: "mendung" },
    { stationId: "bekasi", normalLimitCm: 250, observedTime: "21.00", tmaCm: 210, weather: "mendung" },
  ],
});

describe("MemoryStore", () => {
  it("deduplicates by tweetId via hasTweetId", async () => {
    const store = createMemoryStore();
    expect(await store.hasTweetId("abc")).toBe(false);
    await store.saveReport(sampleReport("abc", "2026-12-21T14:00:00Z", 170));
    expect(await store.hasTweetId("abc")).toBe(true);
  });

  it("returns newest report by postedAt from getLatestReport", async () => {
    const store = createMemoryStore();
    await store.saveReport(sampleReport("old", "2026-12-21T10:00:00Z", 150));
    await store.saveReport(sampleReport("new", "2026-12-21T15:00:00Z", 390));
    const latest = await store.getLatestReport();
    expect(latest?.tweetId).toBe("new");
    expect(latest?.summaryLevel).toBe("SIAGA_3");
  });

  it("records ingestion logs and returns latest", async () => {
    const store = createMemoryStore();
    await store.logIngestion({
      source: "poll",
      status: "ok",
      message: "Checked",
      tweetId: null,
      checkedAt: "2026-12-21T14:00:00Z",
    });
    await store.logIngestion({
      source: "poll",
      status: "error",
      message: "Timeout",
      tweetId: null,
      checkedAt: "2026-12-21T14:10:00Z",
    });
    const latest = await store.getLatestIngestionLog();
    expect(latest?.status).toBe("error");
    expect(latest?.message).toBe("Timeout");
  });

  it("saves, lists, and removes push subscriptions", async () => {
    const store = createMemoryStore();
    await store.saveSubscription({
      endpoint: "https://push.example/1",
      p256dhKey: "k1",
      authKey: "a1",
      minLevel: "SIAGA_3",
      stations: ["p2c"],
    });
    expect((await store.getSubscriptions()).length).toBe(1);
    await store.removeSubscription("https://push.example/1");
    expect((await store.getSubscriptions()).length).toBe(0);
  });

  it("saves and lists crowd flood reports sorted newest first", async () => {
    const store = createMemoryStore();
    await store.saveFloodReport({
      areaName: "Kemang IFI Graha",
      lat: -6.2869,
      lng: 106.9708,
      depth: "semata_kaki",
      note: "Air mulai naik di jalan utama",
      reportedAt: "2026-12-22T06:00:00Z",
    });
    await store.saveFloodReport({
      areaName: "Pondok Gede Permai (PGP)",
      lat: -6.3054,
      lng: 106.9735,
      depth: "selutut",
      note: "Masuk halaman",
      reportedAt: "2026-12-22T07:00:00Z",
    });
    const list = await store.getFloodReports(10);
    expect(list).toHaveLength(2);
    expect(list[0].areaName).toBe("Pondok Gede Permai (PGP)");
    expect(list[0].depth).toBe("selutut");
  });
});
