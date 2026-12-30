import { STATION_META } from "@/lib/flood";
import type { StationId, StationReading } from "@/lib/types";

export interface ParsedStationLevel {
  stationId: StationId;
  label: string; // "Normal" | "Siaga 4" | "Siaga 3" | "Siaga 2" | "Siaga 1"
  rawLine: string;
}

export interface ParsedReadingRow extends StationReading {
  rawLine: string;
  lineNumber: number;
  warnings: string[];
}

export interface UnparsedLine {
  lineNumber: number; // 1-indexed
  text: string;
  reason: string;
}

export interface ParsedKp2cReport {
  reportDateKey: string | null; // "YYYY-MM-DD"
  reportDateDisplay: string | null;
  stationLevels: Partial<Record<StationId, ParsedStationLevel>>;
  readings: StationReading[];
  readingRows: ParsedReadingRow[];
  unparsedLines: UnparsedLine[];
  dedupeKey: string;
}

const MONTH_ID_MAP: Record<string, string> = {
  jan: "01",
  januari: "01",
  feb: "02",
  februari: "02",
  mar: "03",
  maret: "03",
  apr: "04",
  april: "04",
  mei: "05",
  jun: "06",
  juni: "06",
  jul: "07",
  juli: "07",
  agt: "08",
  agu: "08",
  agustus: "08",
  sep: "09",
  sept: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  nov: "11",
  november: "11",
  des: "12",
  desember: "12",
};

