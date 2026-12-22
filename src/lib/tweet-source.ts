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

export async function fetchLatestKp2cTweets(source?: TweetSource): Promise<TweetItem[]> {
  const adapter = source ?? createHttpTweetSource();
  return adapter.fetchLatest("kp2c_info");
}
