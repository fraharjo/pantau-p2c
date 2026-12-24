export type StationId = "cileungsi" | "cikeas" | "p2c" | "bekasi";

export type AlertLevel = "NORMAL" | "SIAGA_3" | "SIAGA_2" | "SIAGA_1";

export interface StationMeta {
  id: StationId;
  name: string;
  shortName: string;
  normalLimitCm: number;
  etaLabel: string;
}

export interface StationReading {
  stationId: StationId;
  normalLimitCm: number;
  observedTime: string;
  tmaCm: number;
  isPlus?: boolean;
  weather: string;
}

export interface Kp2cReport {
  tweetId: string;
  tweetUrl: string;
  postedAt: string;
  rawText: string;
  summaryLevel: AlertLevel;
  readings: StationReading[];
}

export interface IngestionLog {
  id: string;
  source: string;
  status: "ok" | "error";
  message: string;
  tweetId: string | null;
  checkedAt: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dhKey: string;
  authKey: string;
  minLevel: AlertLevel;
  stations: StationId[];
  createdAt?: string;
}

export interface StatusResponse {
  latestReport: Kp2cReport | null;
  history: Kp2cReport[];
  projectedP2CPeakCm: number;
  effectiveP2CLevel: AlertLevel;
  isStale: boolean;
  lastCheckedAt: string | null;
  latestLogStatus: "ok" | "error" | null;
  latestLogMessage: string;
  storageMode: "supabase" | "memory";
}

export type FloodDepth = "semata_kaki" | "selutut" | "sepinggang" | "lebih";

export interface FloodAreaReport {
  id: string;
  areaName: string;
  lat: number;
  lng: number;
  depth: FloodDepth;
  note: string;
  reportedAt: string;
}

export interface FloodPresetArea {
  name: string;
  lat: number;
  lng: number;
}

export type ShelterCategory = "Posko Pengungsian" | "Parkir Aman" | "Dapur Umum";

export type ShelterStatus = "Aktif" | "Siaga" | "Penuh" | "Nonaktif";

export interface EvacuationShelter {
  id: string;
  name: string;
  category: ShelterCategory;
  status: ShelterStatus;
  lat: number;
  lng: number;
  facilities: string[];
  pic: string;
  pending: boolean;
  createdAt: string;
}

