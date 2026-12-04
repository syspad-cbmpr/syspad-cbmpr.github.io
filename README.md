# SYSPAD – Sistema de Processos Administrativos Disciplinares (CBMPR)

Calculadora de dosimetria disciplinar (RDE) com login de comandante e administrador. Piloto, não é sistema oficial do CBMPR.
Desenvolvido por: Major QOBM CBMPR Murilo Sinque de Paula.

- Site: https://syspad-cbmpr.github.io/  (demonstração sem login: acrescente `#demo` ao endereço)
- Banco e login: Supabase. Esquema, perfis e regras de acesso: [supabase/ESQUEMA-E-RLS.md](supabase/ESQUEMA-E-RLS.md)
- `config.js` tem só a URL e a chave pública do Supabase. Sem `config.js`, a página abre só a calculadora.
- Bibliotecas guardadas junto do site: pdf.js 4.10.38 (Apache-2.0) e supabase-js 2.119.2 (MIT), em `vendor/`.
