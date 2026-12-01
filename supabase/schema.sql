-- À coller dans Supabase > SQL Editor > New query, puis "Run". Une seule fois.

create table if not exists public.videos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  auteur      text,
  url         text not null check (url ~ '^https?://'),
  plateforme  text,
  titre       text check (char_length(titre) <= 120),
  note        text check (char_length(note) <= 500),
  partage     boolean not null default false,
  vu          boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Image de la vidéo (capture d'écran réduite, JPEG en base64, ~50 Ko)
alter table public.videos add column if not exists vignette text
  check (vignette is null or (vignette like 'data:image/jpeg;base64,%' and length(vignette) < 400000));

create index if not exists videos_user_idx on public.videos (user_id, created_at desc);

-- Accès via l'API : seulement pour les personnes connectées (jamais "anon").
revoke all on public.videos from anon;
grant select, insert, update, delete on public.videos to authenticated;

-- Sécurité : chacun voit ses vidéos + celles que l'autre a partagées.
-- Personne d'autre (non connecté) ne voit rien.
alter table public.videos enable row level security;

drop policy if exists "lire les siennes ou partagées" on public.videos;
create policy "lire les siennes ou partagées" on public.videos
  for select to authenticated
  using (user_id = auth.uid() or partage);

drop policy if exists "ajouter les siennes" on public.videos;
create policy "ajouter les siennes" on public.videos
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "modifier les siennes" on public.videos;
create policy "modifier les siennes" on public.videos
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "supprimer les siennes" on public.videos;
create policy "supprimer les siennes" on public.videos
  for delete to authenticated
  using (user_id = auth.uid());
