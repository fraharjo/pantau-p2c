import { describe, it, expect, vi, afterEach } from "vitest";
import { parseFxTwitterRss, fetchLatestKp2cTweets } from "@/lib/tweet-source";

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>@kp2c_info on X</title>
    <link>https://x.com/kp2c_info</link>
    <item>
      <guid isPermaLink="true">https://x.com/kp2c_info/status/200300400500</guid>
      <link>https://x.com/kp2c_info/status/200300400500</link>
      <pubDate>Tue, 22 Dec 2026 14:05:00 GMT</pubDate>
      <title>Info KP2C</title>
      <description><![CDATA[<p>Info TMA KP2C Selasa 22/12/2026<br/>Hulu Cileungsi Normal</p><img src="https://pbs.twimg.com/media/abc123.jpg?name=large" /><img src="https://pbs.twimg.com/media/def456.png" />]]></description>
      <enclosure url="https://pbs.twimg.com/media/abc123.jpg?name=large" type="image/jpeg" />
    </item>
    <item>
      <guid isPermaLink="true">https://x.com/kp2c_info/status/200300400501</guid>
      <link>https://x.com/kp2c_info/status/200300400501</link>
      <pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[Video pantauan sungai Cikeas]]></description>
      <enclosure url="https://video.twimg.com/ext_tw_video/123/pu/vid/avc1.mp4" type="video/mp4" />
    </item>
    <item>
      <title>Invalid item without guid or link</title>
      <description>Should be ignored</description>
    </item>
  </channel>
</rss>`;

describe("parseFxTwitterRss", () => {
  it("extracts tweetId, URL, timestamp, plain text, and deduplicated imageUrls", () => {
    const tweets = parseFxTwitterRss(SAMPLE_RSS, "kp2c_info");
    expect(tweets).toHaveLength(2);

    expect(tweets[0]).toEqual({
      tweetId: "200300400500",
      tweetUrl: "https://x.com/kp2c_info/status/200300400500",
      postedAt: "2026-12-22T14:05:00.000Z",
      text: "Info TMA KP2C Selasa 22/12/2026\nHulu Cileungsi Normal",
      imageUrls: [
        "https://pbs.twimg.com/media/abc123.jpg?name=large",
        "https://pbs.twimg.com/media/def456.png",
      ],
    });
  });

  it("ignores video mp4 enclosures and skips items without tweetId", () => {
    const tweets = parseFxTwitterRss(SAMPLE_RSS, "kp2c_info");
    expect(tweets[1].tweetId).toBe("200300400501");
    expect(tweets[1].imageUrls).toEqual([]);
  });
});

describe("fetchLatestKp2cTweets", () => {
  const originalUrl = process.env.TWITTER_API_URL;
  const originalKey = process.env.TWITTER_API_KEY;
  const originalRss = process.env.TWEET_RSS_URL;

  afterEach(() => {
    process.env.TWITTER_API_URL = originalUrl;
    process.env.TWITTER_API_KEY = originalKey;
    process.env.TWEET_RSS_URL = originalRss;
    vi.restoreAllMocks();
  });

  it("defaults to FxTwitter RSS feed when HTTP API env vars are unset", async () => {
    delete process.env.TWITTER_API_URL;
    delete process.env.TWITTER_API_KEY;
    delete process.env.TWEET_RSS_URL;

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(SAMPLE_RSS, {
        status: 200,
        headers: { "content-type": "application/rss+xml" },
      })
    );

    const tweets = await fetchLatestKp2cTweets();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://fxtwitter.com/kp2c_info/media.xml?count=10");
    expect(tweets[0].tweetId).toBe("200300400500");
  });

  it("falls back to feed.xml?count=10 when media.xml returns HTTP 500", async () => {
    delete process.env.TWITTER_API_URL;
    delete process.env.TWITTER_API_KEY;
    delete process.env.TWEET_RSS_URL;

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("upstream error", { status: 500 }))
      .mockResolvedValueOnce(
        new Response(SAMPLE_RSS, {
          status: 200,
          headers: { "content-type": "application/rss+xml" },
        })
      );

    const tweets = await fetchLatestKp2cTweets();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe("https://fxtwitter.com/kp2c_info/feed.xml?count=10");
    expect(tweets[0].tweetId).toBe("200300400500");
  });
});
