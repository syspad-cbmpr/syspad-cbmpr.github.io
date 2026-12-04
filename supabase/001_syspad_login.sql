-- SYSPAD 0.2.0-piloto: login com perfis comandante e administrador, CPF validado, RLS.
-- Rodar uma vez no projeto Supabase do SYSPAD (SQL editor ou apply_migration).

-- ===================== funções auxiliares =====================
create or replace function public.cpf_valido(c text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(c, ''), '\D', '', 'g'); s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  s := 0; for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0; for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end $$;

-- ===================== tabelas =====================
create table if not exists public.unidades (
  id bigint generated always as identity primary key,
  nome text not null unique check (length(trim(nome)) between 2 and 120),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nome text not null default '' check (length(nome) <= 120),
  posto text check (length(posto) <= 60),
  funcao text check (length(funcao) <= 120),
  cpf char(11) not null unique check (public.cpf_valido(cpf)),
  unidade_id bigint references public.unidades(id),
  papel text not null default 'pendente' check (papel in ('pendente', 'comandante', 'admin', 'bloqueado')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Cadastro prévio feito pelo administrador: quem se cadastrar com este e-mail
-- (e com o mesmo CPF, se informado) já entra liberado, sem esperar aprovação.
create table if not exists public.pre_cadastros (
  email text primary key check (email = lower(email)),
  papel text not null default 'comandante' check (papel in ('comandante', 'admin')),
  unidade_id bigint references public.unidades(id),
  cpf char(11) check (cpf is null or public.cpf_valido(cpf)),
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);

create table if not exists public.casos (
  id uuid primary key default gen_random_uuid(),
  unidade_id bigint not null references public.unidades(id),
  criado_por uuid not null default auth.uid() references auth.users(id) on delete restrict,
  ano int, fatd text check (length(fatd) <= 40),
  itens jsonb not null default '[]', itens_ids text[] not null default '{}',
  ligacao text check (ligacao in ('unica', 'conexao', 'independentes')),
  principal text, agravantes text[] not null default '{}', atenuantes text[] not null default '{}',
  preponderancia text, motivo_preponderancia text,
  resultado jsonb, resultado_texto text, texto_decisao text,
  observacao text check (length(observacao) <= 2000),
  versao text, comportamento jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists casos_itens_idx on public.casos using gin (itens_ids);
create index if not exists casos_unidade_idx on public.casos (unidade_id, criado_em desc);

create table if not exists public.avaliacoes (
  id bigint generated always as identity primary key,
  caso_id uuid references public.casos(id) on delete cascade,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  unidade_id bigint references public.unidades(id),
  ajudou int not null check (ajudou between 1 and 5),
  minutos int check (minutos between 0 and 600),
  comentario text check (length(comentario) <= 2000),
  criado_em timestamptz not null default now()
);

-- ===================== quem é quem (usadas nas regras) =====================
create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = '' as $$
  select papel from public.perfis where id = auth.uid() $$;
create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select papel = 'admin' from public.perfis where id = auth.uid()), false) $$;
create or replace function public.sou_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select papel in ('comandante', 'admin') from public.perfis where id = auth.uid()), false) $$;
create or replace function public.minha_unidade() returns bigint
language sql stable security definer set search_path = '' as $$
  select unidade_id from public.perfis where id = auth.uid() $$;

-- ===================== cadastro: cria o perfil a partir do Auth =====================
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); c text; pc public.pre_cadastros; un bigint; pap text := 'pendente';
begin
  c := regexp_replace(coalesce(m->>'cpf', ''), '\D', '', 'g');
  if not public.cpf_valido(c) then raise exception 'CPF_INVALIDO' using errcode = '22023'; end if;
  if exists (select 1 from public.perfis where cpf = c) then raise exception 'CPF_JA_CADASTRADO' using errcode = '23505'; end if;
  un := nullif(m->>'unidade_id', '')::bigint;
  select * into pc from public.pre_cadastros where email = lower(new.email) and usado_em is null;
  if found and (pc.cpf is null or pc.cpf = c) then
    pap := pc.papel; un := coalesce(pc.unidade_id, un);
    update public.pre_cadastros set usado_em = now() where email = pc.email;
  end if;
  insert into public.perfis (id, email, nome, posto, funcao, cpf, unidade_id, papel)
  values (new.id, lower(new.email), left(coalesce(m->>'nome', ''), 120), left(m->>'posto', 60), left(m->>'funcao', 120), c, un, pap);
  return new;
end $$;
drop trigger if exists syspad_novo_usuario on auth.users;
create trigger syspad_novo_usuario after insert on auth.users for each row execute function public.novo_usuario();

-- Ninguém muda o próprio papel; e não fica sem nenhum administrador.
create or replace function public.guarda_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id = auth.uid() and new.papel is distinct from old.papel then
    raise exception 'Você não pode mudar o seu próprio papel.' using errcode = '42501'; end if;
  if old.papel = 'admin' and new.papel <> 'admin'
     and not exists (select 1 from public.perfis where papel = 'admin' and id <> old.id) then
    raise exception 'O SYSPAD precisa de pelo menos um administrador.' using errcode = '42501'; end if;
  if new.cpf is distinct from old.cpf and not public.cpf_valido(new.cpf) then
    raise exception 'CPF_INVALIDO' using errcode = '22023'; end if;
  new.email := old.email; new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists syspad_guarda_perfil on public.perfis;
