-- Countries shown on the opening globe: where Anshul calls home and where he
-- has been. Read publicly like every other content table (published rows only).
-- map_code is the Natural Earth GU_A3 code that picks the country's shape in
-- public/assets/earth/country-ids.png; lon/lat place its name tag.
-- flight_origin marks the one place the globe's flight lines start from.
begin;
create table public.travel_places (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text not null check (length(name) between 1 and 80),
 label text not null check (length(label) between 1 and 40),
 map_code text not null unique check (map_code ~ '^[A-Z]{3}$'),
 lon double precision not null check (lon between -180 and 180),
 lat double precision not null check (lat between -90 and 90),
 kind text not null check (kind in ('home','visited')),
 flight_origin boolean not null default false,
 status public.publication_status not null default 'draft', sort_order integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index travel_places_one_origin on public.travel_places ((flight_origin)) where flight_origin and status = 'published';
alter table public.travel_places enable row level security;
revoke all on public.travel_places from public, anon, authenticated;
grant select on public.travel_places to anon, authenticated;
grant all on public.travel_places to service_role;
create trigger touch_updated_at before update on public.travel_places for each row execute function private.touch_updated_at();
create index travel_places_published_order on public.travel_places (status,sort_order,id);
create policy published_read on public.travel_places for select to anon, authenticated using (status = 'published'::public.publication_status);
commit;
