import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  EvacuationShelter,
  FloodAreaReport,
  FloodDepth,
  IngestionLog,
  Kp2cReport,
  PushSubscriptionRecord,
  ShelterCategory,
  ShelterStatus,
  StationId,
} from "@/lib/types";
import { SEED_KP2C_REPORTS } from "@/lib/seed";
import { SEED_SHELTERS } from "@/lib/shelters";

export interface Store {
  mode: "supabase" | "memory";
  getLatestReport(): Promise<Kp2cReport | null>;
  getReports(limit?: number): Promise<Kp2cReport[]>;
  hasTweetId(tweetId: string): Promise<boolean>;
  saveReport(report: Kp2cReport): Promise<void>;
  logIngestion(entry: Omit<IngestionLog, "id">): Promise<void>;
  getLatestIngestionLog(): Promise<IngestionLog | null>;
  saveSubscription(sub: PushSubscriptionRecord): Promise<void>;
  getSubscriptions(): Promise<PushSubscriptionRecord[]>;
  removeSubscription(endpoint: string): Promise<void>;
  getFloodReports(limit?: number): Promise<FloodAreaReport[]>;
  saveFloodReport(report: Omit<FloodAreaReport, "id">): Promise<FloodAreaReport>;
  deleteFloodReport(id: string): Promise<boolean>;
  getShelters(includePending?: boolean): Promise<EvacuationShelter[]>;
  createShelter(
    shelter: Omit<EvacuationShelter, "id" | "createdAt">
  ): Promise<EvacuationShelter>;
  updateShelter(
    id: string,
    patch: Partial<Omit<EvacuationShelter, "id" | "createdAt">>
  ): Promise<EvacuationShelter | null>;
  deleteShelter(id: string): Promise<boolean>;
}

export function createMemoryStore(initialReports: Kp2cReport[] = []): Store {
  const reports: Kp2cReport[] = [...initialReports];
  const logs: IngestionLog[] = [];
  const floodReports: FloodAreaReport[] = [];
  const shelters: EvacuationShelter[] = [...SEED_SHELTERS];
  const subs = new Map<string, PushSubscriptionRecord>();
  let logSeq = 1;
  let floodSeq = 1;
  let shelterSeq = 1;

  const sortReportsDesc = () =>
    [...reports].sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));

  return {
    mode: "memory",
    async getLatestReport() {
      return sortReportsDesc()[0] ?? null;
    },
    async getReports(limit = 20) {
      return sortReportsDesc().slice(0, limit);
    },
    async hasTweetId(tweetId) {
      return reports.some((r) => r.tweetId === tweetId);
    },
    async saveReport(report) {
      const idx = reports.findIndex((r) => r.tweetId === report.tweetId);
      if (idx >= 0) reports[idx] = report;
      else reports.push(report);
    },
    async logIngestion(entry) {
      logs.push({ ...entry, id: `log-${logSeq++}` });
    },
    async getLatestIngestionLog() {
      if (logs.length === 0) return null;
      return [...logs].sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
    },
    async saveSubscription(sub) {
      subs.set(sub.endpoint, { ...sub, createdAt: sub.createdAt ?? new Date().toISOString() });
    },
    async getSubscriptions() {
      return [...subs.values()];
    },
    async removeSubscription(endpoint) {
      subs.delete(endpoint);
    },
    async getFloodReports(limit = 100) {
      return [...floodReports]
        .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt))
        .slice(0, limit);
    },
    async saveFloodReport(report) {
      const saved: FloodAreaReport = {
        ...report,
        id: `flood-${floodSeq++}`,
      };
      floodReports.push(saved);
      return saved;
    },
    async deleteFloodReport(id) {
      const idx = floodReports.findIndex((r) => r.id === id);
      if (idx < 0) return false;
      floodReports.splice(idx, 1);
      return true;
    },
    async getShelters(includePending = false) {
      const list = includePending
        ? shelters
        : shelters.filter((s) => !s.pending);
      return [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },
    async createShelter(shelter) {
      const saved: EvacuationShelter = {
        ...shelter,
        id: `shelter-${shelterSeq++}`,
        createdAt: new Date().toISOString(),
      };
      shelters.unshift(saved);
      return saved;
    },
    async updateShelter(id, patch) {
      const idx = shelters.findIndex((s) => s.id === id);
      if (idx < 0) return null;
      shelters[idx] = { ...shelters[idx], ...patch };
      return shelters[idx];
    },
    async deleteShelter(id) {
      const idx = shelters.findIndex((s) => s.id === id);
      if (idx < 0) return false;
      shelters.splice(idx, 1);
      return true;
    },
  };
}

