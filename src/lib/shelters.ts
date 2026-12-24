import type { EvacuationShelter, ShelterCategory } from "@/lib/types";

export const P2C_CENTER = { lat: -6.3025, lng: 106.9605 };

export interface CorridorPoi {
  name: string;
  area: string;
  lat: number;
  lng: number;
}

export const CORRIDOR_POIS: CorridorPoi[] = [
  { name: "Masjid Al-Muhajirin VNI", area: "Vila Nusa Indah, Bojongkulur, Gunung Putri", lat: -6.3082, lng: 106.9718 },
  { name: "Kantor Kel. Jatiasih", area: "Jatiasih, Kota Bekasi", lat: -6.2945, lng: 106.9612 },
  { name: "Lapangan PGP (Pondok Gede Permai)", area: "Jatirasa, Jatiasih, Kota Bekasi", lat: -6.2992, lng: 106.9681 },
  { name: "Masjid Al-Ikhlas Vila Nusa Indah", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3068, lng: 106.9685 },
  { name: "SDN Jatirasa III", area: "Jatirasa, Jatiasih, Kota Bekasi", lat: -6.2998, lng: 106.953 },
  { name: "Posko Utama Kemang Pratama", area: "Bojong Rawalumbu, Rawalumbu, Kota Bekasi", lat: -6.284, lng: 106.9765 },
  { name: "Masjid Raya Kemang Pratama", area: "Sepanjang Jaya, Rawalumbu, Kota Bekasi", lat: -6.2785, lng: 106.9822 },
  { name: "Kantor Desa Bojongkulur", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3145, lng: 106.9768 },
  { name: "SMPN 9 Bekasi (Jatiasih)", area: "Jatiasih, Kota Bekasi", lat: -6.2912, lng: 106.9635 },
  { name: "Masjid Jami Al-Falah Kemang IFI", area: "Jatirasa, Jatiasih, Kota Bekasi", lat: -6.2948, lng: 106.9602 },
  { name: "Kantor Kec. Bantar Gebang", area: "Bantar Gebang, Kota Bekasi", lat: -6.3162, lng: 106.9865 },
  { name: "Masjid Agung Cileungsi", area: "Cileungsi, Kab. Bogor", lat: -6.3955, lng: 106.9585 },
  { name: "Kantor Desa Cikeas Udik", area: "Gunung Putri, Kab. Bogor", lat: -6.3542, lng: 106.9388 },
  { name: "GOR Basket Jatiasih", area: "Jatimekar, Jatiasih, Kota Bekasi", lat: -6.289, lng: 106.956 },
  { name: "Mall Metropolitan Bekasi (Parkir Tinggi)", area: "Pekayon Jaya, Bekasi Selatan, Kota Bekasi", lat: -6.2485, lng: 106.9905 },
  { name: "Kantor Kel. Jatirasa", area: "Jatirasa, Jatiasih, Kota Bekasi", lat: -6.2974, lng: 106.9652 },
  { name: "Perumahan Bumi Mutiara", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3185, lng: 106.9735 },
  { name: "Vila Nusa Indah 1", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3062, lng: 106.9708 },
  { name: "Vila Nusa Indah 2", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3125, lng: 106.9715 },
  { name: "Vila Nusa Indah 3", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3175, lng: 106.9775 },
  { name: "Pondok Mitra Lestari (PML)", area: "Jatirasa, Jatiasih, Kota Bekasi", lat: -6.2885, lng: 106.9675 },
  { name: "Jatiluhur (Jatiasih)", area: "Jatiluhur, Jatiasih, Kota Bekasi", lat: -6.3132, lng: 106.9545 },
  { name: "Perumahan Mahkota Pesona", area: "Bojongkulur, Gunung Putri, Kab. Bogor", lat: -6.3228, lng: 106.9672 },
  { name: "Kota Wisata Cibubur", area: "Ciangsana, Gunung Putri, Kab. Bogor", lat: -6.3645, lng: 106.9592 },
  { name: "Margahayu (Bekasi Timur)", area: "Margahayu, Bekasi Timur, Kota Bekasi", lat: -6.2505, lng: 107.0085 },
  { name: "Teluk Pucung (Bekasi Utara)", area: "Teluk Pucung, Bekasi Utara, Kota Bekasi", lat: -6.2245, lng: 107.0092 },
  { name: "Kebalen (Babelan)", area: "Kebalen, Babelan, Kab. Bekasi", lat: -6.2035, lng: 107.0185 },
];

export const FACILITY_OPTIONS = [
  "Dapur Umum",
  "Parkir Tinggi",
  "P3K",
  "Air Bersih",
  "Perahu Karet",
  "Listrik/Genset",
];

export const SHELTER_CATEGORY_COLOR: Record<ShelterCategory, string> = {
  "Posko Pengungsian": "#2563EB",
  "Parkir Aman": "#1F655E",
  "Dapur Umum": "#D97706",
};

export const SEED_SHELTERS: EvacuationShelter[] = [
  {
    id: "seed-shelter-1",
    name: "Posko Masjid Al-Ikhlas, Vila Nusa Indah",
    category: "Posko Pengungsian",
    status: "Aktif",
    lat: -6.3068,
    lng: 106.9685,
    facilities: ["Dapur Umum", "Parkir Tinggi", "P3K"],
    pic: "0812-8801-2233",
    pending: false,
    createdAt: "2026-12-23T12:00:00.000Z",
  },
  {
    id: "seed-shelter-2",
    name: "Posko Kelurahan Jatiasih",
    category: "Posko Pengungsian",
    status: "Aktif",
    lat: -6.2945,
    lng: 106.9612,
    facilities: ["Perahu Karet", "Air Bersih", "Listrik/Genset"],
    pic: "0813-1122-4455",
    pending: false,
    createdAt: "2026-12-23T12:00:00.000Z",
  },
  {
    id: "seed-shelter-3",
    name: "SDN Jatirasa III (Titik Parkir Aman)",
    category: "Parkir Aman",
    status: "Siaga",
    lat: -6.2998,
    lng: 106.953,
    facilities: ["Parkir Tinggi", "Air Bersih"],
    pic: "0815-9900-1122",
    pending: false,
    createdAt: "2026-12-23T12:00:00.000Z",
  },
  {
    id: "seed-shelter-4",
    name: "Dapur Umum Kemang Pratama",
    category: "Dapur Umum",
    status: "Aktif",
    lat: -6.284,
    lng: 106.9765,
    facilities: ["Dapur Umum", "P3K", "Air Bersih"],
    pic: "0812-7766-5544",
    pending: false,
    createdAt: "2026-12-23T12:00:00.000Z",
  },
];

export function calcDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceFromP2c(lat: number, lng: number): string {
  const km = calcDistanceKm(P2C_CENTER.lat, P2C_CENTER.lng, lat, lng);
  return `${km.toFixed(1).replace(".", ",")} km dari P2C`;
}
