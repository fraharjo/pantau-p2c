import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseReadingsFromText, parseRssItems } from "./poll-kp2c-tesseract.mjs";

const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");
const CRON_SECRET = process.env.CRON_SECRET || "";
const SINCE_DATE = (process.env.SINCE_DATE || "2026-12-14").trim();
// Convert YYYY-MM-DD in WIB (UTC+7) to UTC ISO timestamp
const SINCE_MS = Date.parse(`${SINCE_DATE}T00:00:00+07:00`);

const RSS_URLS = [
  process.env.TWEET_RSS_URL?.trim(),
  "https://fxtwitter.com/kp2c_info/feed.xml?count=100",
  "https://fixupx.com/kp2c_info/feed.xml?count=100",
  "https://fxtwitter.com/kp2c_info/media.xml?count=100",
  "https://fixupx.com/kp2c_info/media.xml?count=100",
  "https://fxtwitter.com/kp2c_info/feed.xml",
].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

async function fetchRssXml() {
  const errors = [];
  for (const url of RSS_URLS) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "pantau-p2c/1.0 (+https://github.com/fraharjo/pantau-p2c)",
          Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
      });
      if (!res.ok) {
        errors.push(`${url} -> HTTP ${res.status}`);
        continue;
      }
      return await res.text();
    } catch (err) {
      errors.push(`${url} -> ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`Semua URL RSS FxTwitter gagal: ${errors.join(" | ")}`);
}

async function fetchTweetsViaRelay() {
  const headers = {};
  if (CRON_SECRET) headers.Authorization = `Bearer ${CRON_SECRET}`;
  const res = await fetch(`${APP_URL}/api/ingest/feed?count=100`, { headers });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Relay /api/ingest/feed?count=100 HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = JSON.parse(text);
  return Array.isArray(data?.tweets) ? data.tweets : [];
}

function runTesseract(imagePath) {
  return execFileSync("tesseract", [imagePath, "stdout", "-l", "ind+eng", "--psm", "6"], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  }).trim();
}

async function main() {
  if (!APP_URL) {
    throw new Error("Secret APP_URL belum diset.");
  }
  if (Number.isNaN(SINCE_MS)) {
    throw new Error(`SINCE_DATE tidak valid: ${SINCE_DATE} (gunakan YYYY-MM-DD)`);
  }

  let items;
  try {
    const xml = await fetchRssXml();
    items = parseRssItems(xml);
    console.log(`RSS langsung (count=100) berhasil: ${items.length} item.`);
  } catch (err) {
    console.log(`RSS langsung gagal (${err instanceof Error ? err.message : err}). Mencoba relay Vercel...`);
    items = await fetchTweetsViaRelay();
    console.log(`Relay Vercel (count=100) berhasil: ${items.length} item.`);
  }

  const relevant = items
    .filter((t) => {
      if (!/\/kp2c_info\/status\/\d+/i.test(t.tweetUrl)) return false;
      if (!Array.isArray(t.imageUrls) || t.imageUrls.length === 0) return false;
      if (!/infokp2c|#tma|\btma\b|cileungsi|cikeas/i.test(t.text)) return false;
      const ts = Date.parse(t.postedAt);
      return !Number.isNaN(ts) && ts >= SINCE_MS;
    })
    .sort((a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt));

  console.log(`Ditemukan ${relevant.length} tweet resmi @kp2c_info sejak ${SINCE_DATE} WIB.`);

  let uploaded = 0;
  let skippedDuplicate = 0;
  let skippedNoP2c = 0;
  let failed = 0;

  const tempDir = mkdtempSync(join(tmpdir(), "kp2c-backfill-"));
  try {
    for (let idx = 0; idx < relevant.length; idx++) {
      const tweet = relevant[idx];
      const prefix = `[${idx + 1}/${relevant.length}] ${tweet.tweetId} (${tweet.postedAt}, ${tweet.imageUrls.length} img)`;

      try {
        const ocrParts = [];
        for (let i = 0; i < tweet.imageUrls.length; i++) {
          const imgUrl = tweet.imageUrls[i];
          const imgRes = await fetch(imgUrl);
          if (!imgRes.ok) {
            console.log(`${prefix} - gagal unduh img ${i + 1} (HTTP ${imgRes.status})`);
            continue;
          }
          const ext = /\.png(\?|$)/i.test(imgUrl) ? "png" : "jpg";
          const filePath = join(tempDir, `${tweet.tweetId}-${i + 1}.${ext}`);
          writeFileSync(filePath, Buffer.from(await imgRes.arrayBuffer()));
          const text = runTesseract(filePath);
          if (text) ocrParts.push(text);
        }

        const combinedText = ocrParts.join("\n\n").trim();
        const readings = parseReadingsFromText(combinedText);
        const hasP2c = readings.some((r) => r.stationId === "p2c");

        if (!combinedText || !hasP2c) {
          console.log(`${prefix} - SKIP (P2C tidak terbaca, total readings=${readings.length})`);
          skippedNoP2c++;
          continue;
        }

        const uploadRes = await fetch(`${APP_URL}/api/ingest/upload`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tweetId: tweet.tweetId,
            tweetUrl: tweet.tweetUrl,
            postedAt: tweet.postedAt,
            rawText: combinedText,
            readings,
            skipPush: true,
          }),
        });
        const data = await uploadRes.json().catch(() => ({}));
        if (!uploadRes.ok) {
          console.log(`${prefix} - GAGAL upload HTTP ${uploadRes.status}: ${JSON.stringify(data)}`);
          failed++;
          continue;
        }

        if (data.status === "skipped") {
          console.log(`${prefix} - SKIP duplikat`);
          skippedDuplicate++;
        } else {
          console.log(`${prefix} - OK (${readings.length} readings)`);
          uploaded++;
        }
      } catch (err) {
        console.log(`${prefix} - ERROR: ${err instanceof Error ? err.message : err}`);
        failed++;
      }
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  console.log("=== RINGKASAN BACKFILL ===");
  console.log(JSON.stringify({ sinceDate: SINCE_DATE, total: relevant.length, uploaded, skippedDuplicate, skippedNoP2c, failed }));
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
