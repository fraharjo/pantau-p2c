import { NextRequest, NextResponse } from "next/server";
import { buildDailyChartGroups } from "@/lib/flood";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const dateParam = req.nextUrl.searchParams.get("date")?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    return NextResponse.json(
      { error: "Parameter date harus berformat YYYY-MM-DD." },
      { status: 400 }
    );
  }

  try {
    const store = getStore();
    const reports = await store.getReports(500);
    const groups = buildDailyChartGroups(reports);
    const group = groups.find((g) => g.dateKey === dateParam) ?? null;

    return NextResponse.json(
      {
        dateKey: dateParam,
        group,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat data grafik harian";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
