import type {
  EvacuationShelter,
  FloodAreaReport,
  FloodDepth,
  ShelterCategory,
  ShelterStatus,
} from "@/lib/types";

const MOCK_AREAS = [
  "Villa Nusa Indah 1, Gunung Putri",
  "Villa Nusa Indah 2, Bojong Kulur",
  "Pondok Gede Permai (PGP), Jatirasa",
  "Kemang Pratama, Rawalumbu",
  "Jatiasih, Kota Bekasi",
  "Pondok Mitra Lestari (PML), Jatirasa",
  "Kemang IFI Graha, Jatirasa",
  "Bumi Mutiara, Bojong Kulur",
  "Jatikramat, Jatiasih",
  "Margahayu, Bekasi Timur",
];

const MOCK_DEPTHS: FloodDepth[] = ["semata_kaki", "selutut", "sepinggang", "lebih"];

const MOCK_NOTES = [
  "Air mulai naik dari saluran drainase depan blok.",
  "Genangan menutup akses jalan utama perumahan.",
  "Arus cukup deras, kendaraan roda dua belum bisa melintas.",
  "Warga mulai memindahkan kendaraan ke dataran lebih tinggi.",
  "",
];

const BASE_TIME_MS = Date.now();

export const MOCK_FLOOD_REPORTS: FloodAreaReport[] = Array.from({ length: 100 }, (_, i) => {
  const num = i + 1;
  const area = MOCK_AREAS[i % MOCK_AREAS.length];
  const row = Math.floor(i / 10);
  const col = i % 10;
  const lat = Number((-6.318 + row * 0.0065 + (col % 3) * 0.0007).toFixed(5));
  const lng = Number((106.948 + col * 0.0055 + (row % 3) * 0.0006).toFixed(5));
  const depth = MOCK_DEPTHS[i % MOCK_DEPTHS.length];
  const minutesAgo = i * 18 + 2;
  const reportedAt = new Date(BASE_TIME_MS - minutesAgo * 60_000).toISOString();

  return {
    id: `mock-flood-${num}`,
    areaName: `[Mock #${num}] ${area} Blok ${String.fromCharCode(65 + (i % 12))}`,
    lat,
    lng,
    depth,
    note: MOCK_NOTES[i % MOCK_NOTES.length],
    reportedAt,
  };
});

const MOCK_SHELTER_PREFIXES = [
  "Masjid Raya",
  "Kantor Kelurahan",
  "SDN Negeri",
  "GOR Serbaguna",
  "Balai Warga RW",
  "Lapangan Parkir Tinggi",
  "Posko Dapur Umum",
  "Aula Kecamatan",
  "Gedung Serbaguna",
  "Masjid Jami",
];

const MOCK_CATEGORIES: ShelterCategory[] = [
  "Posko Pengungsian",
  "Parkir Aman",
  "Dapur Umum",
];

const MOCK_STATUSES: ShelterStatus[] = ["Aktif", "Siaga", "Penuh", "Aktif"];

const MOCK_FACILITY_SETS: string[][] = [
  ["Air Bersih", "Selimut", "P3K"],
  ["Parkir Mobil", "Parkir Motor", "Keamanan 24 Jam"],
  ["Makanan Siap Saji", "Air Minum", "Obat-obatan"],
  ["Tenda Pengungsian", "Toilet Darurat", "Listrik Genset"],
];

export const MOCK_SHELTERS: EvacuationShelter[] = Array.from({ length: 100 }, (_, i) => {
  const num = i + 1;
  const prefix = MOCK_SHELTER_PREFIXES[i % MOCK_SHELTER_PREFIXES.length];
  const area = MOCK_AREAS[i % MOCK_AREAS.length].split(",")[0];
  const row = Math.floor(i / 10);
  const col = i % 10;
  const lat = Number((-6.315 + row * 0.0062 + (col % 2) * 0.0009).toFixed(5));
  const lng = Number((106.95 + col * 0.0052 + (row % 2) * 0.0008).toFixed(5));

  return {
    id: `mock-shelter-${num}`,
    name: `[Mock #${num}] ${prefix} ${area}`,
    category: MOCK_CATEGORIES[i % MOCK_CATEGORIES.length],
    status: MOCK_STATUSES[i % MOCK_STATUSES.length],
    lat,
    lng,
    facilities: MOCK_FACILITY_SETS[i % MOCK_FACILITY_SETS.length],
    pic: `Petugas Posko ${num} (0812-0000-${String(num).padStart(4, "0")})`,
    pending: false,
    createdAt: new Date(BASE_TIME_MS - i * 3600_000).toISOString(),
  };
});
