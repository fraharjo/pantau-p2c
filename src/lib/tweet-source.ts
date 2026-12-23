export interface TweetItem {
  tweetId: string;
  tweetUrl: string;
  postedAt: string;
  text: string;
  imageUrls: string[];
}

export interface TweetSource {
  fetchLatest(handle: string): Promise<TweetItem[]>;
}

/**
 * Third-party Twitter API adapter (configured via TWITTER_API_URL & TWITTER_API_KEY).
 * Expected endpoint returns JSON `{ tweets: [{ id, url, createdAt, text, imageUrls }] }`.
 */
export function createHttpTweetSource(): TweetSource {
  const apiUrl = process.env.TWITTER_API_URL;
  const apiKey = process.env.TWITTER_API_KEY;

  return {
    async fetchLatest(handle: string): Promise<TweetItem[]> {
      if (!apiUrl || !apiKey) {
        throw new Error(
          "TWITTER_API_URL / TWITTER_API_KEY belum dikonfigurasi untuk polling otomatis @kp2c_info"
        );
      }

      const url = new URL(apiUrl);
      url.searchParams.set("userName", handle.replace(/^@/, ""));

      const res = await fetch(url.toString(), {
        headers: { "X-API-Key": apiKey },
        cache: "no-store",
      });

      if (!res.ok) {
        throw new Error(`TweetSource HTTP ${res.status}: gagal mengambil tweet @${handle}`);
      }

      const data = (await res.json()) as {
        tweets?: Array<{
          id?: string;
          url?: string;
          createdAt?: string;
          text?: string;
          imageUrls?: string[];
        }>;
      };

      return (data.tweets ?? [])
        .filter((t) => Boolean(t.id))
        .map((t) => ({
          tweetId: String(t.id),
          tweetUrl: t.url ?? `https://x.com/${handle.replace(/^@/, "")}/status/${t.id}`,
          postedAt: t.createdAt ?? new Date().toISOString(),
          text: t.text ?? "",
          imageUrls: Array.isArray(t.imageUrls) ? t.imageUrls : [],
        }));
    },
  };
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match ? match[1].trim() : "";
}

function extractAttr(tag: string, attrName: string): string {
  const regex = new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, "i");
  const match = tag.match(regex);
  return match ? decodeXmlEntities(match[1].trim()) : "";
}

