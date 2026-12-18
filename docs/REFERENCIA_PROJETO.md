# Referência técnica — Finanças em Dia

[Documentação inicial](../README.md) · [Evolução funcional](EVOLUCAO_FUNCIONAL.md) · [Simulador habitacional](SIMULADOR_HABITACIONAL.md) · [Validação](VALIDACAO.md)

## Estado da linha de desenvolvimento UX10M6

- Versão declarada: 1.2.0 (candidata à publicação); Expo SDK 57, React Native 0.86, React 19, TypeScript 6, Redux Toolkit e React Navigation. Conferir versões exatas em `package.json` e `package-lock.json`.
- Aplicativo offline-first, AsyncStorage na Web e SQLite nativo. A arquitetura existente separa domínio, aplicação, infraestrutura, features e apresentação. O código é a fonte de verdade para o comportamento atual.
- Os módulos de manutenção/backup, séries, contas/transferências, cartões/faturas, dívidas, salários/receitas, planejamento, extrato/PDF, dashboard, orçamentos/metas e simulador habitacional já possuem implementação. Os detalhes, limitações e testes por etapa constam nos documentos correspondentes.
- A navegação inferior apresenta Início, Registros, Adicionar, Finanças e Ajustes. Finanças concentra contas, cartões, dívidas e relatórios; Ajustes concentra configuração e segurança. A rota interna Relatorios é mantida. O crédito contratado não integra o saldo bancário.
- Para cada alteração, atualizar o documento consolidado pertinente e regenerar o manifesto com `npm run manifest` após concluir as mudanças. As entregas UX usam patches incrementais, sem sobrescrever modificações locais anteriores. Não executar publicação, reset ou operações destrutivas sem autorização e validação separadas.

- UX10M6: `dailyExperience` concentra a prévia de duplicação independente, identificação de destino por vencimento, comparação de campos, validação de entrada e fallback de rolagem. `requestDiscard` confirma abandono nos formulários comuns e protege gravações em andamento. `FinancialFormSheet`, `AppModal`, `AppDialog`, `AppActionSheet` e campos compartilhados refinam rótulos, rolagem e estados. `WelcomeGuide` usa preferência local `@financas-em-dia/welcome-guide-seen-v1`, fora dos dados financeiros e de seus backups; redefinir dados financeiros não redefine essa preferência. Rotas internas mantidas; parâmetros opcionais identificam lançamento, cartão/fatura ou dívida/parcela. Nenhuma mudança de esquema financeiro.

- UX10M5: `BudgetSection`, `GoalSection` e `FinancialPlanningSection` exibem consultas diretamente; formulários de edição reaproveitam `FinancialFormSheet`. `GoalOperation.save` recebe contribuição inicial opcional apenas em criação, validada pelo domínio e armazenada no array de contribuições existente; `commitGoal` mantém persistência antes do Redux. `reportPresentation` concentra apresentação de limite, comparação de fluxo registrado, visão de saldo parcial/negativo e predefinições explícitas de PDF. `FinancialAnalyticsSection` separa consultas; `FinancialStatementSection` preserva autorização por referência e revisão, selecionando somente resumo ou resumo + movimentos por padrão. `HousingSimulationSection` reorganiza os controles e resultados, sem alterar motor, parâmetros, conciliação ou cronograma. Nenhuma migração de armazenamento.

- UX10M4: `balanceAdjustments.ts` valida eventos e calcula diferença sobre `withCardPaymentTransactions`, `withDebtPaymentTransactions` e `withIncomeTransactions`; `calculateAccountBalances` aplica diferenças pela data sem inserir transações. O planejamento e a posição financeira reutilizam esse cálculo; o extrato detalhado tem tabela específica. `commitBalanceAdjustment` verifica referências dos módulos de caixa e o valor de prévia, grava snapshot e só então confirma Redux. `planAccountSave`/`planAccountDelete` preservam histórico de ajustes; limpeza financeira remove eventos junto com os demais movimentos. `normalizeAppSnapshot` valida o campo opcional de conta, mantendo o snapshot v3. Não instalar versão anterior depois de usar esse recurso. `BalanceAdjustmentForm` confirma a diferença e motivo. `ChoiceField` recebe criação opcional restrita a receita/despesa comum; `suggestHistoricalCategory` sugere sem selecionar automaticamente.