function createSupabaseStore(client: SupabaseClient): Store {
  return {
    mode: "supabase",
    async getLatestReport() {
      const list = await this.getReports(1);
      return list[0] ?? null;
    },
    async getReports(limit = 20) {
      const { data: reportRows, error } = await client
        .from("reports")
        .select("id, tweet_id, tweet_url, posted_at, raw_text, summary_level, readings(station_id, normal_limit_cm, observed_time, tma_cm, weather)")
        .order("posted_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (reportRows ?? []).map((row) => ({
        tweetId: row.tweet_id as string,
        tweetUrl: row.tweet_url as string,
        postedAt: row.posted_at as string,
        rawText: row.raw_text as string,
        summaryLevel: row.summary_level as Kp2cReport["summaryLevel"],
        readings: ((row.readings as Array<Record<string, unknown>>) ?? []).map((r) => ({
          stationId: r.station_id as StationId,
          normalLimitCm: Number(r.normal_limit_cm),
          observedTime: String(r.observed_time),
          tmaCm: Number(r.tma_cm),
          weather: String(r.weather ?? ""),
        })),
      }));
    },
    async hasTweetId(tweetId) {
      const { data, error } = await client
        .from("reports")
        .select("id")
        .eq("tweet_id", tweetId)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
    async saveReport(report) {
      const { data: inserted, error } = await client
        .from("reports")
        .upsert(
          {
            tweet_id: report.tweetId,
            tweet_url: report.tweetUrl,
            posted_at: report.postedAt,
            raw_text: report.rawText,
            summary_level: report.summaryLevel,
          },
          { onConflict: "tweet_id" }
        )
        .select("id")
        .single();
      if (error) throw error;

      const reportId = inserted.id as string;
      await client.from("readings").delete().eq("report_id", reportId);
      const { error: readingError } = await client.from("readings").insert(
        report.readings.map((r) => ({
          report_id: reportId,
          station_id: r.stationId,
          normal_limit_cm: r.normalLimitCm,
          observed_time: r.observedTime,
          tma_cm: r.tmaCm,
          weather: r.weather,
        }))
      );
      if (readingError) throw readingError;
    },
    async logIngestion(entry) {
      const { error } = await client.from("ingestion_logs").insert({
        source: entry.source,
        status: entry.status,
        message: entry.message,
        tweet_id: entry.tweetId,
        checked_at: entry.checkedAt,
      });
      if (error) throw error;
    },
    async getLatestIngestionLog() {
      const { data, error } = await client
        .from("ingestion_logs")
        .select("id, source, status, message, tweet_id, checked_at")
        .order("checked_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id: String(data.id),
        source: String(data.source),
        status: data.status as "ok" | "error",
        message: String(data.message ?? ""),
        tweetId: (data.tweet_id as string | null) ?? null,
        checkedAt: String(data.checked_at),
      };
    },
    async saveSubscription(sub) {
      const { error } = await client.from("push_subscriptions").upsert(
        {
          endpoint: sub.endpoint,
          p256dh_key: sub.p256dhKey,
          auth_key: sub.authKey,
          min_level: sub.minLevel,
          stations: sub.stations,
        },
        { onConflict: "endpoint" }
      );
      if (error) throw error;
    },
    async getSubscriptions() {
      const { data, error } = await client
        .from("push_subscriptions")
        .select("endpoint, p256dh_key, auth_key, min_level, stations, created_at");
      if (error) throw error;
      return (data ?? []).map((row) => ({
        endpoint: String(row.endpoint),
        p256dhKey: String(row.p256dh_key),
        authKey: String(row.auth_key),
        minLevel: row.min_level as PushSubscriptionRecord["minLevel"],
        stations: (row.stations as StationId[]) ?? ["p2c"],
        createdAt: String(row.created_at),
      }));
    },
    async removeSubscription(endpoint) {
      const { error } = await client
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint);
      if (error) throw error;
    },
    async getFloodReports(limit = 100) {
      const { data, error } = await client
        .from("flood_reports")
        .select("id, area_name, lat, lng, depth, note, reported_at")
        .order("reported_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: String(row.id),
        areaName: String(row.area_name),
        lat: Number(row.lat),
        lng: Number(row.lng),
        depth: row.depth as FloodDepth,
        note: String(row.note ?? ""),
        reportedAt: String(row.reported_at),
      }));
    },
    async saveFloodReport(report) {
      const { data, error } = await client
        .from("flood_reports")
        .insert({
          area_name: report.areaName,
          lat: report.lat,
          lng: report.lng,
          depth: report.depth,
          note: report.note,
          reported_at: report.reportedAt,
        })
        .select("id, area_name, lat, lng, depth, note, reported_at")
        .single();
      if (error) throw error;
      return {
        id: String(data.id),
        areaName: String(data.area_name),
        lat: Number(data.lat),
        lng: Number(data.lng),
        depth: data.depth as FloodDepth,
        note: String(data.note ?? ""),
        reportedAt: String(data.reported_at),
      };
    },
    async deleteFloodReport(id) {
      const { error, count } = await client
        .from("flood_reports")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    async getShelters(includePending = false) {
      try {
        let query = client
          .from("evacuation_posts")
          .select("id, name, category, status, lat, lng, facilities, pic, pending, created_at")
          .order("created_at", { ascending: false });
        if (!includePending) {
          query = query.eq("pending", false);
        }
        const { data, error } = await query;
        if (error) throw error;
        return (data ?? []).map((row) => ({
          id: String(row.id),
          name: String(row.name),
          category: row.category as ShelterCategory,
          status: row.status as ShelterStatus,
          lat: Number(row.lat),
          lng: Number(row.lng),
          facilities: Array.isArray(row.facilities) ? row.facilities.map(String) : [],
          pic: String(row.pic ?? ""),
          pending: Boolean(row.pending),
          createdAt: String(row.created_at),
        }));
      } catch {
        // Fallback to memory store if evacuation_posts table is not yet migrated in Supabase
        if (!globalMemoryStore) globalMemoryStore = createMemoryStore(SEED_KP2C_REPORTS);
        return globalMemoryStore.getShelters(includePending);
      }
    },
    async createShelter(shelter) {
      try {
        const { data, error } = await client
          .from("evacuation_posts")
          .insert({
            name: shelter.name,
            category: shelter.category,
            status: shelter.status,
            lat: shelter.lat,
            lng: shelter.lng,
            facilities: shelter.facilities,
            pic: shelter.pic,
            pending: shelter.pending,
          })
          .select("id, name, category, status, lat, lng, facilities, pic, pending, created_at")
          .single();
        if (error) throw error;
        return {
          id: String(data.id),
          name: String(data.name),
          category: data.category as ShelterCategory,
          status: data.status as ShelterStatus,
          lat: Number(data.lat),
          lng: Number(data.lng),
          facilities: Array.isArray(data.facilities) ? data.facilities.map(String) : [],
          pic: String(data.pic ?? ""),
          pending: Boolean(data.pending),
          createdAt: String(data.created_at),
        };
      } catch {
        if (!globalMemoryStore) globalMemoryStore = createMemoryStore(SEED_KP2C_REPORTS);
        return globalMemoryStore.createShelter(shelter);
      }
    },
    async updateShelter(id, patch) {
      try {
        const updateRow: Record<string, unknown> = {};
        if (patch.name !== undefined) updateRow.name = patch.name;
        if (patch.category !== undefined) updateRow.category = patch.category;
        if (patch.status !== undefined) updateRow.status = patch.status;
        if (patch.lat !== undefined) updateRow.lat = patch.lat;
        if (patch.lng !== undefined) updateRow.lng = patch.lng;
        if (patch.facilities !== undefined) updateRow.facilities = patch.facilities;
        if (patch.pic !== undefined) updateRow.pic = patch.pic;
        if (patch.pending !== undefined) updateRow.pending = patch.pending;

        const { data, error } = await client
          .from("evacuation_posts")
          .update(updateRow)
          .eq("id", id)
          .select("id, name, category, status, lat, lng, facilities, pic, pending, created_at")
          .maybeSingle();
        if (error) throw error;
        if (!data) return null;
        return {
          id: String(data.id),
          name: String(data.name),
          category: data.category as ShelterCategory,
          status: data.status as ShelterStatus,
          lat: Number(data.lat),
          lng: Number(data.lng),
          facilities: Array.isArray(data.facilities) ? data.facilities.map(String) : [],
          pic: String(data.pic ?? ""),
          pending: Boolean(data.pending),
          createdAt: String(data.created_at),
        };
      } catch {
        if (!globalMemoryStore) globalMemoryStore = createMemoryStore(SEED_KP2C_REPORTS);
        return globalMemoryStore.updateShelter(id, patch);
      }
    },
    async deleteShelter(id) {
      try {
        const { error, count } = await client
          .from("evacuation_posts")
          .delete({ count: "exact" })
          .eq("id", id);
        if (error) throw error;
        return (count ?? 0) > 0;
      } catch {
        if (!globalMemoryStore) globalMemoryStore = createMemoryStore(SEED_KP2C_REPORTS);
        return globalMemoryStore.deleteShelter(id);
      }
    },
  };
}

let globalMemoryStore: Store | null = null;
let globalSupabaseStore: Store | null = null;

export function getStore(): Store {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    if (!globalSupabaseStore) {
      globalSupabaseStore = createSupabaseStore(createClient(url, serviceKey));
    }
    return globalSupabaseStore;
  }

  if (!globalMemoryStore) {
    globalMemoryStore = createMemoryStore(SEED_KP2C_REPORTS);
  }
  return globalMemoryStore;
}
