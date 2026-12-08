# SYSPAD 0.2.0-piloto: banco de dados, perfis e regras de acesso (RLS)

Projeto Supabase próprio do SYSPAD (região São Paulo). Script único: `supabase/001_syspad_login.sql`
(pode ser rodado de novo sem estragar nada). Testado em PostgreSQL 16 com o mesmo esquema `auth` simulado.

## Login
- Supabase Auth, e-mail e senha. A senha fica cifrada no Supabase; o SYSPAD nunca a vê nem a guarda.
- Nenhuma senha, CPF ou chave secreta fica no código do site. O `config.js` tem só a URL do projeto e a
  chave pública (anon/publishable), que é feita para ficar no navegador: quem protege os dados é a RLS.
- "Esqueci a senha" manda o link de nova senha pelo Supabase. A tela "Criar nova senha" abre pelo link.

## Perfis (papéis)
| Papel | O que faz |
|---|---|
| pendente | Pediu acesso e aguarda o administrador. Não usa histórico nem salva casos. |
| comandante | Calculadora, salva e vê os casos da própria unidade, vê só o próprio cadastro. Precisa de unidade. |
| admin | Tudo, mais todas as unidades, painel, cadastros com CPF, liberar pessoas, cadastro prévio e unidades. |
| bloqueado | Sem acesso. Os casos que salvou continuam no histórico. |

Entrada: a pessoa clica em "Pedir acesso" e preenche nome, posto, função, unidade, **CPF** e senha.
Se o administrador já fez o **cadastro prévio** do e-mail (e do CPF, se informou), ela entra liberada no
papel previsto; senão fica pendente até o admin liberar. O primeiro admin vem do cadastro prévio no fim do script.

## CPF
- Obrigatório no cadastro, guardado só com os 11 números, **único** (não se cadastra o mesmo CPF duas vezes).
- Dígitos verificadores conferidos na página (`cpfValido` em syspad.js) e de novo no banco
  (`cpf_valido()`, usada no CHECK da coluna e no gatilho de cadastro). Sequências repetidas (111.111.111-11) são recusadas.
- Quem vê: a própria pessoa e o administrador. Comandantes não veem o CPF de ninguém.

## Tabelas
| Tabela | Conteúdo |
|---|---|
| unidades | id, nome (único), ativa |
| perfis | id (= usuário do Auth), email, nome, posto, funcao, cpf, unidade_id, papel, datas |
| pre_cadastros | email, papel (comandante/admin), unidade_id, cpf (opcional), criado_por, usado_em |
| casos | dosimetria salva: unidade, ano, FATD, itens, ligação, agravantes, atenuantes, preponderância, resultado, texto, comportamento, versão |
| avaliacoes | nota de 1 a 5 do usuário sobre o caso salvo, minutos, comentário |

O histórico não guarda nome, RG ou CPF do militar julgado (a página recusa salvar se achar um CPF ou RG nos campos).

## Regras de acesso (RLS ligada em todas as tabelas)
| Tabela | Ler | Criar | Alterar | Apagar |
|---|---|---|---|---|
| unidades | todos, até sem login (lista do cadastro) | admin | admin | ninguém |
| perfis | o próprio; admin vê todos | só o gatilho de cadastro | admin | ninguém (apaga junto com o usuário do Auth) |
| pre_cadastros | admin | admin | admin | admin |
| casos | comandante: da própria unidade; admin: todos | comandante (só na própria unidade) e admin, sempre em nome próprio | ninguém | quem salvou ou admin |
| avaliacoes | as próprias; admin todas | comandante e admin, em nome próprio | ninguém | ninguém |

Travas extras (gatilho `guarda_perfil`): ninguém muda o próprio papel; o último administrador não pode
ser rebaixado; o e-mail do perfil não muda pela tabela. `casos_semelhantes(ids)` devolve só contagens e
resultados agregados, e só para comandante ou admin. Funções auxiliares `sou_admin()`, `sou_ativo()`,
`minha_unidade()` são `security definer` com `search_path` vazio.

## Testes feitos (banco local)
CPF com dígito errado e CPF repetido recusados; sequência repetida recusada; cadastro prévio libera
admin e comandante; cadastro prévio com CPF diferente fica pendente; sem login não se lê perfis;
pendente vê só o próprio perfil, não salva caso e não muda o próprio papel; comandante não salva caso
de outra unidade, não vê cadastros prévios e não muda a própria unidade; admin vê todos os perfis,
libera pessoas e não muda o próprio papel; comandante de uma unidade não vê nem apaga caso de outra.

## Configurar o Supabase (uma vez)
1. Criar o projeto `syspad-cbmpr`, região South America (São Paulo).
2. SQL Editor: colar e rodar `001_syspad_login.sql`.
3. Authentication > URL Configuration: Site URL `https://syspad-cbmpr.github.io/` e a mesma em Redirect URLs.
4. Authentication > Sign In / Providers > Email: deixar "Confirm email" ligado.
5. Project Settings > API: copiar a Project URL e a chave anon/publishable para o `config.js`. Nunca usar a service_role no site.

## Liberação com um clique e unidade Testador (004, dez. 2026)

- O Supabase só deixa entrar quem tem o e-mail confirmado, e o e-mail de confirmação nem sempre chega. Por isso, a liberação pelo administrador passou a valer como confirmação.
- Gatilho `syspad_libera_login` em `perfis`: quando o papel passa a ser `comandante` ou `admin`, preenche `auth.users.email_confirmed_at`. Só um administrador muda papel (RLS `perfis_alterar` + `guarda_perfil`), então ninguém se libera sozinho.
- Gatilho `syspad_aplica_pre_cadastro` em `pre_cadastros`: um cadastro prévio feito depois do pedido aplica o papel e a unidade na hora, se o CPF bater (ou se não foi informado).
- Unidade "Testador · fora do CBMPR (teste da ferramenta)" para quem é de outras corporações. Como comandante, o testador só vê os casos dessa unidade.
- Cuidado: o administrador libera um e-mail que a pessoa não provou ser dela. Confira o nome, o posto e o CPF antes de clicar em "Autorizar e liberar acesso".

## Papel SJD (005, dez. 2026)

- `sjd` = oficial da Seção de Justiça e Disciplina. Mesmo acesso do comandante: calculadora, salvar e ver o histórico da própria unidade. Não vê outras unidades nem administra.
- `sou_ativo()` passou a incluir `sjd`; liberar como SJD também confirma o e-mail (gatilho do 004).