- Cartões UX10M2: `cardControlMode` mantém padrão legado por compra; `invoiceDatesForMonth` calcula competência pelo vencimento. `CreditCardPurchase.consolidatedInvoice` distingue o total manual, fixa fechamento/vencimento e reutiliza `calculateCardInvoices`, `calculateInvoiceBalances` e `commitCardPayment`. A validação impede colisão por cartão/mês com qualquer compra ou parcela original/antecipada; o commit protege faturas pagas. `deleteCreditCard` grava antes do Redux e impede exclusão com histórico. A conversão explícita preserva a identidade e o resultado derivado, inclusive baixas. `CreditCardsSection` atende Finanças; `CardQuickEntry` reutiliza os formulários de compra/fatura e pagamento em Adicionar; `CardInvoiceNavigator` evita botões de largura intrínseca. Relatórios, atalhos de categorias e visualização de backup distinguem total informado e compra individual. Consulta de limite é apenas informativa. Ver roteiro em VALIDACAO.md; não fazer downgrade após gravar os novos campos.

- Dívidas (UX10G): os formulários de cadastro/edição, pagamentos, antecipação, operações contratuais e simulação utilizam `FinancialFormSheet`. Os modelos de apresentação e os serviços de domínio preservam o significado de saldo, redução desde o saldo de referência, cronograma e movimentos de caixa.
- O manifesto não inclui arquivos `.patch` (qualquer nível) nem listas auxiliares na raiz no padrão `UX10<letra>[número]-caminhos-esperados.txt` (independente de caixa). Outros arquivos de texto permanecem incluídos. A exclusão é apenas da listagem; não remove arquivos do disco. O manifesto deve ser regenerado localmente após aplicar o patch, pois contém data de geração e hashes dos arquivos locais.

- Relatórios (UX10H): acessos de navegação antes da visão geral; indicadores, valores monetários e gráficos reutilizam `ReportCharts`. A comparação de saldos base e simulado utiliza dados já calculados pelo domínio e preserva sinais, centavos e datas do ciclo. Orçamentos, metas, planejamento e extrato PDF utilizam `FinancialFormSheet`. Exportação PDF continua exclusiva do Android; na Web e nas demais plataformas há aviso explícito. O retorno nativo durante compartilhamento continua revogando a autorização da prévia. Fechamento via toque no fundo desabilitado nos formulários migrados; ações explícitas de fechar/cancelar permanecem.

- Simulador (UX10I): `HousingSimulationSection` conserva a sessão do assistente entre as etapas, com cabeçalho de progresso e rodapé fixos e rolagem reiniciada por etapa. `HousingCapacitySection` e `HousingPlanningSection` reutilizam `ReportMetric` para apresentar valores existentes, sem alterar a conciliação, as premissas ou a autorização de compartilhamento. `CategoryRing` suaviza a geometria sem nova dependência. Parâmetros MCMV não foram atualizados nesta entrega visual.

- UX10J: textos de capacidade e cotas habitacionais corrigidos na camada de apresentação; cartões monetários habitacionais preservam valores em uma linha, com largura integral para valores longos e rolagem horizontal de contingência. Cronograma SAC/Price com seis parcelas por página, navegação primeira/anterior/próxima/última e linhas compactas. Sem mudança no motor, dados persistidos, dependências, parâmetros públicos ou versão.

- UX10K1: `categoryCatalog.ts` centraliza IDs e definições principais, com `settings.categoryCatalogRevision` opcional para snapshots v3 legados. A expansão ocorre após normalização na inicialização e após validação na restauração, sem transformar o conteúdo bruto de backups antigos durante a validação. O marcador persiste mesmo que categorias novas sejam excluídas. `categoryManagement.ts` verifica vínculos com lançamentos, modelos de recorrência, orçamentos e compras; protege os IDs técnicos. `commitCategory` serializa e persiste a alteração antes de confirmar o estado. `CategorySettingsSection` centraliza a apresentação e `CategoryFormModal` usa `FinancialFormSheet`. Exclusão direta de cadastros vinculados não é permitida; não há realocação automática para Outros. A classificação continua plana nesta entrega. O gerenciamento hierárquico e a consolidação por grupo ainda não foram ativados.

