-- Esquema do Trade. Pode rodar várias vezes (idempotente).

create table if not exists users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  name          text not null,
  password_hash text not null,
  created_at    timestamptz not null default now()
);

-- Desenhos de cada usuário, um registro por ativo (lista em JSON).
create table if not exists drawings (
  user_id    uuid not null references users(id) on delete cascade,
  symbol     text not null,
  data       jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

-- Preferências de cada usuário (ex.: níveis do RSI).
create table if not exists user_settings (
  user_id    uuid primary key references users(id) on delete cascade,
  data       jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Alertas: um cruzamento avaliado no fechamento de cada candle.
create table if not exists alerts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references users(id) on delete cascade,
  symbol            text not null,
  interval          text not null,
  condition         jsonb not null,
  frequency         text not null default 'once',  -- once: desativa ao disparar | every: a cada cruzamento
  active            boolean not null default true,
  last_bar_time     bigint,                          -- último candle fechado já avaliado (segundos UTC)
  last_triggered_at timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists alerts_active_idx on alerts (active) where active;

-- Histórico de disparos (aparece na tela e serve de registro do e-mail enviado).
create table if not exists alert_events (
  id           bigserial primary key,
  alert_id     uuid references alerts(id) on delete set null,
  user_id      uuid not null references users(id) on delete cascade,
  fired_at     timestamptz not null default now(),
  message      text not null,
  email_status text not null
);
create index if not exists alert_events_user_idx on alert_events (user_id, fired_at desc);
