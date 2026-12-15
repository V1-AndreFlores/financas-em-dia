# Finanças em Dia

Versão declarada: **1.1.6**. Linha de desenvolvimento: UX10M4 (simplificação de dívidas, contas e categorias; candidata à validação técnica local). UX10M3 tecnicamente aprovada no ambiente do desenvolvedor (344/344 testes e 258 arquivos). A validação manual integrada restante será priorizada no Android, conforme alinhamento de 14/12/2026. Não publicar antes de concluir a validação Android, os ajustes decorrentes e a verificação de atualização e recuperação dos dados.

Aplicativo mobile e Web, offline-first, para controle financeiro pessoal, em português do Brasil. React Native, Expo SDK 57 e TypeScript, Redux Toolkit, React Navigation, AsyncStorage na Web e SQLite no ambiente nativo.

## Desenvolvimento

Na raiz do projeto, com Node.js compatível com o Expo e as dependências do `package-lock.json` instaladas:

```powershell
npm ci
npm run typecheck
node --test tests/*.test.cjs
npm run web
```

Atalhos: `npm run android`, `npm run ios`, `npm run start:clear`. Validar em base de dados fictícia; não executar operações destrutivas ou publicar sem autorização.

## Funcionalidades

Visão financeira por ciclo, lançamentos únicos/recorrentes/parcelados, contas e transferências, categorias e subcategorias opcionais, cartões por fatura ou por compra, dívidas, receitas líquidas únicas ou recorrentes, histórico de receitas detalhadas anteriores, planejamento, relatórios e PDF, orçamentos e metas, simulador habitacional, backup e restauração, temas claro/escuro e bloqueio por PIN/biometria conforme plataforma. Consultar os documentos abaixo para regras, restrições e estado de validação.

## Documentação

| Documento | Finalidade |
| --- | --- |
| [Referência técnica](docs/REFERENCIA_PROJETO.md) | Arquitetura, regras, stack e diretrizes de manutenção. |
| [Evolução funcional](docs/EVOLUCAO_FUNCIONAL.md) | Histórico de etapas 01–09B e UX10; decisões e limitações. |
| [Simulador habitacional](docs/SIMULADOR_HABITACIONAL.md) | Etapas 09C, premissas, fontes e validações do simulador. |
| [Validação](docs/VALIDACAO.md) | Resultados, roteiro e pendências de release. |

Manter esses documentos por assunto, sem criar um novo Markdown por entrega. Atualizar o manifesto com `npm run manifest` depois de finalizar cada etapa. O manifesto exclui dependências, artefatos de build, arquivos `.patch` e listas auxiliares na raiz no padrão `UX10<letra>[número]-caminhos-esperados.txt`, sem excluir outros arquivos `.txt`. Registra os hashes do projeto.