- UX10K3: `categoryPreferences.ts` concentra paleta/ícones permitidos, validação de `color`, `icon`, `favorite`, `sortOrder`, ordenação e atalhos. A normalização valida e preserva campos opcionais, incluindo backups antigos sem preferências. `subcategoryCatalogRevision` passa a aceitar 1 e 2; revisão 2 incremental adiciona três filhos de Renda extra (177 subcategorias padrão). `IncomeReceipt.categoryId` é opcional e validado contra o catálogo; créditos anteriores sem referência mantêm a classificação histórica por grupo. Novos créditos classificados preservam o vínculo, inclusive se inativo; categoria vinculada não pode ser removida/movida sem reclassificação explícita. Reclassificação inclui a renda na transação atômica do snapshot/Redux. Seletores e gráficos usam IDs, não nomes, e o detalhamento financeiro utiliza linhas exatas em centavos. Ver roteiro UX10K3 em Validação.
- UX10K2: `categoryHierarchy.ts` valida relações, tipo, ciclos, duplicidades no mesmo pai e status coerente; fornece caminhos e correspondência de filtros. `subcategoryCatalog.ts` centraliza 174 definições e `settings.subcategoryCatalogRevision` opcional (1), independente da revisão das categorias principais. `Category.parentId` é opcional; `categoryId` continua a única referência dos registros. O seed interno original de 29 grupos é expandido na hidratação, restauração e reset de fábrica; o validador de backup preserva o snapshot legado sem migrá-lo silenciosamente. Não atribuir filhos a registros antigos nem restaurar backups com hierarquia em binários que não a reconhecem.
- `planSubcategoryReclassification` e `commitSubcategoryReclassification`: plano puro e persistência serializada, com verificação das referências esperadas a categorias, lançamentos, orçamentos, compras e cartões; o Redux confirma de uma vez as três coleções alteradas, preservando o ciclo selecionado. Não excluir a origem automaticamente. O agrupamento raiz em `financialAnalytics.ts` e a associação pai/filho em `budgetManagement.ts` não alteram a contabilidade de caixa; `financialStatement.ts` usa caminhos de classificação. `ChoiceField` recebe modo hierárquico somente para seletores de categorias, sem alterar a finalidade dos demais seletores. O módulo de salários/receitas conserva sua classificação automática atual.

## Referência histórica e README anterior

A referência e o README de agosto são preservados integralmente a seguir, como histórico da versão 1.1.6. Em particular, os itens então planejados já têm implementação na linha atual; os textos antigos de saldo, navegação e entrega não devem prevalecer sobre os registros mais recentes e o código. O novo README na raiz contém as instruções de entrada atuais.

---

**Origem histórica:** `Referencia_Projeto_FinancasEmDia.md`

# Referência do Projeto — Finanças em Dia

Última atualização: 14/08/2026  
Versão da referência: 1.1.6

## 1. Identidade

- Nome: Finanças em Dia
- Pasta: `financas-em-dia`
- Slug Expo: `financas-em-dia`
- Android package: `com.andreflores.financasemdia`
- iOS bundle identifier: `com.andreflores.financasemdia`
- Idioma: Português do Brasil
- Moeda: Real brasileiro
- Funcionamento: gratuito, sem anúncios, sem login e offline-first

## 2. Stack

- Expo SDK 57
- React Native 0.86
- React 19.2
- TypeScript 6
- Redux Toolkit
- React Redux
- React Navigation
- AsyncStorage para Web
- SQLite para Android/iOS
- Expo Notifications
- Expo Local Authentication
- Expo Secure Store
- Expo Crypto
- Expo Build Properties

## 3. Arquitetura

Clean Architecture adaptada ao mobile:

- `domain`: entidades e contratos.
- `infrastructure`: persistência, normalização, notificações e segurança.
- `features`: slices Redux e regras de alteração de estado.
- `presentation`: telas, modais, formulários e tema.
- `application`: navegação, composição e store.
- `shared`: utilitários de moeda, datas, períodos, IDs e séries financeiras.

Persistência por plataforma:

- Web: `AsyncStorageAppDataRepository`
- Android/iOS: `SQLiteAppDataRepository`

O snapshot atual possui `version: 3` e contém contas, categorias, lançamentos e ajustes.

## 4. Navegação

Abas inferiores:

1. Início
2. Lançamentos
3. Adicionar
4. Relatórios
5. Ajustes

As telas Início, Lançamentos e Relatórios compartilham o mesmo deslocamento de ciclo pelo slice `financialPeriod`.

## 5. Regras financeiras

