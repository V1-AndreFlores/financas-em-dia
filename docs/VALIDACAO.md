# Validação e publicação — Finanças em Dia

[Documentação inicial](../README.md) · [Evolução funcional](EVOLUCAO_FUNCIONAL.md) · [Simulador habitacional](SIMULADOR_HABITACIONAL.md)

## Linha de desenvolvimento UX10

| Etapa | Situação registrada em conversa |
| --- | --- |
| UX10A — Design System | Aprovada |
| UX10B — Dashboard | Aprovada |
| UX10C — Lançamentos | Aprovada |
| UX10D — Adicionar e formulários | Aprovada |
| UX10E/E2 — Salários e receitas | Aprovada no escopo visual e técnico (295 testes reportados, 8/8 evidências) |
| UX10F — Contas, cartões e faturas | Aprovada no escopo técnico e visual; pagamentos/antecipações em validação integrada |
| UX10G — Dívidas | Aprovada no escopo técnico e visual disponível; contratos existentes pendentes de integração |
| UX10H — Relatórios, gráficos e metas | Aprovada no escopo técnico e visual disponível (298/298 testes, checklist 18/18 com ressalva de renderização circular) |
| UX10I — Simulador habitacional | Aprovada com ressalvas no escopo visual disponível |
| UX10J — Ajustes e correções complementares | Técnica aprovada pelo desenvolvedor (302/302, 242 arquivos); visual/funcional pendente |
| UX10K1 — Catálogo e gerenciamento das categorias principais | Técnica aprovada (309/309, 246 arquivos); interface pendente |
| UX10K2 — Hierarquia de categorias e subcategorias | Técnica aprovada (317/317, 249 arquivos); interface pendente |
| UX10K3 — Personalização e integração complementar | Candidata a validação técnica local; interface pendente |
| UX10L — Revisão visual e funcional integrada | Pendente |
| UX10M — Validação Android e APK | UX10M6 técnica aprovada (363/363, 265 arquivos); UX10M7 visual parcial em Web; UX10M8 técnica aprovada (367/367, 266 arquivos); UX10M9 técnica aprovada (370/370, 266 arquivos); UX10M10 técnica aprovada (373/373, 266 arquivos); UX10M11 candidata a validação local |
| UX10N — AAB e publicação | Pendente |

A aprovação visual não substitui validação de gravação, atualização, restauração e testes nativos. As etapas históricas conservam seus próprios resultados e pendências em [Evolução funcional](EVOLUCAO_FUNCIONAL.md) e [Simulador habitacional](SIMULADOR_HABITACIONAL.md).

## UX10M13 — dívidas e propostas de quitação

- Base reconstruída até UX10M12 (270 arquivos; SHA-256 do patch UX10M12 conferido). Novos testes em `ux-debt-payoff.test.cjs` cobrem total/estimativa/economia, proposta vencida ou desatualizada, arquivamento sem retirar compromissos, consignado sem parcelas, backup e quitação confirmada sem duplicidade de caixa. Candidata à validação local e visual.
- Web fictícia: Finanças > Dívidas e empréstimos > Adicionar dívida. Cadastrar consignado de R$ 30.000 com proposta de R$ 25.000, empréstimo de R$ 10.000 sem proposta e dívida em aberto de R$ 10.000 com proposta de R$ 2.000. Conferir total R$ 50.000, estimativa R$ 37.000 e economia R$ 13.000; proposta vencida deixa de reduzir estimativa. Ver detalhes > Arquivar dívida, reexibir e conferir que total não mudou. Testar quitação fictícia com forma explícita e correção. Conferir layout no Android e não gerar AAB antes da aprovação integrada.

## UX10M12 — contas e cartões padronizados

- Base reconstruída até UX10M11 (269 arquivos), hash do último patch confirmado. Três novos testes: separação de benefícios legados, soma de disponibilidades individuais, preservação dos vencimentos e pagamento após desativação. Manifesto esperado: 270 arquivos.
- Web fictícia: Finanças > Contas e Finanças > Cartões de crédito; conferir status, resumo, lista sem seletor, Ver detalhes, proteção de exclusão, exibição de inativos e reativação; carteira de benefícios anterior apenas quando existente. Desativar cartão fictício com fatura em aberto, conferir vencimento no Início, registrar pagamento via Adicionar e reativar. Validar temas, fontes ampliadas e números completos no Android após backup externo criptografado.

## UX10M11 — novo Dashboard

- Base UX10M10: 266 caminhos, tamanhos e hashes conferidos; log local com 373 testes aprovados. TypeScript e 378 testes aprovados (cinco novos em `ux-dashboard-expenses.test.cjs`): soma de categorias/subcategorias por ID, valores e proporções, agrupamento de fatias menores, seleção angular e responsividade, conciliação com fluxo bancário e ciclos personalizados, expansão de vencimentos sem alteração de totais/chaves. Manifesto esperado: 269 arquivos.
- Web fictícia: Início, viewport 393 × 873, conferir cartão com efeito de ondas e saldos atual/previsto, Fluxo do ciclo e ausência de blocos redundantes. Despesas por categoria: Pagas e previstas e Pagas; tocar categoria na fatia/legenda, selecionar grupo, subcategoria e voltar; conferir centavos e percentual relativos ao grupo; verificar Sem subcategoria, grupos agregados, ciclo sem despesas, troca de ciclo, ocultação pelo olho, fontes ampliadas e temas. Explorar abre Indicadores e gráficos. Próximos vencimentos: Ver todos/Ver mais e atalhos existentes, sem efetivar pagamentos.
- No Android, testar o mesmo fluxo após a validação local e backup externo criptografado; não desinstalar, não apagar dados, não fazer downgrade nem gerar AAB nesta etapa. A geometria e os eventos de toque precisam de validação visual e funcional em dispositivo; testes dos modelos não comprovam renderização nativa.

## UX10M10 — apresentação dos limites

- Base UX10M9: 266 hashes conferidos; log local com 370 testes aprovados. Esperado: TypeScript, 373 testes (três novos em `ux-account-card.test.cjs`) e 266 arquivos. Testes cobrem ajuste uniforme da fonte pela largura medida, fallback empilhado, valores extensos, fonte ampliada e medições iniciais ou inválidas.
- Web fictícia, viewport 393 × 873: Finanças > Contas e carteiras > Ver detalhes, conferir R$ 15.000,00 / R$ 2.750,00 / R$ 12.250,00 e 18,33%; Finanças > Cartões de crédito, conferir R$ 11.000,00 / R$ 0,00 / R$ 11.000,00 e 0%. Valores completos, sem barras de rolagem nas colunas; verificar estreitamento, fontes ampliadas e ambos os temas. Teste de renderização visual Web/Android permanece necessário. Não gerar APK/AAB.

## UX10M9 — contas e cartões

