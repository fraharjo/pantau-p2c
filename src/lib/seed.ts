import type { Kp2cReport } from "@/lib/types";

export const SEED_KP2C_REPORTS: Kp2cReport[] = [
  {
    tweetId: "20261221070000",
    tweetUrl: "https://x.com/kp2c_info",
    postedAt: "2026-12-21T00:00:00.000Z",
    summaryLevel: "NORMAL",
    rawText: `Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)

Level Siaga:
Pos Cileungsi: Normal
Pos Cikeas: Normal
P2C: Normal
Bawah Bendung Bekasi: Normal

Senin, 21/12/2026

Hulu Cileungsi (BATAS NORMAL 100 cm)
Jam 07.00 tma 50 (terang)

Hulu Cikeas (BATAS NORMAL 200 cm)
Jam 07.00 tma 150 (mendung)

Pertemuan Cileungsi - Cikeas (P2C) (BATAS NORMAL 350)
Jam 07.00 tma 230 (mendung)

Bawah Bendung Bekasi (BATAS NORMAL 250)
Jam 07.00 tma 300 (mendung)`,
    readings: [
      { stationId: "cileungsi", normalLimitCm: 100, observedTime: "07.00", tmaCm: 50, weather: "terang" },
      { stationId: "cikeas", normalLimitCm: 200, observedTime: "07.00", tmaCm: 150, weather: "mendung" },
      { stationId: "p2c", normalLimitCm: 350, observedTime: "07.00", tmaCm: 230, weather: "mendung" },
      { stationId: "bekasi", normalLimitCm: 250, observedTime: "07.00", tmaCm: 300, weather: "mendung" },
    ],
  },
  {
    tweetId: "20261221163000",
    tweetUrl: "https://x.com/kp2c_info",
    postedAt: "2026-12-21T09:30:00.000Z",
    summaryLevel: "NORMAL",
    rawText: `Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)

Level Siaga:
Pos Cileungsi: Normal
Pos Cikeas: Normal
P2C: Normal
Bawah Bendung Bekasi: Normal

Senin, 21/12/2026

Hulu Cileungsi (BATAS NORMAL 100 cm)
Jam 16.30 tma 50 (gerimis)

Hulu Cikeas (BATAS NORMAL 200 cm)
Jam 16.30 tma 190 (gerimis)

Pertemuan Cileungsi - Cikeas (P2C) (BATAS NORMAL 350)
Jam 16.30 tma 190 (gerimis)

Bawah Bendung Bekasi (BATAS NORMAL 250)
Jam 16.30 tma 180 (mendung)`,
    readings: [
      { stationId: "cileungsi", normalLimitCm: 100, observedTime: "16.30", tmaCm: 50, weather: "gerimis" },
      { stationId: "cikeas", normalLimitCm: 200, observedTime: "16.30", tmaCm: 190, weather: "gerimis" },
      { stationId: "p2c", normalLimitCm: 350, observedTime: "16.30", tmaCm: 190, weather: "gerimis" },
      { stationId: "bekasi", normalLimitCm: 250, observedTime: "16.30", tmaCm: 180, weather: "mendung" },
    ],
  },
  {
    tweetId: "20261221210000",
    tweetUrl: "https://x.com/kp2c_info",
    postedAt: "2026-12-21T14:00:00.000Z",
    summaryLevel: "NORMAL",
    rawText: `Info Komunitas Peduli Sungai Cileungsi Cikeas (KP2C)

Level Siaga:
Pos Cileungsi: Normal
Pos Cikeas: Normal
P2C: Normal
Bawah Bendung Bekasi: Normal

Senin, 21/12/2026

Hulu Cileungsi
BATAS NORMAL 100 cm
Jam 07.00 tma 50 (terang)
Jam 16.30 tma 50 (gerimis)
Jam 21.00 tma 50 (mendung)

Hulu Cikeas
BATAS NORMAL 200 cm
Jam 07.00 tma 150 (mendung)
Jam 16.30 tma 190 (gerimis)
Jam 21.00 tma 140 (mendung)

Pertemuan Cileungsi - Cikeas (P2C)
BATAS NORMAL 350
Jam 07.00 tma 230 (mendung)
Jam 16.30 tma 190 (gerimis)
Jam 21.00 tma 170 (mendung)

Bawah Bendung Bekasi
Update setelah Cileungsi / P2C Siaga
BATAS NORMAL 250
Jam 07.00 tma 300 (mendung)
Jam 16.30 tma 180 (mendung)
Jam 21.00 tma 210 (mendung)

Ket:
1. TMA = Tinggi Muka Air
2. Perkiraan waktu perjalanan air:
   Cileungsi - P2C: 3 s/d 4 jam
   Cikeas - P2C: 2 s/d 3 jam
   P2C - Bendung Bekasi: 1,5 s/d 2 jam
3. Info TMA KP2C boleh dishare tanpa pengeditan.`,
    readings: [
      { stationId: "cileungsi", normalLimitCm: 100, observedTime: "21.00", tmaCm: 50, weather: "mendung" },
      { stationId: "cikeas", normalLimitCm: 200, observedTime: "21.00", tmaCm: 140, weather: "mendung" },
      { stationId: "p2c", normalLimitCm: 350, observedTime: "21.00", tmaCm: 170, weather: "mendung" },
      { stationId: "bekasi", normalLimitCm: 250, observedTime: "21.00", tmaCm: 210, weather: "mendung" },
    ],
  },
];