- Valores são persistidos em centavos.
- Datas são persistidas em `yyyy-MM-dd` e exibidas/digitadas em `dd/MM/aaaa`.
- Todos os campos de data usam máscara automática e validação de data real.
- Tipos: receita ou despesa.
- Situações: efetivado ou pendente.
- Receitas e despesas do ciclo consideram todos os lançamentos do período, independentemente da situação.
- O resultado do ciclo é projetado pela diferença entre todas as receitas e despesas previstas no período.
- A situação efetivado/pendente indica apenas se o valor já foi recebido ou pago.
- Valores ainda pendentes são apresentados separadamente como **A receber** para receitas e **A pagar** para despesas.
- Não existe mais um total único de pendências, pois somar créditos e débitos causava interpretação ambígua.
- O saldo consolidado considera saldos iniciais válidos e somente lançamentos efetivados até o final do ciclo selecionado.
- O início do ciclo aceita dias de 1 a 28.
- A navegação aceita até 120 ciclos anteriores ou futuros.
- Contas podem ser excluídas fisicamente; a exclusão remove todos os lançamentos vinculados após confirmação.
- Categorias podem ser editadas e excluídas; lançamentos vinculados são realocados para `category-other`.
- `category-other` é a categoria de segurança, permanece ativa, aceita receita e despesa e não pode ser excluída.

## 6. Saldo inicial

Cada conta possui:

- `initialBalanceInCents`
- `initialBalanceDate`
- `updatedAt`

O saldo inicial só participa do consolidado quando sua data é anterior ou igual ao final do ciclo consultado.

Contas padrão e personalizadas podem ter nome, tipo, saldo inicial e data editados.

## 7. Lançamentos únicos, recorrentes e parcelados

### Único

Cria uma movimentação independente.

### Recorrente

Frequências disponíveis:

- semanal;
- quinzenal;
- mensal;
- anual.

O usuário pode selecionar uma quantidade definida, entre 2 e 60, ou uma recorrência sem término. Séries sem término criam 12 ocorrências iniciais e são ampliadas em lotes ao consultar ciclos além do horizonte já gerado.

A primeira ocorrência respeita a situação escolhida; as demais começam pendentes. Cada ocorrência é uma entidade `FinancialTransaction` própria. Portanto, contas variáveis como luz, água ou condomínio podem ter o valor de cada mês editado separadamente sem alterar as outras ocorrências.

Metadados:

- `entryMode: recurring`
- `recurring.groupId`
- `recurring.current`
- `recurring.total` (`null` para série sem término)
- `recurring.frequency`
- `recurring.isOpenEnded`
- `recurring.seriesStartDate`
- `recurring.excludedOccurrences` para impedir que ocorrências excluídas sejam recriadas

### Parcelado

- Total permitido: 2 a 120 parcelas.
- O usuário informa o número da parcela inicial.
- A data informada corresponde à parcela inicial.
- As parcelas seguintes são geradas mensalmente.
- O valor informado é o valor de cada parcela.
- A primeira parcela criada respeita a situação escolhida; as futuras começam pendentes.

Metadados:

- `entryMode: installment`
- `installment.groupId`
- `installment.current`
- `installment.total`

Exemplo: total 10 e início 3 gera 3/10 até 10/10.

## 8. Edição de lançamentos

A tela Lançamentos abre um painel inferior com:

- Editar lançamento;
- Marcar como pendente/efetivado;
- Excluir lançamento.

A edição permite alterar:

- tipo;
- descrição;
- valor;
- data;
- categoria;
- conta;
- situação;
- observação.

Em recorrências e parcelamentos, a edição afeta somente a ocorrência selecionada.

## 9. Filtros avançados

Filtros combináveis:

- ciclo selecionado;
- todos os períodos;
- período personalizado;
- tipo;
- situação;
- categoria;
- conta;
- valor mínimo;
- valor máximo;
- pesquisa textual por descrição, observação, categoria ou conta.

## 10. Notificações

Implementação:

- `notificationService.native.ts`: Expo Notifications no Android/iOS.
- `notificationService.web.ts`: implementação sem efeito para manter compatibilidade Web.

Regras:

- somente despesas pendentes;
- somente datas futuras;
- antecedência de 0 a 7 dias;
- horários pré-definidos na interface;
- máximo de 64 notificações futuras;
- todas as notificações são canceladas e recalculadas após alterações persistidas;
- canal Android: `financial-reminders`.

## 11. Biometria e PIN

Modos:

- `none`
- `biometric`
- `pin`

A biometria exige hardware e credencial cadastrada no aparelho. O PIN aceita de 4 a 6 números e é salvo como hash SHA-256 com salt aleatório.

Armazenamento:

- Android/iOS: Expo Secure Store.
- Web: AsyncStorage, com nível de proteção inferior ao armazenamento nativo.

