import { describe, it, expect } from "vitest";
import { parseKp2cWhatsAppReport } from "@/lib/kp2c-parser";

const SAMPLE_WA_REPORT = `InfoKP2C
Jumat, 18/12/2026

Level Siaga:
Pos Cileungsi: Siaga 4
Pos Cikeas: Siaga 3
P2C: Siaga 1
Bawah Bendung Bekasi: Siaga 2

*Hulu Cileungsi*
Jam 18 15 tma 500++ (gerimis
Jam 19.00 tma 150 (mendung)
Jam 19.30 tma 120

*Hulu Cikeas*
Jam 18.00 tma 250 (hujan)
Jam 18.30 tma abc (hujan)

Pertemuan Cileungsi–Cikeas (P2C)
Jam 18.00 tma 690 (mendung)
Jam 19.00 tma 620 ()

Bawah Bendung Bekasi
Jam 18.00 tma 570 (terang)
Catatan operator: pintu air dibuka sebagian

Salam Tangguh`;

describe("parseKp2cWhatsAppReport", () => {
  it("parses date, Level Siaga for all 4 stations, and reading rows", () => {
    const parsed = parseKp2cWhatsAppReport(SAMPLE_WA_REPORT);

    expect(parsed.reportDateKey).toBe("2026-12-18");
    expect(parsed.stationLevels.cileungsi?.label).toBe("Siaga 4");
    expect(parsed.stationLevels.cikeas?.label).toBe("Siaga 3");
    expect(parsed.stationLevels.p2c?.label).toBe("Siaga 1");
    expect(parsed.stationLevels.bekasi?.label).toBe("Siaga 2");

    expect(parsed.readings.length).toBe(7);
  });

  it("handles 500++, space-separated time (18 15), empty weather, and unclosed paren", () => {
    const parsed = parseKp2cWhatsAppReport(SAMPLE_WA_REPORT);

    const row1815 = parsed.readingRows.find(
      (r) => r.stationId === "cileungsi" && r.observedTime === "18.15"
    );
    expect(row1815).toBeDefined();
    expect(row1815?.tmaCm).toBe(500);
    expect(row1815?.isPlus).toBe(true);
    expect(row1815?.weather).toBe("gerimis");
    expect(row1815?.warnings.some((w) => w.includes("dinormalisasi"))).toBe(true);
    expect(row1815?.warnings.some((w) => w.includes("di atas 500"))).toBe(true);
    expect(row1815?.warnings.some((w) => w.includes("tidak ditutup"))).toBe(true);

    const rowEmptyWeather = parsed.readingRows.find(
      (r) => r.stationId === "cileungsi" && r.observedTime === "19.30"
    );
    expect(rowEmptyWeather?.weather).toBe("");

    const rowEmptyParens = parsed.readingRows.find(
      (r) => r.stationId === "p2c" && r.observedTime === "19.00"
    );
    expect(rowEmptyParens?.weather).toBe("");
  });

  it("flags unparsed lines instead of silently dropping them", () => {
    const parsed = parseKp2cWhatsAppReport(SAMPLE_WA_REPORT);

    expect(parsed.unparsedLines.length).toBe(2);
    expect(parsed.unparsedLines[0].text).toContain("tma abc");
    expect(parsed.unparsedLines[0].reason).toContain("TMA");
    expect(parsed.unparsedLines[1].text).toContain("Catatan operator");
  });

  it("produces deterministic dedupeKey when pasted twice (even with extra whitespace)", () => {
    const first = parseKp2cWhatsAppReport(SAMPLE_WA_REPORT);
    const second = parseKp2cWhatsAppReport(`\n\n${SAMPLE_WA_REPORT}\n  \n`);
    expect(first.dedupeKey).toBe(second.dedupeKey);
  });

  it("parses Indonesian named month dates", () => {
    const parsed = parseKp2cWhatsAppReport(`Rabu, 23 Desember 2026\nP2C\nJam 07.00 tma 170 (terang)`);
    expect(parsed.reportDateKey).toBe("2026-12-23");
    expect(parsed.readings[0]).toMatchObject({
      stationId: "p2c",
      observedTime: "07.00",
      tmaCm: 170,
      weather: "terang",
    });
  });

  it("flags reading lines that appear before any station header", () => {
    const parsed = parseKp2cWhatsAppReport(`Jam 08.00 tma 100 (terang)`);
    expect(parsed.readings.length).toBe(0);
    expect(parsed.unparsedLines.length).toBe(1);
    expect(parsed.unparsedLines[0].reason).toContain("Belum ada nama pos");
  });
});
