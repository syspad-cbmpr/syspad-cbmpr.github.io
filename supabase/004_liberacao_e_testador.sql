-- SYSPAD 004: liberação com um clique e unidade "Testador"
-- Rodar uma vez no SQL Editor do Supabase, depois do 001, 002 e 003. Pode rodar de novo sem problema.
--
-- Por quê: o Supabase só deixa entrar quem confirmou o e-mail, e o e-mail de confirmação
-- nem sempre chega. Agora a liberação pelo administrador é a confirmação:
--   1) a pessoa pede acesso no site (fica "Aguardando liberação");
--   2) o administrador escolhe a unidade e clica em "Autorizar e liberar acesso";
--   3) o banco confirma o e-mail dela, e ela já entra com o e-mail e a senha que criou.
-- O cadastro prévio (pre_cadastros) também libera: se a pessoa já pediu acesso antes,
-- o cadastro prévio vale na hora; se pedir depois, entra liberada.

-- Unidade para quem é de fora do CBMPR e vai testar a ferramenta.
insert into public.unidades (nome)
select 'Testador · fora do CBMPR (teste da ferramenta)'
where not exists (select 1 from public.unidades where nome like 'Testador%');

-- Confirma o e-mail no Auth quando o perfil passa a ter papel ativo.
create or replace function public.libera_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.papel in ('comandante', 'admin') and (tg_op = 'INSERT' or old.papel is distinct from new.papel) then
    update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.libera_login() from public, anon, authenticated;
drop trigger if exists syspad_libera_login on public.perfis;
create trigger syspad_libera_login after insert or update of papel on public.perfis
  for each row execute function public.libera_login();

-- Cadastro prévio feito depois do pedido de acesso: aplica na hora a quem ainda está pendente.
create or replace function public.aplica_pre_cadastro() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.perfis;
begin
  select * into p from public.perfis where email = lower(new.email) and papel = 'pendente';
  if found and (new.cpf is null or new.cpf = p.cpf) then
    update public.perfis set papel = new.papel, unidade_id = coalesce(new.unidade_id, p.unidade_id)
    where id = p.id;
    new.usado_em := now();
  end if;
  return new;
end $$;
revoke all on function public.aplica_pre_cadastro() from public, anon, authenticated;
drop trigger if exists syspad_aplica_pre_cadastro on public.pre_cadastros;
create trigger syspad_aplica_pre_cadastro before insert or update of email, cpf, papel, unidade_id on public.pre_cadastros
  for each row when (new.usado_em is null) execute function public.aplica_pre_cadastro();

-- Quem já tem papel ativo e ainda não confirmou o e-mail (como os casos de dez. 2026) passa a entrar.
update auth.users u set email_confirmed_at = now()
from public.perfis p
where p.id = u.id and p.papel in ('comandante', 'admin') and u.email_confirmed_at is null;
