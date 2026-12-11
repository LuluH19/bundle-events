-- Actualités publiées depuis /admin/actualites. Les articles en fichiers JSON (src/content/news) restent à part.
create table if not exists public.news_articles (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  data jsonb not null,
  published_at date not null,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists news_articles_published_at_idx on public.news_articles (published_at desc);

-- RLS sans policy : seule la clé service-role (serveur) lit et écrit. Les droits admin sont vérifiés par nos routes.
alter table public.news_articles enable row level security;
revoke all on public.news_articles from anon, authenticated;