- Base UX10M8: 266 hashes e conteúdo do patch conferidos; log local anterior com 367 testes aprovados. Esperado: TypeScript, 370 testes (3 novos) e 266 arquivos. Testes em `ux-account-card.test.cjs` e `ux-card-invoice-mode.test.cjs` cobrem edição sem alterar abertura, limite com fatura consolidada, pagamento/correção, compras parceladas, outro cartão, excesso, zero e cartão inativo.
- Web fictícia: Finanças > Contas e carteiras > Editar: somente nome e limite quando aplicável, com orientação de Ajustar saldo. Finanças > Cartões de crédito > Adicionar cartão/Editar cartão: ausência da consulta manual; resumo com limite total, utilizado, disponível e barra; sem botões de registro ou abas de compras/faturas. Adicionar > Cartão de crédito: conferir modalidades, cadastrar fatura ou compra, registrar pagamento de fatura fechada, verificar limite na listagem; em Corrigir registros do cartão, consultar, editar ou corrigir pagamento quando elegível. Conferir aviso de fatura existente e atalho específico de Início > Próximos vencimentos. Testar temas e fonte ampliada. Não usar dados reais nem gerar APK/AAB. Validação visual e de navegação ainda pendente.

## UX10M8 — limite da conta

- Base UX10M7: 265 caminhos e hashes conferidos. Esperado: TypeScript, 367 testes (364 anteriores + 3 em `ux-account-card.test.cjs`) e 266 arquivos. Cobertura: saldo atual versus previsto, utilização parcial, total e excesso, limite zero, conta desativada e abertura futura.
- Web em base fictícia: Finanças > Contas e carteiras > Adicionar conta, nome Teste limite, saldo negativo R$ 120,00, data de hoje, limite R$ 500,00. Salvar, abrir Ver detalhes e conferir total R$ 500,00, utilizado R$ 120,00, disponível R$ 380,00 e 24%; não exibir abertura. Conferir conta sem limite, fonte ampliada e temas. Não modificar dados reais, não gerar APK/AAB. Validação visual ainda pendente.

## UX10M7 — contas e carteiras

- Base UX10M6 reconstruída pelo ZIP e patches anteriores; 265 arquivos e hash do último patch conferidos. Esperado: TypeScript, 364 testes e 265 arquivos. Novo teste em `ux-account-card.test.cjs` cobre escolha interna de tipo, edição sem conversão, limite de conta e separação de benefícios.
- Web, com dados fictícios: Finanças > Contas e carteiras > Adicionar conta. Conferir ausência de texto de abertura, Tipo de conta e Mais opções; preencher saldo positivo/negativo, data e limite opcional, salvar ou cancelar. Na lista conferir resumo, ações Editar/Ajustar saldo em altura natural, limite somente quando cadastrado e Ver detalhes. Conferir edição sem alterar o tipo, proteção das contas vinculadas, carteira de benefícios pela ação específica, e fontes ampliadas/telas estreitas. Não realizar testes destrutivos com dados reais.
- Validação manual Web e Android pendentes. Não gerar APK/AAB nesta etapa.

## UX10M6 — revisão final de experiência

- Base UX10M5: 357 testes aprovados pelo desenvolvedor e 261 hashes conferidos. Validação esperada: TypeScript, 363 testes e 265 arquivos. Seis novos cenários em `ux-daily-experience.test.cjs`: duplicação independente, bloqueio de fontes vinculadas, destinos de vencimento, detecção de alteração, erros de campos e fallback de ações. Aplicar somente o patch incremental e regenerar manifesto.
- Android em instalação de teste isolada: Início → guia inicial opcional, pular ou configurar primeira conta; conferir que não reaparece para base existente. Adicionar → Despesa ou Receita: testar validação, editar e fechar por X/Voltar/Cancelar, manter formulário ou descartar; salvar com sucesso sem alerta indevido. Repetir nos formulários comuns de outros módulos. Registros → lançamento comum → Duplicar: revisar campos, data de hoje, pendência e ausência de série/vínculo; cancelar ou salvar novo registro. Não duplicar dados reais para teste. Início → Próximos vencimentos: abrir lançamento/fatura/parcela específica, sem confirmação automática.
- Ajustes → dados e segurança → backup: conferir destaque da cópia externa criptografada e controles avançados recolhidos; validar backup/restauração em base fictícia isolada. Não executar limpeza ou redefinição em dados reais. Conferir temas claro/escuro, fonte ampliada, TalkBack, teclado, rolagem das ações, preferência de movimento reduzido, retorno nativo e mensagens de falha. Testes de componentes/modelos não substituem essas verificações no Android.
- Após validação técnica local, preparar preview separadamente. Manter backup externo anterior à atualização, conferir assinatura e versão do APK antes de instalar sobre versão existente. Não desinstalar nem fazer downgrade. AAB de produção somente após aprovação integrada.

## UX10M5 — planejamento e relatórios

- Base UX10M4: 352 testes aprovados pelo desenvolvedor e 261 hashes conferidos. Validação esperada: TypeScript, 357 testes e 261 arquivos. Cinco novos cenários em `ux-reports.test.cjs` e `goal-management.test.cjs`: limite disponível/excedido, comparação de fluxo, previsão parcial/negativa, predefinições PDF e contribuição inicial de meta sem nova baixa bancária. Aplicar somente o patch incremental e regenerar o manifesto.
- Android, base fictícia: Finanças → Orçamentos, adicionar limite, editar, consultar gastos/limite, risco e excesso, copiar para próximo período sem substituir, consultar período histórico com dia inicial diferente e retornar ao período do app. Finanças → Metas financeiras, adicionar meta somente com nome e valor, outra com valor já guardado, prazo e aporte; confirmar progresso e ausência de movimento bancário, registrar contribuição/retirada, abrir histórico, editar sem duplicar valor inicial.
- Finanças → Planejamento dos próximos meses: consultar previsão direta com 3/6/12 períodos, dados parciais/negativos, valores do gráfico, simular mudanças e voltar à previsão base. Incluir compromissos somente quando não duplicarem despesas manuais; confirmar consignados separados. Finanças → Indicadores e gráficos: quatro consultas, alternar pago/recebido e previsões, período, filtros, categorias/subcategorias e comparação textual.
- Finanças → Extrato em PDF: selecionar Resumo financeiro, revisar somente resumo; selecionar Extrato detalhado, conferir resumo, movimentos e pendências fora do período; personalizar seções e verificar revisão explícita antes de compartilhar. Conferir cancelamento, retorno nativo e aviso de PDF sem criptografia. Usar exclusivamente dados fictícios para testes de compartilhamento.
- Finanças → Minha casa própria → Abrir simulador habitacional: verificar renda manual e capacidade não informada/zero/informada, prazo, parâmetros necessários, rodapé fixo, SAC/Price, entrada e prestação, custos/limites, gráfico recolhível, primeira/última página do cronograma; comparar com os resultados anteriores para o mesmo cenário. Verificar temas, fontes ampliadas e teclado. Não há APK/AAB nesta etapa; validação nativa permanece pendente.

## UX10M4 — simplificação financeira

