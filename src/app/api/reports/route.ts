import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const CreateFloodReportSchema = z.object({
  areaName: z.string().trim().min(2, "Nama lokasi wajib diisi").max(80),
  lat: z.number().finite().min(-11).max(6),
  lng: z.number().finite().min(95).max(141),
  depth: z.enum(["semata_kaki", "selutut", "sepinggang", "lebih"]),
  note: z.string().trim().max(240).optional().default(""),
});

export async function GET() {
  try {
    const store = getStore();
    const reports = await store.getFloodReports(100);
    return NextResponse.json({ reports });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat laporan banjir";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateFloodReportSchema.parse(raw);
    const store = getStore();
    const saved = await store.saveFloodReport({
      areaName: parsed.areaName,
      lat: parsed.lat,
      lng: parsed.lng,
      depth: parsed.depth,
      note: parsed.note,
      reportedAt: new Date().toISOString(),
    });
    return NextResponse.json({ status: "ok", report: saved }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Laporan banjir tidak valid";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
