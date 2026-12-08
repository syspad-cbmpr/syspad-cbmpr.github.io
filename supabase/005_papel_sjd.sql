-- SYSPAD 005: papel "SJD" (Seção de Justiça e Disciplina)
-- Rodar uma vez no SQL Editor do Supabase, depois do 004. Pode rodar de novo sem problema.
-- Regra: a SJD tem o mesmo acesso do comandante na própria unidade (usa a calculadora,
-- salva e vê o histórico da sua unidade). Não administra usuários nem vê outras unidades.

alter table public.perfis drop constraint if exists perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in ('pendente', 'comandante', 'sjd', 'admin', 'bloqueado'));
alter table public.pre_cadastros drop constraint if exists pre_cadastros_papel_check;
alter table public.pre_cadastros add constraint pre_cadastros_papel_check
  check (papel in ('comandante', 'sjd', 'admin'));

create or replace function public.sou_ativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select papel in ('comandante', 'sjd', 'admin') from public.perfis where id = auth.uid()), false) $$;

-- Liberar como SJD também confirma o e-mail (ver 004).
create or replace function public.libera_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.papel in ('comandante', 'sjd', 'admin') and (tg_op = 'INSERT' or old.papel is distinct from new.papel) then
    update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.libera_login() from public, anon, authenticated;