function isImageUrl(url: string, mimeType = ""): boolean {
  if (/^image\//i.test(mimeType)) return true;
  if (/^video\//i.test(mimeType) || /\.mp4(\?|$)/i.test(url)) return false;
  return /\.(jpe?g|png|webp|gif)(\?|$)|pbs\.twimg\.com\/media\//i.test(url);
}

function stripHtml(html: string): string {
  return decodeXmlEntities(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

/**
 * Parse RSS 2.0 XML from FxTwitter / FxEmbed (`https://fxtwitter.com/{handle}/feed.xml`).
 */
export function parseFxTwitterRss(xml: string, handle = "kp2c_info"): TweetItem[] {
  const cleanHandle = handle.replace(/^@/, "");
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const results: TweetItem[] = [];

  for (const itemXml of items) {
    const guid = decodeXmlEntities(extractTag(itemXml, "guid")).trim();
    const link = decodeXmlEntities(extractTag(itemXml, "link")).trim();
    const title = extractTag(itemXml, "title");
    const rawDesc = extractTag(itemXml, "description");
    const decodedDesc = decodeXmlEntities(rawDesc);
    const pubDateRaw = decodeXmlEntities(extractTag(itemXml, "pubDate")).trim();

    const statusSource = link || guid;
    const statusMatch = statusSource.match(/\/status\/(\d+)/i) ?? guid.match(/\/status\/(\d+)/i);
    const tweetId = statusMatch ? statusMatch[1] : guid;
    if (!tweetId) continue;

    const tweetUrl = link || guid || `https://x.com/${cleanHandle}/status/${tweetId}`;
    const parsedTime = pubDateRaw ? Date.parse(pubDateRaw) : NaN;
    const postedAt = Number.isNaN(parsedTime)
      ? new Date().toISOString()
      : new Date(parsedTime).toISOString();

    const imageSet = new Set<string>();

    const enclosureTags = itemXml.match(/<enclosure\b[^>]*>/gi) ?? [];
    for (const tag of enclosureTags) {
      const url = extractAttr(tag, "url");
      const type = extractAttr(tag, "type");
      if (url && isImageUrl(url, type)) {
        imageSet.add(url);
      }
    }

    const mediaTags = itemXml.match(/<media:content\b[^>]*>/gi) ?? [];
    for (const tag of mediaTags) {
      const url = extractAttr(tag, "url");
      const type = extractAttr(tag, "type");
      if (url && isImageUrl(url, type)) {
        imageSet.add(url);
      }
    }

    const imgTags = decodedDesc.match(/<img\b[^>]*>/gi) ?? [];
    for (const tag of imgTags) {
      const src = extractAttr(tag, "src");
      if (src && isImageUrl(src)) {
        imageSet.add(src);
      }
    }

    const text = stripHtml(decodedDesc) || stripHtml(title);

    results.push({
      tweetId,
      tweetUrl,
      postedAt,
      text,
      imageUrls: [...imageSet],
    });
  }

  return results;
}

function normalizeOrigImageUrl(url: string): string {
  if (/pbs\.twimg\.com\/media\//i.test(url) && !/[?&]name=/i.test(url)) {
    return `${url}${url.includes("?") ? "&" : "?"}name=orig`;
  }
  return url;
}

/**
 * Parse JSON response from FxTwitter API v2 (`/2/profile/{handle}/media` or `/statuses`).
 * Filters out tombstones and reposts (`reposted_by != null`).
 */
export function parseFxTwitterV2Json(payload: unknown, handle?: string): TweetItem[] {
  const root = payload as Record<string, unknown> | null;
  if (!root) return [];

  const rawList = Array.isArray(root.results)
    ? root.results
    : Array.isArray(root.statuses)
    ? root.statuses
    : Array.isArray(root.tweets)
    ? root.tweets
    : Array.isArray(root.data)
    ? root.data
    : [];

  const expectedHandle = handle?.replace(/^@/, "").toLowerCase();
  const items: TweetItem[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const post = entry as Record<string, unknown>;
    if (post.type === "tombstone") continue;
    if (post.reposted_by) continue;

    const author = (post.author ?? {}) as Record<string, unknown>;
    const screenName = String(author.screen_name ?? "").replace(/^@/, "");
    if (expectedHandle && screenName && screenName.toLowerCase() !== expectedHandle) {
      continue;
    }

    const tweetId = String(post.id ?? "").trim();
    if (!/^\d+$/.test(tweetId)) continue;

    const tweetUrl =
      typeof post.url === "string" && post.url.trim()
        ? post.url.trim()
        : `https://x.com/${screenName || expectedHandle || "kp2c_info"}/status/${tweetId}`;

    const rawCreated = typeof post.created_at === "string" ? post.created_at : "";
    const parsedTime = rawCreated ? Date.parse(rawCreated) : NaN;
    const postedAt = Number.isNaN(parsedTime)
      ? new Date().toISOString()
      : new Date(parsedTime).toISOString();

    const text = String(post.text ?? "").trim();
    const imageSet = new Set<string>();
    const media = (post.media ?? {}) as Record<string, unknown>;
    const photoSources = [
      ...(Array.isArray(media.photos) ? media.photos : []),
      ...(Array.isArray(media.all) ? media.all : []),
      ...(Array.isArray(post.photos) ? post.photos : []),
    ];

    for (const m of photoSources) {
      if (!m || typeof m !== "object") continue;
      const obj = m as Record<string, unknown>;
      const type = String(obj.type ?? "").toLowerCase();
      if (type && type !== "photo" && type !== "image") continue;
      const url = typeof obj.url === "string" ? obj.url.trim() : "";
      if (url && !/\.mp4(\?|$)/i.test(url)) {
        imageSet.add(normalizeOrigImageUrl(url));
      }
    }

    items.push({
      tweetId,
      tweetUrl,
      postedAt,
      text,
      imageUrls: [...imageSet],
    });
  }

  return items;
}

/**
 * Free adapter via FxTwitter / FxEmbed:
 * 1) Tries JSON API v2 (`/2/profile/{handle}/media` & `/statuses?with_replies=1`)
 * 2) Falls back to RSS (`feed.xml` / `media.xml`) across FxEmbed hosts
 * Includes a short retry per transient 404/500 since FxEmbed upstream errors are often brief.
 */
export function createFxTwitterRssSource(rssUrl?: string, count = 10): TweetSource {
  const safeCount = Math.min(100, Math.max(1, Math.round(count)));
  return {
    async fetchLatest(handle: string): Promise<TweetItem[]> {
      const cleanHandle = handle.replace(/^@/, "");
      const configuredUrl = rssUrl ?? process.env.TWEET_RSS_URL?.trim();

      const jsonCandidates = [
        `https://api.fxtwitter.com/2/profile/${cleanHandle}/media?count=${safeCount}`,
        `https://api.fxtwitter.com/2/profile/${cleanHandle}/statuses?with_replies=1&count=${safeCount}`,
        `https://api.fxtwitter.com/2/profile/${cleanHandle}/statuses?count=${safeCount}`,
      ];

      const rssCandidates = [
        ...(configuredUrl ? [configuredUrl] : []),
        `https://fxtwitter.com/${cleanHandle}/feed.xml?count=${safeCount}`,
        `https://fxtwitter.com/${cleanHandle}/media.xml?count=${safeCount}`,
        `https://fixupx.com/${cleanHandle}/feed.xml?count=${safeCount}`,
        `https://fxtwitter.com/${cleanHandle}/feed.xml`,
        `https://fxtwitter.com/${cleanHandle}/media.xml`,
        `https://fixupx.com/${cleanHandle}/feed.xml`,
      ].filter((url, idx, arr) => arr.indexOf(url) === idx);

      const errors: string[] = [];

      // 1) Try FxTwitter JSON API v2 first (free, no key)
      for (const targetUrl of jsonCandidates) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const res = await fetch(targetUrl, {
              headers: {
                "User-Agent": "pantau-p2c/1.0 (+https://github.com/fraharjo/pantau-p2c)",
                Accept: "application/json",
              },
              cache: "no-store",
            });

            if (!res.ok) {
              if ((res.status === 404 || res.status >= 500) && attempt < 2) {
                await new Promise((r) => setTimeout(r, 1200));
                continue;
              }
              errors.push(`${targetUrl} -> HTTP ${res.status}`);
              break;
            }

            const data = (await res.json()) as Record<string, unknown>;
            const code = typeof data?.code === "number" ? data.code : 200;
            if (code !== 200) {
              if ((code === 404 || code >= 500) && attempt < 2) {
                await new Promise((r) => setTimeout(r, 1200));
                continue;
              }
              errors.push(`${targetUrl} -> JSON code ${code}`);
              break;
            }

            const parsed = parseFxTwitterV2Json(data, cleanHandle);
            if (parsed.length > 0) return parsed;
            errors.push(`${targetUrl} -> 0 item valid`);
            break;
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            errors.push(`${targetUrl} -> ${msg}`);
            break;
          }
        }
      }

      // 2) Fallback to RSS feeds
      for (const targetUrl of rssCandidates) {
        try {
          const res = await fetch(targetUrl, {
            headers: {
              "User-Agent": "pantau-p2c/1.0 (+https://github.com/fraharjo/pantau-p2c)",
              Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            },
            cache: "no-store",
          });

          if (!res.ok) {
            const snippet = (await res.text().catch(() => ""))
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 120);
            errors.push(`${targetUrl} -> HTTP ${res.status}${snippet ? ` (${snippet})` : ""}`);
            continue;
          }

          const xml = await res.text();
          return parseFxTwitterRss(xml, cleanHandle);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${targetUrl} -> ${msg}`);
        }
      }

      throw new Error(
        `FxTwitter API/RSS gagal untuk @${cleanHandle}: ${errors.join(" | ")}`
      );
    },
  };
}

export async function fetchLatestKp2cTweets(
  source?: TweetSource,
  options?: { count?: number }
): Promise<TweetItem[]> {
  if (source) {
    return source.fetchLatest("kp2c_info");
  }
  if (process.env.TWITTER_API_URL && process.env.TWITTER_API_KEY) {
    return createHttpTweetSource().fetchLatest("kp2c_info");
  }
  return createFxTwitterRssSource(undefined, options?.count ?? 10).fetchLatest("kp2c_info");
}
