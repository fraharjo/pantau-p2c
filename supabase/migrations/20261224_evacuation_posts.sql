-- Tabel Posko Evakuasi & Titik Parkir Aman (Siaga P2C)
CREATE TABLE IF NOT EXISTS evacuation_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'Posko Pengungsian',
  status VARCHAR(20) NOT NULL DEFAULT 'Aktif',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  facilities TEXT[] NOT NULL DEFAULT '{}',
  pic VARCHAR(100) NOT NULL DEFAULT '',
  pending BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evacuation_posts_pending_status
  ON evacuation_posts (pending, status, created_at DESC);

-- Seed 4 posko awal (hanya jika tabel masih kosong)
INSERT INTO evacuation_posts (name, category, status, lat, lng, facilities, pic, pending)
SELECT * FROM (
  VALUES
    ('Posko Masjid Al-Ikhlas, Vila Nusa Indah', 'Posko Pengungsian', 'Aktif', -6.3068, 106.9685, ARRAY['Dapur Umum', 'Parkir Tinggi', 'P3K'], '0812-8801-2233', FALSE),
    ('Posko Kelurahan Jatiasih', 'Posko Pengungsian', 'Aktif', -6.2945, 106.9612, ARRAY['Perahu Karet', 'Air Bersih', 'Listrik/Genset'], '0813-1122-4455', FALSE),
    ('SDN Jatirasa III (Titik Parkir Aman)', 'Parkir Aman', 'Siaga', -6.2998, 106.9530, ARRAY['Parkir Tinggi', 'Air Bersih'], '0815-9900-1122', FALSE),
    ('Dapur Umum Kemang Pratama', 'Dapur Umum', 'Aktif', -6.2840, 106.9765, ARRAY['Dapur Umum', 'P3K', 'Air Bersih'], '0812-7766-5544', FALSE)
) AS v(name, category, status, lat, lng, facilities, pic, pending)
WHERE NOT EXISTS (SELECT 1 FROM evacuation_posts);