- Base UX10M3: 344 testes aprovados no ambiente do desenvolvedor e 258 hashes conferidos. Validação esperada: TypeScript, 352 testes e 261 arquivos. Oito novos cenários para ajuste de saldo, caixa integrado, relatório/projeção, proteções, backup/criptografia/limpeza, persistência, sugestão de categoria e pagamento sem abatimento.
- Após as demais etapas, validar no Android em base fictícia isolada: Finanças → Contas e carteiras → Ajustar saldo: informar diferença positiva, negativa e zero como saldo final, motivo, revisar antes de confirmar; conferir histórico, saldo anterior, posição atual e relatórios, cancelar uma revisão, bloquear conta desativada ou sem abertura, proteger exclusão e saldo inicial, exportar backup criptografado/restaurar em instalação de teste. Conferir que o ajuste não gera receita/despesa, nem muda pendências. Não realizar ajustes fictícios em dados reais.
- Adicionar → Dívida ou empréstimo: conferir três tipos comuns, outros tipos e detalhes, criar contrato fictício parcelado e sem cronograma, editar, registrar pagamento de parcela e consignado sem abatimento informado; conferir que saldo devedor não é presumido e que consignado não reduz novamente o caixa. Confirmar tipos e pagamentos legados preservados.
- Adicionar → Receita ou Despesa → Categoria → Criar categoria ou subcategoria: nome, grupo opcional, salvar e selecionar; verificar proteção de nomes e de hierarquia, seleção sugerida por descrição de registro pago, conflito sem sugestão. Cancelar lançamento não apaga categoria explicitamente criada.
- Não desinstalar nem fazer downgrade, manter backup externo anterior, não gerar APK/AAB intermediário sem alinhamento. Validação nativa, teclado, fontes ampliadas e migração real ainda pendentes.

## UX10M3 — navegação e utilização diária

- Base UX10M2: 341 testes aprovados pelo desenvolvedor e 256 hashes conferidos na cópia de trabalho. TypeScript e 344 testes aprovados na preparação; três novos cenários de exclusão protegida, conta sugerida e situação futura. Manifesto esperado: 258 arquivos. Validar localmente antes de novo APK.
- No Android após backup externo criptografado e atualização sem desinstalar, conferir Finanças/Ajustes e retorno, Adicionar em cada modalidade, teclado e rodapé, situação futura, recorrência, filtros independentes e valores da previsão separados dos compromissos. Testar pagamentos, exclusão e restauração em base fictícia isolada. Não publicar AAB antes da validação integrada.

## UX10M2 — validação dos cartões de crédito

- Base UX10M1 confirmada no computador do desenvolvedor com 334/334 testes, 254 arquivos, versão 1.1.6. Aplicar somente o patch incremental e executar `npm run typecheck`, `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs` e `npm run manifest`. Sete novos cenários em `tests/ux-card-invoice-mode.test.cjs`: modo legado/consulta manual, datas e edição, exclusividade por mês, conversão explícita, conciliação financeira/relatórios, backup criptografado e gravação atômica/exclusão protegida. Total esperado 341 testes, 256 arquivos; resultado deve ser confirmado no ambiente local. Sem AAB nesta etapa.
- Após validação técnica e backup externo criptografado anterior à instalação, atualizar o Android sem desinstalar, confirmar preservação de cartões, compras, pagamentos e lançamentos existentes. Não retornar para uma versão anterior após gravar novas faturas; não compartilhar chave de recuperação.
- Adicionar → Cartão de crédito → Editar cartão → Por fatura. Conferir cadastro de novo cartão padrão e preservação da modalidade dos antigos. Para o registro que representa comprovadamente o total da fatura e tem um único item sem antecipações, selecionar a fatura e usar Converter registro em fatura, ler e confirmar. Verificar total, vencimento, saldo e pagamentos sem mudança. Não converter compras individuais reais por engano.
- Em cartão fictício isolado, informar fatura de um mês, editar total, navegar para mês seguinte e informar outra, confirmar limite e vencimentos. Tentar duplicar o mesmo mês, confirmar bloqueio. Alternar para compras, registrar em mês sem fatura consolidada, confirmar que não é possível misturar os modos no mesmo ciclo. Conferir janeiro/fevereiro e alteração de dias com histórico consolidado; histórico detalhado continua protegido. Testar pagamento parcial e total somente em base fictícia; confirmar única baixa de caixa, limite e relatório. Testar exclusão somente de cartão fictício sem vínculos, e bloqueio quando houver histórico. Restauração do backup em ambiente isolado. Conferir a tela de fatura nos dois temas e com fontes grandes.
- Validação manual nativa e atualização sobre dados reais continuam pendentes. Registrar apenas problemas identificados; não é necessário enviar comprovantes ou dados financeiros sensíveis.

## UX10M1 — validação dos apontamentos Android

- Base UX10L2 reconstruída pela aplicação sequencial dos patches F a L2 sobre o ZIP disponível. UX10L2 foi aprovada no computador do desenvolvedor com 330/330 testes. Aplicar UX10M1 incrementalmente; não instalar atualização sem backup externo verificado, assinatura e código de versão compatíveis.
- Validar novo cadastro por Adicionar → Receita: adiantamento no dia 15 e pagamento final com data no último dia do mês, mensal, pendentes. Confirmar somente ocorrência recebida com valor diferente; verificar que previsões futuras não mudam. Verificar alertas de coincidência e histórico legado apenas se existir, sem cadastrar novamente créditos já registrados.
- Conferir consignado sem segunda saída de caixa e benefício separado do saldo monetário. Em Minha casa própria, renda bruta informada manualmente, líquido sugerido e revisável; não somar composição antiga aos lançamentos automaticamente.
- Conferir ciclo e valores monetários em Início, Registros e Relatórios, nos temas claro e escuro, com fonte ampliada e ciclo customizado. Validações visuais e integração no Android permanecem pendentes; não publicar AAB até concluí-las.

## UX10K3 — roteiro de validação

- Base UX10K2 conferida com 249 caminhos/hashes. Aplicar somente o patch incremental; regenerar manifesto, 251 arquivos esperados (2 novos). Não gerar APK/AAB nem publicar. Cinco Markdown preservados.
- TypeScript e regressão: `npm run typecheck` e `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs`. Oito testes novos em `tests/category-preferences.test.cjs`: preferências/backup/validação, atalhos/ordem, migração incremental, classificação estável de renda, vínculos e reclassificação, salário recorrente/duplicidade, conciliação dos gráficos, persistência Redux/falha/revisão obsoleta. Expectativas históricas do catálogo ajustadas de 174 para 177 filhos e revisão 1 para 2; teste adicional preserva backup e exclusões da revisão 1. Resultado de preparação: 325/325 testes, sem falhas, cancelamentos ou ignorados; TypeScript aprovado.
- Web em base fictícia: Ajustes > Categorias > Despesas > Saúde > Ver subcategorias > Farmácia > Editar; selecionar cor/ícone, marcar favorita, ordem 1, salvar; voltar e conferir persistência após reinício. Editar outro filho e conferir ordenação. Adicionar lançamento e compra com seletor, favoritos e mais utilizadas; validar busca por Farmácia e IOF, categoria sem filho, filtro pai/filho, inativos e a remoção de preferências. Não usar dados reais.
- Relatórios > Indicadores e gráficos: alternar Categorias/Subcategorias; selecionar Saúde, conferir total do grupo e registros sem subcategoria, realizado e com previsões; conferir Cartões e dívidas > Compras com cartão em visão separada. Verificar cores nos temas claro/escuro, texto ampliado, valores e acessibilidade.
- Receitas e salários: criar recorrência fictícia com dois recebimentos, conferir categorias Adiantamento salarial e Pagamento mensal, confirmação individual sem duplicação. Criar receita complementar fictícia de Horas extras, Bonificações, Comissões e Décimo terceiro; conferir grupo Renda extra, classificação, backup, inativação preservando referência antiga e bloqueio de exclusão vinculada. Reclassificar somente com confirmação em base fictícia. Validar histórico anterior sem reclassificação automática e benefícios/registro Já lançado sem crédito duplicado.
- Retomar pendências UX10I/J/K1/K2 e revisão geral dos Ajustes na UX10L. Testar migração e restauração de backups reais somente em ambiente isolado, preferencialmente com dados fictícios; não excluir/resetar a base pessoal. Testar Android real, PDF, backup e atualização antes da publicação.

