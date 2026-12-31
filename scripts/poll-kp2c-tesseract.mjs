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
      /^jam\s+(\d{1,2})[.:,\s]+(\d{2})\s+tma\s+(?:[<>≤≥«»‹›]\s*)?(\d+)(\+*)\s*(?:\(([^)]*)\)?)?/i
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

export function shouldPollNow(
  statusData,
  nowMs = Date.now(),
  forcePoll = FORCE_POLL
) {
  if (forcePoll) {
    return { poll: true, tier: "force", reason: "Force poll aktif (FORCE_POLL=true)" };
  }
  const latest = statusData?.latestReport;
  if (!latest || !statusData?.lastCheckedAt) {
    return { poll: true, tier: "high", reason: "Belum ada data atau riwayat pengecekan" };
  }

  const checkedMs = Date.parse(statusData.lastCheckedAt);
  if (Number.isNaN(checkedMs)) {
    return { poll: true, tier: "high", reason: "Timestamp pengecekan terakhir tidak valid" };
  }
  const minutesSinceCheck = Math.floor((nowMs - checkedMs) / 60_000);
  const isManualLatest = Boolean(latest.tweetId && !/^\d+$/.test(latest.tweetId));
  const postedMs = latest.postedAt ? Date.parse(latest.postedAt) : NaN;
  const rawMinutesSincePosted = !Number.isNaN(postedMs)
    ? Math.floor((nowMs - postedMs) / 60_000)
    : null;
  const waAgeMinutes =
    isManualLatest && rawMinutesSincePosted !== null && rawMinutesSincePosted >= -60
      ? Math.max(0, rawMinutesSincePosted)
      : null;

  // Cooldown minimal 14 menit agar tidak memanggil sumber eksternal tepat setelah cek sebelumnya / input manual
  if (minutesSinceCheck >= 0 && minutesSinceCheck < 14) {
    return {
      poll: false,
      tier: "cooldown",
      reason: isManualLatest
        ? `Skip polling (cooldown): data WA/manual baru masuk ${minutesSinceCheck} menit lalu.`
        : `Skip polling (cooldown): baru saja dicek ${minutesSinceCheck} menit lalu.`,
    };
  }

  // Deteksi kondisi risiko (High Risk vs Rain vs Normal)
  let highRiskReason = null;
  if (statusData.effectiveP2CLevel && statusData.effectiveP2CLevel !== "NORMAL") {
    highRiskReason = `Status siaga aktif (${statusData.effectiveP2CLevel})`;
  } else if (latest.summaryLevel && latest.summaryLevel !== "NORMAL") {
    highRiskReason = `Summary level siaga (${latest.summaryLevel})`;
  }

  const readings = Array.isArray(latest.readings) ? latest.readings : [];
  if (!highRiskReason) {
    for (const stationId of ["cileungsi", "cikeas", "p2c", "bekasi"]) {
      const series = readings.filter((r) => r.stationId === stationId);
      const last = series[series.length - 1];
      const limit = NORMAL_LIMIT_CM[stationId];
      if (last && typeof last.tmaCm === "number") {
        if (last.tmaCm > limit) {
          highRiskReason = `${stationId} di atas batas normal (${last.tmaCm} cm > ${limit} cm)`;
          break;
        }
        if (last.tmaCm >= Math.round(limit * 0.8)) {
          highRiskReason = `${stationId} mendekati batas normal (${last.tmaCm} cm >= 80% dari ${limit} cm)`;
          break;
        }
      }
    }
  }

  if (!highRiskReason) {
    for (const huluId of ["cileungsi", "cikeas"]) {
      const series = readings.filter((r) => r.stationId === huluId);
      if (series.length >= 2) {
        const prev = series[series.length - 2].tmaCm;
        const curr = series[series.length - 1].tmaCm;
        if (typeof prev === "number" && typeof curr === "number" && curr - prev >= 20) {
          highRiskReason = `Kenaikan cepat di hulu ${huluId} (+${curr - prev} cm: ${prev} -> ${curr} cm)`;
          break;
        }
      }
    }
  }

  // Tier 1 (High Risk — tiap 15-30 menit, atau backup Twitter jika data WA > 35 menit)
  if (highRiskReason) {
    if (waAgeMinutes !== null && waAgeMinutes < 35) {
      return {
        poll: false,
        tier: "wa-fresh",
        reason: `Skip Twitter (secondary): data WA/manual masih segar (${waAgeMinutes} menit lalu < 35 menit) meski ${highRiskReason}.`,
      };
    }
    return { poll: true, tier: "high", reason: highRiskReason };
  }

  // Tier 2 (Watch / Hujan di Hulu — tiap ~60 menit)
  const rainPattern = /gerimis|hujan|deras|lebat|petir/i;
  for (const huluId of ["cileungsi", "cikeas"]) {
    const series = readings.filter((r) => r.stationId === huluId);
    const last = series[series.length - 1];
    if (last?.weather && rainPattern.test(last.weather)) {
      if (waAgeMinutes !== null && waAgeMinutes < 60) {
        return {
          poll: false,
          tier: "wa-fresh",
          reason: `Skip Twitter (secondary): data WA/manual masih segar (${waAgeMinutes} menit lalu < 60 menit, mode hujan ${last.weather}).`,
        };
      }
      if (minutesSinceCheck >= 55) {
        return {
          poll: true,
          tier: "rain",
          reason: `Mode pantau hujan hulu ${huluId} (${last.weather}), cek berkala ${minutesSinceCheck} menit`,
        };
      }
      return {
        poll: false,
        tier: "rain",
        reason: `Mode pantau hujan (${last.weather}, TMA masih < 80% batas normal): baru dicek ${minutesSinceCheck} menit lalu (cek tiap ~60 menit).`,
      };
    }
  }

  // Tier 3 (Normal & Cerah — tiap ~3 jam / 175-180 menit)
  if (waAgeMinutes !== null && waAgeMinutes < 180) {
    return {
      poll: false,
      tier: "wa-fresh",
      reason: `Skip Twitter (secondary): data WA/manual masih segar (${waAgeMinutes} menit lalu < 180 menit) & kondisi Normal.`,
    };
  }
  if (minutesSinceCheck >= 175) {
    return {
      poll: true,
      tier: "normal",
      reason: `Jadwal cek berkala mode normal (${minutesSinceCheck} menit sejak cek terakhir)`,
    };
  }

  return {
    poll: false,
    tier: "normal",
    reason: isManualLatest
      ? `Mode hemat: data terbaru sudah diinput WA/manual (${minutesSinceCheck} menit lalu) & kondisi Normal. Skip polling.`
      : `Mode hemat: semua pos Normal (< 80% batas), hulu cerah, baru dicek ${minutesSinceCheck} menit lalu. Skip polling.`,
  };
}