function stripWaFormatting(line: string): string {
  return line
    .replace(/[*_~`]/g, "")
    .replace(/\u200B|\u200E|\u200F|\uFEFF/g, "")
    .trim();
}

function isDecorativeLine(clean: string): boolean {
  return /^[-–—=_•·.]{2,}$/.test(clean);
}

function normalizeLevelLabel(txt: string): string | null {
  if (/siaga\s*1/i.test(txt)) return "Siaga 1";
  if (/siaga\s*2/i.test(txt)) return "Siaga 2";
  if (/siaga\s*3/i.test(txt)) return "Siaga 3";
  if (/siaga\s*4/i.test(txt)) return "Siaga 4";
  if (/\bnormal\b/i.test(txt)) return "Normal";
  return null;
}

function detectStationHeader(clean: string): StationId | null {
  const withoutLimits = clean
    .replace(/\(\s*(?:batas\s+)?(?:tma\s+)?normal[^)]*\)/gi, "")
    .replace(/[:;–—-]+$/, "")
    .trim();

  if (/^(?:pos\s+)?(?:hulu\s+)?cileungsi$/i.test(withoutLimits)) return "cileungsi";
  if (/^(?:pos\s+)?(?:hulu\s+)?cikeas$/i.test(withoutLimits)) return "cikeas";
  if (/^(?:pertemuan\s+cileungsi\s*[-–—]\s*cikeas(?:\s*\(\s*p2c\s*\))?|p2c)$/i.test(withoutLimits)) {
    return "p2c";
  }
  if (/^(?:bawah\s+)?bendung\s+bekasi$/i.test(withoutLimits)) return "bekasi";
  return null;
}

function parseDateFromLine(
  clean: string
): { dateKey: string; display: string } | null {
  // Format 1: DD/MM/YYYY or DD-MM-YYYY (with optional 2-digit year)
  const numeric = clean.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2}|\d{2})\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const rawYear = Number(numeric[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return { dateKey, display: clean };
    }
  }

  // Format 2: DD Desember 2026 / DD Des 2026
  const named = clean.match(
    /\b(\d{1,2})\s+(jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|ag(?:t|u|ustus)|sep(?:t|tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)\s+(20\d{2})\b/i
  );
  if (named) {
    const day = Number(named[1]);
    const month = MONTH_ID_MAP[named[2].toLowerCase()];
    const year = Number(named[3]);
    if (day >= 1 && day <= 31 && month) {
      const dateKey = `${year}-${month}-${String(day).padStart(2, "0")}`;
      return { dateKey, display: clean };
    }
  }

  return null;
}

/**
 * Deterministic 64-bit-ish hash (works identically in browser & Node.js without node:crypto)
 * used to prevent duplicate imports when the same WhatsApp report is pasted twice.
 */
function computeStableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function buildKp2cDedupeKey(
  reportDateKey: string | null,
  readings: StationReading[],
  rawText: string
): string {
  const normalizedReadings = readings
    .map((r) => `${r.stationId}|${r.observedTime}|${r.tmaCm}|${r.isPlus ? "+" : ""}|${(r.weather || "").trim().toLowerCase()}`)
    .sort()
    .join(";");
  const basis = normalizedReadings
    ? `${reportDateKey ?? "nodate"}::${normalizedReadings}`
    : `${reportDateKey ?? "nodate"}::${rawText.replace(/\s+/g, " ").trim()}`;
  const hash = computeStableHash(basis);
  return `wa-${reportDateKey ?? "nodate"}-${hash}`;
}

/**
 * Parses a pasted KP2C WhatsApp report while NEVER silently dropping unparsed lines.
 * Handles:
 * - Date line (DD/MM/YYYY, DD-MM-YYYY, or Indonesian month names)
 * - Level Siaga lines for Hulu Cileungsi, Hulu Cikeas, P2C, Bawah Bendung Bekasi
 * - Reading lines: "Jam HH.MM tma N (cuaca)"
 * - Variations: "500++" / "500+" / ">500", "18 15" without dot, "18:15",
 *   empty weather, and unclosed parentheses "(mendung".
 */
export function parseKp2cWhatsAppReport(rawText: string): ParsedKp2cReport {
  const lines = rawText.split(/\r?\n/);

  let reportDateKey: string | null = null;
  let reportDateDisplay: string | null = null;
  let currentStation: StationId | null = null;

  const stationLevels: Partial<Record<StationId, ParsedStationLevel>> = {};
  const readingRows: ParsedReadingRow[] = [];
  const unparsedLines: UnparsedLine[] = [];
  const seenKey = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const clean = stripWaFormatting(rawLine);

    if (!clean || isDecorativeLine(clean)) continue;

    // 1. Try explicit Level Siaga line (e.g. "Pos Cileungsi: Siaga 4", "P2C - Siaga 1")
    const levelMatch = clean.match(
      /^(pos\s+cileungsi|hulu\s+cileungsi|cileungsi|pos\s+cikeas|hulu\s+cikeas|cikeas|pertemuan\s+cileungsi\s*[-–—]\s*cikeas(?:\s*\(p2c\))?|p2c|bawah\s+bendung\s+bekasi|bendung\s+bekasi)\s*[:;\-–—]\s*(.+)$/i
    );
    if (levelMatch) {
      const label = normalizeLevelLabel(levelMatch[2]);
      if (label) {
        const key = levelMatch[1].toLowerCase();
        const stationId: StationId = key.includes("cileungsi")
          ? "cileungsi"
          : key.includes("cikeas")
          ? "cikeas"
          : key.includes("bekasi")
          ? "bekasi"
          : "p2c";
        stationLevels[stationId] = { stationId, label, rawLine: clean };
        continue;
      }
    }

    // 2. Try station section header (switches currentStation)
    const headerStation = detectStationHeader(clean);
    if (headerStation) {
      currentStation = headerStation;
      continue;
    }

    // 3. Try known informational/header lines (do not treat as error)
    if (/^level\s+siaga\s*:?$/i.test(clean)) continue;
    if (/^batas\s+normal\b/i.test(clean)) continue;
    if (/^tma\s+normal\b/i.test(clean)) continue;
    if (/^(info\s*kp2c|laporan\s+kp2c|komunitas\s+peduli\s+sungai|salam\s+tangguh|siap\s+untuk\s+selamat|#)/i.test(clean)) {
      const maybeDate = parseDateFromLine(clean);
      if (maybeDate && !reportDateKey) {
        reportDateKey = maybeDate.dateKey;
        reportDateDisplay = maybeDate.display;
      }
      continue;
    }

    // 4. Try date line (before readings or anywhere if not yet found)
    if (!reportDateKey) {
      const dateInfo = parseDateFromLine(clean);
      if (dateInfo && !/\btma\b/i.test(clean)) {
        reportDateKey = dateInfo.dateKey;
        reportDateDisplay = dateInfo.display;
        continue;
      }
    }

    // 5. Try reading line: "Jam HH.MM tma N (cuaca)" and variations
    const readingMatch = clean.match(
      /^(?:jam\s+|pukul\s+)?(\d{1,2})\s*([.:,\s])\s*(\d{2})\s*(?:wib\s*)?(?:tma\s*[:=]?\s*)(.+)$/i
    );
    if (readingMatch) {
      const hour = Number(readingMatch[1]);
      const minute = Number(readingMatch[3]);
      const sep = readingMatch[2];
      const rest = readingMatch[4].trim();

      if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
        unparsedLines.push({
          lineNumber,
          text: rawLine.trim(),
          reason: `Format jam tidak valid (${readingMatch[1]}${sep}${readingMatch[3]})`,
        });
        continue;
      }

      if (!currentStation) {
        unparsedLines.push({
          lineNumber,
          text: rawLine.trim(),
          reason: "Belum ada nama pos di atas baris ini",
        });
        continue;
      }

      const tmaMatch = rest.match(/^([<>≤≥«»‹›])?\s*(\d{2,4})\s*(\+{1,2})?\s*(?:cm)?\s*(.*)$/i);
      if (!tmaMatch) {
        unparsedLines.push({
          lineNumber,
          text: rawLine.trim(),
          reason: "Nilai TMA tidak terbaca",
        });
        continue;
      }

      const observedTime = `${String(hour).padStart(2, "0")}.${String(minute).padStart(2, "0")}`;
      const tmaCm = Number(tmaMatch[2]);
      const isPlus = Boolean(tmaMatch[1] === ">" || tmaMatch[3]);
      let weatherRaw = (tmaMatch[4] ?? "").trim();
      const warnings: string[] = [];

      if (/\s/.test(sep)) {
        warnings.push(`Jam "${readingMatch[1]} ${readingMatch[3]}" dinormalisasi ke ${observedTime}`);
      }
      if (isPlus) {
        warnings.push(`TMA di atas ${tmaCm} cm (ditandai ${tmaCm}+)`);
      }

      // Handle weather with normal parens, unclosed "(mendung", or empty
      let weather = "";
      if (weatherRaw.startsWith("(")) {
        if (weatherRaw.includes(")")) {
          const inner = weatherRaw.slice(1, weatherRaw.indexOf(")")).trim();
          weather = inner;
        } else {
          const inner = weatherRaw.slice(1).trim();
          weather = inner;
          warnings.push("Kurung cuaca tidak ditutup");
        }
      } else if (weatherRaw) {
        weather = weatherRaw.replace(/[()]/g, "").trim();
      }

      const dedupeRowKey = `${currentStation}|${observedTime}`;
      if (seenKey.has(dedupeRowKey)) {
        warnings.push(`Jam duplikat pada ${STATION_META[currentStation].shortName} (${observedTime})`);
      }
      seenKey.add(dedupeRowKey);

      readingRows.push({
        stationId: currentStation,
        observedTime,
        tmaCm,
        normalLimitCm: STATION_META[currentStation].normalLimitCm,
        ...(isPlus ? { isPlus: true } : {}),
        weather,
        rawLine: rawLine.trim(),
        lineNumber,
        warnings,
      });
      continue;
    }

    // 6. Anything else is NOT silently discarded — flag it for admin review!
    unparsedLines.push({
      lineNumber,
      text: rawLine.trim(),
      reason: "Format baris tidak dikenali",
    });
  }

  const readings: StationReading[] = readingRows.map((row) => ({
    stationId: row.stationId,
    observedTime: row.observedTime,
    tmaCm: row.tmaCm,
    normalLimitCm: row.normalLimitCm,
    ...(row.isPlus ? { isPlus: true } : {}),
    weather: row.weather ?? "",
  }));

  const dedupeKey = buildKp2cDedupeKey(reportDateKey, readings, rawText);

  return {
    reportDateKey,
    reportDateDisplay,
    stationLevels,
    readings,
    readingRows,
    unparsedLines,
    dedupeKey,
  };
}

const KP2C_DOMAIN_KEYWORD_RE =
  /\b(cileungsi|cikeas|p2c|bekasi|tma|siaga|normal|batas|jam|pukul|wib|mendung|hujan|gerimis|terang|cerah|kp2c|ket|admin|group|grup|telegram|whatsapp|wa|nama|alamat|hp|salam|tangguh|selamat|info|laporan|status|banjir|pos|sungai|pantau|silahkan|gabung|join|catatan|operator|pintu|air|dibuka|ditutup|sumber)\b/i;

const KP2C_SAFE_DATA_RE = /(?:\b08\d{6,}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b)/;

function isOcrNoiseLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (KP2C_DOMAIN_KEYWORD_RE.test(trimmed) || KP2C_SAFE_DATA_RE.test(trimmed)) {
    return false;
  }

  // Stray OCR symbol artifacts commonly produced from river/photo textures
  if (/[\\|“”„«»=]/.test(trimmed) || /--\s*[A-Z]{1,3}$/.test(trimmed)) {
    return true;
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  if (tokens.length === 1) {
    // Single 1-3 char fragment like "BP" or "“si"
    return tokens[0].length <= 3;
  }

  const shortTokens = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, "").length <= 2).length;
  const totalChars = tokens.reduce((acc, t) => acc + t.length, 0);
  const avgLen = totalChars / tokens.length;

  return shortTokens / tokens.length >= 0.5 || avgLen <= 2.6;
}

function isOcrNoiseBlock(lines: string[]): boolean {
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  if (nonEmpty.length < 3) return false;
  if (nonEmpty.some((l) => KP2C_DOMAIN_KEYWORD_RE.test(l) || KP2C_SAFE_DATA_RE.test(l))) {
    return false;
  }
  const noiseCount = nonEmpty.filter(isOcrNoiseLine).length;
  return noiseCount / nonEmpty.length >= 0.6;
}

/**
 * Strips Tesseract OCR gibberish blocks (e.g. from attached river photos or banners)
 * while preserving all legitimate KP2C report lines, station readings, and admin footers.
 */
export function sanitizeKp2cRawText(rawText: string): string {
  if (!rawText) return "";

  // 1. Filter out paragraph blocks separated by blank lines that are pure OCR noise
  const rawBlocks = rawText.split(/\r?\n\s*\r?\n/);
  const keptBlocks = rawBlocks.filter((block) => !isOcrNoiseBlock(block.split(/\r?\n/)));

  // 2. Also trim any trailing OCR noise run attached without a blank line
  const lines = keptBlocks.join("\n\n").split(/\r?\n/);
  let end = lines.length;
  while (end > 0 && !lines[end - 1].trim()) {
    end--;
  }

  // Scan from the bottom to find the last line that clearly belongs to KP2C content
  let lastValidIdx = -1;
  for (let i = end - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (!t) continue;
    if (KP2C_DOMAIN_KEYWORD_RE.test(t) || KP2C_SAFE_DATA_RE.test(t)) {
      lastValidIdx = i;
      break;
    }
  }

  if (lastValidIdx >= 0 && end - 1 - lastValidIdx >= 3) {
    const trailing = lines.slice(lastValidIdx + 1, end).filter((l) => l.trim());
    if (trailing.length >= 3 && trailing.filter(isOcrNoiseLine).length / trailing.length >= 0.6) {
      end = lastValidIdx + 1;
    }
  }

  return lines.slice(0, end).join("\n").trim();
}