O aplicativo bloqueia ao iniciar e quando sai do estado ativo. O bloqueio protege a interface, não criptografa integralmente o snapshot financeiro.

## 12. Inicialização e splash

- Splash visual mínima de 3 segundos.
- Hidratação executada em paralelo.
- Três pontos animados abaixo de “Controle financeiro pessoal”.
- Após hidratação, a segurança é validada antes de liberar a navegação.

## 13. Modais

- Não usar `Alert.alert` para fluxos do usuário.
- Ações usam `AppActionSheet`.
- Confirmações destrutivas usam `AppDialog`.
- Formulários extensos usam `AppModal` em painel inferior.
- Ações destrutivas são vermelhas.
- Cancelar é secundário.
- Não usar ícones nos botões dos modais.

## 14. Datas e máscara de entrada

Componente reutilizável:

- `src/presentation/components/DateInput.tsx`

Regras:

- aceita somente os oito dígitos de dia, mês e ano;
- insere `/` automaticamente após dia e mês;
- valida preenchimento completo;
- rejeita datas inexistentes pelo calendário;
- exibe erro inline após perda de foco;
- executa nova validação obrigatória antes de salvar ou aplicar filtros.

Aplicado em:

- novo lançamento;
- edição de lançamento;
- saldo inicial de conta;
- período personalizado dos filtros avançados.

## 15. Aparência

Preferências válidas:

- `light`
- `dark`

O tema claro é o padrão. A escolha do usuário é persistida no snapshot. Valores antigos `system` são convertidos para `light` durante a normalização.


## 16. Exclusão de contas e categorias

### Contas

- Todas as contas ativas podem ser excluídas, inclusive as cadastradas inicialmente.
- A confirmação informa quantos lançamentos estão vinculados.
- A exclusão remove a conta e todos os lançamentos associados, incluindo parcelas e ocorrências recorrentes já geradas.
- A remoção dos lançamentos força a ressincronização das notificações locais.

### Categorias

- Todas as categorias ativas podem ser editadas.
- A categoria `category-other` não pode ser excluída e mantém o tipo `both`.
- Ao excluir outra categoria, todos os lançamentos vinculados são realocados para `category-other` antes da remoção.
- A alteração do tipo é bloqueada quando existem lançamentos vinculados de tipo incompatível.

## 17. Teclado e visibilidade dos campos

- `KeyboardAwareScrollView.tsx` centraliza a rolagem para o campo em foco.
- `FormTextInput` e `MoneyInput` solicitam a exibição do campo acima do teclado.
- `AppScreen` e `AppModal` usam `KeyboardAvoidingView` com comportamento específico por plataforma.
- Formulários de conta, categoria, lançamento, filtros e PIN usam rolagem consciente do teclado.


## 18. Correção de seleção de categoria — versão 1.1.3

- O cadastro de lançamento passa a selecionar automaticamente a primeira categoria compatível quando não houver uma seleção válida.
- A categoria escolhida é preservada após salvar um lançamento, permitindo cadastros consecutivos sem perda de contexto.
- As listas de contas e categorias agora são derivadas de seletores estáveis do Redux, evitando recriações desnecessárias e efeitos que poderiam limpar a seleção.
- Ao trocar entre despesa e receita, a seleção é revalidada e substituída pela primeira categoria compatível.


## 19. Visão financeira do ciclo — versão 1.1.4

Na tela Início:

- **Receitas** soma receitas efetivadas e pendentes do ciclo.
- **Despesas** soma despesas efetivadas e pendentes do ciclo.
- **Resultado do ciclo** calcula receitas menos despesas, usando todos os valores previstos.
- **A receber** soma apenas receitas pendentes.
- **A pagar** soma apenas despesas pendentes.
- O antigo card **Pendências** foi removido.
- **Saldo consolidado** continua usando somente lançamentos efetivados, pois representa o valor realmente disponível.

O card de resultado ocupa a largura total para separar visualmente a projeção principal dos indicadores de valores ainda não concluídos.

## 20. Otimização do build Android — versão 1.1.5

A compilação Android de produção utiliza otimização e ofuscação nativas:

- dependência `expo-build-properties ~57.0.3`;
- `enableMinifyInReleaseBuilds: true`, ativando o R8 nos builds Android de release;
- `enableShrinkResourcesInReleaseBuilds: true`, removendo recursos Android não utilizados;
- geração do arquivo de desofuscação `mapping.txt` no App Bundle de produção;
- configuração aplicada somente quando `ENABLE_ANDROID_RELEASE_OPTIMIZATION=true`.

