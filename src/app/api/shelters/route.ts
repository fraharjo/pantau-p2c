import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminRequestAuthorized } from "@/lib/admin-server";
import { getStore } from "@/lib/store";
import { checkPublicSubmissionGuard } from "@/lib/submission-guard";

export const dynamic = "force-dynamic";

const ShelterCategoryEnum = z.enum([
  "Posko Pengungsian",
  "Parkir Aman",
  "Dapur Umum",
]);
const ShelterStatusEnum = z.enum(["Aktif", "Siaga", "Penuh", "Nonaktif"]);

const CreateShelterSchema = z.object({
  name: z.string().trim().min(3, "Nama posko wajib diisi (minimal 3 karakter)").max(150),
  category: ShelterCategoryEnum,
  status: ShelterStatusEnum.optional(),
  lat: z.number().finite().min(-11).max(6),
  lng: z.number().finite().min(95).max(141),
  facilities: z.array(z.string().trim().max(40)).max(12).optional().default([]),
  pic: z.string().trim().max(100).optional().default(""),
  isAdminAdd: z.boolean().optional().default(false),
  website: z.string().optional(),
  openedAt: z.number().finite().optional(),
});

const UpdateShelterSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(3).max(150).optional(),
  category: ShelterCategoryEnum.optional(),
  status: ShelterStatusEnum.optional(),
  lat: z.number().finite().min(-11).max(6).optional(),
  lng: z.number().finite().min(95).max(141).optional(),
  facilities: z.array(z.string().trim().max(40)).max(12).optional(),
  pic: z.string().trim().max(100).optional(),
  pending: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const includeAll = req.nextUrl.searchParams.get("all") === "1";
    const isAdmin = includeAll ? await isAdminRequestAuthorized(req) : false;
    const store = getStore();
    const shelters = await store.getShelters(isAdmin);
    return NextResponse.json(
      { shelters },
      {
        headers: {
          "Cache-Control": isAdmin
            ? "private, no-store"
            : "public, s-maxage=15, stale-while-revalidate=30",
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat posko evakuasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateShelterSchema.parse(raw);
    const isAdmin = parsed.isAdminAdd ? await isAdminRequestAuthorized(req) : false;

    if (!isAdmin) {
      const guard = checkPublicSubmissionGuard({
        req,
        scope: "shelter_suggest",
        honeypot: parsed.website,
        openedAt: parsed.openedAt,
        signature: `${parsed.name.toLowerCase()}|${parsed.lat.toFixed(3)}|${parsed.lng.toFixed(3)}`,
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
    }

    const store = getStore();

    const created = await store.createShelter({
      name: parsed.name,
      category: parsed.category,
      status: isAdmin ? (parsed.status ?? "Aktif") : "Aktif",
      lat: parsed.lat,
      lng: parsed.lng,
      facilities: parsed.facilities,
      pic: parsed.pic,
      pending: !isAdmin,
    });

    return NextResponse.json({ status: "ok", shelter: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Data posko tidak valid";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminRequestAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const raw = await req.json();
    const parsed = UpdateShelterSchema.parse(raw);
    const { id, ...patch } = parsed;
    const store = getStore();
    const updated = await store.updateShelter(id, patch);
    if (!updated) {
      return NextResponse.json({ error: "Posko tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", shelter: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui posko";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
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
    const deleted = await store.deleteShelter(id);
    if (!deleted) {
      return NextResponse.json({ error: "Posko tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", deletedId: id });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus posko";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
