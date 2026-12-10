alter table public.importacao_legado_pacientes
  add column operacional_criado boolean not null default false,
  add column operacional_ativado_em timestamptz,
  add column motivo_ativacao_pendente text;
create index importacao_legado_operacional_idx on public.importacao_legado_pacientes(paciente_id)
  where operacional_criado;

create schema meconsulta_legado;
revoke all on schema meconsulta_legado from public, anon, authenticated;

-- Uses the existing opaque, revocable login session. No user or clinic IDs
-- supplied by the browser are accepted as authorization.
create function meconsulta_legado.session_context() returns jsonb
language plpgsql stable set search_path = '' as $$
declare token text; session_row public.prontuario_foto_sessoes%rowtype; u record; clinics jsonb;
begin
  token := coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-photo-session','');
  if token !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into session_row from public.prontuario_foto_sessoes
    where token_hash=encode(sha256(convert_to(token,'UTF8')),'hex') and expires_at>now();
  if not found then return null; end if;
  if session_row.origem='usuarios_clinica' then
    select id,clinica_id,ativo,senha_hash,deve_trocar_senha,permissoes into u
      from public.usuarios_clinica where id=session_row.usuario_id;
    if not found or not u.ativo or coalesce(u.deve_trocar_senha,false)
      or encode(sha256(convert_to(u.senha_hash,'UTF8')),'hex') is distinct from session_row.senha_fingerprint
      or not coalesce(to_jsonb(u.permissoes),'[]'::jsonb) ?| array['pacientes','consultas','agenda','prontuario'] then return null; end if;
    return jsonb_build_object('user_id',u.id,'tipo','clinica','clinicas',jsonb_build_array(u.clinica_id::text));
  elsif session_row.origem='usuarios' then
    select id,tipo,ativo,senha_hash,deve_trocar_senha into u from public.usuarios where id=session_row.usuario_id;
    if not found or not u.ativo or coalesce(u.deve_trocar_senha,false)
      or encode(sha256(convert_to(u.senha_hash,'UTF8')),'hex') is distinct from session_row.senha_fingerprint then return null; end if;
    if u.tipo='clinica' then
      select coalesce(jsonb_agg(id::text),'[]'::jsonb) into clinics from public.clinicas where usuario_id=u.id;
    elsif u.tipo='medico' then
      select coalesce(jsonb_agg(cm.clinica_id::text),'[]'::jsonb) into clinics
        from public.clinicas_medicos cm join public.medicos m on m.id=cm.medico_id where m.usuario_id=u.id and cm.ativo;
    elsif u.tipo='admin' then
      select coalesce(jsonb_agg(id::text),'[]'::jsonb) into clinics from public.clinicas;
    else clinics := '[]'::jsonb; end if;
    return jsonb_build_object('user_id',u.id,'tipo',u.tipo,'clinicas',clinics);
  end if;
  return null;
end $$;
revoke all on function meconsulta_legado.session_context() from public,anon,authenticated;

create function public.legacy_patient_access(p_patient_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare scope jsonb;
begin
  -- Restrict the newly activated cohort without changing legacy permissions
  -- for pre-existing patients while the rest of custom auth is migrated.
  if not exists(select 1 from public.importacao_legado_pacientes where paciente_id=p_patient_id and operacional_criado) then return true; end if;
  scope := meconsulta_legado.session_context();
  if scope is null then return false; end if;
  if scope->>'tipo'='admin' then return true; end if;
  if exists(select 1 from public.pacientes where id=p_patient_id and usuario_id=(scope->>'user_id')::uuid) then return true; end if;
  return exists(select 1 from public.importacao_legado_pacientes p join public.importacao_legado_lotes l on l.id=p.lote_id
    where p.paciente_id=p_patient_id and l.status='publicado' and (scope->'clinicas') ? l.clinica_id::text);
end $$;
revoke all on function public.legacy_patient_access(uuid) from public;
grant execute on function public.legacy_patient_access(uuid) to anon,authenticated;

create policy legacy_operational_select on public.pacientes as restrictive for select to anon,authenticated
  using(public.legacy_patient_access(id));
create policy legacy_operational_update on public.pacientes as restrictive for update to anon,authenticated
  using(public.legacy_patient_access(id)) with check(public.legacy_patient_access(id));

create function public.listar_pacientes_legado_operacionais()
returns table(id uuid,nome text,telefone text,cpf text,cidade text,estado text,bairro text,data_nascimento date,foto_url text,endereco text,usuario_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare scope jsonb;
begin
  scope := meconsulta_legado.session_context();
  if scope is null then raise exception 'Entre novamente para consultar os pacientes importados.' using errcode='28000'; end if;
  return query select p.id,p.nome::text,p.telefone::text,p.cpf::text,p.cidade::text,p.estado::text,p.bairro::text,p.data_nascimento,p.foto_url::text,p.endereco::text,p.usuario_id
    from public.pacientes p where exists (
      select 1 from public.importacao_legado_pacientes lp join public.importacao_legado_lotes l on l.id=lp.lote_id
      where lp.paciente_id=p.id and lp.identidade_status<>'revisar' and l.status='publicado'
        and ((scope->>'tipo'='admin') or (scope->'clinicas') ? l.clinica_id::text)
    ) order by p.id;
end $$;
revoke all on function public.listar_pacientes_legado_operacionais() from public;
grant execute on function public.listar_pacientes_legado_operacionais() to anon,authenticated;
