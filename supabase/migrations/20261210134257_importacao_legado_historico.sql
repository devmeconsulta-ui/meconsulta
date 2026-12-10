-- Imported clinical records are private to the server. The Edge Function checks
-- the existing revocable custom-login session before reading any of these rows.
create table public.importacao_legado_lotes (
  id uuid primary key,
  clinica_id uuid not null references public.clinicas(id),
  origem text not null,
  arquivo_sha256 text not null check (arquivo_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'preparando' check (status in ('preparando','publicado')),
  manifesto jsonb not null default '{}'::jsonb,
  import_token_hash text,
  import_expires_at timestamptz,
  created_at timestamptz not null default now(),
  publicado_em timestamptz,
  unique(clinica_id, arquivo_sha256)
);
create table public.importacao_legado_pacientes (
  lote_id uuid not null references public.importacao_legado_lotes(id),
  origem_id text not null,
  grupo_id uuid not null,
  paciente_id uuid references public.pacientes(id),
  nome text not null,
  nome_busca text not null,
  cpf text,
  telefone text,
  nascimento text,
  identidade_status text not null check (identidade_status in ('vinculado','novo','revisar')),
  atendimentos integer not null default 0,
  documentos integer not null default 0,
  primary key(lote_id, origem_id)
);
create index importacao_legado_pacientes_grupo_idx on public.importacao_legado_pacientes(lote_id, grupo_id);
create index importacao_legado_pacientes_paciente_idx on public.importacao_legado_pacientes(paciente_id) where paciente_id is not null;
create table public.importacao_legado_registros (
  lote_id uuid not null references public.importacao_legado_lotes(id),
  tabela text not null,
  origem_id text not null,
  paciente_origem_id text,
  grupo_id uuid,
  agendamento_origem_id text,
  autor_origem_id text,
  criado_em_origem text,
  dados jsonb not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  primary key(lote_id, tabela, origem_id)
);
create index importacao_legado_registros_grupo_idx on public.importacao_legado_registros(lote_id, grupo_id, criado_em_origem desc, tabela, origem_id);
create index importacao_legado_registros_origem_idx on public.importacao_legado_registros(lote_id, paciente_origem_id) where paciente_origem_id is not null;
create table public.importacao_legado_midias (
  lote_id uuid not null references public.importacao_legado_lotes(id),
  sha256 text not null,
  mime text not null check (mime in ('image/png','image/jpeg','image/gif','image/webp','image/emf')),
  conteudo_base64 text not null default '',
  tamanho integer not null check(tamanho > 0),
  primary key(lote_id, sha256)
);

alter table public.importacao_legado_lotes enable row level security;
alter table public.importacao_legado_pacientes enable row level security;
alter table public.importacao_legado_registros enable row level security;
alter table public.importacao_legado_midias enable row level security;
revoke all on public.importacao_legado_lotes, public.importacao_legado_pacientes,
  public.importacao_legado_registros, public.importacao_legado_midias from public, anon, authenticated;
grant select, insert, update on public.importacao_legado_lotes, public.importacao_legado_pacientes,
  public.importacao_legado_registros, public.importacao_legado_midias to service_role;
comment on table public.importacao_legado_registros is 'Historical source data only: never generates current billing, appointments, notifications or medical payouts.';
