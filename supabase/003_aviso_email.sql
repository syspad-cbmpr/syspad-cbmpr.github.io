-- Aviso por e-mail ao administrador quando alguém pede acesso (papel 'pendente').
-- Envio pela API do Resend (plano grátis), chamada pelo próprio banco com pg_net.
-- A chave e o e-mail de destino ficam no Vault do Supabase (nunca no código):
--   resend_api_key      = chave da API do Resend
--   syspad_email_aviso  = e-mail que recebe o aviso (no plano grátis, o mesmo e-mail da conta Resend)
-- Sem os dois segredos, nada é enviado. Uma falha no envio nunca impede o cadastro.
create extension if not exists pg_net;

create or replace function public.avisa_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; para text; un text;
begin
  if new.papel <> 'pendente' then return new; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into para from vault.decrypted_secrets where name = 'syspad_email_aviso';
  if k is null or para is null then return new; end if;
  select nome into un from public.unidades where id = new.unidade_id;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'SYSPAD <onboarding@resend.dev>',
      'to', jsonb_build_array(para),
      'subject', 'SYSPAD: novo pedido de acesso - ' || trim(coalesce(new.posto, '') || ' ' || new.nome),
      'text', format(E'Novo pedido de acesso ao SYSPAD.\n\nNome: %s\nPosto ou graduação: %s\nFunção: %s\nUnidade: %s\nE-mail: %s\n\nPara liberar, entre no SYSPAD como administrador e abra Administração > Usuários.',
        new.nome, coalesce(new.posto, ''), coalesce(new.funcao, ''), coalesce(un, '(não informada)'), new.email)));
  return new;
exception when others then
  return new;
end $$;
revoke execute on function public.avisa_pedido() from anon, authenticated, public;
drop trigger if exists syspad_avisa_pedido on public.perfis;
create trigger syspad_avisa_pedido after insert on public.perfis for each row execute function public.avisa_pedido();
