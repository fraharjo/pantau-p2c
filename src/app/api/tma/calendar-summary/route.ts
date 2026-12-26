import { NextRequest, NextResponse } from "next/server";
import { buildCalendarSummaryMap } from "@/lib/calendarSummary";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const monthParam = req.nextUrl.searchParams.get("month")?.trim() ?? "";
  if (monthParam && !/^\d{4}-\d{2}$/.test(monthParam)) {
    return NextResponse.json(
      { error: "Parameter month harus berformat YYYY-MM." },
      { status: 400 }
    );
  }

  try {
    const store = getStore();
    const reports = await store.getReports(200);
    const summary = buildCalendarSummaryMap(reports, monthParam || undefined);

    return NextResponse.json(
      {
        month: monthParam || null,
        summary,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat ringkasan kalender";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