## UX10K2 — roteiro de validação

- Base UX10K1 conferida com 246 caminhos/hashes. Aplicar patch incremental apenas sobre esta base; regenerar manifesto (249 arquivos; 3 novos). Preservar documentação, dados financeiros e versão. Nenhum APK/AAB nesta etapa.
- TypeScript: `npm run typecheck`. Regressão: `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs`. 8 casos novos em `tests/subcategory-management.test.cjs`: catálogo/migração/exclusões, equivalência de grupos, CRUD/hierarquia, backups inválidos e legados, seletores, relatórios/orçamentos/PDF, reclassificação e persistência. Atualizadas duas expectativas históricas: restauração de backup legado e reset de fábrica devem agora conter o catálogo expandido, preservando a verificação de grupos originais e registros. Resultado da preparação: 317/317 testes, sujeito à confirmação no ambiente local.
- Manual Web posterior em base fictícia, sem alteração dos dados reais: Ajustes > Categorias > Despesas > Saúde > Ver subcategorias; verificar Farmácia, criar e editar filho fictício, testar busca sem acento, inativar/reativar, mover filho sem vínculos e excluir somente sem vínculos. Testar pai inativo e reativação individual de filho. Conferir Receitas e busca por IOF. Restaurar somente padrões ausentes, testar persistência após reinício.
- Adicionar despesa e compra fictícias em Saúde > Farmácia; registrar uma despesa diretamente em Saúde, uma recorrência e uma compra parcelada. Conferir caminho, filtro pai inclui filhos; filtro filho não inclui irmãos. Em indicadores, conferir totais consolidados e detalhamento ao selecionar o pai; em orçamentos, conferir limite do pai com filhos e limite específico do filho sem somá-los como despesas. Conferir PDF via Android. Reclassificar subcategoria fictícia com vínculo somente mediante revisão/confirmar, validar que valores e datas não mudaram, bloqueio de conflitos e exclusão posterior. Testar migração de backup antigo em ambiente isolado e backup/restauração do novo formato, incluindo inativos/excluídos. Nunca testar reset ou exclusões em base real.
- Pendências anteriores UX10I/J/K1 continuam abertas. UX10K3 ainda precisa implementar personalização e integração complementar; não publicar esta versão intermediária.

## UX10K1 — roteiro de validação

- Base UX10J conferida com 242 caminhos e hashes. Aplicar exclusivamente sobre essa base, sem gerar APK/AAB ou publicar. O manifesto não integra o patch; regenerar após aplicar e conferir os quatro caminhos novos, total esperado 246. Documentação permanece em cinco Markdown.
- TypeScript: `npm run typecheck`. Regressão: `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs`. Sete novos casos em `tests/category-management.test.cjs`: catálogo estável, migração idempotente, backup legado e atual, nomes equivalentes e CRUD, proteção dos vínculos e IDs técnicos, restauração voluntária e persistência atômica/revisão obsoleta/restauração de backup legado.
- Resultado no ambiente de preparação: TypeScript aprovado, 309/309 testes aprovados (302 anteriores e 7 novos), sem falhas, cancelamentos ou skips. Validação técnica local posteriormente aprovada (309/309); interface ainda pendente.
- Validação manual Web posterior, em base fictícia: Ajustes > Categorias; conferir Despesas/Receitas, busca com/sem acentos, filtros Ativas/Inativas/Todas, novas opções, editar e cancelar, criar categoria fictícia, renomear, inativar, reativar, excluir sem vínculos e restaurar padrão ausente. Verificar que categoria vinculada não pode ser excluída, que categorias técnicas não podem ser inativadas e que uma categoria inativa não reaparece em novas seleções após reiniciar. Conferir preservação de nomes, registros, contas e configurações em atualização e restauração. Não executar exclusões ou reset em base real.
- UX10J ainda requer as dez evidências de capacidade, valores, cotas e paginação, além da projeção futura, revisão geral de Ajustes e validação nativa. Essas pendências não foram aprovadas automaticamente.
- Subcategorias, personalização de ícones/cores, favoritos, reclassificação e relatórios hierárquicos não fazem parte da UX10K1. Não publicar esta etapa intermediária.

## UX10F — roteiro de validação

- TypeScript: `npm run typecheck`.
- Testes de regressão: `node --test tests/*.test.cjs`.
- Web: usar base fictícia, viewport 393 × 873, competência dezembro de 2026, temas escuro e claro. Conferir a barra inferior em Início e Adicionar; tamanho, centralização, foco e ausência de sobreposição dos demais itens.
- Ajustes > Financeiro > Contas e cartões > Contas: conferir saldo das contas ativas, benefícios separados, detalhes e formulário Nova conta. Abrir e cancelar, sem salvar dados.
- Cartões > Meus cartões: conferir lista, formulário Novo cartão e editar/cancelar. Cartões > Compras e faturas: conferir limite utilizado/disponível, seleção de cartão, navegação de fatura, saldo a pagar, itens, histórico, formulário Registrar compra e, quando houver fatura fechada, Registrar pagamento. Em Compras, conferir edição e antecipação de parcelas elegíveis. Não confirmar operações com dados reais. Se não houver registros de teste, deixar esses cenários pendentes para a base fictícia.
- Conferir rolagem interna, título e botão de fechamento fixos, teclado, foco, ações acessíveis e estados vazios. Revalidar salário/receita por compartilharem o componente de formulário.
- Antes de publicar: concluir UX10G–K, validar integração em base fictícia e Android real, atualização sem perda de dados, backup/restore, permissões, assinatura, versionCode, bundle de produção, requisitos e declarações da Google Play. Não gerar APK/AAB nem publicar nesta etapa.

## Resultados locais da UX10F

TypeScript após alterações: aprovado no ambiente de preparação. Testes direcionados de contas, cartões, botão central e salários: 42/42 aprovados. A primeira execução integral foi interrompida pelo limite de tempo do ambiente, com 212 casos aprovados exibidos e nenhuma falha exibida até a interrupção. A repetição com concorrência limitada (`node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs`) concluiu 295/295 testes aprovados, sem falhas, cancelamentos ou skips. Confirmar no ambiente do desenvolvedor após aplicar o patch. Web e Android reais não validados.

### Encerramento UX10F em 14/12/2026

No ambiente do desenvolvedor: patch aplicado, TypeScript aprovado, 295/295 testes aprovados, 13/13 itens do checklist visual Web aprovados, documentação com cinco Markdown e manifesto com 241 caminhos esperados, sem divergências após retirar duas cópias auxiliares da raiz. Pagamentos de faturas, antecipações, persistência funcional integrada e Android permanecem pendentes; não houve publicação.

## UX10G — roteiro de validação

