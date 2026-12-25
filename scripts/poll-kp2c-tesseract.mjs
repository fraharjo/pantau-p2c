import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");
const CRON_SECRET = process.env.CRON_SECRET || "";
const WEIR_API_KEY = (process.env.WEIR_API_KEY || "").trim();
const FORCE_POLL = process.env.FORCE_POLL === "true" || process.env.FORCE_POLL === "1";
const JSON_API_URLS = [
  "https://api.fxtwitter.com/2/profile/kp2c_info/media?count=15",
  "https://api.fxtwitter.com/2/profile/kp2c_info/statuses?with_replies=1&count=15",
  "https://api.fxtwitter.com/2/profile/kp2c_info/statuses?count=15",
];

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

function normalizeOrigImageUrl(url) {
  if (/pbs\.twimg\.com\/media\//i.test(url) && !/[?&]name=/i.test(url)) {
    return `${url}${url.includes("?") ? "&" : "?"}name=orig`;
  }
  return url;
}

export function parseFxTwitterV2Json(payload, expectedHandle = "kp2c_info") {
  if (!payload || typeof payload !== "object") return [];
  const rawList = Array.isArray(payload.results)
    ? payload.results
    : Array.isArray(payload.statuses)
    ? payload.statuses
    : Array.isArray(payload.tweets)
    ? payload.tweets
    : Array.isArray(payload.data)
    ? payload.data
    : [];

  const results = [];
  for (const post of rawList) {
    if (!post || typeof post !== "object") continue;
    if (post.type === "tombstone") continue;
    if (post.reposted_by) continue;

    const screenName = String(post.author?.screen_name ?? "").replace(/^@/, "");
    if (expectedHandle && screenName && screenName.toLowerCase() !== expectedHandle.toLowerCase()) {
      continue;
    }

    const tweetId = String(post.id ?? "").trim();
    if (!/^\d+$/.test(tweetId)) continue;

    const tweetUrl =
      typeof post.url === "string" && post.url.trim()
        ? post.url.trim()
        : `https://x.com/${screenName || expectedHandle}/status/${tweetId}`;

    const parsedTime = post.created_at ? Date.parse(post.created_at) : NaN;
    const postedAt = Number.isNaN(parsedTime)
      ? new Date().toISOString()
      : new Date(parsedTime).toISOString();

    const imageSet = new Set();
    const photoSources = [
      ...(Array.isArray(post.media?.photos) ? post.media.photos : []),
      ...(Array.isArray(post.media?.all) ? post.media.all : []),
      ...(Array.isArray(post.photos) ? post.photos : []),
    ];
    for (const m of photoSources) {
      if (!m || typeof m !== "object") continue;
      const type = String(m.type ?? "").toLowerCase();
      if (type && type !== "photo" && type !== "image") continue;
      const url = typeof m.url === "string" ? m.url.trim() : "";
      if (url && !/\.mp4(\?|$)/i.test(url)) {
        imageSet.add(normalizeOrigImageUrl(url));
      }
    }

    results.push({
      tweetId,
      tweetUrl,
      postedAt,
      text: String(post.text ?? "").trim(),
      imageUrls: [...imageSet],
    });
  }

  return results;
}

