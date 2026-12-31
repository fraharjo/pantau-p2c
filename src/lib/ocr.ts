import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import type { Kp2cReport } from "@/lib/types";
import { classifyP2CLevel, getLatestStationTma } from "@/lib/flood";

const ReadingSchema = z.object({
  stationId: z.enum(["cileungsi", "cikeas", "p2c", "bekasi"]),
  normalLimitCm: z.number().finite().nonnegative().max(1000),
  observedTime: z.string().min(1).max(20),
  tmaCm: z.number().finite().nonnegative().max(2000),
  isPlus: z.boolean().optional(),
  weather: z.string().max(60).default(""),
});

const OcrPayloadSchema = z.object({
  rawText: z.string().min(1).max(20000),
  readings: z.array(ReadingSchema).min(1).max(200),
});

export class NonReportImageError extends Error {
  constructor(message = "Gambar tidak berisi data pembacaan TMA KP2C.") {
    super(message);
    this.name = "NonReportImageError";
  }
}

export function parseOcrPayload(
  rawJson: unknown,
  meta: { tweetId: string; tweetUrl: string; postedAt: string }
): Kp2cReport {
  if (
    rawJson &&
    typeof rawJson === "object" &&
    "readings" in rawJson &&
    Array.isArray((rawJson as { readings?: unknown }).readings) &&
    (rawJson as { readings: unknown[] }).readings.length === 0
  ) {
    throw new NonReportImageError();
  }

  const parsed = OcrPayloadSchema.parse(rawJson);

  const hasP2c = parsed.readings.some((r) => r.stationId === "p2c");
  if (!hasP2c) {
    throw new NonReportImageError("OCR payload missing required P2C station reading");
  }

  const report: Kp2cReport = {
    tweetId: meta.tweetId,
    tweetUrl: meta.tweetUrl,
    postedAt: meta.postedAt,
    rawText: parsed.rawText,
    summaryLevel: "NORMAL",
    readings: parsed.readings,
  };

  const p2cTma = getLatestStationTma(report, "p2c") ?? 0;
  report.summaryLevel = classifyP2CLevel(p2cTma);
  return report;
}

const OCR_PROMPT = `Kamu membaca screenshot laporan WhatsApp/Telegram resmi dari KP2C (Komunitas Peduli Sungai Cileungsi Cikeas).
Kembalikan JSON dengan format PERSIS berikut:
{
  "rawText": "salin teks asli laporan KP2C secara utuh tanpa pengeditan",
  "readings": [
    {
      "stationId": "cileungsi" | "cikeas" | "p2c" | "bekasi",
      "normalLimitCm": number,
      "observedTime": "HH.MM",
      "tmaCm": number,
      "weather": "string"
    }
  ]
}
PENTING:
- Ekstrak SEMUA baris pembacaan jam (bukan hanya yang terbaru!) secara berurutan dari jam paling awal sampai paling akhir untuk setiap pos (cileungsi normal 100, cikeas normal 200, p2c normal 350, bekasi normal 250).
- Jika tertulis format "500++", tulis tmaCm sebagai angka 500.
- Normalisasi format jam seperti "18 15" menjadi "18.15".
- Jangan tambahkan teks di luar JSON.`;

const OCR_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|high demand|overloaded/i.test(msg);
}

export async function extractReportFromImage(
  imageBase64: string,
  mimeType: string,
  meta: { tweetId: string; tweetUrl: string; postedAt: string }
): Promise<Kp2cReport> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }

  const ai = new GoogleGenAI({ apiKey });
  let lastError: unknown = null;

  for (const model of OCR_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          { text: OCR_PROMPT },
        ],
        config: {
          responseMimeType: "application/json",
        },
      });

      const text = response.text;
      if (!text) {
        throw new Error(`Model ${model} mengembalikan respons kosong`);
      }
      const rawJson: unknown = JSON.parse(text);
      return parseOcrPayload(rawJson, meta);
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientError(err)) {
        throw err;
      }
      // Transient 503/429: fall back to the next model in OCR_MODELS
    }
  }

  const detail = lastError instanceof Error ? lastError.message : "Server AI sedang sibuk";
  throw new Error(`Gemini OCR sedang sibuk (503). Coba upload ulang sebentar lagi. Detail: ${detail}`);
}
