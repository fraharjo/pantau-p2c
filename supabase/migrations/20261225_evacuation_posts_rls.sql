-- Enable Row Level Security on evacuation_posts (matching 001_init.sql)
-- Public may only read approved (pending = false) shelters; writes/moderation require service_role.

alter table public.evacuation_posts enable row level security;

drop policy if exists "Allow public read on approved evacuation_posts" on public.evacuation_posts;
create policy "Allow public read on approved evacuation_posts"
  on public.evacuation_posts
  for select
  using (pending = false);
