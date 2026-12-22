-- Pantau P2C Database Schema (Supabase / PostgreSQL)

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  tweet_id text not null unique,
  tweet_url text not null,
  posted_at timestamptz not null,
  raw_text text not null,
  summary_level text not null check (summary_level in ('NORMAL', 'SIAGA_3', 'SIAGA_2', 'SIAGA_1')),
  created_at timestamptz not null default now()
);

create index if not exists reports_posted_at_idx on public.reports (posted_at desc);

create table if not exists public.readings (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  station_id text not null check (station_id in ('cileungsi', 'cikeas', 'p2c', 'bekasi')),
  normal_limit_cm integer not null,
  observed_time text not null,
  tma_cm integer not null check (tma_cm >= 0),
  weather text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists readings_report_id_idx on public.readings (report_id);
create index if not exists readings_station_id_idx on public.readings (station_id);

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  p256dh_key text not null,
  auth_key text not null,
  min_level text not null default 'SIAGA_3' check (min_level in ('NORMAL', 'SIAGA_3', 'SIAGA_2', 'SIAGA_1')),
  stations text[] not null default array['p2c', 'cileungsi', 'cikeas'],
  created_at timestamptz not null default now()
);

create table if not exists public.ingestion_logs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  status text not null check (status in ('ok', 'error')),
  message text not null default '',
  tweet_id text,
  checked_at timestamptz not null default now()
);

create index if not exists ingestion_logs_checked_at_idx on public.ingestion_logs (checked_at desc);

create table if not exists public.flood_reports (
  id uuid primary key default gen_random_uuid(),
  area_name text not null,
  lat double precision not null,
  lng double precision not null,
  depth text not null check (depth in ('semata_kaki', 'selutut', 'sepinggang', 'lebih')),
  note text not null default '',
  reported_at timestamptz not null default now()
);

create index if not exists flood_reports_reported_at_idx on public.flood_reports (reported_at desc);

-- Enable Row Level Security (public read for reports/readings/logs/flood_reports, service_role for writes & subscriptions)
alter table public.reports enable row level security;
alter table public.readings enable row level security;
alter table public.ingestion_logs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.flood_reports enable row level security;

create policy "Allow public read on reports"
  on public.reports for select using (true);

create policy "Allow public read on readings"
  on public.readings for select using (true);

create policy "Allow public read on ingestion_logs"
  on public.ingestion_logs for select using (true);

create policy "Allow public read on flood_reports"
  on public.flood_reports for select using (true);