- Aplicar somente sobre a UX10F aprovada. O patch não inclui o manifesto gerado; executar `npm run manifest` após a aplicação e validação técnica.
- Executar `npm run typecheck` e `node --test --test-concurrency=4 tests/*.test.cjs`. Conferir os cinco documentos existentes; não criar novos Markdown.
- Web: base de teste, 393 × 873, competência dezembro de 2026. Em Ajustes > Dívidas e empréstimos, conferir resumo, detalhes, comprometimento de renda, filtros e estado vazio. Abrir Adicionar dívida, conferir tipo, saldo, negativação, folha, Parcelas e vencimento (opcional), Mais opções e ações inferiores. Cancelar sem salvar.
- Com contratos fictícios já disponíveis, conferir cartões de dívida, progresso, parcelas e histórico, edição, pagamento, antecipação e operação contratual; verificar título fixo, fechamento, rolagem interna, conta e prévia/confirmar/voltar. Não confirmar pagamentos, exclusões ou operações em base real. Se não houver contratos de teste, deixar os cenários dependentes de registros para a validação integrada controlada.
- Simular amortização Price e quitação com desconto em contrato fictício, conferindo resultados sem persistência. Verificar tema claro, fontes ampliadas, foco e teclado no ciclo de revisão visual e Android.
- Não alterar versão, gerar APK/AAB ou publicar nesta etapa. Validação integrada e Android real continuam pendentes.

### Resultados locais UX10G

Na cópia reconstruída do ZIP da UX10E2 com o patch UX10F: TypeScript aprovado (`node node_modules/typescript/bin/tsc --noEmit --pretty false`); regressão com concorrência 4 e timeout de 30 s por teste: 297/297 aprovados, sem falhas, cancelamentos ou skips, incluindo dois testes novos do manifesto. Não foram executados testes de interface Web ou Android neste ambiente de preparação; confirmar no ambiente do desenvolvedor.

### Encerramento UX10G em 14/12/2026

No ambiente do desenvolvedor: patch aplicado, TypeScript aprovado, 297/297 testes aprovados, manifesto de 242 caminhos sem divergências e cinco Markdown. Checklist visual inicial de dívidas 8/8 aprovado, com nove capturas. Sem contratos cadastrados, cartões de contratos e operações (edição, pagamentos, antecipação, amortização, quitação, renegociação e simulação) permanecem pendentes da integração controlada. Título duplicado registrado para correção UX10H. Android e publicação pendentes.

## UX10H — roteiro de validação

- Aplicar somente sobre UX10G aprovada. Executar `npm run typecheck`, `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs` e `npm run manifest`; esperar 298 testes, 242 caminhos e cinco Markdown. O manifesto não acompanha o patch e é regenerado no ambiente do desenvolvedor.
- Web: base de teste, 393 × 873, dezembro de 2026, tema escuro; Relatórios: conferir menus Acompanhar finanças e Planejar, visão geral abaixo, filtros de período, Realizado / Com previsões, ciclo selecionado no gráfico e legenda de despesas. Indicadores e gráficos: conferir Receitas e despesas, Saldos e Cartões e dívidas, filtros e valores exatos. Testar deslocamento horizontal dos ciclos e ausência de sobreposição.
- Relatórios > Orçamentos > Gerenciar orçamentos > Adicionar orçamento: conferir ciclo, categoria, limite e ações; cancelar sem salvar. Relatórios > Metas financeiras > Gerenciar metas > Adicionar meta: conferir tipo, prazo, valor-alvo e aporte mensal; cancelar sem salvar. Cartões existentes, edição, aportes, retirada e histórico dependem de registros fictícios e devem ser conferidos na integração quando ausentes.
- Relatórios > Planejamento dos próximos meses > Planejamento e projeções financeiras: conferir 3/6/12 ciclos, resumo, gráfico de saldos base e simulado e seção Cenário alternativo (somente consulta em memória). Conferir valor negativo e saldos parciais na base controlada. Fechar sem gravar. Relatórios > Extrato em PDF: Web deve mostrar aviso de disponibilidade exclusiva no Android; testar seleção, prévia, autorização, cancelamento e compartilhamento apenas no Android com base fictícia e sem destinatário real.
- Ajustes > Dívidas e empréstimos: confirmar título único, mantendo descrição e novo botão central. Revisão de tema claro, fontes ampliadas, teclado e validação Android permanecem para o ciclo integrado. Não gerar APK/AAB, alterar versão ou publicar nesta etapa.

### Resultados locais UX10H

Base reconstruída UX10G conferida contra 242 hashes. TypeScript aprovado; regressão de 298/298 casos, incluindo um novo teste do modelo de gráfico de planejamento, sem falhas, cancelamentos ou skips. Testes de interface Web e Android não executados no ambiente de preparação; conferir no ambiente do desenvolvedor.

### Encerramento UX10H em 14/12/2026

No ambiente do desenvolvedor: 298/298 testes, 242 caminhos sem divergências, checklist visual 18/18 no escopo disponível. Título de dívidas corrigido e confirmado. Ajustes cosméticos do anel de despesas e título Minha casa própria registrados para UX10I. Orçamentos/metas preenchidos, mudanças de cenário, pagamentos, antecipações, operações contratuais de dívidas e persistência integrada, PDF e Android continuam pendentes.

## UX10I — roteiro de validação

- Aplicar somente sobre UX10H aprovada. Executar `npm run typecheck`, `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs` e `npm run manifest`; esperar 299 testes, 242 caminhos e cinco Markdown. Manifesto regenerado localmente.
- Web: base fictícia, 393 × 873, tema escuro. Relatórios > Minha casa própria: título único. Abrir simulador habitacional: conferir progresso, parâmetros públicos, renda, faixa, capacidade manual e cálculo pelo orçamento; não atualizar regras remotas nesta validação. Usar valores fictícios, sem salvar registros.
- Etapa 2: conferir valor do imóvel, entrada, FGTS, prazo, região, cotista, tipo e opções avançadas. Etapa 3: conferir taxa, limites, prestações, juros, totais e cronograma; expandir custos e planejamento, conferir retorno e fechamento. Verificar que editar o perfil invalida resultado anterior. Comparar dados com os serviços existentes. Testar teclado, tema claro e Android na revisão integrada.
- Relatórios: conferir anel de despesas de uma categoria e, com dados de teste controlados, de várias categorias; legenda e valores exatos. Exportação PDF habitacional permanece Android, com revisão, consentimento e validação integrada. Não gerar APK/AAB nesta etapa.

### Resultados locais UX10I

Base UX10H conferida contra 242 hashes. Compilação TypeScript e regressão 299/299 casos aprovados no ambiente de preparação, sem falhas, cancelamentos ou skips; novo teste de progresso do assistente. Web e Android não executados no ambiente de preparação. Validar após aplicação local.

## UX10J — roteiro de validação