A seleção por perfil é feita por configuração dinâmica:

- `app.config.js` adiciona o plugin `expo-build-properties` apenas quando o sinalizador de produção está ativo;
- `eas.json` define `ENABLE_ANDROID_RELEASE_OPTIMIZATION=true` somente no perfil `production`;
- os perfis `development` e `preview` permanecem sem R8 e sem redução de recursos;
- `cli.appVersionSource` permanece como `remote`;
- `build.production.autoIncrement` permanece como `true`, incrementando automaticamente o `versionCode` Android no próximo build de produção.

A alteração é nativa e exige um novo App Bundle. Antes de publicar, validar o build otimizado em dispositivo físico, com atenção especial a notificações, SQLite, biometria, PIN e inicialização do aplicativo.

Comando de build de produção:

```bash
eas build -p android --profile production
```

Comando para consultar a versão Android armazenada remotamente no EAS:

```bash
eas build:version:get -p android -e production
```

## 21. Arquivos adicionados na versão 1.1.2

- `src/presentation/components/CategoryFormModal.tsx`
- `src/presentation/components/KeyboardAwareScrollView.tsx`

## 22. Arquivos adicionados na versão 1.1.0

- `src/features/financialPeriod/financialPeriodSlice.ts`
- `src/infrastructure/notifications/notificationService.native.ts`
- `src/infrastructure/notifications/notificationService.web.ts`
- `src/infrastructure/security/securityService.native.ts`
- `src/infrastructure/security/securityService.web.ts`
- `src/presentation/components/AccountFormModal.tsx`
- `src/presentation/components/FinancialPeriodNavigator.tsx`
- `src/presentation/components/PinSetupModal.tsx`
- `src/presentation/components/TransactionFiltersModal.tsx`
- `src/presentation/components/TransactionFormModal.tsx`
- `src/presentation/screens/AppLockScreen.tsx`
- `src/shared/utils/transactionSeries.ts`

## 23. Dependências nativas adicionadas

- `expo-notifications ~57.0.3`
- `expo-local-authentication ~57.0.0`
- `expo-secure-store ~57.0.0`
- `expo-crypto ~57.0.0`
- `expo-build-properties ~57.0.3`

Os plugins estáticos correspondentes estão configurados em `app.json`. O `expo-build-properties` é aplicado dinamicamente por `app.config.js` apenas no perfil de produção. Mudanças nativas exigem novo build EAS.

## 24. Próximos itens planejados

- Cartões de crédito e faturas.
- Transferências entre contas.
- Orçamento por categoria.
- Metas financeiras.
- Exportação, backup e restauração.
- Testes automatizados das regras financeiras.

## 25. Regra permanente de entrega

1. Trabalhar sobre a versão mais recente.
2. Preservar funcionalidades existentes.
3. Atualizar esta referência e o manifesto.
4. Entregar arquivos completos.
5. Gerar um único ZIP contendo somente arquivos modificados, preservando `financas-em-dia/...`.
6. Informar a linha do Expo e a linha do GitHub.
7. Validar TypeScript e bundles antes do pacote.

## 26. Previsão do saldo — versão 1.1.6

Na tela Início, o card **Saldo consolidado ao final do ciclo** passa a apresentar também a **Previsão do saldo** como informação secundária.

Regras:

- O **Saldo consolidado** permanece inalterado: saldos iniciais válidos + receitas efetivadas - despesas efetivadas até o final do ciclo selecionado.
- A **Previsão do saldo** parte do saldo consolidado e adiciona receitas pendentes e subtrai despesas pendentes com data menor ou igual ao final do ciclo selecionado.
- Pendências de ciclos anteriores entram na previsão enquanto permanecerem pendentes e sua data for menor ou igual ao fim do ciclo consultado.
- Lançamentos com data posterior ao fim do ciclo consultado não entram na previsão.
- O cálculo é acumulativo até o fim do ciclo, para manter a mesma referência temporal do saldo consolidado.
- A informação é apresentada com baixo destaque visual.
- Quando a previsão for negativa, somente o valor previsto usa a cor de despesa, em tamanho de legenda, preservando a hierarquia visual do saldo consolidado.
- Nenhuma alteração no snapshot persistido ou migração de banco é necessária.

---

**Origem histórica:** `README.md`

# Finanças em Dia

Versão atual: **1.1.6**