async function fetchViaJsonApi() {
  const errors = [];
  for (const url of JSON_API_URLS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": "pantau-p2c/1.0 (+https://github.com/fraharjo/pantau-p2c)",
            Accept: "application/json",
          },
        });
        if (!res.ok) {
          if ((res.status === 404 || res.status >= 500) && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          errors.push(`${url} -> HTTP ${res.status}`);
          break;
        }
        const data = await res.json();
        const code = typeof data?.code === "number" ? data.code : 200;
        if (code !== 200) {
          if ((code === 404 || code >= 500) && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          errors.push(`${url} -> JSON code ${code}`);
          break;
        }
        const parsed = parseFxTwitterV2Json(data, "kp2c_info");
        if (parsed.length > 0) return parsed;
        errors.push(`${url} -> 0 item valid`);
        break;
      } catch (err) {
        errors.push(`${url} -> ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
    }
  }
  throw new Error(`FxTwitter JSON API v2 gagal: ${errors.join(" | ")}`);
}

export function parseWeirResponse(payload, expectedHandle = "kp2c_info") {
  if (!payload || typeof payload !== "object") return [];
  const rawList = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.results)
    ? payload.results
    : Array.isArray(payload.posts)
    ? payload.posts
    : Array.isArray(payload.tweets)
    ? payload.tweets
    : [];

  const results = [];
  for (const post of rawList) {
    if (!post || typeof post !== "object") continue;
    if (post.retweetedPost) continue;

    const screenName = String(post.author?.username ?? post.author?.userName ?? "").replace(/^@/, "");
    if (expectedHandle && screenName && screenName.toLowerCase() !== expectedHandle.toLowerCase()) {
      continue;
    }

    const tweetId = String(post.id ?? "").trim();
    if (!/^\d+$/.test(tweetId)) continue;

    const tweetUrl =
      typeof post.url === "string" && post.url.trim()
        ? post.url.trim()
        : `https://x.com/${screenName || expectedHandle}/status/${tweetId}`;

    const rawCreated = post.createdAt || post.created_at || "";
    const parsedTime = rawCreated ? Date.parse(rawCreated) : NaN;
    const postedAt = Number.isNaN(parsedTime)
      ? new Date().toISOString()
      : new Date(parsedTime).toISOString();

    const imageSet = new Set();
    const mediaList = Array.isArray(post.media)
      ? post.media
      : [
          ...(Array.isArray(post.media?.photos) ? post.media.photos : []),
          ...(Array.isArray(post.media?.all) ? post.media.all : []),
        ];

    for (const m of mediaList) {
      if (!m || typeof m !== "object") continue;
      const type = String(m.type ?? "").toLowerCase();
      if (type && type !== "photo" && type !== "image") continue;
      const url = typeof m.url === "string" ? m.url.trim() : "";
      if (url && !/\.mp4(\?|$)/i.test(url)) {
        imageSet.add(normalizeOrigImageUrl(url));
      }
    }

    results.push({
      tweetId,
      tweetUrl,
      postedAt,
      text: String(post.text ?? "").trim(),
      imageUrls: [...imageSet],
    });
  }

  return results;
}

async function fetchViaWeir(sinceId) {
  const body = {
    query: "from:kp2c_info -filter:nativeretweets filter:images",
    sort: "latest",
    limit: 5,
    ...(sinceId && /^\d+$/.test(sinceId) ? { sinceId } : {}),
  };

  const res = await fetch("https://api.weirapp.io/v1/x/search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WEIR_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  const charged = res.headers.get("x-credits-charged") || "?";
  if (!res.ok) {
    throw new Error(`Weir HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = JSON.parse(text);
  const items = parseWeirResponse(data, "kp2c_info");
  console.log(`Weir API berhasil (${items.length} item, credits charged: ${charged}).`);
  return items;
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

async function getLatestStatusSnapshot() {
  try {
    const res = await fetch(`${APP_URL}/api/status`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function sendHeartbeat(message) {
  try {
    const headers = { "Content-Type": "application/json" };
    if (CRON_SECRET) headers.Authorization = `Bearer ${CRON_SECRET}`;
    await fetch(`${APP_URL}/api/ingest/upload`, {
      method: "POST",
      headers,
      body: JSON.stringify({ heartbeatOnly: true, message }),
    });
  } catch {
    // Non-fatal if heartbeat fails
  }
}

function shouldPollWeirNow(statusData) {
  if (FORCE_POLL) {
    return { poll: true, reason: "Force poll aktif (FORCE_POLL=true)" };
  }
  const latest = statusData?.latestReport;
  if (!latest || !statusData?.lastCheckedAt) {
    return { poll: true, reason: "Belum ada data atau riwayat pengecekan" };
  }

  const checkedMs = Date.parse(statusData.lastCheckedAt);
  if (Number.isNaN(checkedMs)) {
    return { poll: true, reason: "Timestamp pengecekan terakhir tidak valid" };
  }
  const minutesSinceCheck = Math.floor((Date.now() - checkedMs) / 60_000);
  const isManualLatest = Boolean(latest.tweetId && !/^\d+$/.test(latest.tweetId));

  // Cooldown minimal 14 menit agar tidak memanggil Weir tepat setelah input manual admin atau cek sebelumnya
  if (minutesSinceCheck >= 0 && minutesSinceCheck < 14) {
    return {
      poll: false,
      reason: isManualLatest
        ? `Skip Weir API (0 kredit): data terbaru baru saja diinput manual admin ${minutesSinceCheck} menit lalu.`
        : `Skip Weir API (0 kredit): baru saja dicek ${minutesSinceCheck} menit lalu.`,
    };
  }

  // 1. Status siaga aktif atau TMA di atas normal
  if (statusData.effectiveP2CLevel && statusData.effectiveP2CLevel !== "NORMAL") {
    return { poll: true, reason: `Status siaga aktif (${statusData.effectiveP2CLevel})` };
  }
  if (latest.summaryLevel && latest.summaryLevel !== "NORMAL") {
    return { poll: true, reason: `Summary level siaga (${latest.summaryLevel})` };
  }

  const readings = Array.isArray(latest.readings) ? latest.readings : [];
  for (const stationId of ["cileungsi", "cikeas", "p2c", "bekasi"]) {
    const series = readings.filter((r) => r.stationId === stationId);
    const last = series[series.length - 1];
    if (last && typeof last.tmaCm === "number" && last.tmaCm > NORMAL_LIMIT_CM[stationId]) {
      return {
        poll: true,
        reason: `${stationId} di atas batas normal (${last.tmaCm} cm > ${NORMAL_LIMIT_CM[stationId]} cm)`,
      };
    }
  }

  // 2. Cuaca hujan/gerimis di Hulu Cileungsi atau Hulu Cikeas
  const rainPattern = /gerimis|hujan|deras|lebat|petir/i;
  for (const huluId of ["cileungsi", "cikeas"]) {
    const series = readings.filter((r) => r.stationId === huluId);
    const last = series[series.length - 1];
    if (last?.weather && rainPattern.test(last.weather)) {
      return {
        poll: true,
        reason: `Cuaca hulu ${huluId} sedang ${last.weather}`,
      };
    }
  }

  // 3. Kenaikan muka air cepat di hulu (>= 20 cm antara 2 pembacaan terakhir)
  for (const huluId of ["cileungsi", "cikeas"]) {
    const series = readings.filter((r) => r.stationId === huluId);
    if (series.length >= 2) {
      const prev = series[series.length - 2].tmaCm;
      const curr = series[series.length - 1].tmaCm;
      if (typeof prev === "number" && typeof curr === "number" && curr - prev >= 20) {
        return {
          poll: true,
          reason: `Kenaikan cepat di hulu ${huluId} (+${curr - prev} cm: ${prev} -> ${curr} cm)`,
        };
      }
    }
  }

  // 4. Cek berkala mode hemat tiap ~3 jam (175 menit) saat normal & terang
  if (minutesSinceCheck >= 175) {
    return {
      poll: true,
      reason: `Jadwal cek berkala mode normal (${minutesSinceCheck} menit sejak cek terakhir)`,
    };
  }

  return {
    poll: false,
    reason: isManualLatest
      ? `Mode hemat: data terbaru sudah diinput manual admin (${minutesSinceCheck} menit lalu) & kondisi Normal. Skip Weir API (0 kredit).`
      : `Mode hemat: semua pos Normal, hulu tidak hujan/naik cepat, baru dicek ${minutesSinceCheck} menit lalu. Skip Weir API (0 kredit).`,
  };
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

  const statusData = await getLatestStatusSnapshot();
  const storedTweetId = statusData?.latestReport?.tweetId ?? null;
  const historyList = Array.isArray(statusData?.history) ? statusData.history : [];
  const knownTweetIds = new Set(
    [storedTweetId, ...historyList.map((r) => r?.tweetId)].filter(Boolean)
  );
  const numericTweetIds = [...knownTweetIds].filter((id) => /^\d+$/.test(id));
  const latestNumericTweetId = numericTweetIds.sort((a, b) =>
    BigInt(a) < BigInt(b) ? 1 : -1
  )[0] ?? null;

  const gate = shouldPollWeirNow(statusData);
  console.log(`Adaptive Polling Check: ${gate.reason}`);
  if (!gate.poll) {
    return;
  }

  let items;

  if (WEIR_API_KEY) {
    try {
      items = await fetchViaWeir(latestNumericTweetId);
      if (items.length === 0) {
        console.log(`Tidak ada post baru setelah tweetId ${latestNumericTweetId ?? "(kosong)"}.`);
        await sendHeartbeat("Cek Weir otomatis: belum ada postingan baru.");
        return;
      }
    } catch (weirErr) {
      console.log(`Weir API gagal (${weirErr instanceof Error ? weirErr.message : weirErr}). Mencoba fallback FxTwitter...`);
    }
  }

  if (!items) {
    try {
      items = await fetchViaJsonApi();
      console.log(`FxTwitter JSON API v2 berhasil (${items.length} item).`);
    } catch (apiErr) {
      console.log(`JSON API v2 gagal (${apiErr instanceof Error ? apiErr.message : apiErr}). Mencoba RSS langsung...`);
      try {
        const xml = await fetchRssXml();
        items = parseRssItems(xml);
        console.log(`RSS langsung berhasil (${items.length} item).`);
      } catch (rssErr) {
        console.log(`RSS langsung gagal (${rssErr instanceof Error ? rssErr.message : rssErr}). Mencoba relay Vercel /api/ingest/feed...`);
        items = await fetchTweetsViaRelay();
        console.log(`Relay /api/ingest/feed berhasil (${items.length} item).`);
      }
    }
  }

  // Filter hanya postingan resmi @kp2c_info (bukan retweet akun lain) yang punya gambar laporan TMA
  const relevant = items.filter(
    (t) =>
      /\/kp2c_info\/status\/\d+/i.test(t.tweetUrl) &&
      t.imageUrls.length > 0 &&
      /infokp2c|#tma|\btma\b|cileungsi|cikeas/i.test(t.text)
  );

  if (relevant.length === 0) {
    console.log(`Tidak ada laporan TMA bergambar resmi dari @kp2c_info (${items.length} item dicek).`);
    await sendHeartbeat("Cek Weir otomatis: tidak ada laporan TMA baru.");
    return;
  }

  const latest = relevant[0];
  console.log(`Tweet terbaru ditemukan: ${latest.tweetId} (${latest.imageUrls.length} gambar)`);

  if (knownTweetIds.has(latest.tweetId)) {
    console.log(`Skip duplikat: tweetId ${latest.tweetId} sudah ada di server.`);
    await sendHeartbeat(`Cek otomatis: tweet ${latest.tweetId} sudah terbaru.`);
    return;
  }

  const latestStoredPostedMs = Date.parse(statusData?.latestReport?.postedAt ?? "");
  const latestTweetPostedMs = Date.parse(latest.postedAt ?? "");
  const isManualStored = Boolean(storedTweetId && !/^\d+$/.test(storedTweetId));
  if (
    isManualStored &&
    !Number.isNaN(latestStoredPostedMs) &&
    !Number.isNaN(latestTweetPostedMs) &&
    latestTweetPostedMs <= latestStoredPostedMs
  ) {
    console.log(
      `Skip tweet lama (${latest.postedAt}): data manual admin (${statusData.latestReport.postedAt}) sudah lebih baru.`
    );
    await sendHeartbeat("Cek otomatis: data manual admin sudah paling baru.");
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
