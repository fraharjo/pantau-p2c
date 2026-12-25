import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { checkPublicSubmissionGuard } from "@/lib/submission-guard";

export const dynamic = "force-dynamic";

const CreateFloodReportSchema = z.object({
  areaName: z.string().trim().min(2, "Nama lokasi wajib diisi").max(80),
  lat: z.number().finite().min(-11).max(6),
  lng: z.number().finite().min(95).max(141),
  depth: z.enum(["semata_kaki", "selutut", "sepinggang", "lebih"]),
  note: z.string().trim().max(240).optional().default(""),
  website: z.string().optional(),
  openedAt: z.number().finite().optional(),
});

export async function GET() {
  try {
    const store = getStore();
    const reports = await store.getFloodReports(100);
    return NextResponse.json(
      { reports },
      {
        headers: {
          "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat laporan banjir";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateFloodReportSchema.parse(raw);

    const guard = checkPublicSubmissionGuard({
      req,
      scope: "flood_report",
      honeypot: parsed.website,
      openedAt: parsed.openedAt,
      signature: `${parsed.areaName.toLowerCase()}|${parsed.lat.toFixed(3)}|${parsed.lng.toFixed(3)}`,
    });
    if (!guard.allowed) {
      return NextResponse.json(
        { error: guard.error, retryAfterSeconds: guard.retryAfterSeconds },
        {
          status: guard.status ?? 429,
          headers: guard.retryAfterSeconds
            ? { "Retry-After": String(guard.retryAfterSeconds) }
            : undefined,
        }
      );
    }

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

export async function DELETE(req: NextRequest) {
  const { isAdminRequestAuthorized } = await import("@/lib/admin-server");
  if (!(await isAdminRequestAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let id = req.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      const body = (await req.json().catch(() => ({}))) as { id?: string };
      id = typeof body.id === "string" ? body.id.trim() : "";
    }
    if (!id) {
      return NextResponse.json({ error: "Parameter id wajib diisi" }, { status: 400 });
    }

    const store = getStore();
    const deleted = await store.deleteFloodReport(id);
    if (!deleted) {
      return NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", deletedId: id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus laporan banjir";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