Aplicativo mobile e web, offline-first, para controle financeiro pessoal. Construído com React Native, Expo e TypeScript.

## Tecnologias

- Expo SDK 57
- React Native 0.86
- React 19
- TypeScript 6
- Redux Toolkit e React Redux
- React Navigation
- AsyncStorage na Web
- SQLite no Android e iOS
- Expo Notifications para lembretes locais
- Expo Local Authentication para biometria
- Expo Secure Store e Expo Crypto para proteção do PIN

## Executar o projeto

```bash
npm install
npx expo start -c
```

Atalhos:

```bash
npm run android
npm run ios
npm run web
npm run typecheck
```

## Funcionalidades

- Resumo financeiro por ciclo configurável.
- Receitas, despesas e resultado do ciclo consideram lançamentos efetivados e pendentes, oferecendo uma visão financeira projetada.
- Valores pendentes são separados em **A receber** e **A pagar**, evitando a soma ambígua de créditos e débitos.
- O saldo consolidado continua representando somente saldos iniciais e movimentações efetivadas.
- A **Previsão do saldo** parte do saldo consolidado e acrescenta receitas pendentes e subtrai despesas pendentes com data até o fim do ciclo selecionado, inclusive pendências de ciclos anteriores.
- Navegação compartilhada entre ciclos anteriores e futuros.
- Cadastro de receitas e despesas únicas.
- Lançamentos recorrentes com frequência semanal, quinzenal, mensal ou anual.
- Recorrências com quantidade definida ou sem término, com geração progressiva ao consultar ciclos futuros.
- Cada ocorrência recorrente é independente e pode ter valor, data, situação, categoria, conta e observação editados.
- Compras parceladas com geração automática das parcelas restantes.
- Possibilidade de iniciar um parcelamento em qualquer parcela, por exemplo, da parcela 3/10 até 10/10.
- Edição e exclusão individual de lançamentos.
- Filtros avançados por ciclo, período personalizado, tipo, situação, categoria, conta e faixa de valor.
- Cadastro, edição e exclusão de contas com saldo inicial e data de referência.
- Exclusão em cascata dos lançamentos vinculados à conta, mediante confirmação.
- Cadastro, edição e exclusão de categorias; lançamentos de categorias removidas são realocados para Outros.
- Saldo consolidado calculado até o final do ciclo selecionado.
- Previsão do saldo ao final do ciclo, considerando todas as pendências acumuladas até a data final selecionada.
- Lembretes locais para despesas pendentes.
- Bloqueio por biometria ou PIN.
- Tema claro como padrão e tema escuro persistente até nova alteração do usuário.
- Campos de data com máscara automática `dd/MM/aaaa` e validação de datas reais.
- Tela de splash com duração mínima de 3 segundos e três pontos animados.
- Modais próprios e consistentes com a identidade visual do aplicativo.
- Formulários e modais ajustam a rolagem automaticamente para manter o campo ativo visível acima do teclado.
- Seleção de categoria estabilizada no cadastro de lançamentos, inclusive após salvar uma movimentação.


## Previsão do saldo

Na tela **Início**, o card **Saldo consolidado ao final do ciclo** apresenta também uma previsão discreta do saldo.

A regra é:

```text
Previsão do saldo = Saldo consolidado
                  + Receitas pendentes até o fim do ciclo
                  - Despesas pendentes até o fim do ciclo
```

A previsão considera lançamentos pendentes cuja data seja menor ou igual ao final do ciclo selecionado, inclusive pendências originadas em ciclos anteriores. Lançamentos posteriores ao fim do ciclo ficam de fora. O saldo consolidado permanece inalterado e continua usando somente movimentações efetivadas.

Quando a previsão é negativa, o valor é exibido em vermelho, mantendo tamanho de legenda para sinalizar risco sem competir visualmente com o saldo consolidado.

## Datas

Os campos de data aceitam somente números e inserem as barras automaticamente durante a digitação.

Exemplo:

```text
20072026 → 20/07/2026
```

A validação rejeita datas incompletas ou inexistentes, como `31/02/2026`. Internamente, as datas continuam persistidas no formato ISO `yyyy-MM-dd`.

## Aparência

O aplicativo possui somente as opções **Claro** e **Escuro**:

- Claro é o padrão para instalações novas.
- A escolha é persistida localmente.
- Dados antigos configurados como “Sistema” são migrados automaticamente para Claro.

## Recorrências

Ao criar um lançamento recorrente, o usuário escolhe entre:

