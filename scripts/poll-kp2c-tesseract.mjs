import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");
const CRON_SECRET = process.env.CRON_SECRET || "";
const RSS_URLS = [
  process.env.TWEET_RSS_URL?.trim(),
  "https://fxtwitter.com/kp2c_info/feed.xml",
  "https://fxtwitter.com/kp2c_info/media.xml",
  "https://fixupx.com/kp2c_info/feed.xml",
  "https://fxtwitter.com/kp2c_info/feed.xml?count=10",
  "https://fxtwitter.com/kp2c_info/media.xml?count=10",
  "https://fixupx.com/kp2c_info/feed.xml?count=10",
].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

const NORMAL_LIMIT_CM = {
  cileungsi: 100,
  cikeas: 200,
  p2c: 350,
  bekasi: 250,
};

function decodeXmlEntities(input) {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractTag(block, tagName) {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match ? match[1].trim() : "";
}

function extractAttr(tag, attrName) {
  const regex = new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, "i");
  const match = tag.match(regex);
  return match ? decodeXmlEntities(match[1].trim()) : "";
}

function isImageUrl(url, mimeType = "") {
  if (/^image\//i.test(mimeType)) return true;
  if (/^video\//i.test(mimeType) || /\.mp4(\?|$)/i.test(url)) return false;
  return /\.(jpe?g|png|webp|gif)(\?|$)|pbs\.twimg\.com\/media\//i.test(url);
}

function stripHtml(html) {
  return decodeXmlEntities(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

export function parseRssItems(xml) {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const results = [];

  for (const itemXml of items) {
    const guid = decodeXmlEntities(extractTag(itemXml, "guid")).trim();
    const link = decodeXmlEntities(extractTag(itemXml, "link")).trim();
    const title = extractTag(itemXml, "title");
    const rawDesc = extractTag(itemXml, "description");
    const decodedDesc = decodeXmlEntities(rawDesc);
    const pubDateRaw = decodeXmlEntities(extractTag(itemXml, "pubDate")).trim();

    const statusSource = link || guid;
    const statusMatch = statusSource.match(/\/status\/(\d+)/i);
    if (!statusMatch) continue;
    const tweetId = statusMatch[1];
    const tweetUrl = link || guid;

    const parsedTime = pubDateRaw ? Date.parse(pubDateRaw) : NaN;
    const postedAt = Number.isNaN(parsedTime)
      ? new Date().toISOString()
      : new Date(parsedTime).toISOString();

    const imageSet = new Set();
    for (const tag of itemXml.match(/<enclosure\b[^>]*>/gi) ?? []) {
      const url = extractAttr(tag, "url");
      const type = extractAttr(tag, "type");
      if (url && isImageUrl(url, type)) imageSet.add(url);
    }
    for (const tag of itemXml.match(/<media:content\b[^>]*>/gi) ?? []) {
      const url = extractAttr(tag, "url");
      const type = extractAttr(tag, "type");
      if (url && isImageUrl(url, type)) imageSet.add(url);
    }
    for (const tag of decodedDesc.match(/<img\b[^>]*>/gi) ?? []) {
      const src = extractAttr(tag, "src");
      if (src && isImageUrl(src)) imageSet.add(src);
    }

    const text = stripHtml(decodedDesc) || stripHtml(title);
    results.push({ tweetId, tweetUrl, postedAt, text, imageUrls: [...imageSet] });
  }

  return results;
}

export function parseReadingsFromText(rawText) {
  const results = [];
  const seen = new Set();
  let currentStation = null;

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^[\s|•\-*]+/, "");
    if (!line) continue;

    if (/^hulu\s+cileungsi/i.test(line)) {
      currentStation = "cileungsi";
      continue;
    }
    if (/^hulu\s+cikeas/i.test(line)) {
      currentStation = "cikeas";
      continue;
    }
    if (/pertemuan\s+cileungsi|^\s*p2c\b/i.test(line) && !/p2c\s*:/i.test(line)) {
      currentStation = "p2c";
      continue;
    }
    if (/bawah\s+bendung\s+bekasi/i.test(line) && !/:\s*(normal|siaga)/i.test(line)) {
      currentStation = "bekasi";
      continue;
    }
    if (/^ket\s*:/i.test(line)) {
      currentStation = null;
      continue;
    }

    if (!currentStation) continue;
    const match = line.match(
      /^jam\s+(\d{1,2})[.:,\s]+(\d{2})\s+tma\s+(\d+)(\+*)\s*(?:\(([^)]*)\)?)?/i
    );
    if (!match) continue;

    const observedTime = `${match[1].padStart(2, "0")}.${match[2]}`;
    const tmaCm = Number(match[3]);
    const isPlus = Boolean(match[4] && match[4].length > 0);
    const weather = (match[5] ?? "").trim();

    const dedupeKey = `${currentStation}|${observedTime}|${tmaCm}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      stationId: currentStation,
      normalLimitCm: NORMAL_LIMIT_CM[currentStation],
      observedTime,
      tmaCm,
      isPlus,
      weather,
    });
  }

  return results;
}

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

async function getLatestStoredTweetId() {
  try {
    const res = await fetch(`${APP_URL}/api/status`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.latestReport?.tweetId ?? null;
  } catch {
    return null;
  }
}

function runTesseract(imagePath) {
  return execFileSync("tesseract", [imagePath, "stdout", "-l", "ind+eng", "--psm", "6"], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  }).trim();
}

async function fallbackGeminiPoll() {
  console.log("Fallback ke POST /api/ingest/poll (Gemini OCR)...");
  const headers = {};
  if (CRON_SECRET) headers.Authorization = `Bearer ${CRON_SECRET}`;
  const res = await fetch(`${APP_URL}/api/ingest/poll`, { method: "POST", headers });
  const body = await res.text();
  console.log(`Fallback HTTP Status: ${res.status}`);
  console.log(`Fallback Response: ${body}`);
  if (!res.ok) process.exit(1);
}

async function fetchTweetsViaRelay() {
  const headers = {};
  if (CRON_SECRET) headers.Authorization = `Bearer ${CRON_SECRET}`;
  const res = await fetch(`${APP_URL}/api/ingest/feed`, { headers });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Relay /api/ingest/feed HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = JSON.parse(text);
  return Array.isArray(data?.tweets) ? data.tweets : [];
}

async function main() {
  if (!APP_URL) {
    throw new Error("Secret APP_URL belum diset di GitHub repository secrets.");
  }

  let items;
  try {
    const xml = await fetchRssXml();
    items = parseRssItems(xml);
    console.log(`RSS langsung berhasil (${items.length} item).`);
  } catch (err) {
    console.log(`RSS langsung gagal (${err instanceof Error ? err.message : err}). Mencoba relay Vercel /api/ingest/feed...`);
    items = await fetchTweetsViaRelay();
    console.log(`Relay /api/ingest/feed berhasil (${items.length} item).`);
  }

  // Filter hanya postingan resmi @kp2c_info (bukan retweet akun lain) yang punya gambar laporan TMA
  const relevant = items.filter(
    (t) =>
      /\/kp2c_info\/status\/\d+/i.test(t.tweetUrl) &&
      t.imageUrls.length > 0 &&
      /infokp2c|#tma|\btma\b|cileungsi|cikeas/i.test(t.text)
  );

  if (relevant.length === 0) {
    console.log(`Tidak ada laporan TMA bergambar resmi dari @kp2c_info (${items.length} item RSS dicek).`);
    return;
  }

  const latest = relevant[0];
  console.log(`Tweet terbaru ditemukan: ${latest.tweetId} (${latest.imageUrls.length} gambar)`);

  const storedTweetId = await getLatestStoredTweetId();
  if (storedTweetId === latest.tweetId) {
    console.log(`Skip duplikat: tweetId ${latest.tweetId} sudah ada di server.`);
    return;
  }

  const tempDir = mkdtempSync(join(tmpdir(), "kp2c-ocr-"));
  const ocrParts = [];

  try {
    for (let i = 0; i < latest.imageUrls.length; i++) {
      const imgUrl = latest.imageUrls[i];
      console.log(`Mengunduh gambar ${i + 1}/${latest.imageUrls.length}: ${imgUrl}`);
      const imgRes = await fetch(imgUrl);
      if (!imgRes.ok) {
        throw new Error(`Gagal mengunduh gambar ${i + 1} (HTTP ${imgRes.status})`);
      }
      const ext = /\.png(\?|$)/i.test(imgUrl) ? "png" : "jpg";
      const filePath = join(tempDir, `page-${i + 1}.${ext}`);
      writeFileSync(filePath, Buffer.from(await imgRes.arrayBuffer()));

      const text = runTesseract(filePath);
      console.log(`Tesseract gambar ${i + 1}: ${text.length} karakter terbaca.`);
      if (text) ocrParts.push(text);
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  const combinedText = ocrParts.join("\n\n").trim();
  const readings = parseReadingsFromText(combinedText);
  const hasP2c = readings.some((r) => r.stationId === "p2c");

  console.log(`Total reading ter-parse: ${readings.length} (ada P2C: ${hasP2c})`);

  if (!combinedText || !hasP2c) {
    console.log("Tesseract belum menemukan pembacaan P2C lengkap. Mencoba fallback Gemini...");
    await fallbackGeminiPoll();
    return;
  }

  const payload = {
    tweetId: latest.tweetId,
    tweetUrl: latest.tweetUrl,
    postedAt: latest.postedAt,
    rawText: combinedText,
    readings,
  };

  const uploadRes = await fetch(`${APP_URL}/api/ingest/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const uploadBody = await uploadRes.text();
  console.log(`Upload HTTP Status: ${uploadRes.status}`);
  console.log(`Upload Response: ${uploadBody}`);

  if (!uploadRes.ok) {
    process.exit(1);
  }
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main().catch((err) => {
    console.error("Error:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
