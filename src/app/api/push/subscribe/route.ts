import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";

const SubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  minLevel: z.enum(["NORMAL", "SIAGA_3", "SIAGA_2", "SIAGA_1"]).default("SIAGA_3"),
  stations: z
    .array(z.enum(["cileungsi", "cikeas", "p2c", "bekasi"]))
    .min(1)
    .default(["p2c", "cileungsi", "cikeas"]),
});

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = SubscribeSchema.parse(raw);
    const store = getStore();
    await store.saveSubscription({
      endpoint: parsed.endpoint,
      p256dhKey: parsed.keys.p256dh,
      authKey: parsed.keys.auth,
      minLevel: parsed.minLevel,
      stations: parsed.stations,
    });
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Subscription tidak valid";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const raw = (await req.json()) as { endpoint?: string };
    if (!raw.endpoint) {
      return NextResponse.json({ error: "endpoint wajib diisi" }, { status: 400 });
    }
    const store = getStore();
    await store.removeSubscription(raw.endpoint);
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus subscription";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