function ensureTesseractInstalled() {
  try {
    execFileSync("tesseract", ["--version"], { stdio: "ignore" });
    return;
  } catch {
    if (process.env.GITHUB_ACTIONS !== "true") {
      throw new Error("Binary tesseract tidak ditemukan di PATH.");
    }
  }

  console.log("Tweet baru terdeteksi -> menginstal tesseract-ocr (ind+eng) secara on-demand...");
  execFileSync("sudo", ["apt-get", "update", "-qq"], { stdio: "inherit" });
  execFileSync("sudo", ["apt-get", "install", "-y", "-qq", "tesseract-ocr", "tesseract-ocr-ind"], {
    stdio: "inherit",
  });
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

function filterRelevantKp2cTweets(items) {
  return items.filter(
    (t) =>
      /\/kp2c_info\/status\/\d+/i.test(t.tweetUrl) &&
      t.imageUrls.length > 0 &&
      /infokp2c|#tma|\btma\b|cileungsi|cikeas/i.test(t.text)
  );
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

  const gate = shouldPollNow(statusData);
  console.log(`Adaptive Polling Check [${gate.tier}]: ${gate.reason}`);
  if (!gate.poll) {
    return;
  }

  let items = null;
  let sourceName = "";

  // 1. Sumber utama gratis: FxTwitter JSON API v2
  try {
    items = await fetchViaJsonApi();
    sourceName = "FxTwitter JSON API v2";
    console.log(`${sourceName} berhasil (${items.length} item).`);
  } catch (apiErr) {
    console.log(`FxTwitter JSON API v2 gagal (${apiErr instanceof Error ? apiErr.message : apiErr}). Mencoba RSS langsung...`);

    // 2. Cadangan gratis: RSS langsung (fxtwitter.com / fixupx.com)
    try {
      const xml = await fetchRssXml();
      items = parseRssItems(xml);
      if (items.length === 0) {
        throw new Error("RSS mengembalikan 0 item");
      }
      sourceName = "RSS langsung";
      console.log(`${sourceName} berhasil (${items.length} item).`);
    } catch (rssErr) {
      console.log(`RSS langsung gagal (${rssErr instanceof Error ? rssErr.message : rssErr}).`);
    }
  }

  // Jika FORCE_POLL=true dan sumber gratis hanya mengembalikan tweet lama (cache), coba WeirApp untuk data real-time
  if (items && FORCE_POLL && WEIR_API_KEY) {
    const freeRelevant = filterRelevantKp2cTweets(items);
    const hasNewFree = freeRelevant.length > 0 && !knownTweetIds.has(freeRelevant[0].tweetId);
    if (!hasNewFree) {
      console.log("FORCE_POLL aktif & sumber gratis belum ada post baru -> cek WeirApp real-time...");
      try {
        const weirItems = await fetchViaWeir(latestNumericTweetId);
        if (weirItems.length > 0) {
          items = weirItems;
          sourceName = "WeirApp (force)";
        }
      } catch (weirErr) {
        console.log(`WeirApp (force) gagal (${weirErr instanceof Error ? weirErr.message : weirErr}). Tetap gunakan hasil ${sourceName}.`);
      }
    }
  }

  // 3. Cadangan berbayar (WeirApp) HANYA jika FxTwitter JSON & RSS gagal
  if (!items && WEIR_API_KEY) {
    console.log("Sumber gratis gagal -> mencoba fallback WeirApp API...");
    try {
      items = await fetchViaWeir(latestNumericTweetId);
      sourceName = "WeirApp API";
      if (items.length === 0) {
        console.log(`WeirApp: tidak ada post baru setelah tweetId ${latestNumericTweetId ?? "(kosong)"}.`);
        await sendHeartbeat("Cek otomatis (WeirApp fallback): belum ada postingan baru.");
        return;
      }
    } catch (weirErr) {
      console.log(`WeirApp API gagal (${weirErr instanceof Error ? weirErr.message : weirErr}).`);
    }
  }

  // 4. Cadangan ke-4: Relay Vercel /api/ingest/feed
  if (!items) {
    console.log("Mencoba fallback Relay Vercel /api/ingest/feed...");
    try {
      items = await fetchTweetsViaRelay();
      sourceName = "Relay /api/ingest/feed";
      console.log(`${sourceName} berhasil (${items.length} item).`);
    } catch (relayErr) {
      console.log(`Relay gagal (${relayErr instanceof Error ? relayErr.message : relayErr}).`);
    }
  }

  // 5. Cadangan terakhir jika SEMUA sumber tweet gagal: server-side Gemini poll
  if (!items) {
    console.log("Semua sumber tweet gagal. Menjalankan fallback terakhir POST /api/ingest/poll...");
    await fallbackGeminiPoll();
    return;
  }

  // Filter hanya postingan resmi @kp2c_info (bukan retweet akun lain) yang punya gambar laporan TMA
  const relevant = filterRelevantKp2cTweets(items);

  if (relevant.length === 0) {
    console.log(`Tidak ada laporan TMA bergambar resmi dari @kp2c_info (${items.length} item dicek via ${sourceName}).`);
    await sendHeartbeat(`Cek otomatis (${sourceName}): tidak ada laporan TMA baru.`);
    return;
  }

  const latest = relevant[0];
  console.log(`Tweet terbaru ditemukan via ${sourceName}: ${latest.tweetId} (${latest.imageUrls.length} gambar)`);

  if (knownTweetIds.has(latest.tweetId)) {
    console.log(`Skip duplikat: tweetId ${latest.tweetId} sudah ada di server.`);
    await sendHeartbeat(`Cek otomatis (${sourceName}): tweet ${latest.tweetId} sudah terbaru.`);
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
    await sendHeartbeat(`Cek otomatis (${sourceName}): data manual admin sudah paling baru.`);
    return;
  }

  // Install tesseract-ocr secara on-demand HANYA saat benar-benar ada tweet baru yang perlu OCR
  let combinedText = "";
  try {
    ensureTesseractInstalled();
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
        const isKp2cTextImage =
          /\b(cileungsi|cikeas|p2c|bekasi|tma|level\s+siaga|batas\s+normal|kp2c|admin\s+group)\b/i.test(
            text
          ) || /\bjam\s+\d{1,2}[.:,\s]+\d{2}\s+tma\b/i.test(text);
        if (text && isKp2cTextImage) {
          ocrParts.push(text);
        } else if (text) {
          console.log(`Tesseract gambar ${i + 1}: diabaikan (bukan screenshot teks laporan KP2C).`);
        }
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }

    combinedText = ocrParts.join("\n\n").trim();
  } catch (ocrErr) {
    console.log(`Tesseract OCR gagal (${ocrErr instanceof Error ? ocrErr.message : ocrErr}). Mencoba fallback Gemini...`);
    await fallbackGeminiPoll();
    return;
  }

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

  const uploadHeaders = { "Content-Type": "application/json" };
  if (CRON_SECRET) uploadHeaders.Authorization = `Bearer ${CRON_SECRET}`;
  const uploadRes = await fetch(`${APP_URL}/api/ingest/upload`, {
    method: "POST",
    headers: uploadHeaders,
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