- **Quantidade definida:** gera de 2 a 60 ocorrências.
- **Sem limite:** cria inicialmente 12 ocorrências e amplia a série automaticamente quando ciclos futuros são consultados.

A primeira ocorrência usa a situação escolhida; as futuras são criadas como pendentes. Cada cobrança permanece independente e pode ter valor, data, categoria, conta, situação e observação editados separadamente. Isso atende contas contínuas e variáveis, como energia elétrica, aluguel, água e condomínio.

## Parcelamentos

O campo **Valor de cada parcela** representa o valor mensal. O usuário informa o total e a parcela em que deseja começar.

Exemplo:

```text
Total: 10 parcelas
Começar na parcela: 3
```

O aplicativo cria as parcelas 3/10, 4/10, ... até 10/10.

## Navegação entre ciclos

As telas **Início**, **Lançamentos** e **Relatórios** possuem um seletor de ciclo. As setas permitem consultar períodos anteriores ou futuros sem alterar o dia inicial configurado em Ajustes. Tocar no período retorna ao ciclo atual.

## Notificações

- Disponíveis no Android e iOS.
- Usam notificações locais, sem servidor ou conta de usuário.
- São programadas para despesas pendentes futuras.
- O usuário escolhe a antecedência e o horário.
- São mantidos até 64 lembretes futuros.
- Alterações nos lançamentos reprogramam os avisos automaticamente.

Após incluir ou alterar plugins nativos, gere um novo APK/AAB:

```bash
eas build -p android --profile preview
```

## Segurança

- Biometria usa o mecanismo nativo do Android/iOS.
- PIN possui de 4 a 6 números.
- No Android/iOS, o hash do PIN fica no Secure Store do sistema.
- Na Web, o PIN usa o armazenamento local do navegador e não oferece o mesmo nível de proteção nativa.
- O bloqueio protege a interface do aplicativo; o snapshot financeiro não é criptografado integralmente nesta versão.

## Persistência

A aplicação usa uma interface de repositório única:

- Web: `AsyncStorageAppDataRepository`
- Android/iOS: `SQLiteAppDataRepository`

O snapshot persistido usa a versão 3. Dados anteriores são normalizados durante a inicialização.


## Exclusão de contas e categorias

- A exclusão de uma conta exige confirmação e remove todos os lançamentos vinculados, incluindo ocorrências recorrentes e parcelas já geradas.
- Todas as categorias ativas podem ser editadas.
- Desde UX10K1, a exclusão direta de categoria vinculada é bloqueada. Desde UX10K2/3, a reclassificação explícita de filhos trata lançamentos, recorrências, compras, orçamentos e créditos de renda em operação atômica. Nenhuma realocação silenciosa para Outros.
- A categoria **Outros** pode ser renomeada, mas não pode ser excluída nem deixar de aceitar receitas e despesas.

## Teclado e formulários

As telas roláveis e os formulários em modal usam ajuste de teclado e rolagem para o campo focado. O espaço inferior é ampliado enquanto o teclado está aberto para evitar que campos e botões fiquem encobertos no Android e no iOS.

### UX10L1 — Apresentação de categorias

`CategoryMark` compartilha a representação de classificações entre gerenciamento, prévia do formulário e seletores hierárquicos. `categoryPresentation` fornece ícone de referência por ID estável, respeitando preferência explícita e ícone do pai; calcula contraste do glifo sobre cor personalizada. Esses padrões visuais não são persistidos. As ações contextuais continuam usando os comandos de domínio existentes; o formulário reutiliza `FinancialFormSheet`.

### UX10L2 — Componentes compartilhados e apresentação

`FinancialFormSheet` passa a aceitar conteúdo fixo adicional no cabeçalho, rodapé opcional e altura preenchida quando necessária; o conteúdo do formulário continua rolável e os usos anteriores mantêm o comportamento padrão. `ChoiceField` usa esse componente apenas para seleções hierárquicas, com busca fora da rolagem e seleção por ID. A pesquisa reinicia a área de resultados sem reiniciar o campo de texto. `FormTextInput` permite desabilitar o deslocamento automático do campo fixo. `categoryPresentation` centraliza ícones padrão por ID, flexão de contadores e montagem das opções já elegíveis. O mapa de glifos é exclusivamente visual e não altera o domínio, a lista de preferências persistíveis nem o formato de backup. PIN e backup externo reaproveitam a estrutura visual de formulário, sem modificar os serviços de segurança ou criptografia.
