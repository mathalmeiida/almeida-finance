# Capturas da apresentação comercial

Telas reais do aplicativo usadas em `src/components/Apresentacao.jsx`.
Todas em 780x1688 (390x844 a 2x), tema escuro, WebP.

| Arquivo | Origem |
|---|---|
| `individual.webp` | `/` com a conta demonstrativa `diego.demo` no staging `wpmpfecbwygcieesydjx`. |
| `familia.webp` | `/familia/inicio` com `ana.demo` (grupo "Família Demo"), layout final integrado (sem as grades inferiores). |
| `consultoria.webp` | `/consultoria/agendar` com `ana.demo` (Central do Cliente). |
| `empresas.webp` | `/empresas` real, com as respostas do Supabase interceptadas no navegador. Nenhuma conta demonstrativa tem empresa no staging, então a tela usa a "Empresa Demo" simulada (mesma técnica de `tests/e2e/empresa-financeiro-simulado.spec.js`). Nada foi gravado no banco. |

Em todas as capturas, o card de primeiro uso "Configure seu Almeida Finance" foi
escondido só na foto. Nenhum outro elemento foi alterado. Nenhuma conta real foi usada.

O script de captura fica fora do repositório (`backups/homologacao/apresentacao/capturar.mjs`),
porque lê a senha das contas demonstrativas.