- Aplicar somente sobre UX10I. Executar `npm run typecheck`, `node --test --test-concurrency=4 --test-timeout=30000 tests/*.test.cjs` e `npm run manifest`; esperar 302 testes, 242 caminhos e cinco Markdown. Não regenerar APK/AAB nem publicar.
- Web, base fictícia, 393 × 873: Relatórios > Minha casa própria > Abrir simulador habitacional. Renda bruta R$ 10.000,00; verificar textos com capacidade não informada, zero informado e R$ 3.000,00. Avançar com R$ 3.000,00.
- Imóvel R$ 350.000,00, entrada R$ 70.000,00, FGTS e subsídio zero, 420 meses, Sul, cotista, novo, encargos R$ 100,00, custos iniciais R$ 10.000,00. Comparar SAC/Price. Verificar valores monetários integrais, cota SAC 90% e Price 80% como referências da revisão embarcada e primeira prestação R$ 3.100,00/R$ 2.507,09, respectivamente. A cota não representa aprovação.
- Exibir cronograma: seis prestações por página; primeira página 1–6, próxima 7–12, última 415–420; confirmar saldo devedor final zero e retorno à primeira página. Repetir em Price; trocar de sistema retorna à primeira página. Conferir valores sem quebra ou truncamento. Testar tema claro e Android na validação integrada.
- Capacidade pelo orçamento e projeção da entrada: confirmar premissas e calcular com dados fictícios; validar resultados em etapa funcional. Não salvar registros reais nem compartilhar PDF durante o teste Web.

Preparação: TypeScript e 302/302 testes aprovados no ambiente de preparação; três novos testes de texto/cota/paginação. Web e Android ainda não verificados visualmente nesta entrega. A revisão integrada permanece pendente; UX10K não foi implementada.

## Relatório histórico da versão 1.1.6

---

**Origem histórica:** `RELATORIO_VALIDACAO.md`

# Relatório de Validação — Finanças em Dia 1.1.6

Data: 14/08/2026

## Escopo validado

- Inclusão da **Previsão do saldo** no card de saldo consolidado da tela Início.
- Preservação integral da regra do saldo consolidado.
- Inclusão de pendências acumuladas até o final do ciclo no cálculo da previsão.
- Inclusão de pendências originadas em ciclos anteriores quando ainda não efetivadas.
- Exclusão de lançamentos com data posterior ao fim do ciclo selecionado.
- Tratamento visual específico para previsão negativa.
- Atualização da versão do aplicativo para 1.1.6.
- Preservação das funcionalidades da versão 1.1.5.

## Regras aplicadas

### Saldo consolidado

Permanece calculado com saldos iniciais válidos e lançamentos efetivados até o final do ciclo selecionado.

### Previsão do saldo

Calculada por:

```text
Previsão do saldo = Saldo consolidado
                  + Receitas pendentes até o fim do ciclo
                  - Despesas pendentes até o fim do ciclo
```

A previsão considera qualquer lançamento pendente cuja data seja menor ou igual ao final do ciclo selecionado, inclusive pendências de ciclos anteriores. Lançamentos posteriores ao fim do ciclo não participam do cálculo.

### Apresentação de valores negativos

Quando a previsão é negativa, o valor previsto é exibido com a cor de despesa. O texto permanece no tamanho de legenda, sem negrito adicional, para comunicar o risco sem competir visualmente com o saldo consolidado.

## Implementação

- A regra acumulativa de saldo foi centralizada em `src/domain/services/financialBalance.ts`.
- A tela `HomeScreen` consome o resumo calculado pelo serviço de domínio.
- Nenhuma dependência foi adicionada.
- Nenhum plugin nativo foi adicionado.
- Nenhuma alteração no formato do snapshot persistido foi necessária.

## Resultados

- Regra de cálculo da previsão: aprovada em cenário controlado, incluindo pendência de ciclo anterior, pendência do ciclo atual, exclusão de lançamento futuro e resultado negativo.
- TypeScript estrito (`npm run typecheck`): aprovado.
- Configuração pública do Expo: aprovada, versão 1.1.6 e package Android preservado como `com.andreflores.financasemdia`.
- Configuração de produção: aprovada, com `expo-build-properties` aplicado somente quando `ENABLE_ANDROID_RELEASE_OPTIMIZATION=true`.
- Bundle Web: aprovado.
- Bundle Android/Hermes: aprovado.
- Bundle iOS/Hermes: aprovado.
- Nenhuma dependência adicionada.
- Nenhuma migração de persistência necessária.

### UX10L1 — Validação técnica e roteiro manual

Base UX10K3: 251 caminhos e hashes verificados. TypeScript e 327 testes automatizados aprovados na preparação da etapa (325 anteriores + 2 sobre ícones e contraste). A abertura no Chromium local foi bloqueada por política administrativa; não há aprovação visual automática. Manifesto esperado: 253 arquivos.

Validar em ambiente Web fictício: Ajustes > Categorias, grupos fechados/abertos, pesquisa Farmácia/IOF, filtros, ações contextuais, edição e prévia, paletas, favoritos e ordenação; conferir seleção hierárquica em despesas/receitas e compras. Repetir nos temas claro e escuro; validar Android posteriormente. Não alterar dados reais nem restaurar backup de produção. Pendências anteriores permanecem abertas.

### UX10L2 — Refinamentos finais e transição para Android

Base UX10L1: 253 arquivos com hashes verificados. O ambiente do desenvolvedor aprovou 327 testes e demonstrou por capturas a lista, expansão, pesquisa, criação/edição de classificações, favoritos, persistência após recarregar, inativação/reativação individual e hierárquica, ordenação inclusive zero, bloqueio de exclusão de pai com filhos e exclusão de filho sem vínculos. A proteção e a reclassificação de vínculos financeiros não foram exercitadas manualmente naquele cenário.

Preparação UX10L2: TypeScript aprovado, 330 testes automatizados aprovados (327 anteriores e três sobre glifos, contadores/legendas e opções do seletor). Bundles Web e Android/Hermes exportados com sucesso em ambiente temporário. O compilador Hermes da cópia extraída precisou recuperar sua permissão de execução local; nenhuma dependência ou permissão do projeto foi modificada. Manifesto esperado: 253 arquivos. Não houve instalação de APK, geração de AAB ou validação visual manual do novo seletor.

Por decisão do usuário, as validações manuais pendentes serão priorizadas no Android. Antes de cadastrar dados reais na versão de teste, exportar o backup criptografado da instalação atual para local externo e guardar a chave separadamente, conferir pacote, assinatura, versionCode, atualização sem desinstalação e integridade dos dados. Verificar seleção/cancelamento/pesquisa/teclado/Back do novo seletor (inclusive em modal já aberto), tema claro/escuro e fontes ampliadas, rodapé dos formulários, PIN/biometria e lembretes. Exercitar fluxo financeiro real, projeções, orçamentos, relatórios, SAC/Price, faturas, antecipações, dívidas, PDF nativo e persistência. Testes de exclusão, reclassificação em massa, restauração e limpeza de fábrica devem ocorrer com dados fictícios isolados. A validação automatizada não substitui o teste nativo real; não publicar até concluir os cenários críticos e corrigir os problemas identificados.


### UX10M20 — Validação técnica

Base reconstruída em ambiente isolado a partir do ZIP e patches UX10F a UX10M19: TypeScript e 403 testes preexistentes aprovados. Com UX10M20: TypeScript e 413 testes aprovados (10 novos); cenários sintéticos CT-01/02/03/04, recorrência aberta mensal/anual, exclusão, encerramento, modelo no backup v3, conciliação do saldo diário com Dashboard/PDF, conta inativa e seleção de seções do PDF.

