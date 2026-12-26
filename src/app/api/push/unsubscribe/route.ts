import { NextRequest, NextResponse } from "next/server";
import { deletePushSubscription } from "@/lib/db/pushSubscriptions";
import { isValidWebPushEndpoint } from "@/lib/push";
import { checkIpRateLimit } from "@/lib/submission-guard";

async function handleUnsubscribe(req: NextRequest) {
  const rl = checkIpRateLimit(req, "push_unsubscribe", 15, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Coba lagi sebentar." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const raw = (await req.json()) as { endpoint?: string };
    if (!raw?.endpoint || typeof raw.endpoint !== "string" || !isValidWebPushEndpoint(raw.endpoint)) {
      return NextResponse.json({ error: "Endpoint push tidak valid" }, { status: 400 });
    }
    await deletePushSubscription(raw.endpoint.trim());
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid" }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  return handleUnsubscribe(req);
}

export async function DELETE(req: NextRequest) {
  return handleUnsubscribe(req);
}
