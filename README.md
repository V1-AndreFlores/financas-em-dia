# Finanças em Dia

Versão declarada: **1.1.6**. Linha de desenvolvimento: UX10M29 (arcos envolventes no cartão de saldo, candidato à validação no APK Preview). Os patches UX10M20–UX10M29 devem ser aplicados em sequência. Não publicar sem validar a preservação de dados, a recuperação por backup externo e a atualização via Google Play com dados fictícios. Não houve alteração de versionName/versionCode nesta etapa.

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

Dashboard por ciclo, previsão diária e alertas de insuficiência financeira; registros únicos, recorrentes e parcelados; contas, transferências, categorias e subcategorias; cartões por fatura ou compra; dívidas e propostas de quitação; acompanhamento financeiro em PDF no Android; Minha casa própria; backup e restauração; temas claro/escuro e bloqueio por PIN/biometria conforme plataforma. Módulos antigos ocultados permanecem preservados para compatibilidade, sem novas entradas na navegação.

## Documentação

| Documento | Finalidade |
| --- | --- |
| [Referência técnica](docs/REFERENCIA_PROJETO.md) | Arquitetura, regras, stack e diretrizes de manutenção. |
| [Evolução funcional](docs/EVOLUCAO_FUNCIONAL.md) | Histórico de etapas 01–09B e UX10; decisões e limitações. |
| [Simulador habitacional](docs/SIMULADOR_HABITACIONAL.md) | Etapas 09C, premissas, fontes e validações do simulador. |
| [Validação](docs/VALIDACAO.md) | Resultados, roteiro e pendências de release. |

Manter esses documentos por assunto, sem criar um novo Markdown por entrega. Atualizar o manifesto com `npm run manifest` depois de finalizar cada etapa. O manifesto exclui dependências, artefatos de build, arquivos `.patch` e listas auxiliares na raiz no padrão `UX10<letra>[número]-caminhos-esperados.txt`, sem excluir outros arquivos `.txt`. Registra os hashes do projeto.