Validação manual pendente: no APK Preview, Finanças > Extrato em PDF, escolher Resumo financeiro e informar período futuro com recorrências abertas. Conferir menor saldo e data, uso previsto de limites e insuficiência; gerar Extrato detalhado também com Receitas, despesas e lançamentos e verificar a origem Estimada quando houver ocorrências ainda não materializadas. Não excluir ou restaurar dados reais para testar. Não houve compilação ou instalação do APK, e a publicação permanece condicionada à validação Android.

### UX10M21 — Validação técnica

- Base UX10M20 reconstruída pela sequência de patches. Adicionados dez testes de risco (RF-01/02), conta prevista (RF-08), projeção sem duplicidade (CT-03), recuperação e gravação atômica. TypeScript aprovado; 423 testes aprovados, zero falhas; manifesto com 286 arquivos. Sem build Expo.
- Validação Android acumulada pendente: Início > abaixo do saldo bancário, conferir ausência de alerta quando não há risco, alerta amarelo para utilização do limite e vermelho para insuficiência, inclusive quando há saldo positivo em outra conta. Ver compromissos > Ver registro deve abrir a origem; ícone de ocultar saldo deve preservar privacidade. Conferir tema claro/escuro e fontes ampliadas.
- Adicionar > Cartões de crédito > escolher cartão > Corrigir registros do cartão > Faturas > Conta prevista para pagamento (opcional). Escolher conta, trocar, deixar não definida, reabrir app e verificar persistência e projeção. Confirmar que pagamento parcial/integral e correção não duplicam saídas. Registros deve sinalizar conta prevista e possíveis inconsistências; PDF deve conciliar os mesmos valores. Usar dados fictícios nas operações destrutivas e validar backup/restauração e atualização antes da publicação.

### UX10M22 — Validação técnica

- TypeScript aprovado; 432 testes aprovados (423 anteriores e 9 novos), zero falhas; manifesto com 289 arquivos. Testes específicos cobrem adiamento entre ciclos, confirmação/reabertura, datas inválidas, recorrência sem propagação, edição em lote, faturas estimadas e conta/data independentes, alerta e backup. Validação Android acumulada permanece pendente, sem build Expo nesta etapa.
- Em Adicionar > Despesa, registrar uma despesa pendente com valor estimado. Registros > selecionar o lançamento > Adiar pagamento > informar data posterior ao vencimento, de preferência no próximo ciclo. Conferir o saldo previsto, A pagar, datas exibidas, alerta e extrato nos dois ciclos. Reabrir o registro, confirmar pagamento com valor e data efetivos e verificar a ausência de duplicação. Testar também o retorno ao vencimento original e a preservação das demais ocorrências de uma série.
- Em Adicionar > Cartões de crédito > cartão > registrar fatura consolidada, selecionar Estimado. Acessar Faturas > Adiar pagamento, manter ou alterar conta prevista; após conferir a projeção, atualizar o total e selecionar Confirmado antes de registrar pagamento. Conferir tema claro/escuro, campos com teclado aberto e fontes ampliadas. Realizar testes destrutivos exclusivamente com dados fictícios.

### UX10M23 — Validação técnica

- Oito testes específicos verificam períodos independentes, 30/60/90 dias, saldo e alerta do motor diário, totais por ciclo, conta sem abertura, vencimento original e data planejada, fatura parcial, consignado, propostas de quitação, escopo das modalidades e PDF pesquisável com sumário e cabeçalhos repetidos.
- Validação Android acumulada pendente: Finanças > Extrato financeiro em PDF > Acompanhamento financeiro. Escolher um período passado e 30 dias, Revisar extrato > Gerar e compartilhar PDF. Conferir período, posição, horizonte, saldos e alerta do Dashboard, datas e valores estimados, ofertas válidas e vencidas, totais e sumário. Repetir com 60 e 90 dias, tema claro/escuro e fontes ampliadas; verificar também Resumo financeiro e Extrato detalhado com seleção de seções. Conferir privacidade antes de compartilhar; usar dados fictícios para testes destrutivos. Sem build Expo.

### UX10M24 — Validação técnica e checklist de publicação

- TypeScript aprovado; 447 testes aprovados (440 anteriores e 7 novos), zero falhas. Regressões específicas: base ausente versus inválida, versões antigas com estrutura reconhecida, versão futura, perda de registros, referências inválidas, falha de escrita e recuperação criptografada com os campos recentes. A integração de módulos legados também verifica a ativação segura da base. Testes com repositórios simulados e criptografia Web/Expo; não constituem teste de instalação ou SQLite nativo real.
- Exportação Web local concluída com Expo/Metro (sem EAS Build). Configuração pública e introspecção do Android resolvidas: identidade com.andreflores.financasemdia, versão 1.1.6 e allowBackup=false no manifesto gerado em memória. Credencial do PIN indisponível não libera os dados automaticamente; recuperar por backup externo comprovado em instalação compatível. Não desinstalar a única instalação que contém os dados.
- Benchmark RNF-06: `node scripts/benchmark-financial-reports.cjs`. Node v24.24.0, mediana de três execuções após aquecimento, cinco contas, três cartões, uma dívida, referência fixa e previsão de 90 dias. Resultados neste ambiente, não estimativas para celulares:

| Lançamentos fictícios | Projeção (ms) | Modelo (ms) | PDF (ms) | Páginas | Bytes |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1 | 8 | 39 | 40 | 528789 |
| 3.000 | 1 | 24 | 151 | 164 | 2332667 |
| 10.000 | 2 | 25 | 445 | 512 | 7371577 |

- O período do PDF inclui o histórico desde janeiro e a previsão de 90 dias; documentos longos exigem redução de período para melhor leitura. Mantidos os limites de 16 MiB e 1.500 páginas do PDF (rejeição explícita, sem truncamento). Desempenho, leitor de tela/TalkBack, fontes ampliadas, teclado e temas devem ser verificados no dispositivo; nenhum valor de tempo é garantia de desempenho no Android.
- Validação de recuperação sem alteração de base: Ajustes > Backup e restauração > Backup externo > Criar backup criptografado > Gerar chave e backup. Guardar chave separadamente e salvar duas cópias fora da área do app; conferir o destino. Ainda nessa instalação: Restaurar backup criptografado > selecionar arquivo > Continuar importação (se disponível) > informar chave > Validar backup. Conferir contagens e utilizar Concluir sem restaurar. Não enviar a chave nem o arquivo com dados reais como evidência.
- Validação CT-10 real (somente após autorização do release): conservar o backup real validado; em instalação isolada ou com dados fictícios, instalar a versão da Play, cadastrar contas, transações, cartões, dívidas e preferências representativas; atualizar pela faixa de teste interno da Play sem excluir dados; conferir os itens, IDs/vínculos, saldos, faturas, relatório e bloqueio. Testar a restauração de backup fictício da candidata em instalação compatível antes de recuperar os dados reais. Depois, limpar dados fictícios e restaurar a cópia real conscientemente, sem mesclagem. A atualização automática depende das configurações do usuário e disponibilização pela Play.
- Gates de publicação: confirmar versionName pretendido, versionCode remoto maior que todas as versões já publicadas, package, assinatura da Play App Signing e chave de upload, targetSdk, compatibilidade de páginas de memória de 16 KB, permissões, declarações de privacidade/segurança de dados e políticas vigentes no Play Console. O catálogo instalado do React Native declara targetSdk 36, mas o target efetivo e a conformidade do AAB somente podem ser comprovados no artefato de produção. A regra oficial consultada para atualizações de aplicativos Android convencionais é API 36 desde 31/08/2026: https://support.google.com/googleplay/android-developer/answer/11926878?hl=pt-br. Android Auto Backup: https://developer.android.com/identity/data/autobackup (allowBackup=false não é garantia universal contra transferência direta entre aparelhos).
- Não alterar assinatura, incrementar versão, gerar APK/AAB no EAS, enviar para a Play ou publicar nesta etapa. Concluir todos os testes manuais, corrigir possíveis divergências, validar o AAB via teste interno e promover o mesmo artefato aprovado somente mediante autorização. Downgrade não faz parte do plano de recuperação.