create trigger syspad_guarda_perfil before update on public.perfis for each row execute function public.guarda_perfil();

-- ===================== casos semelhantes (só números, sem os casos) =====================
create or replace function public.casos_semelhantes(ids text[]) returns table (
  item text, total int, na_unidade int, sozinho int, resultados jsonb)
language sql stable security definer set search_path = '' as $$
  select i,
    (select count(*)::int from public.casos c where i = any(c.itens_ids)),
    (select count(*)::int from public.casos c where i = any(c.itens_ids) and c.unidade_id = public.minha_unidade()),
    (select count(*)::int from public.casos c where c.itens_ids = array[i]),
    coalesce((select jsonb_agg(jsonb_build_object('texto', t, 'vezes', n) order by n desc)
      from (select c.resultado_texto t, count(*)::int n from public.casos c
            where c.itens_ids = array[i] and c.resultado_texto is not null group by 1 order by 2 desc limit 5) r), '[]')
  from unnest(ids[1:20]) as i
  where public.sou_ativo() $$;

-- ===================== RLS =====================
alter table public.unidades enable row level security;
alter table public.perfis enable row level security;
alter table public.pre_cadastros enable row level security;
alter table public.casos enable row level security;
alter table public.avaliacoes enable row level security;

-- unidades: todos leem (a tela de cadastro lista as unidades); só o admin cria ou altera.
drop policy if exists unidades_ler on public.unidades;
create policy unidades_ler on public.unidades for select to anon, authenticated using (true);
drop policy if exists unidades_criar on public.unidades;
create policy unidades_criar on public.unidades for insert to authenticated with check (public.sou_admin());
drop policy if exists unidades_alterar on public.unidades;
create policy unidades_alterar on public.unidades for update to authenticated using (public.sou_admin()) with check (public.sou_admin());

-- perfis: cada um vê só o próprio (com o CPF); o admin vê e altera todos. Ninguém cria nem apaga pela página.
drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (id = auth.uid() or public.sou_admin());
drop policy if exists perfis_alterar on public.perfis;
create policy perfis_alterar on public.perfis for update to authenticated using (public.sou_admin()) with check (public.sou_admin());

-- pré-cadastros: só o admin.
drop policy if exists pre_admin on public.pre_cadastros;
create policy pre_admin on public.pre_cadastros for all to authenticated using (public.sou_admin()) with check (public.sou_admin());

-- casos: comandante vê e salva os da própria unidade; admin vê e salva todos.
drop policy if exists casos_ler on public.casos;
create policy casos_ler on public.casos for select to authenticated
  using (public.sou_admin() or (public.sou_ativo() and unidade_id = public.minha_unidade()));
drop policy if exists casos_criar on public.casos;
create policy casos_criar on public.casos for insert to authenticated
  with check (public.sou_ativo() and criado_por = auth.uid() and (public.sou_admin() or unidade_id = public.minha_unidade()));
drop policy if exists casos_apagar on public.casos;
create policy casos_apagar on public.casos for delete to authenticated
  using (public.sou_admin() or (public.sou_ativo() and criado_por = auth.uid()));

-- avaliações: cada um grava e vê as suas; o admin vê todas.
drop policy if exists aval_criar on public.avaliacoes;
create policy aval_criar on public.avaliacoes for insert to authenticated
  with check (public.sou_ativo() and usuario_id = auth.uid());
drop policy if exists aval_ler on public.avaliacoes;
create policy aval_ler on public.avaliacoes for select to authenticated
  using (usuario_id = auth.uid() or public.sou_admin());

-- Permissões de tabela (a RLS filtra as linhas por cima disso).
revoke all on public.perfis, public.pre_cadastros, public.casos, public.avaliacoes from anon;
grant select on public.unidades to anon;
grant select, insert, update on public.unidades to authenticated;
grant select, update on public.perfis to authenticated;
grant select, insert, update, delete on public.pre_cadastros to authenticated;
grant select, insert, delete on public.casos to authenticated;
grant select, insert on public.avaliacoes to authenticated;
revoke execute on function public.casos_semelhantes(text[]) from anon, public;
grant execute on function public.casos_semelhantes(text[]) to authenticated;
revoke execute on function public.novo_usuario(), public.guarda_perfil() from anon, authenticated, public;
grant usage on schema public to anon, authenticated;
grant execute on function public.cpf_valido(text), public.meu_papel(), public.sou_admin(), public.sou_ativo(), public.minha_unidade() to anon, authenticated;

-- ===================== primeiro administrador =====================
-- Quem pedir acesso com este e-mail entra direto como administrador.
-- O CPF e a senha são digitados pela própria pessoa na tela "Pedir acesso".
-- Troque pelo e-mail do primeiro administrador antes de rodar.
insert into public.pre_cadastros (email, papel) values
  ('admin@exemplo.gov.br', 'admin')
  on conflict (email) do nothing;