### UX10M26 — Validação técnica

- Base UX10M25. TypeScript aprovado e 460 testes aprovados (448 anteriores e 12 novos), zero falhas; manifesto esperado com 295 arquivos. Não houve build ou validação em dispositivo Android.
- Adicionados testes de seleção exclusiva e mudança atômica, migração idempotente de backups inclusive criptografados, fatura e pagamento residual, vínculos explícitos/indisponíveis, parcelas e consignados, alternativas por saldo próprio/crédito, compromissos futuros, insuficiência consolidada, relatórios e preservação dos totais.
- Android (pendente): Finanças > Contas e carteiras > Minhas contas. Definir Bradesco como principal, escolher outra conta e verificar que somente uma permanece selecionada; reabrir o app e conferir persistência e limite disponível. Início > abaixo do saldo bancário > Ver compromissos. Conferir data, conta em falta, saldo próprio e limite previsto por conta, alternativa e eventual uso de crédito. Verificar ausência de alternativa quando os recursos já estão comprometidos e ocultação dos valores pelo ícone de privacidade. Início > Próximos vencimentos deve indicar a conta prevista; em Adicionar > Cartões de crédito > cartão > Faturas, verificar Alterar conta prevista (exceção). Não pagar ou transferir dinheiro para validar o aplicativo.
- Conferir as telas com tema claro/escuro e fontes ampliadas, sem gerar outro APK até reunir ajustes pendentes. Validar backup externo em modo sem restauração antes de qualquer teste que possa substituir dados.

### UX10M27 — Identidade visual

- Base UX10M26. TypeScript aprovado e 465 testes aprovados (460 anteriores e cinco novos), zero falhas; manifesto esperado com 296 arquivos; os testes adicionais cobrem contraste de ações normal/selecionada, gradientes e ondas sobrepostas, fundos semânticos, margens, títulos e escala de fonte. A renderização nativa e a percepção visual não são comprovadas por testes de tokens.
- Android (pendente): Ajustes > Aplicativo > Aparência > Claro/Escuro. Em cada tema, acionar o botão central Adicionar e navegar para Início, Registros, Finanças e Ajustes; observar o glifo do botão ativo e inativo, ícones, contraste, textos e valores. Início > Sua visão financeira: conferir título completo (seletor de período em linha própria quando necessário), setas e mês/ciclo personalizado; conferir cartão de saldo, alerta e gráficos. Adicionar: conferir opções e descrições; Finanças e Ajustes: conferir títulos e menu. Testar larguras de 320/360/400dp quando disponíveis e fonte padrão/ampliada (por exemplo 1,3 e 1,6), sem corte, rolagem horizontal ou perda dos alvos de toque. Quebra de linha natural em título longo é aceitável. Não reduzir configurações de acessibilidade para mascarar problema.
- Manter dados e preferências existentes; para evidências, ocultar saldos e dados pessoais ou usar dados fictícios. Não gerar AAB/produção antes da validação visual e funcional real.

### UX10M28 — Refinamento visual dos cartões

- Base UX10M27. Teste adicional de distinção semântica dos gradientes e das ondas; cobertura de contraste ampliada para o fundo de despesa e para amostras de interpolação das ondas, inclusive sem sobreposição. Validação integral local: TypeScript aprovado, 466 testes aprovados e manifesto gerado com 296 arquivos; APK Preview assinado e instalado via ADB. Cores do cartão de saldo aprovadas; solicitada revisão exclusiva da geometria dos elementos decorativos.
- Android (pendente): Ajustes > Aplicativo > Aparência > Claro/Escuro. Em cada tema, Início > Sua visão financeira: conferir as duas formas arredondadas visíveis e distintas no canto superior direito do cartão, legibilidade e funcionamento do ícone de ocultação. Adicionar (+): conferir o degradê avermelhado de Nova despesa e preservar o verde de Nova receita, os demais atalhos e seus comportamentos.
- Para evidências, ocultar saldos e dados pessoais, sem realizar lançamentos ou alterar os dados existentes.

### UX10M29 — Arcos envolventes

- Base UX10M28. Alteração de geometria do fundo decorativo, sem alterar a paleta; teste de proteção do controle de privacidade, dos dois arcos e da camada decorativa não interativa. TypeScript e 467 testes aprovados na cópia de validação; confirmar no repositório local.
- Android (pendente): Ajustes > Aplicativo > Aparência > Claro/Escuro. Em cada tema, Início > Sua visão financeira: conferir os arcos elípticos no canto superior direito, sem rotação diagonal, o ícone de visualização no alinhamento original à direita e a ocultação/exibição dos valores. Sem alteração dos demais controles, dos dados existentes ou do degradê de Nova despesa.

### UX10M30 — Restauração criptografada no Android

- Backup demonstrativo UX10M29: SHA-256 idêntico no computador e no emulador, mas a validação nativa falhou. Contrato Android Expo Crypto 57: fromCombined recebe ByteArray; o backend Web aceita adicionalmente Base64.
- Teste de regressão: a fronteira Android simulada exige Uint8Array, usando o wrapper Expo e criptografia Web reais; a versão anterior falha. Cobertura adicional das três possibilidades de padding Base64, interoperabilidade, adulteração, chave incorreta e payload inválido.
- Na cópia de validação: TypeScript e 468 testes aprovados. O arquivo demonstrativo original foi validado adicionalmente pelo adaptador com a restrição ByteArray simulada, sem depender de btoa no adaptador. Confirmar na instalação Android real.
- Validação manual obrigatória (pendente): APK Preview no emulador, restaurar o backup demonstrativo existente, verificar totais e criar um novo backup criptografado; validar restauração do novo arquivo. Não executar com dados reais nem publicar sem aprovação.

### Preparação da versão 1.2.0

- Base UX10M30. Validação de criação, validação e restauração do novo backup demonstrativo e persistência no emulador confirmadas pelo desenvolvedor.
- Google Play: versão ativa 1.1.6, código 4. EAS: versionCode remoto 4; incremento automático em produção, código 5 previsto.
- Preservar assinatura, package, dados e formato de backup. O arquivo .easignore exclui backups, pacotes, patches e artefatos locais do upload do código-fonte.
- Pendentes: validação da configuração e do AAB, compatibilidade de API/16 KB, declarações de política e atualização pela faixa de teste interno antes de promover a produção.
