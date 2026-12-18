# Evolução funcional — Finanças em Dia

[Documentação inicial](../README.md) · [Referência técnica](REFERENCIA_PROJETO.md) · [Simulador habitacional](SIMULADOR_HABITACIONAL.md) · [Validação](VALIDACAO.md)

Este documento consolida os registros das etapas 01 a 09B em ordem de implementação. Os textos históricos abaixo são preservados integralmente, incluindo restrições, validações, comandos e referências. Estados, pendências e comandos antigos são históricos; não constituem instruções para executar novamente as etapas.

## UX10M13 — dívidas e propostas de quitação

- Finanças > Dívidas e empréstimos segue a estrutura de Contas e Cartões: resumo do saldo devedor sem cartões, valor estimado para quitação e economia possível; lista por credor, modalidade, situação, proposta e barra de desconto. Detalhes recolhem pagamentos, operações contratuais e ações administrativas; atalhos de vencimentos abrem os detalhes e parcelas pertinentes. Arquivamento é exclusivamente visual e não elimina dívida, limite ou compromisso do planejamento.
- Formulário cotidiano: credor, tipo (consignado, empréstimo, dívida em aberto), saldo e proposta opcional (valor, origem, validade). Consignado novo não exige cronograma; empréstimo admite dados parciais, com previsão apenas quando os três campos estiverem completos. Tipos e dados legados permanecem armazenados. Saldo de referência e cronograma com pagamentos/vínculos mantêm as proteções anteriores; a proposta pode ser atualizada sem modificar histórico. A edição sem histórico continua corrigindo o cadastro de referência, sem nova movimentação bancária.
- Uma proposta manual por dívida, referente ao saldo confirmado na inclusão. Validade até o dia final inclusive; expiração, mudanças de saldo ou quitação impedem que uma oferta desatualizada reduza a estimativa. Sem oferta aplicável, usa o saldo em aberto. Não consulta Serasa ou credores. Quitação simplificada requer valor efetivamente pago, data, forma de registro e confirmação; usa a operação contratual existente, distinguindo diferença negociada do caixa. Zero pago ou operações especiais permanecem no fluxo avançado. Novos campos opcionais `payoffOffer` e `archived` são preservados nos backups; cópias antigas permanecem válidas. Não fazer downgrade depois de usar os novos campos.

## UX10M12 — padronização de contas e cartões

- Finanças > Contas: status Ativa/Inativa; cadastro de novas carteiras de benefícios retirado. Carteiras existentes ficam em seção recolhida de manutenção, sem exclusão ou conversão automática. Saldo do topo exclui benefícios e contas inativas. Histórico e ajustes preservados.
- Finanças > Cartões de crédito: lista todos os ativos sem seletor, resumo da soma da disponibilidade individual dos cartões ativos, Adicionar cartão no topo, status Ativo/Inativo e bloco de limite. Ver detalhes concentra desativação, reativação e exclusão protegida. Adicionar (+) conserva os registros, pagamentos e correções. Cartões inativos mantêm compromissos e histórico. Nenhuma mudança de schema, dependência ou versão.

## UX10M11 — Dashboard financeiro simplificado e interativo

- Início em quatro blocos: saldo bancário atual e previsto no cartão com ondas/gradientes, Fluxo do ciclo original, Despesas por categoria e Próximos vencimentos. Mantém a receber/a pagar no período e aviso de previsão dos lançamentos, não descontando automaticamente faturas e parcelas em aberto. Retira ações rápidas, últimos lançamentos e detalhes duplicados de saldos, metas, orçamentos e dívidas do Início; os módulos de Finanças, Registros e Adicionar continuam acessíveis. Guia opcional permanece para primeira utilização.
- Gráfico em anel no Início usa as despesas bancárias classificadas dos indicadores, com ciclo compartilhado, pagas e previstas (padrão, concilia com Fluxo do ciclo) ou somente pagas. Seleção de grupo por filtro, fatia ou legenda; subcategoria em destaque exibe valor e percentual no contexto do grupo, incluindo Sem subcategoria. Todas as categorias com gastos registrados permanecem acessíveis, inclusive inativas e grupos de fatias menores; valores da legenda são exatos, geometria aproximada. Pagamentos de cartão classificados em Outros; não soma compras, transferências ou benefícios ao caixa. Explorar abre Indicadores e gráficos. Ocultar valores também oculta o gráfico e seus filtros.
- Próximos vencimentos: três linhas iniciais; Ver todos/Ver mais consulta em atraso e próximos 30 dias em blocos de dez, preservando os destinos existentes e sem somar fontes possivelmente correspondentes. Não altera fórmulas, histórico, schema, permissões, dependências ou versão. Layout responsivo com anel e legenda lado a lado quando possível, empilhados em espaço insuficiente/fonte ampliada.

## UX10M10 — valores dos limites sem rolagem horizontal

- Os blocos de limite de contas e cartões compartilham a apresentação corrigida: mede a largura natural dos três valores, usa fonte uniforme entre 12 e 15sp quando cabem lado a lado e empilha em largura insuficiente ou fonte ampliada. Texto sem ScrollView horizontal, truncamento ou ocultação de dígitos; permite quebra normal em condições extremas de acessibilidade. Mantém separadores, barra, cores, percentuais, valores e mensagens. Nenhuma mudança em cálculos, armazenamento ou outros usos de MoneyValue.

## UX10M9 — revisão pontual de contas e cartões

- Editar conta altera somente nome e limite (nos tipos elegíveis). Abertura, tipo, identidade e ajustes permanecem intactos. Orientação: “Para atualizar o saldo da conta, utilize a opção Ajustar saldo.” O cadastro inicial mantém saldo e data.
- Finanças > Cartões de crédito apresenta seletor, modalidade, bloco de limite compartilhado com contas, dias de fechamento e vencimento, edição e inclusão de cartões. Não apresenta botões de registro, abas de faturas/compras nem consulta manual de limite. A consulta anteriormente armazenada permanece no modelo e no backup, sem influenciar o resumo.
- Adicionar > Cartão de crédito: selecionar cartão, registrar compra ou fatura conforme modalidade, registrar pagamento ou corrigir registros do cartão. A correção conserva acesso a faturas, compras anteriores, antecipações e estornos de registros de pagamento, sem novo lançamento automático. A consulta de fatura já cadastrada permanece nesse fluxo. Início > Próximos vencimentos encaminha a fatura específica para Adicionar, respeitando formulário em andamento.
- O limite estimado deriva dos compromissos registrados e pagamentos, sem consulta bancária. Valores em centavos, excesso separado e barra limitada a 100%, sem crédito disponível em cartão desativado; limite zero sem percentual. Não foram modificados serviços financeiros, dependências, permissões, versão ou armazenamento.

## UX10M8 — utilização do limite da conta

- Em Finanças > Contas e carteiras > Ver detalhes, o bloco Limite da conta apresenta total, utilizado e disponível, três colunas com divisórias, barra proporcional e percentual textual. Em espaço estreito ou fonte ampliada, os valores são empilhados sem truncar dígitos. Saldo inicial e sua data permanecem no cadastro/edição, não na listagem. Limite não é repetido no cartão recolhido.
- Utiliza a posição de saldo atual do domínio, não a previsão: limite usado limitado ao contratado, excesso destacado separadamente, disponível nunca negativo. Conta desativada não disponibiliza crédito; abertura futura não presume utilização; limite zero não gera percentual. Carteiras sem suporte a limite não mostram o bloco. Mantidos previsão quando diferente, ajustes de saldo e ações protegidas. Nenhuma alteração de regras financeiras, armazenamento, versão ou outros módulos.

## UX10M7 — revisão pontual de contas e carteiras

- Cadastro comum sem seletor de tipo, texto de abertura ou Mais opções; nome, sinal (Saldo é), saldo inicial, data e Limite da conta (opcional) diretamente no formulário. Nova conta comum usa o tipo digital internamente; os tipos das contas existentes são preservados na edição. Ação secundária para cadastrar carteira de benefícios sem misturar seus recursos com os bancários; limite aparece somente para tipos elegíveis. Proteção da abertura após ajustes mantida.
- Resumo Saldo das contas com a frase Somente contas ativas. Cartões compactos com nome, saldo, limite quando informado e ações textuais Editar/Ajustar saldo; botões flexíveis que quebram linha em espaço reduzido. Ver detalhes reúne histórico, abertura, limite utilizado/disponível, previsão quando diferente e ações de desativação/exclusão protegida. Não há alterações em Ajustes, regras financeiras, backup, dependências ou versão.
- Por decisão do usuário, as próximas revisões são pontuais, com aprovação do escopo antes do patch e teste na Web em viewport de celular. A aprovação nativa e a publicação permanecem pendentes.

## UX10M6 — revisão final de experiência

- Lançamentos: mensagens junto aos campos essenciais, situação futura sugerida como pendente, duplicação explícita em Registros para novo lançamento independente com data de hoje e situação pendente; não copia séries, vínculos, pagamentos ou transferências. O Dashboard oferece acesso aos vencimentos identificáveis, sem efetivar pagamentos automaticamente.
- Proteção de alterações não salvas nos formulários comuns de lançamentos, transferências, contas, categorias, compras/faturas, cartões, dívidas e pagamentos, ajustes de saldo, orçamentos e metas. A confirmação de descarte não elimina registros existentes. Formulários avançados legados e simulações não foram abrangidos integralmente.
- Componentes compartilhados: rótulos acessíveis, mensagens por campo, estado de processamento, ações fixas quando há espaço e rolagem das ações em telas de altura reduzida ou fonte ampliada. Respeito à preferência de movimento reduzido; revisão de linguagem e apresentação das telas vazias. Validação real de TalkBack, teclado, temas e dimensões ainda necessária.
- Guia inicial opcional na tela Início para bases sem atividade financeira; preferência local de dispensa armazenada fora do snapshot e do backup, sem alterar dados financeiros nem exigir cadastro. Backup externo criptografado em destaque e manutenção local/destrutiva recolhida em gerenciamento avançado; proteções e criptografia existentes preservadas.
- Sem mudança de versão, dependências, permissões Android ou esquema financeiro. Validação nativa e geração de APK/AAB permanecem pendentes.

## UX10M5 — planejamento e relatórios

- Orçamentos: acompanhamento, inclusão e edição diretamente na página, sem repetir uma lista em modal. Limite, gasto, valor disponível/excedido e risco de previsão em destaque; detalhes e exclusão recolhidos. Mantida consulta de períodos históricos com dia de início diferente do período atual. Cópia voluntária para o próximo período continua atômica e não substitui limites existentes; não foi criada recorrência automática. A lista cresce sob solicitação em blocos de 20. Orçamentos continuam considerando despesas bancárias registradas, não compras e compromissos em aberto separadamente; regras de hierarquia preservadas.
- Metas: lista direta, novo cadastro exige nome e valor-alvo; tipo padrão Outra meta, prazo e aporte planejado opcionais. Valor já guardado opcional na criação gera contribuição informativa na data inicial junto com a meta, em uma única operação de persistência; edição não permite repetir esse registro. Sem movimentar contas. Registro de contribuição, retirada, histórico, edição e exclusão preservados. Lista em blocos de 20; formulários de meta e contribuição com rodapé fixo.
- Planejamento: previsão dos lançamentos aberta diretamente com seis períodos iniciais, alternativas de 3/6/12, saldo final identificado como parcial quando necessário, primeiro período negativo com abertura conhecida, faturas e parcelas em aberto separadas. Simular mudanças é opcional e não grava dados. Inclusão de compromissos adicionais continua explícita para evitar duplicar despesas já cadastradas. Gráfico e detalhes por período, compromissos e comparação base/simulado preservados. Não presumir receitas ou dívidas não cadastradas.
- Indicadores: quatro consultas (receitas/despesas, onde gastei, evolução dos saldos, compromissos), período inicial de um ciclo, filtros e comparativos detalhados preservados. Comparação textual local de recebimentos e pagamentos registrados com o período anterior equivalente; não interpreta diferenças como mudanças de comportamento nem presume períodos completos.
- PDF: Resumo financeiro seleciona somente resumo; Extrato detalhado seleciona resumo e movimentos, incluindo pendências fora do período. Demais seções por seleção explícita; revisão, autorização, aviso de privacidade e compartilhamento nativo preservados. PDF permanece não criptografado e exclusivo do Android. Ajustes de saldo ficam na seção opcional Contas e benefícios.
- Simulador habitacional: perguntas de renda e capacidade mais claras, prazo em meses acompanhado da equivalência em anos/meses, ações de avançar e simular no rodapé fixo. Resultado destaca valor financiado, prestação inicial, entrada própria informada e custos, limite e recursos adicionais; detalhes de juros/encargos e gráfico ficam sob demanda. Comparação SAC/Price, cronogramas, cálculo de capacidade, parâmetros e regras oficiais preservados. Sem alterações de dependências, permissões, formato de armazenamento ou versão. Validação Android permanece pendente.

## UX10M4 — simplificação financeira

- Dívidas: três opções mais comuns em destaque (empréstimo parcelado, dívida em aberto e consignado), tipos legados preservados em Outros tipos de dívida. Parcelas e vencimento abertos inicialmente para contratos parcelados; detalhes técnicos e data de referência em Mais opções. Rodapé fixo. Pagamento seleciona parcela pendente, sugere seu valor em aberto e permite informar abatimento somente quando conhecido. Sem abatimento informado, registrar pagamento sem reduzir o saldo devedor de referência. Desconto em folha continua sem nova baixa bancária; não presumir principal. A lista paginada permite selecionar as parcelas que não aparecem nos primeiros atalhos. Operações contratuais e antecipações mantêm suas regras.
- Contas: editar e ajustar saldo diretamente no cartão; contas desativadas recolhidas por padrão; benefícios exibidos quando houver carteira ativa. Ajuste de saldo de hoje registra evento próprio com ID, data, saldo antes, saldo informado, diferença assinada e motivo. Considera movimentos efetivados de todos os módulos. Exige revisão explícita, conta ativa com abertura válida, revisão consistente e persistência antes do Redux. Não modifica a abertura nem os lançamentos, não cria receita/despesa ou categoria. Correções posteriores de movimentos antigos podem mudar o saldo: reconferir e, se necessário, registrar outro ajuste. Contas com ajustes não podem ser excluídas nem ter tipo, data e saldo inicial alterados. Histórico no cartão; extrato detalhado lista valores sem motivo livre ou ID. Limpeza financeira remove também ajustes; backup anterior à limpeza preserva o histórico.
- Categorias: no cadastro convencional de receitas e despesas, seletor permite criar categoria principal ou subcategoria elegível e selecionar o registro após persistir. O cadastro de categoria é independente do lançamento, inclusive se este for cancelado. Sugestão por descrição exata normalizada somente se os registros pagos de mesmo tipo tiverem uma classificação inequívoca ainda disponível; confirmação explícita. Favoritos, frequência e validação de hierarquia mantidos. Criação dentro dos formulários de outros módulos permanece pendente.
- Snapshot v3 recebe `Account.balanceAdjustments` opcional, validado e preservado em backups; versões antigas sem o campo continuam aceitas na nova versão. Não fazer downgrade após gravar ajustes: binários anteriores podem não reconhecer o histórico. Sem alteração de dependências, permissões ou versão. Validação visual Android pendente.

## UX10M3 — navegação e utilização diária

- Início, Registros, Adicionar, Finanças e Ajustes; Finanças concentra contas, cartões, dívidas, planejamento e relatórios. Ajustes conserva configuração, segurança e histórico de receitas detalhadas quando existente. Visão analítica completa permanece em Indicadores e gráficos.
- Adicionar abre cadastro comum de despesa/receita, transferência, atalhos de cartão conforme modalidade e pagamento de fatura, e novo contrato de dívida. Reutiliza os formulários e serviços de gravação existentes. Mais opções recolhe repetição e observação; conta única ou padrão ativa pode ser sugerida; data futura exige pendência; salvar permanece no rodapé.
- Dashboard destaca previsão de saldo dos lançamentos, pendências de recebimentos/pagamentos e compromissos em aberto com faturas e parcelas diretas de dívidas, separadamente. A previsão não desconta automaticamente esses compromissos; usar Planejamento para a análise integrada. Registros usa filtros independentes de tipo e situação, sem perder filtros avançados.
- Exclusão de conta com referências financeiras é bloqueada; a desativação segue restrições existentes. Exclusão sem vínculos grava antes de publicar no Redux; revisão obsoleta e falha de gravação não removem registros. Sem alteração de esquema, versão ou dependências.
- Ainda pendentes: confirmação de abandono de formulário, atalhos para itens específicos de vencimentos, criação de categoria no lançamento, demais simplificações UX10M4–M6 e validação visual/funcional Android.

## UX10M2 — controle simplificado de cartões de crédito

- Adicionar → Cartão de crédito abre diretamente o mesmo componente de cartões usado nos Ajustes, sem mudar de aba. Seleção única de cartão (quando houver mais de um), resumo de limite, ação Editar cartão, registro conforme modalidade, faturas e pagamentos; navegação compacta do mês por setas com alvos fixos. Não há mais a divisão redundante Compras e faturas/Meus cartões. Compras anteriores permanecem disponíveis quando existirem.
- Novos cartões começam em **Por fatura**; cartões anteriores sem preferência explícita continuam **Por compra**. Nome, limite, dias de fechamento e vencimento, modalidade e situação são editáveis; exclusão exige confirmação e ausência de compras, faturas e pagamentos. Inativação preserva consultas e pagamentos. Dias de cartões com compras detalhadas continuam protegidos, pois as parcelas anteriores ainda dependem do ciclo nominal. Faturas consolidadas conservam datas próprias e permitem alterar os dias para novas faturas quando não houver compras detalhadas.
- Por fatura: mês do vencimento, total positivo em centavos, datas sugeridas pelo cartão. Salva compromisso sem criar despesa bancária; o pagamento existente é a única saída de caixa. Uma fatura consolidada por cartão/mês; não pode coexistir com compras ou parcelas desse mês, inclusive ciclos originais de parcelas antecipadas. Se já cadastrada, oferecer consulta/edição, não uma segunda fatura. Após pagamento, corrigir primeiro o registro de pagamento para alterar ou excluir a fatura; pagamento segue a regra anterior de data igual ou posterior ao fechamento. Por compra: mantém cálculo de parcelas, antecipações, edição e categorização anteriores.
- Alternar modalidade não altera histórico. Em Por fatura, converter explicitamente um registro de parcela única que represente todo o ciclo, sem outros itens nem antecipações; preservar ID, valor, datas, referências e pagamentos (sem nova saída de caixa). Não inferir pelo nome. Se houver vários itens, manter detalhamento e iniciar controle simplificado em outro mês sem vínculos.
- Limite disponível estimado usa somente compromissos registrados e pagamentos. Campo opcional de limite utilizado consultado no banco, com data de consulta, exibido separadamente e não ajustado automaticamente. Não altera caixa nem planejamento. Indicadores e PDF distinguem faturas consolidadas de compras categorizadas; totais informados não entram em atalhos de categorias. Projeções consideram o compromisso segundo as regras já existentes.
- Compatibilidade: novos campos opcionais `controlMode`, `reportedUsage` e `consolidatedInvoice` no snapshot v3. Fatura consolidada reutiliza a infraestrutura de parcelas/pagamentos, sem apresentar uma compra fictícia no histórico. `purchaseDate` interno usa a referência mais antiga entre hoje e fechamento; não representa uma data de compra. Backups antigos preservados; novos backups exigem versão com suporte aos campos. Não instalar versão anterior sobre a base atualizada. Sem mudança de dependências, permissões, versão ou motor habitacional. Validação Android pendente.

## UX10M1 — simplificação das receitas e ajustes Android

- Novos salários (adiantamento e pagamento final), décimo terceiro, férias e outros créditos usam Adicionar → Receita. Valor líquido, categoria, conta, data, situação e recorrência; não exige empregador, holerite, desconto, regime nem benefício. Recorrências de salário já criadas continuam nos Lançamentos, sem conversão.
- A opção específica foi retirada dos fluxos de cadastro. Composições antigas mantêm seu modelo, identificadores e contabilização. Apenas quando houver registros, Ajustes → Dados e segurança → Histórico de receitas detalhadas permite consultar, corrigir e confirmar recebimentos anteriores; não cria novas composições. Não há migração destrutiva nem alteração do esquema de backup. Coincidência exata de nova receita (conta/data/valor) com lançamento ou crédito detalhado não informativo pede confirmação; não prova duplicidade.
- Recorrência mensal comum permite selecionar o último dia do mês, com data inicial correspondente. Âncora existente preserva o dia 31 em meses curtos para séries abertas, inclusive após backup; série finita tem datas calculadas na criação. Edição individual não propaga data/valor. Mudança coletiva de data redefine a âncora, conforme comportamento existente.
- Consignados continuam no módulo Dívidas, sem segunda baixa bancária quando descontados em folha. Benefícios são opcionais em contas/carteiras; sem alteração das regras financeiras. Capacidade habitacional sugere salário líquido do ciclo (Salário, Adiantamento salarial e Pagamento mensal) quando não houver composição anterior selecionada; exclui benefícios, transferências e extras, nunca infere bruto. Composição anterior e lançamentos não são somados automaticamente; usuário revisa ambos.
- Cabeçalho do ciclo compartilhado nas telas Início, Registros e relatórios dependentes do ciclo, abrevia mês completo e preserva datas personalizadas. Valor monetário em linha única nos cartões do painel, resumo dos registros e legenda do gráfico, com rolagem horizontal quando necessário. Validação visual nativa pendente.

## UX10 — evolução visual

### UX10K3 — Personalização e integração complementar (candidata a validação local)

- Base UX10K2: 317/317 testes e 249 arquivos confirmados pelo desenvolvedor. Personalização de categorias principais e filhos com 12 cores predefinidas, 22 ícones permitidos, favoritos e ordem inteira opcional 0–9999; valores menores primeiro dentro do grupo e desempate por nome/ID. Preferências opcionais são persistidas no snapshot v3, sem sobrescrever cadastros. Limpar cor/ícone/ordem retorna ao padrão. Seletores apresentam favoritos e até cinco mais utilizados, com busca e caminhos completos; frequência de lançamentos/créditos efetivados e compras registradas até hoje, sem transferências ou pagamentos derivados.
- Indicadores: visão de categorias e detalhamento por grupo, incluindo lançamentos sem subcategoria. Mesma seleção de ciclos/contas/situação; compras de cartão em visão separada. Cores escolhidas aplicadas à legenda/anel, seletores e indicação nos lançamentos; ícones personalizados não substituem ícones técnicos de transferência/fatura/dívida.
- Revisão 2 do catálogo de filhos acrescenta somente Horas extras, Bonificações e Comissões sob Renda extra para manter o agrupamento anterior das receitas complementares; total padrão 29 grupos e 177 filhos (206). Revisão 1 recebe somente os três novos IDs; nenhuma categoria excluída anterior é restaurada automaticamente. Backup legado validado antes da migração.
- Novos recebimentos identificáveis recebem referência estável `IncomeReceipt.categoryId` opcional; quando o filho adequado não está ativo, utiliza-se o grupo técnico, sem inferir pelo texto. Salário com dois pagamentos recorrentes usa Adiantamento salarial e Pagamento mensal; holerite com crédito único usa Pagamento mensal; holerite com múltiplos créditos não presume seus papéis. Reembolso genérico permanece em Reembolso; benefícios e registros Já lançado mantêm o comportamento anterior. Créditos antigos sem classificação explícita mantêm o grupo original; novos vínculos persistidos são protegidos e podem ser reclassificados explicitamente, sem alteração dos valores, datas, pagamentos ou saldo. Não restaurar backup com novos campos em versão anterior.
- Sem mudança de versão, fórmulas financeiras, permissões ou dependências. A aprovação técnica não conclui os testes manuais UX10I/J/K1/K2/K3 nem a validação nativa. Documentação permanece consolidada em cinco Markdown.

### UX10K2 — Hierarquia de categorias e subcategorias (tecnicamente aprovada; interface pendente)

- Base UX10K1 com 309/309 testes e 246 arquivos confirmados pelo desenvolvedor; validações visuais da UX10J e UX10K1 diferidas com autorização. 29 categorias principais e 174 subcategorias padrão (203 cadastros em base nova, sem personalizações), com IDs estáveis. Mantidos os registros e nomes/IDs dos grupos existentes; não inferir subcategorias para lançamentos históricos.
- Hierarquia de dois níveis por `parentId` opcional na entidade Category; lançamento, compra, orçamento, parcela ou modelo de recorrência continuam usando um único `categoryId` (grupo ou filho). Migração revisionada após hidratação/restauração; não recria grupos apagados e não reativa cadastros existentes. Filhos padrão são criados somente sob grupos existentes compatíveis, inclusive equivalentes personalizados; sob pais inativos nascem inativos. A restauração voluntária dos padrões de grupos e filhos é separada.
- Ajustes > Categorias: busca por grupos e filhos, expansão, cadastro/edição, inativação, reativação, exclusão protegida e restauração de subcategorias. Inativar o grupo inativa seus filhos; reativar o grupo não reativa os filhos automaticamente. Excluir grupo exige remover/tratar os filhos. Mudança de pai é permitida para filho sem vínculos e com destino compatível ativo. Nomes equivalentes são bloqueados no mesmo pai/tipo sobreposto.
- Reclassificação explícita de todos os vínculos de uma subcategoria para um grupo/filho ativo compatível, com revisão e confirmação, persistida atomicamente antes da atualização do Redux. Inclui efetivados, séries futuras, compras e orçamentos; conflitos de ciclos de orçamento bloqueiam a operação. Não altera valores, datas, pagamentos, parcelas ou contratos; a origem permanece cadastrada até exclusão voluntária sem vínculos. Não há realocação silenciosa.
- Seletores hierárquicos pesquisáveis em lançamento, edição em lote, compras, filtros e orçamentos. Indicadores sem filtro agrupam despesas e compras por grupo principal; selecionar o grupo detalha a distribuição sem dupla contagem. Orçamento de grupo inclui filhos; limites de filho são independentes, não aditivos. PDF usa o caminho da classificação sem expor IDs. Os créditos automáticos de salários/receitas e os pagamentos de fatura/dívida preservam seus IDs técnicos e o regime de caixa.
- UX10K3: cores/ícones, favoritos, ordenação, melhorias de detalhamento e integração complementar. Não houve mudança de dependências, permissões, versão do aplicativo ou fórmula habitacional. Backups anteriores são aceitos; não restaurar os novos em versões antigas sem suporte à hierarquia. Cinco Markdown mantidos. Validações manuais e Android ainda pendentes.

### UX10K1 — Catálogo e gerenciamento seguro das categorias principais

- A UX10J teve 302/302 testes aprovados no ambiente do desenvolvedor e manifesto de 242 arquivos; validações visuais, cronograma Price, projeção habitacional e revisão geral dos ajustes continuam pendentes por limite temporário de anexos. A continuidade foi autorizada sem fechar esses cenários.
- Catálogo de 29 categorias principais (12 anteriores e 17 novas). Mantidos os IDs e os nomes originais, incluindo Assinaturas, Renda extra, Reembolso e Outros. A revisão 1 do catálogo expande uma única vez os dados ativos e backups legados restaurados, sem sobrescrever, reativar ou recriar categorias originais ausentes. Nomes equivalentes por caixa, acentos, espaços e tipo sobreposto são preservados. A restauração voluntária de padrões acrescenta somente os ausentes.
- Ajustes > Categorias: separação de despesas e receitas, busca, estados ativo/inativo, criação, edição de nome/tipo quando permitido, inativação/reativação, exclusão sem vínculos e restauração voluntária. A edição usa FinancialFormSheet. Categorias técnicas Outros, Salário, Renda extra e Reembolso têm proteção contra exclusão, inativação e mudança de tipo. Renomear mantém a identidade. Exclusão de categoria vinculada não reclassifica automaticamente lançamentos. A operação é gravada antes da confirmação no Redux; transações, recorrências, compras e orçamentos não são reescritos.
- Etapa incremental: UX10K1 não disponibiliza subcategorias, favoritos, ícones/cores personalizados, ordenação manual ou reclassificação coletiva. A hierarquia, a migração de filhos e a integração de filtros, relatórios, orçamentos, PDF e salários serão tratados em etapas seguintes antes da publicação. Nenhuma nova dependência ou alteração na versão 1.1.6.


- UX10A: Design System; UX10B: Dashboard; UX10C: Lançamentos; UX10D: Adicionar e formulários; UX10E/E2: Salários e receitas. Histórico de aprovação registrado em [Validação](VALIDACAO.md).
- UX10F (aprovada no escopo técnico e visual): contas, cartões, compras, faturas, pagamentos e antecipações; hierarquia visual de saldos e estados, cartões de informação, botões com ícones, formulários com título fixo e área rolável; botão Adicionar circular com 56 unidades lógicas de diâmetro, área do ícone de 60, símbolo de 32 com traço 4. A cor, a posição, o rótulo acessível e os demais itens do menu permanecem.
- O componente `FinancialFormSheet` compartilha o padrão de `SalaryFormSheet` validado na UX10E2, mantendo a API anterior. Nenhuma alteração em cálculos, persistência, entidades, dependências, permissões ou versão.
- Documentos consolidados em cinco arquivos Markdown; o gerador do manifesto usa separador de caminho portátil. Nenhuma publicação nesta etapa.

### UX10G — Dívidas (aprovada no escopo técnico e visual disponível)

- Resumo com saldo devedor destacado, parcelas diretas e parcelas em folha separadas, filtros e estado vazio contextual; cartões de contrato com saldo, estado, progresso desde o saldo de referência e próxima parcela com vencimento explícito. Mantidas as distinções de dívida negativada, contrato sem cronograma, quitação e contrato revisado.
- Cadastro, edição/exclusão, pagamento/correção, antecipação, amortização/quitação/renegociação e simulações com cabeçalho fixo, fechamento e rolagem interna via `FinancialFormSheet`. Destaque monetário, situação das parcelas e histórico, seletores de conta para operações extraordinárias, cartões de prévia e resultados das simulações. A confirmação das operações e a seleção explícita de conta continuam necessárias. Não há alteração nas fórmulas, validações de domínio, persistência ou integrações bancárias.
- Gerador do manifesto ignora patches e listas auxiliares UX na raiz por padrão específico, sem remover arquivos do disco; dois testes exercitam o gerador em pastas temporárias e conferem caminhos, hashes e regeneração. Não foram adicionados documentos Markdown. Versão e dependências permanecem inalteradas.

### UX10H — Relatórios, gráficos e metas (aprovada no escopo técnico e visual disponível)

- Menu Relatórios prioriza os acessos aos módulos, preservando visão geral, seleção de ciclo e filtros. Indicadores de receitas e despesas em cartões compactos, valores tabulares e seleção de ciclos destacada; distribuição por categorias, saldo negativo, dados indisponíveis e percentuais de progresso preservados. Nenhuma mudança nas fórmulas ou no agrupamento de despesas.
- Orçamentos e metas: estados vazios contextualizados, valores principais destacados, barras de progresso com percentuais explícitos, formulários compartilhados de cadastro, edição e contribuições, com título fixo, fechamento e rolagem. Confirmações e regras de gravação mantidas. Contribuições e retiradas de metas permanecem informativas, sem movimentação bancária.
- Planejamento: comparação gráfica dos saldos base e simulado por ciclo, sem alterar a projeção existente; cenários alternativos recolhíveis e cartões de resumo. Valores negativos e posições parciais mantêm sinal e advertências. Nenhuma simulação persiste dados.
- Extrato PDF: formulário e prévia com título fixo e advertência de privacidade; exportação continua exclusiva do Android. Web e outras plataformas exibem a limitação em vez de tela vazia. A proteção de revisão dos dados e revogação da autorização de compartilhamento não foi removida. Sem nova geração de PDF na Web, dependências ou permissões.
- Correção do título duplicado de Dívidas e empréstimos, mantendo o subtítulo. Documentação mantém cinco Markdown. Sem mudança de versão, entidades, persistência, regras de domínio ou simulador habitacional.

### UX10I — Simulador habitacional (aprovada com ressalvas no escopo visual disponível)

- Simulador em três etapas com cabeçalho fixo, progresso de navegação, fechamento explícito, corpo rolável e ações inferiores fixas; preservados retorno nativo por etapa, validação e invalidação de resultados. Cartões de enquadramento, renda, capacidade, valor financiado e limites; resultados SAC/Price com primeira, última e maior prestação, total das prestações e juros em destaque. Mantidas advertências de estimativa, cotas, recursos próprios, custos e cronograma. Planejamento da entrada e capacidade pelo orçamento reutilizam cartões de valores.
- Removido título duplicado no acesso Minha casa própria. Gráfico circular de despesas usa anel contínuo para uma categoria e amostras sobrepostas com recorte circular para múltiplas categorias. Totais, agrupamentos e percentuais da legenda permanecem inalterados; gráfico de múltiplas categorias continua aproximado.
- Sem mudança nas regras públicas embarcadas, serviços de domínio, fórmulas, persistência, dependências, versão ou autorização de PDF. Sem novo Markdown; detalhes em [Simulador habitacional](SIMULADOR_HABITACIONAL.md).

### UX10J — Ajustes e correções complementares (candidato a validação)

- Corrigida a mensagem da capacidade mensal: desconhecida, zero confirmado e valor informado têm textos distintos, preservando o menor limite calculado pelo domínio.
- Cotas de financiamento apresentam o estado existente e a cota máxima de referência em texto separado; percentuais iguais não são repetidos. Limites desconhecidos não são inferidos.
- Cartões monetários do simulador preservam valores longos em uma linha; cronograma com seis parcelas por página e navegação direta à primeira e à última página. Mantidos amortização, juros, encargos, prestação e saldo devedor sem recomputação.
- UX10K — ampliação e gerenciamento de categorias/subcategorias: escopo conceitual aprovado; implementação somente após validação UX10J. A revisão integrada, o APK e a publicação permanecem posteriores e não fazem parte da entrega atual. Nenhum Markdown adicional.

## Registros históricos das etapas 01 a 09B

---

**Origem histórica:** `ETAPA_01A_DADOS.md`

# Etapa 01A — Manutenção de dados (candidato a teste)

Base: Finanças em Dia 1.1.6. Sem alterações de versão, identificador, assinatura, dependências ou permissões.

## Alterações
- Exclusão de todos os lançamentos, preservando contas, saldos iniciais, categorias, ajustes e proteção do dispositivo.
- Uma cópia de recuperação interna, criada ou substituída por confirmação explícita. Pode ser criada antes da limpeza parcial, restaurada ou excluída separadamente. Não inclui PIN/hash ou credenciais. A restauração substitui os registros (sem mesclagem) e preserva o bloqueio atual.
- Restauração de fábrica redefine dados e ajustes, exclui a cópia interna e tenta limpar o PIN e lembretes. A interface informa falhas de limpeza de serviços do dispositivo.
- Escritas serializadas; snapshots substituídos no Redux após gravação; invalidação de persistências antigas pendentes. SQLite mantém o banco e a tabela de dados originais e adiciona uma tabela separada. Web mantém a chave existente e acrescenta uma chave de recuperação.
- Validação de formato de recuperação, versão, integridade estrutural e referências básicas; nenhuma restauração silenciosa de dados incompatíveis.

## Limites e riscos
- A cópia interna não é um arquivo portátil, não tem criptografia adicional e não substitui backup externo. A perda do aparelho ou desinstalação pode apagar a cópia. A configuração de backup do próprio sistema operacional deverá ser revisada antes do release.
- Reset de fábrica apaga a cópia interna por segurança, inclusive quando ela já existia. A limpeza não é uma promessa de apagamento forense de mídia/WAL/backups do sistema.
- SQLite usa transação exclusiva para redefinir snapshot e excluir cópia. AsyncStorage Web não oferece transação entre chaves: remove a cópia antes de gravar o reset; se essa gravação falhar, os dados ativos anteriores permanecem, mas a cópia pode ter sido excluída.
- A exportação/importação de arquivos externos (preferencialmente protegidos por criptografia autenticada) será uma etapa independente. Nenhuma funcionalidade financeira fora do escopo foi implementada.
- Não executar testes destrutivos com dados reais. Não publicar esta entrega sem testes de integração e revisão do AAB/manifesto. O número de versão permanecerá 1.1.6 até definição do release.

## Validação local executada
- `node node_modules/typescript/bin/tsc --noEmit --pretty false`: sem erros.
- `node --test tests/data-maintenance.test.cjs`: 4 testes aprovados. Inclui integração Redux com repositório, notificações e segurança simulados; não testa módulos nativos reais.

## Roteiro manual em ambiente de teste (não produção)
1. Usar um dispositivo/emulador dedicado, com a versão publicada e dados fictícios: contas, saldo inicial positivo/negativo, categorias, lançamentos únicos, parcelas, recorrências finitas e abertas, pendências, PIN e lembretes.
2. Instalar a atualização de teste sobre a anterior, sem desinstalar; comparar saldos, IDs, contagens, configurações, bloqueio e dados históricos.
3. Em Ajustes > Dados do aplicativo, criar cópia; conferir data, reiniciar o app e confirmar que a cópia continua disponível.
4. Apagar somente lançamentos com criação de cópia; verificar zero lançamentos, inclusive recorrências futuras, e preservação dos cadastros, saldos iniciais, PIN e configurações. Reiniciar e verificar novamente.
5. Restaurar cópia, confirmar substituição; comparar os dados fictícios com a origem e validar o PIN. Verificar notificações e navegação entre ciclos.
6. Cancelar operações de limpeza e restauração; conferir que não modificam os registros. Excluir somente a cópia; confirmar que os dados ativos permanecem.
7. Criar outra cópia; executar restauração de fábrica. Confirmar cadastros padrão, ausência de lançamentos, bloqueio, lembretes e cópia. Reiniciar e conferir novamente.
8. Validar instalação nova e ausência de regressão em Android, iOS e Web. Validar falhas de armazenamento, interrupção em segundo plano e erros de serviços nativos.

## Google Play
- Requisitos de API: https://support.google.com/googleplay/android-developer/answer/11926878 — para atualizações de apps Android móveis, API 36 ou superior conforme regra vigente desde 31/08/2026.
- Dados sensíveis: https://support.google.com/googleplay/android-developer/answer/10144311
- Segurança dos dados: https://support.google.com/googleplay/android-developer/answer/10787469
- Acesso a arquivos via seletor do sistema (para etapa externa): https://developer.android.com/training/data-storage/shared/documents-files
- Antes do release: verificar target SDK efetivo, permissões, declaração financeira, segurança dos dados e política de privacidade; confirmar assinatura e versionCode; validar requisitos de bibliotecas nativas e executar testes internos de atualização. A aprovação da Google Play depende da análise da versão final.

---

**Origem histórica:** `ETAPA_01B1_BACKUP_WEB.md`

# Etapa 01B1 — Backup portátil protegido (Web)

Base: versão 1.1.6 com patch 01A aplicado. Entrega candidata a teste, sem alteração da versão, dependências, permissões, assinatura, identificador ou esquema de armazenamento.

## Escopo
- Ajustes > Dados do aplicativo > Backup externo: exportação e importação na Web (Chrome/Edge atuais em localhost ou HTTPS).
- Cada exportação gera uma chave aleatória independente de 256 bits (64 caracteres hexadecimais). O usuário deve guardá-la separadamente antes de iniciar o download. O arquivo `.fedbackup` não contém a chave nem credenciais/PIN do dispositivo. A perda da chave impede a recuperação; não há servidor nem recuperação de chave.
- A importação valida arquivo, chave, versão e estrutura antes de mostrar a quantidade de registros e pedir confirmação explícita de substituição. Não há mesclagem. O bloqueio atual e a cópia interna são preservados. A gravação reutiliza a fila de persistência da 01A.
- Limite de 16 MiB de conteúdo original e 24 MiB de arquivo externo. O navegador gerencia o destino; a interface confirma apenas que solicitou o download, não que o arquivo foi salvo.
- A criptografia protege o arquivo externo, não altera a proteção da base local ou da cópia interna 01A. A chave e o conteúdo descriptografado não são armazenados deliberadamente em arquivos, logs ou preferências. Não é garantia de limpeza forense da memória ou de proteção contra software malicioso no dispositivo.

## Formato interoperável v1
JSON: `format` = `financas-em-dia.backup`, `version` = 1, `algorithm` = `AES-256-GCM`, `sealed` = Base64 de IV aleatório (12 bytes) + ciphertext + tag (16 bytes). AAD UTF-8: `financas-em-dia.backup:1:AES-256-GCM`. O payload é o JSON UTF-8 de LocalRecoveryBackup validado (formato 1, snapshot 3). A chave é externa ao arquivo. Implementação Web usa Web Crypto, sem algoritmos criptográficos próprios.

## Validação
- TypeScript: sem erros.
- `node --test tests/data-maintenance.test.cjs tests/portable-backup.test.cjs`: 7 testes aprovados, incluindo round trip de Unicode com criptografia real, interoperabilidade Node AES-GCM, adulteração, chave incorreta, versão/tamanho inválidos, rejeição de snapshot inválido autenticado, restauração externa com preservação de bloqueio e cópia interna e falha de persistência simulada.
- Testes não substituem execução real no navegador ou integração nativa. Não usar dados reais nesta etapa.

## Roteiro manual Web
1. Criar dados fictícios (contas, categorias, lançamentos recorrentes e parcelados). Exportar, guardar a chave fictícia e confirmar que o arquivo foi salvo.
2. Validar cancelamento da seleção, chave incorreta, arquivo adulterado e cancelamento após a prévia; conferir que os dados ativos permanecem.
3. Alterar dados fictícios, importar o arquivo original e confirmar substituição; conferir registros, saldos, bloqueio e cópia interna. Recarregar e conferir persistência.
4. Testar fluxos com PIN, tema escuro e tela estreita. Não compartilhar o arquivo ou chave com terceiros durante os testes.

## Pendências antes da publicação
- A interface de backup externo permanece oculta no Android/iOS. A etapa 01B2 deverá integrar módulos Expo compatíveis de seleção/gravação/compartilhamento de arquivos, validar criptografia nativa interoperável e fluxo com bloqueio ao retornar do segundo plano. O acesso ao registro npm neste ambiente falhou; nenhuma nova dependência foi adicionada nem simulada para passar no TypeScript.
- Google Play: revisar permissões do manifesto/AAB final, segurança dos dados, política de privacidade e declarações de funcionalidades financeiras. Usar seletor do sistema, sem acesso amplo ao armazenamento e sem envio automático. Verificar configuração de backups do sistema. Verificar requisitos de publicação aplicáveis na data do release. Revisar requisitos de exportação de criptografia no iOS antes de eventual publicação.
- Referências: https://developer.android.com/training/data-storage/shared/documents-files ; https://support.google.com/googleplay/android-developer/answer/10787469 ; https://support.google.com/googleplay/android-developer/answer/10144311 ; https://docs.expo.dev/versions/latest/sdk/document-picker/ .
- Não publicar sem testes de regressão com atualização sobre versão publicada e validações pendentes da 01A.

---

**Origem histórica:** `ETAPA_01B2A_CRIPTOGRAFIA_NATIVA.md`

# Etapa 01B2A — Núcleo criptográfico nativo

Base: versão 1.1.6 + 01A + 01B1. O formato de backup v1 permanece inalterado. As constantes e a validação do envelope são compartilhadas pela Web e pelo adaptador nativo, com limite de 16 MiB de payload e 24 MiB de arquivo. O adaptador usa a API AES-GCM do expo-crypto 57 existente (chave aleatória de 256 bits, IV de 12 bytes, tag de 16 bytes e AAD idêntica à Web). Não implementa algoritmos criptográficos próprios. A interface nativa permanece desabilitada até concluir a integração de arquivos.

A adaptação localizada dos tipos AES contorna a perda de membros herdados nas declarações Expo resolvidas pelo moduleSuffixes do projeto. Nenhuma alteração em node_modules, no tsconfig, nas permissões, no armazenamento ou no identificador do aplicativo.

## Validação
- `npm run typecheck`: sem erros.
- `node --test tests/data-maintenance.test.cjs tests/portable-backup.test.cjs tests/native-portable-backup.test.cjs`: 10 testes aprovados. Os três novos testes usam o wrapper AES e o backend Web reais do expo-crypto no Node, com adaptação do registro de módulos. Não executam Android/iOS nem validam a ponte nativa. Testam ida e volta com Web, Unicode, chave independente, adulteração, chave incorreta, versão/tamanho e payload inválido autenticado.
- O acesso ao registro npm falhou com EAI_AGAIN. Instalar os módulos de arquivos compatíveis com SDK 57 no ambiente de desenvolvimento antes da próxima entrega; conferir package.json e package-lock.json e não atualizar o SDK automaticamente.

## Pendências 01B2B
- Integrar expo-document-picker, expo-file-system e expo-sharing. Seleção e compartilhamento iniciados pelo usuário, sem permissões amplas de armazenamento ou envio automático.
- Preservar o bloqueio do aplicativo quando o seletor ou compartilhamento coloca o aplicativo em segundo plano. Não persistir chave nem conteúdo descriptografado para retomar a operação. Testar retomada, cancelamento e limpeza de temporários.
- Validar interoperabilidade Web/Android/iOS em dispositivos, incluindo importação de arquivos inválidos, PIN, biometria e persistência. Revisar permissões e declarações de privacidade e criptografia antes de publicação. Esta entrega não autoriza publicação.

Referências: documentação Expo Crypto, DocumentPicker, FileSystem e Sharing (SDK 57); https://developer.android.com/training/data-storage/shared/documents-files .

---

**Origem histórica:** `ETAPA_01B2B_BACKUP_ANDROID.md`

# Etapa 01B2B — Backup externo Android

Base: 1.1.6 + etapas 01A, 01B1, 01B2A e patch de estabilização. Escopo de produto: Android. Não altera package.json, package-lock.json, versão, assinatura, identificador, banco, formato v1 ou algoritmo criptográfico. As correções de dependências executadas pelo usuário devem ser preservadas.

## Fluxo e segurança
- Ajustes > Dados do aplicativo > Backup externo: gerar chave aleatória de 256 bits, guardá-la separadamente sem sair da tela, e confirmar o compartilhamento. O arquivo .fedbackup contém somente o envelope criptografado; não inclui chave ou PIN. O destino é escolhido pelo usuário no menu Android. O retorno do compartilhamento não comprova que o destino salvou o arquivo; o usuário deve conferir. A disponibilidade de um destino que salve arquivos depende dos apps instalados. Não há envio automático pelo Finanças em Dia.
- Importação via ACTION_OPEN_DOCUMENT (expo-document-picker), arquivo único, sem cópia automática. Aceita URI content:// e leitura somente de documentos com tamanho determinável, até 24 MiB, em blocos de até 256 KiB. Provedores que não oferecem acesso por descritor/seek podem exigir que o usuário salve antes uma cópia local. O original não é modificado nem removido. A estrutura é validada antes de reter o envelope; autenticidade e snapshot são validados com AES-GCM e chave antes de exibir a prévia. A confirmação explícita substitui os dados, sem mesclagem, preservando bloqueio e cópia interna.
- O bloqueio de PIN/biometria existente não é suspenso. A saída do aplicativo invalida os resultados assíncronos para a interface e remove chave/prévia do estado visual. Após retornar do seletor, desbloquear e abrir Ajustes > Continuar importação. Somente o envelope cifrado fica temporariamente em memória (5 min; descartável, sem persistência). Não é possível retomar após encerramento do processo. Não há garantia de zerar strings na memória JavaScript nem bloqueio adicional de capturas de tela nesta entrega.
- Compartilhamento usa cache privado dedicado, com no máximo quatro arquivos cifrados. Em erro, tenta remover imediatamente; após retorno do seletor, aguarda cerca de 15 min para permitir que o destinatário leia o arquivo. Limpeza também na inicialização e retorno ao primeiro plano, e remoção no reset de fábrica. Se o processo for encerrado, a próxima abertura tenta limpar os temporários antigos; o sistema pode remover cache antes do prazo. Cópias salvas externamente não são removidas pelo reset. Não persistir a chave com o arquivo.
- Bloqueia READ_EXTERNAL_STORAGE, WRITE_EXTERNAL_STORAGE e MANAGE_EXTERNAL_STORAGE no app.json; as duas primeiras são declaradas pela biblioteca expo-file-system. Recebimento de compartilhamentos continua desativado. Sem novas dependências. A inspeção do manifesto gerado pela configuração Expo não substitui a conferência do manifesto mesclado no build Android final.

## Validações
- TypeScript sem erros; 16 testes aprovados (10 anteriores e 6 testes de arquivos/sessão usando doubles das APIs nativas, sem emulador). Os testes AES anteriores usam o backend Web real e não a ponte nativa Android.
- Expo config --type introspect: perfis desenvolvimento e produção, identificador/versão preservados, remoção das permissões de armazenamento e otimização de produção preservada.
- Exportação do bundle Android com Metro/Hermes aprovada. Não foi gerado APK/AAB nem executado dispositivo. A cópia de trabalho usada para os testes contém as dependências do ZIP atualizado antes das últimas correções transitivas do usuário; nenhum arquivo de dependências integra o patch. Repetir validações no ambiente do usuário.
- As três ocorrências moderadas restantes no npm audit (minimatch via @expo/fingerprint) devem ser reavaliadas antes de publicação. Não usar audit fix --force. Gerar o manifesto de hashes do projeto após concluir as alterações, a partir do ambiente definitivo e sem os patches na raiz.

## Pendências antes da publicação
Testar Android com dados fictícios: exportar e verificar arquivo salvo; importar com PIN e biometria ativos, cancelamento, expiração, chave errada, arquivo grande/truncado/adulterado, incompatibilidade de versão, persistência e reset de fábrica; confirmar que sair do aplicativo oculta a chave e a prévia. Testar navegação após atualização das dependências. Validar atualização não destrutiva sobre a versão publicada, manifesto mesclado, segurança de dados e políticas vigentes do Google Play. Não publicar nem distribuir atualização OTA para binário antigo sem os módulos nativos. O fluxo de compartilhamento e leitura por provedores SAF precisa de confirmação em dispositivo real. Não há liberação de produção.

Referências: https://developer.android.com/training/data-storage/shared/documents-files ; https://docs.expo.dev/versions/v57.0.0/sdk/sharing/ ; https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/ .

---

**Origem histórica:** `ETAPA_02A_EXCLUSAO_SERIES.md`

# Etapa 02A — Exclusão de lançamentos vinculados

- A ação Excluir lançamento apresenta os escopos individual, ocorrência selecionada e seguintes, e todas as pendências da série.
- A seleção usa a posição original na série, não a data nem o filtro/ciclo da tela. As opções coletivas preservam os lançamentos efetivados e nunca atingem outros grupos. A exclusão individual de um efetivado continua possível mediante confirmação explícita.
- Recorrências sem término: a exclusão individual registra a união das ocorrências excluídas. As opções coletivas encerram toda a geração futura, preservando os efetivados e, no escopo seguintes, as ocorrências anteriores. A última ocorrência de uma série aberta não pode ser excluída isoladamente, porque ela é necessária para a geração futura. Encerre a série primeiro.
- O encerramento utiliza os metadados existentes (recorrência finita, total igual à maior posição remanescente). Os valores, contas, categorias, datas e situações do histórico são preservados; metadados e updatedAt podem mudar.
- A exclusão é gravada antes de alterar o Redux, com serialização junto às operações de dados existentes. A confirmação obsoleta é rejeitada. Lembretes são sincronizados depois da gravação. Não há nova dependência, permissão ou alteração de versão/schema.
- Os testes cobrem exclusões individual/coletiva, numeração, recorrência finita e aberta, regeneração, histórico, compatibilidade com backup e falha de persistência. A edição coletiva, seleção de lançamentos independentes e antecipação/quitação ficam para entregas posteriores.
- Antes da publicação: testar com dados fictícios em Android, inclusive falha/cancelamento, navegação entre ciclos, reinício, restauração de backup e atualização sobre versão publicada. Revisar a pendência moderada de minimatch.

---

**Origem histórica:** `ETAPA_02B1_EDICAO_SERIES.md`

# Etapa 02B1 — Edição por escopo

- Individual: permite alterar qualquer ocorrência, inclusive sua situação. A edição de uma ocorrência não modifica o modelo das próximas gerações.
- Coletiva: aplica somente os campos modificados aos pendentes da série, pela posição original (não pela ordem cronológica das datas editadas). Efetivados mantêm os dados financeiros. Alterar a data recalcula as datas dos pendentes a partir da ocorrência selecionada e da periodicidade original; escolher "todos" inclui posições anteriores. A situação não se propaga.
- Recorrências abertas recebem um modelo opcional, persistido no JSON do snapshot v3 e preservado pelo backup. Para séries antigas sem modelo, usa-se a última ocorrência existente na primeira edição, preservando o comportamento anterior. Alterações feitas em versões antigas não podem ser distinguidas retrospectivamente.
- O modelo é atualizado por edições coletivas e removido ao encerrar a série. Contas utilizadas por um modelo ativo não podem ser excluídas até a troca da conta ou encerramento da série. A exclusão de categoria realoca o modelo para a categoria de segurança.
- A confirmação valida a revisão dos lançamentos, contas e categorias e grava o snapshot antes de alterar o Redux. Falhas de sincronização de lembretes são sinalizadas separadamente.
- Não há alteração de tabela SQLite, dependências, permissões ou versão do aplicativo. Backups antigos continuam aceitos. Backups com o novo modelo não devem ser restaurados em versões anteriores que não reconhecem o campo; o downgrade pode perder o modelo. Validar migração/atualização e backup no Android antes do release.
- Pendentes: seleção de registros independentes, operações coletivas de situação, antecipação/quitação de parcelas, testes funcionais e atualização real no Android.

## Validação técnica

`npm run typecheck`

`node --test tests/data-maintenance.test.cjs tests/portable-backup.test.cjs tests/native-portable-backup.test.cjs tests/android-backup-files.test.cjs tests/transaction-deletion.test.cjs tests/transaction-editing.test.cjs`

Resultado esperado: 30 testes aprovados. Os testes de persistência usam repositório simulado e não substituem testes em SQLite no Android.

---

**Origem histórica:** `ETAPA_02B2_OPERACOES_COLETIVAS.md`

# Etapa 02B2 — Operações coletivas

- Na tela Lançamentos, entrar em seleção, selecionar registros ou todos os filtrados, e abrir Operações em massa. Mudanças de filtros, ciclo ou dados limpam a seleção. Não são selecionados registros ocultos pelos filtros.
- Edição coletiva independente: escolher um campo por operação (descrição, valor individual, data absoluta, conta, categoria ou observação). Exclusão e edição protegem efetivados; alteração explícita de situação pode atingir ambos os estados e mantém data/valor.
- Séries abertas: edição/exclusão da seleção não muda o modelo futuro; exclusões são lembradas e não regeneradas. Para excluir todas as ocorrências restantes de série aberta, usar o encerramento por série da 02A. Os metadados do modelo podem ser preenchidos em registros não selecionados, sem alterar seus dados financeiros.
- Antecipação: seleção de parcelas pendentes de despesas com vencimento posterior à data efetiva (não futura). Quitação: ação individual Quitar parcelamento, que reúne todas as parcelas pendentes de despesas da mesma série, inclusive outros ciclos. Ambas registram o pagamento pelo valor nominal, mantêm as contas, identificadores e numeração, e substituem a data de vencimento pela data efetiva de pagamento conforme o modelo atual (um único campo date). Não calculam desconto, juros, amortização, não movimentam dinheiro e não guardam vencimento original separado. Séries com pendências de receitas e despesas misturadas não permitem quitação coletiva. Ajustes financeiros mais completos serão tratados no módulo de dívidas.
- Confirmação vinculada à revisão dos dados, persistência antes do Redux e sincronização de lembretes; sem novas dependências, permissões ou mudança de formato de armazenamento.

## Validações

Na raiz: `npm run typecheck` e `node --test tests/*.test.cjs` (o padrão de arquivo também pode ser substituído pela lista explícita dos arquivos de teste). Testes Node cobrem domínio e persistência simulada, não substituem testes do SQLite ou da interface Android.

Antes de publicar: testar com dados fictícios seleção/limpeza após filtros, edição de cada campo, cancelamento, preservação de efetivados, exclusão de ocorrências abertas, antecipação e quitação com conferência de saldos, atualização sobre versão publicada e reinício. Reavaliar auditoria e gerar AAB. Nenhuma publicação liberada.

---

**Origem histórica:** `ETAPA_03A_CONTAS_E_SALDOS.md`

# Etapa 03A — Contas, benefícios e saldos

- Saldo inicial é o saldo na abertura da data informada. Efetivados anteriores à referência permanecem no histórico, mas não são somados ao saldo; efetivados na referência são incluídos. Pendências anteriores à referência continuam em aberto. Antes da referência não há saldo conhecido; a visão consolidada sinaliza valores parciais.
- A correção altera o resultado exibido para usuários que registraram efetivados antes da data do saldo inicial. Revisar esses casos durante testes de atualização, sem modificar ou apagar os lançamentos originais.
- Contas inativas preservam saldo contábil e histórico, mas não entram na disponibilidade de recursos próprios e de limite. Inativação é bloqueada com pendências ou recorrências abertas que usam a conta. A exclusão definitiva existente continua disponível e destrutiva, mediante confirmação.
- Benefícios permanecem separados dos recursos próprios; o consolidado inclui os dois. Disponibilidade própria é a soma de saldos positivos das contas ativas, sem somar crédito. Limite contratado opcional em contas corrente/digital; utilização limitada ao valor contratado, saldo negativo integral preservado. Não há cálculo de juros ou consulta bancária.
- Novo campo opcional `overdraftLimitInCents` no snapshot JSON versão 3; não altera tabelas SQLite. Backups antigos válidos permanecem importáveis; backups com limite novo não devem ser restaurados em versões anteriores, que não conhecem o campo.
- Gravação de conta precede a alteração do Redux; revisão obsoleta e falha de persistência são rejeitadas.
- Sem alterações de dependências, permissões ou configurações de publicação. Transferências entre contas ficam para 03B. Testes em dispositivo e atualização sobre a versão publicada ainda pendentes.

---

**Origem histórica:** `ETAPA_03B_TRANSFERENCIAS.md`

# Etapa 03B — Transferências entre contas

Base: etapa 03A, versão 1.1.6, Expo SDK 57. Android é a plataforma alvo.

- Acesse Lançamentos > Nova transferência; selecione origem, destino, valor, data, descrição, situação e observação opcional. Revise e confirme. O filtro Transferências mostra as duas movimentações. Toque em qualquer uma delas para editar, efetivar, tornar pendente ou excluir o par após revisão.
- As contrapartidas têm um `transferId` comum, valor, data e situação idênticos; possuem identificadores individuais e contas distintas. São registradas no mesmo snapshot SQLite antes de atualizar Redux. A revisão obsoleta ou falha de gravação não confirma alterações.
- Transferências afetam saldos individuais e projeções, mas não receitas/despesas ou relatório por categoria. Operações comuns/em massa não alteram uma contrapartida isoladamente. Contas com transferências não podem ser excluídas; a inativação continua sujeita às regras existentes.
- Somente contas ativas sem classificação de benefício podem ser escolhidas; datas a partir da abertura de ambas as contas; efetivação não aceita data futura. Não há integração bancária, tarifas automáticas, transferências recorrentes, conversão de moedas nem bloqueio por saldo insuficiente (controle manual). Transferências entre contas inativas não podem ser salvas sem reativação ou escolha de contas ativas; exclusão do par continua disponível.
- A estrutura SQLite e o formato de backup permanecem. O novo campo opcional é preservado na normalização; o backup valida pares completos e rejeita contrapartidas divergentes. Não restaurar backups novos em versões antigas ou fazer downgrade com dados novos.
- Nenhuma alteração de dependências, permissões, identificador ou versão. Testes nativos e inspeção do AAB antes de publicação continuam obrigatórios. As três ocorrências moderadas de auditoria permanecem pendentes de reavaliação.

## Validação técnica

`npm run typecheck`

`node --test tests/*.test.cjs`

Esperado: 52 testes aprovados, zero falhas. Os testes de persistência utilizam repositório simulado; a execução em Android e atualização da versão publicada ficam para validação final.

---

**Origem histórica:** `ETAPA_04A_CARTOES.md`

# Etapa 04A — Cadastro de cartões de crédito

- Cadastro manual em Ajustes > Cartões de crédito: nome/apelido, limite contratado em centavos, dias de fechamento e vencimento e situação ativa/inativa.
- Não solicita número do cartão, CVV, senha ou credenciais bancárias; nenhuma integração ou pagamento real.
- O cadastro não entra no saldo das contas. Limite utilizado/disponível, compras, faturas, pagamentos e antecipação dependem das próximas entregas.
- Datas estimadas: compras no fechamento entram no próximo ciclo. Vencimento nominal menor que fechamento pertence ao mês seguinte; ambos se ajustam ao último dia do mês, podendo coincidir em meses curtos. Sem ajustes de feriados ou regras específicas de emissor. O cálculo aceita deslocamento mensal de parcela, mas ainda não cria lançamentos.
- Persistência no snapshot SQLite existente (campo opcional creditCards), com hidratação, backup, restauração e preservação na limpeza parcial. Reset de fábrica elimina o cadastro. Backups antigos são aceitos; backups com cartões não devem ser restaurados em versões anteriores. Não há exclusão individual nesta etapa; inativação preserva o cadastro.
- Nenhuma alteração em dependências, permissões, identificador ou versão. Revisar declaração de recursos financeiros e política de privacidade antes da publicação: https://support.google.com/googleplay/android-developer/answer/13849271?hl=pt-BR
- Testes: npm run typecheck; node --test tests/*.test.cjs. Testes de persistência utilizam repositório simulado. Testes funcionais e atualização da versão publicada no Android continuam pendentes.

---

**Origem histórica:** `ETAPA_04B_COMPRAS_FATURAS.md`

# Etapa 04B — Compras, parcelas e faturas

## Escopo

- Cadastro manual de compras em Ajustes > Compras e faturas, por cartão e categoria de despesa.
- Compras à vista (uma parcela) ou parceladas (até 360). Valores inteiros em centavos; centavos residuais distribuídos entre as primeiras parcelas.
- Faturas derivadas por cartão e vencimento, com fechamento estimado segundo a regra da etapa 04A. Navegação entre as faturas registradas.
- Limite utilizado = soma das compras registradas. Limite disponível não fica negativo; excesso é exibido separadamente. Não impede registro de gasto real acima do limite.
- Edição/exclusão confirmada recalcula todas as parcelas; cartões inativos não aceitam novas compras.
- Indicadores de compromissos por ciclo na tela inicial, separados das receitas, despesas e saldos bancários.

## Integridade e compatibilidade

- Campo opcional `creditCardPurchases` no snapshot v3; dados anteriores não são alterados. A hidratação e a validação de backup rejeitam compras sem cartão ou categoria de despesa válida, identificadores duplicados, valores inválidos e mais de 100.000 parcelas no total.
- O ciclo de cartão com compras não pode ser alterado nesta etapa, para não deslocar faturas já registradas. Categorias utilizadas em compras não podem ser excluídas ou convertidas em exclusivamente receitas.
- A limpeza parcial remove também compras; conserva os cartões. A restauração de fábrica remove cartões e compras. A cópia de recuperação e o backup externo preservam ambos. Backups com compras não devem ser importados em versões anteriores.
- Operações gravadas antes de atualizar Redux; confirmação rejeitada quando a revisão de compras/cartões/categorias mudou.
- Nenhuma dependência, permissão Android, tabela SQLite, versão ou configuração de publicação alterada.

## Limitações deliberadas

- Todos os compromissos do cartão permanecem em aberto até a etapa 04C; não registrar compras já pagas nem duplicar compras como lançamentos bancários. Pagamento parcial/total, antecipação de parcelas de cartão e liberação de limite ainda não existem.
- A projeção bancária não desconta faturas automaticamente; o indicador separado apresenta valores a vencer no ciclo e de ciclos anteriores.
- Não há cálculo de juros, tarifas, feriados ou integração com emissores. Cadastro manual não solicita número, senha ou CVV.
- Testes de interface e atualização sobre a versão publicada no Android permanecem pendentes. Não publicar esta entrega isoladamente.

## Validação

```powershell
npm run typecheck
node --test tests/*.test.cjs
```

---

**Origem histórica:** `ETAPA_04C1_PAGAMENTOS_FATURAS.md`

# Etapa 04C1 — Pagamento de faturas

- Cadastro manual de baixas totais e parciais de faturas fechadas. Não inicia pagamentos reais.
- O pagamento é persistido uma única vez em `creditCardPayments`, vinculado à fatura pela identidade do cartão e vencimento. Não inserir novamente a saída na lista de lançamentos comuns.
- A visão de caixa deriva a saída do pagamento e a inclui nos saldos, extrato e relatório de despesas. Nesta etapa a saída é classificada em Outros; as categorias individuais permanecem nas compras. O pagamento é somente leitura no extrato; sua correção é feita no módulo de faturas.
- O saldo devedor é o total menos pagamentos até a data de referência; o limite utilizado é estimado pelas parcelas em aberto. A tela inicial apresenta a projeção consolidada após dedução das faturas em aberto até o fim do ciclo, incluindo atrasos, sem atribuir pendências a uma conta específica.
- Para corrigir uma baixa incorreta, o usuário confirma a remoção do registro; isso recalcula caixa, saldo da fatura e limite, sem realizar estorno bancário. Não mantém um histórico separado de correções.
- Pagamentos são aceitos somente após o fechamento, com data não futura e não anterior à abertura da conta. Não permite valor acima do saldo devedor. Não utiliza contas de benefícios nem contas inativas para novas baixas. Conta com pagamentos não pode ser excluída ou alterada para benefício, nem ter abertura posterior a pagamento existente.
- Para preservar as baixas, compras que modificariam uma fatura com pagamento são bloqueadas. Corrija as baixas vinculadas primeiro. Não há cálculo automático de juros, tarifas, rotativo, descontos ou antecipação de parcelas nesta entrega.
- A inclusão de `creditCardPayments` é opcional no snapshot versão 3; backups anteriores continuam aceitos. Limpeza parcial remove compras e pagamentos, mantendo cartões. Não restaurar backups novos em versões antigas.
- Nenhuma dependência ou permissão nova. Testes automatizados de domínio e persistência não substituem a validação nativa Android e migração sobre a versão publicada. Reavaliar dependências, política de privacidade, declaração de recursos financeiros e configuração final de publicação antes do release.

---

**Origem histórica:** `ETAPA_04C2_ANTECIPACAO_CARTOES.md`

# Etapa 04C2 — Antecipação de parcelas do cartão

## Escopo e regras

- Em Ajustes > Compras e faturas > compra parcelada > Antecipações de parcelas, selecionar uma ou todas as parcelas elegíveis, informar a data em que o emissor confirmou a antecipação e o desconto total concedido (zero se não houver). A tela apresenta o valor original, desconto, valor líquido e fatura de destino antes da confirmação.
- São elegíveis apenas parcelas de competências posteriores à fatura aberta na data informada; o ciclo aberto já inclui as compras normais daquela competência. Não há operação bancária automática. O registro pode ser retroativo, mas nunca futuro ou anterior à compra.
- Preservar o valor nominal, a data de compra e a numeração original; registrar os eventos opcionais `anticipations` na própria compra. O vencimento original é derivado do ciclo preservado, e o destino é a fatura aberta na data do evento. As parcelas são movidas, não copiadas. Desconto em centavos distribuído uniformemente com o restante nas primeiras parcelas selecionadas por posição; cada parcela mantém valor líquido de pelo menos um centavo.
- A antecipação não movimenta a conta bancária. O desconto reduz o compromisso em aberto estimado; o pagamento da fatura continua sendo a única saída bancária registrada e libera o restante do limite.
- Faturas com qualquer pagamento registrado não podem ter os itens modificados. Para corrigir um registro incorreto de antecipação, use Corrigir antecipação; as parcelas retornam às datas e valores originais. A correção é local, não solicita estorno ao emissor. Compras com antecipações não podem ser editadas/excluídas sem corrigir os registros vinculados primeiro. Cartões inativos permitem consulta/correção, não novas antecipações.
- Projeção com data de referência considera somente eventos até essa data. Não há reconstrução de eventos removidos por correção nem cálculo automático de descontos, tarifas, juros ou integração com emissores. A fatura calculada deve ser conferida com a fatura real.

## Compatibilidade e validação

Campo opcional nos registros existentes, sem novas tabelas, permissões ou dependências. Backups antigos seguem válidos; backups com antecipações não devem ser importados em versões anteriores. A limpeza parcial exclui compras e seus eventos; a validação do backup rejeita eventos duplicados, descontos inválidos e dados extras. A gravação utiliza o fluxo existente, antes da atualização do Redux, e rejeita confirmações obsoletas.

```powershell
npm run typecheck
node --test tests/*.test.cjs
```

Validação funcional Android pendente: selecionar parcelas individuais e todas, desconto, histórico de datas, pagamento parcial/total da nova fatura, tentativa de correção com pagamento e restauração de backup com dados fictícios. Não publicar antes dos testes nativos, validação de atualização sobre a versão publicada e revisão final de segurança/Google Play.

---

**Origem histórica:** `ETAPA_05A_CADASTRO_DIVIDAS.md`

# Etapa 05A — Cadastro de dívidas e empréstimos

## Escopo
- Controle manual de empréstimos pessoais, consignados, financiamentos, dívidas em atraso, acordos e outras dívidas.
- Saldo devedor informado pelo credor, com data de referência; valor original, taxa mensal, próximo vencimento, quantidade restante e valor de parcela opcionais. Valores monetários em centavos; taxa em pontos-base (1 ponto-base = 0,01 ponto percentual).
- Indicadores de saldo informado, negativação, desconto em folha e prioridade manual. Subtotais podem se sobrepor; saldos podem ter datas diferentes. Não incluem cartões.
- Edição e exclusão de cadastro mediante confirmação. Exclusão não é quitação. Nesta etapa somente saldo positivo é aceito; a baixa e o histórico serão tratados na próxima etapa.
- Parcelas e condições são informativas. Nenhum lançamento, cronograma automático, cálculo de juros, pagamento, renegociação vinculada, lembrete ou integração bancária foi introduzido. Consignados não são debitados do caixa.
- Não recadastrar o mesmo compromisso já controlado como dívida ou cartão; a associação de lançamentos existentes será tratada na integração dos pagamentos.

## Persistência e segurança
- Novo campo opcional `debts` no snapshot existente (versão 3); snapshots anteriores continuam válidos. Sem alteração de tabelas, dependências ou permissões Android.
- Gravação serializada antes da confirmação no Redux, com proteção contra revisão obsoleta. Backups internos/externos preservam os registros; novos backups não devem ser restaurados em versões antigas.
- Limpeza de lançamentos remove também as dívidas (registros financeiros), preservando os cadastros de contas, cartões, categorias e ajustes; restauração de fábrica também remove dívidas. A interface informa essa abrangência antes da confirmação.
- Cadastro exclusivamente local, sem autenticação bancária ou dados de cartão; não informar credenciais ou identificadores pessoais.

## Validação
Na raiz do projeto, executar `npm run typecheck` e `node --test tests/*.test.cjs`.
Esperado: 85 testes aprovados (6 novos), sem erros TypeScript. Testes funcionais no Android e atualização sobre versão publicada pendentes. Não publicar nesta etapa.

---

**Origem histórica:** `ETAPA_05B_PAGAMENTOS_DIVIDAS.md`

# Etapa 05B — Parcelas e pagamentos de dívidas

- Cronograma mensal derivado de próximo vencimento, quantidade e valor nominal informados no cadastro. O primeiro vencimento é a âncora; dias inexistentes são ajustados ao último dia do mês, sem deslocar os ciclos seguintes. Se faltar um campo, não se inventam parcelas; o pagamento pode ser registrado sem parcela.
- Cada pagamento registra valor efetivamente pago, redução do saldo informada pelo credor, data e modo. A redução não pode exceder o pagamento nem o saldo de referência restante. O valor pago não pode exceder a parcela nominal quando houver cronograma. Juros, atualização monetária e saldo de quitação não são estimados. A redução pode ser zero. O saldo calculado não é uma cotação oficial do credor.
- Consignados são registrados sem nova saída de caixa. Para outras dívidas o usuário escolhe explicitamente nova saída bancária ou valor já contabilizado. Não existe integração bancária nem conciliação automática com lançamentos manuais. A projeção nominal de parcelas aparece separadamente na tela inicial, sem descontar os mesmos valores novamente do saldo bancário.
- Pagamentos bancários são projetados como despesas efetivadas de leitura em Outros, sem duplicação na tabela de lançamentos. Não podem ser editados/excluídos por operações comuns ou em massa. Corrigir o pagamento remove o registro local; não executa estorno bancário nem mantém trilha independente das correções. Contas vinculadas não podem ser excluídas nem ter tipo/data de abertura alterados de forma incompatível. A inativação preserva o histórico.
- O saldo de referência, a modalidade de desconto em folha e o cronograma não podem ser alterados enquanto houver pagamentos. Correções do histórico são explícitas; renegociação, desconto de quitação, amortização extraordinária e reestruturação de cronograma ficam para 05C. Um cronograma integralmente pago pode deixar saldo residual; confirme com o credor.
- Pagamentos são opcionais dentro do cadastro da dívida. SQLite e versões de formato existentes são mantidos. Backups anteriores continuam compatíveis; backups novos não devem ser restaurados em versões antigas. Limpeza parcial continua removendo dívidas e seus pagamentos, conforme aviso existente.
- Não há dependências ou permissões novas. Foco Android, armazenamento local. Testes de domínio e persistência usam Node e repositório simulado; testes de interface, instalação/atualização Android e validação de publicação continuam pendentes.

Validações: `npm run typecheck` e `node --test tests/*.test.cjs`.

---

**Origem histórica:** `ETAPA_05C1_OPERACOES_CONTRATUAIS.md`

# Etapa 05C1 — Amortização, quitação e renegociação

- Registro manual de operação confirmada pelo credor, com data, valor pago, desconto, encargos e saldo resultante. A conferência exige saldo anterior + encargos - pagamento - desconto = saldo resultante.
- Quitação encerra o cronograma; amortização e renegociação encerram o cronograma anterior e criam um sucessor vinculado, com saldo e condições informadas pelo usuário. Não é feito cálculo automático de juros, prazo ou parcelas. A amortização de contrato com cronograma exige o novo cronograma completo; a renegociação pode ficar sem cronograma quando desconhecido. Mantém credor e modalidade de desconto em folha.
- A consulta por data preserva o saldo histórico antes do encerramento; as projeções posteriores não somam parcelas do contrato encerrado. Os registros anteriores permanecem no snapshot e no histórico.
- Pagamento bancário explícito gera uma movimentação derivada, não uma duplicação persistida. Registro de pagamento já contabilizado ou descontado em folha não gera nova saída. Amortização extraordinária de consignado pode usar conta bancária quando de fato paga à parte.
- Operações sobre contratos vinculados são protegidas. Para corrigir a operação anterior, corrija primeiro os pagamentos e operações do sucessor. A correção é local, não estorno no banco, e remove o sucessor sem histórico de pagamentos.
- O backup mantém a cadeia de contratos e rejeita vínculos órfãos, ciclos e inconsistências. Snapshots anteriores permanecem válidos; não restaure backups novos em versões antigas. A estrutura física SQLite e as dependências não foram alteradas.
- Próxima entrega: antecipação de parcelas específicas e simulações financeiras, separadas dos registros confirmados. Sem integração com credores. Teste funcional Android e atualização da versão publicada ainda pendentes.

## Validação

```powershell
npm run typecheck
node --test tests/*.test.cjs
```

Use somente dados fictícios no ambiente de desenvolvimento. Não publique antes da revisão geral.

---

**Origem histórica:** `ETAPA_05C2_ANTECIPACOES_SIMULACOES.md`

# Etapa 05C2 — Antecipações e simulações de dívidas

## Escopo

- Antecipação confirmada de uma ou várias parcelas futuras em aberto, mantendo o vencimento original.
- Para uma parcela, aceita liquidação parcial. Para várias, o valor pago mais desconto deve cobrir o saldo nominal de todas as selecionadas.
- Registra desconto nominal, saída de caixa e redução do saldo devedor informada pelo credor separadamente. Rateio inteiro proporcional com pelo menos um centavo de pagamento por parcela. Para distribuição específica do credor, registre parcela por parcela.
- Grava o lote de forma atômica e conserva os pagamentos anteriores. Correções individuais pelo histórico; operações contratuais posteriores devem ser corrigidas primeiro. Antecipação extraordinária de consignado pode ser registrada como saída bancária explícita ou sem novo efeito no caixa, se já contabilizada.
- Simulações locais e não persistidas: comparação Price de redução do prazo e da prestação, com juros mensais arredondados, primeira prestação em um mês, taxa constante, última prestação ajustada; quitação hipotética por saldo, desconto e encargos. Não considera CET, SAC, IOF, seguros, tarifas, atraso, regras contratuais ou datas irregulares. Comparação de juros é com a referência **simulada**, não com a proposta real do credor. Em saldos muito pequenos, o prazo efetivo pode ser menor devido ao arredondamento.
- Prévia da antecipação sem gravação; operação real exige revisão e confirmação. Simulações não oferecem ação de pagamento.

## Compatibilidade

Campo opcional `advanceDiscountInCents` em `DebtPayment`. Registros anteriores mantêm comportamento. Backups novos não devem ser restaurados em versões anteriores. Sem dependências, permissões, alterações de tabelas, pacote ou versão. Operações exclusivamente locais, sem conexão a credores.

## Validação

Na raiz do projeto, ambiente de desenvolvimento, sem dados reais:

```powershell
git -c core.whitespace=cr-at-eol apply --check --whitespace=error financas-em-dia-etapa-05C2.patch
git -c core.whitespace=cr-at-eol apply --whitespace=error financas-em-dia-etapa-05C2.patch
npm run typecheck
node --test tests/*.test.cjs
```

Esperado: 107 testes aprovados. Testes funcionais em Android e atualização da versão publicada ainda pendentes.

---

**Origem histórica:** `ETAPA_06A_RECEITAS_SALARIOS.md`

# Etapa 06A — Receitas e salários

- Em Ajustes > Receitas e salários, cadastrar uma composição por fonte e competência (AAAA-MM). Os valores são em centavos. A soma dos créditos salariais deve corresponder exatamente ao bruto menos INSS, IRRF, consignados e outros descontos informados. O adiantamento integra o líquido; não é um novo desconto.
- Cada crédito tem valor, descrição, conta, data e situação. Recebimentos previstos integram a projeção; recebidos integram o saldo efetivado conforme a data. Já lançado não gera movimento: usar para lançamentos manuais previstos ou efetivados e valores já contidos na abertura da conta. Não há conciliação automática de lançamentos. Benefícios são separados do líquido e requerem conta de benefício.
- Copiar para próximo mês cria um novo rascunho com as mesmas condições, datas deslocadas um mês e todos os créditos previstos. Conferir dias de crédito e alterar bruto/descontos/valores para reajustes e dissídios. Não gera cronogramas mensais automaticamente. Não há cálculo de tributos, descontos em folha ou atualização automática de dívida. O pagamento de consignado deve ser registrado no módulo de dívidas como já contabilizado quando descontado no líquido.
- Créditos são derivados apenas na leitura; não se gravam lançamentos duplicados. Correções e exclusões exigem confirmação em Ajustes, inclusive quando afetarem saldos efetivados. Contas vinculadas não podem ser excluídas; contas com créditos pendentes não podem ser inativadas; tipo e abertura são protegidos. Categoria Salário quando compatível, Outros caso contrário.
- Snapshot v3: campo opcional incomeRecords, compatível com snapshots anteriores. Backup mantém composição; limpeza de lançamentos apaga as composições com aviso. Não restaurar backups contendo renda em versão anterior. Sem novos SDKs, permissões, serviços externos ou tabelas. Lembretes de recebimentos derivados não são adicionados nesta etapa.
- Validações: TypeScript; testes Node de domínio, integração com saldos, backup, falha de persistência, proteção e revisão obsoleta. Android físico, regressão funcional e atualização da versão publicada na revisão final.

---

**Origem histórica:** `ETAPA_06B_RECEITAS_COMPLEMENTARES.md`

# Etapa 06B — Receitas complementares

Em Ajustes > Receitas e salários, selecione Adicionar receita complementar. Informe fonte, competência, tipo e referência, bruto, descontos e recebimentos líquidos. Tipos: décimo terceiro, férias, horas extras, bonificação, PLR, comissão, receita eventual e reembolso.

- Use uma composição para o décimo terceiro, com os créditos da primeira e da segunda parcela nas datas próprias. A competência não determina a data de caixa.
- Em férias, informe o bruto total incluindo o adicional de um terço; o campo de adicional apenas discrimina a parte já incluída. Os descontos e o adicional são informados conforme o comprovante, sem cálculo tributário automático.
- Se uma receita já constar dos lançamentos, saldo inicial ou outra composição, use Já lançado. Não há conciliação automática nem deduplicação entre fontes/referências diferentes. A mesma fonte, competência, tipo e referência não podem ser cadastrados duas vezes.
- Recebimentos previstos e efetivados integram as projeções e saldos por data. Recebimentos apenas registrados não geram movimentação. Reembolsos são receitas na categoria Reembolso; não alteram a despesa original. Os demais complementos usam Renda extra, com fallback para Outros.
- Receitas complementares não são copiadas automaticamente para competências futuras. A cópia explícita de salário permanece disponível.
- O atributo opcional `complement` amplia `IncomeRecord` sem nova tabela ou alteração de dependências. Registros anteriores sem esse atributo continuam sendo salários. Validação, restauração, proteção de contas e limpeza reutilizam a etapa 06A. Backups com receitas complementares não devem ser restaurados em versões anteriores.
- Validação: `npm run typecheck` e `node --test tests/*.test.cjs`. Testes funcionais Android e compatibilidade de atualização serão realizados na revisão final.

---

**Origem histórica:** `ETAPA_06C_PLANEJAMENTO.md`

# Etapa 06C — Planejamento e projeções financeiras

## Uso

Relatórios → Planejamento e projeções financeiras. A consulta começa no ciclo que contém a data atual, respeita o início configurado (1–28) e permite 3, 6 ou 12 ciclos. Os dados de entrada são os cadastros e movimentos existentes; as simulações ficam em memória e não geram lançamentos, notificações ou gravações.

## Critérios

- Saldo base acumulado: utiliza a mesma regra de abertura e movimentos efetivados/pendentes das contas. Inclui contas inativas, mas separa benefícios e não soma cheque especial ou limite de cartão como dinheiro.
- Receitas/despesas por ciclo: valores efetivados e pendentes, excluindo transferências internas e contas de benefícios; pendências de ciclos anteriores entram no saldo acumulado, não nos totais dos ciclos mostrados. Saldos iniciais não são receitas.
- Composições de renda: somente créditos líquidos previstos/recebidos. Registros já contabilizados não criam outro movimento. Salários futuros ainda não cadastrados não são inventados.
- Recorrências: extensão em memória pelo gerador existente, respeitando exclusões e modelo futuro; informa a limitação de geração quando atingida.
- Cartões e dívidas: pagamentos bancários derivados uma única vez; faturas e parcelas em aberto exibidas separadamente, agrupadas por vencimento. Compromissos de ciclos anteriores são alocados ao primeiro ciclo exibido uma única vez. Consignados são informativos. Contratos encerrados não geram novos compromissos.
- Cenário alternativo: inclusão opcional de faturas e parcelas diretas não lançadas manualmente; seleção abrange o módulo inteiro, não existe conciliação automática. Ajustes de receitas e despesas por ciclo são cumulativos; reduções são limitadas às pendências do ciclo. Nenhuma operação altera dados reais. O indicador de comprometimento é despesas/receitas do cenário, indisponível sem receitas.
- Endividamento: saldo informado após reduções registradas, valor nominal de parcelas em aberto e datas de último vencimento; distribuição futura nominal não é previsão de principal, juros ou garantia de quitação. Dívidas sem cronograma são sinalizadas.

## Validação

Aplicar sobre 06B. Sem dependências, permissões, alterações de schema, alterações na persistência ou no formato dos backups. TypeScript e testes de domínio e regressão; validação funcional Android permanece para a etapa final.

---

**Origem histórica:** `ETAPA_07A_EXTRATO.md`

# Etapa 07A — Modelo de extrato financeiro consolidado

Serviço de leitura `buildFinancialStatement(data, options)`, em `src/domain/services/financialStatement.ts`.

- Entrada: `PlanningData` (sem configurações de segurança), período inclusivo ISO, referência ISO, início do ciclo financeiro e horizonte de 1 a 12 ciclos.
- Saída: `FinancialStatement`, schemaVersion 1, moeda BRL, parâmetros explícitos, avisos e tabelas identificadas por seção e ID semântico. Colunas têm formatos text/date/money/integer/ratio; valores monetários são centavos, razões são frações e `null` indica ausência, não zero. A etapa 07B deve formatar esses campos e escapar textos na renderização, repetir cabeçalhos e dividir tabelas largas em blocos legíveis com suas referências.
- Seções: resumo do fluxo, posição, contas/benefícios, movimentos e categorias, pendências fora do período, renda e recebimentos, cartões/compras/faturas/parcelas/antecipações/pagamentos, contratos/parcelas/pagamentos/operações, planejamento e horizonte.
- Fluxo selecionado exclui transferências, separa benefícios, distingue efetivados até a referência de previstos ou datas futuras; posição usa a referência, não o fim do período. Detalhes de contratos e obrigações podem abranger datas fora do período, com escopo explícito. A projeção usa o cenário base e mantém compromissos de cartões e dívidas separados; não soma consignados novamente. Não reconstrói versões anteriores dos cadastros nem concilia lançamentos manuais automaticamente.
- Referências legíveis são locais ao relatório. Omitidos IDs internos, notas livres e configurações de segurança. Nomes e descrições ainda são dados pessoais potenciais; não é anonimização. A 07B deve permitir revisão/seleção antes da exportação, geração local e compartilhamento explícito, sem persistência involuntária de PDF.
- Sem mudanças de persistência, dependências, permissões ou interface. A geração e compartilhamento efetivos do PDF, seleção visual de período/seções e testes de dispositivo são da 07B e revisão final.

Validação: `npm run typecheck` e `node --test tests/*.test.cjs`.

---

**Origem histórica:** `ETAPA_07B_PDF.md`

# Etapa 07B — Exportação local do extrato financeiro

- Android: Relatórios > Extrato financeiro em PDF. Escolher período, conteúdo, formato e horizonte; revisar e autorizar o compartilhamento pelo seletor nativo. Posição financeira na data atual. O modo resumido inclui os indicadores e tabelas sintéticas das seções selecionadas; a seleção de resumo inclui totais consolidados de todos os módulos. Prévia de escopo, contagens e indicadores, não uma visualização integral do arquivo.
- PDF 1.4 A4 textual, com fontes padrão Helvetica/WinAnsi, cabeçalhos, rodapés, paginação e valores em BRL. Tabelas largas são apresentadas em registros rotulados. Caracteres fora de WinAnsi são representados explicitamente por código Unicode. Sem HTML, scripts, fontes remotas ou dependências adicionais. Limite de 16 MiB e 1500 páginas; erro explícito sem exportação parcial. Cálculos reutilizam o modelo da etapa 07A.
- Dados financeiros são sensíveis: o PDF NÃO é criptografado nem anonimizado. Criado somente após ação explícita em cache privado, no máximo dois arquivos retidos; limpeza após aproximadamente 2 minutos do retorno do seletor, na abertura/retomada, na nova exportação e em redefinições/restauração local de dados. A execução do temporizador depende do ciclo de vida Android; falhas de limpeza são tentadas novamente. O app não controla cópias externas nem confirma a entrega. O bloqueio/background invalida a prévia; revisão obsoleta não pode ser compartilhada.
- Sem novas permissões, bibliotecas, migrações ou alterações de dados. Web auxiliar sem exportação. Validação de tipos, testes Node, estrutura do PDF, paginação, seleção, caracteres e simulação das APIs nativas; verificação real do seletor, cache, bloqueio, leitura e instalação Android pendentes para revisão final.

---

**Origem histórica:** `ETAPA_08A_DASHBOARD.md`

# Etapa 08A — Dashboard principal

- Modelo de leitura `buildFinancialDashboard`, reutilizando os cálculos de caixa, faturas, dívidas e receitas. Nenhuma gravação, dependência, permissão ou mudança de snapshot.
- Posição atual independente do ciclo escolhido; projeção bancária e de benefícios no fim do ciclo, com aviso de saldo parcial e déficit. Fluxos bancários separam efetivados até hoje e previstos/data futura; benefícios e transferências não compõem o resultado bancário.
- Compromissos em aberto na posição atual, separados dos lançamentos e da folha para evitar dupla contabilização. Compras e contratos datados no futuro não integram os compromissos atuais. Sem conciliação automática. O cenário que adiciona compromissos e estende recorrências continua em Relatórios → Planejamento.
- Vencidos e vencimentos de hoje até 30 dias, cinco primeiros por grupo e resumo de todos os registros, inclusive de ciclos anteriores. Fontes separadas; a contagem pode incluir registros correspondentes em mais de um módulo. Alertas apenas na interface, sem novos lembretes ou notificações.
- Endividamento cadastrado, dívidas negativadas, contratos sem cronograma, uso e disponibilidade de cartões (inativos não disponibilizam limite). Atalhos para as abas existentes, suporte aos temas atuais.
- Corrige referência do seletor de ciclo: preserva a posição relativa ao dia inicial configurado (1–28), inclusive para meses curtos. Afeta as telas que usam o mesmo utilitário.
- Não há reconstrução de histórico de cadastros, atualização automática de saldo externo nem geração de ocorrências adicionais pelo dashboard. Validação de layout, navegação e acessibilidade em Android permanece para a revisão final.

---

**Origem histórica:** `ETAPA_08B_INDICADORES.md`

# Etapa 08B — Relatórios e indicadores

- Relatórios: o seletor de ciclo determina o último ciclo; a consulta abrange 1, 3, 6 ou 12 ciclos e compara com o intervalo anterior de mesma duração.
- Fluxo: receitas/despesas efetivadas até a data de referência, valores pendentes ou futuros, resultado, razão despesas/receitas, margem de economia e distribuição por categoria. Filtros bancário, benefícios, conta individual (inclusive inativa) e categoria. Transferências não integram o resultado.
- Saldos: conta/escopo selecionado, sem filtro de categoria; posição efetivada até o fim do ciclo ou hoje e saldo projetado com lançamentos cadastrados. Contas sem abertura são sinalizadas. Não inclui limites de crédito, faturas/dívidas não lançadas nem extensão de recorrências. Planejamento financeiro continua disponível para projeções de recorrências e cenários.
- Cartões e dívidas: visão global independente de conta e categoria. Compras brutas na data da aquisição, distribuição por cartão/categoria, limites atuais, evolução dos saldos devedores e compromissos ainda em aberto na data de referência por vencimento. Consignados separados. Não somar estes valores ao fluxo bancário; pagamentos bancários são derivados uma única vez pelos serviços existentes.
- Histórico reconstruído pelos registros atuais, não snapshots históricos. Para ciclos futuros a posição efetivada é indisponível. Compras futuras não entram nos gastos observados. Comparações de ciclos incompletos podem ser parciais. Não há conciliação automática de registros manuais.
- Gráficos de barras horizontais com escala comum, valores e rótulos textuais, magnitude absoluta com sinal no valor. Componentes React Native e tema existente; sem bibliotecas adicionais. Consulta em memória, sem gravação, alterações de permissões, esquema SQLite ou formato de backup.
- Validação: `npm run typecheck` e `node --test tests/*.test.cjs`. Testes visuais, de navegação, acessibilidade e desempenho em dispositivo Android ficam para a revisão final.

---

**Origem histórica:** `ETAPA_09A_ORCAMENTOS.md`

# Etapa 09A — Orçamentos financeiros

- Relatórios → Orçamentos por categoria. Limite positivo em centavos, por categoria de despesa e ciclo mensal explícito (dia inicial de 1 a 28). Editar limite, excluir e copiar para o ciclo seguinte (não sobrescreve existentes). Categorias inativas preservam histórico; novos orçamentos exigem categoria ativa. Ciclos da mesma categoria não podem sobrepor-se.
- Regime de caixa bancário: despesas efetivadas até hoje e pendências/data futura registradas no ciclo. Transferências e benefícios excluídos; pagamentos bancários derivados de faturas/dívidas entram em Outros. Compras de cartão e compromissos ainda não lançados não são somados novamente. Não há conciliação automática nem geração de novas recorrências pelo orçamento.
- Dashboard exibe contagem e até três alertas de ciclos que intersectam a seleção. PDF tem seção própria (resumido/completo), com ciclos completos intersectados, sem rateio ou IDs internos. Limites e alertas não bloqueiam lançamentos.
- Snapshot v3 mantém campo opcional `budgets`; backups anteriores continuam válidos. Não restaurar backups novos em versões antigas. Persistência usa fila/revisão e somente publica após gravação. A categoria vinculada não pode ser excluída/reclassificada como receita. Limpeza parcial e de fábrica removem orçamentos com aviso.
- Sem novas dependências, permissões, tabelas ou mudança de versão. Validação funcional em Android ainda pendente.

---

**Origem histórica:** `ETAPA_09B_METAS.md`

# Etapa 09B — Metas financeiras

- Cadastro de metas independentes com valor-alvo, prazo opcional e aporte mensal planejado. Tipos: reserva de emergência, imóvel, veículo, quitação de dívida e outros.
- Contribuições e retiradas são informativas; não movimentam contas, não bloqueiam dinheiro, não quitam contratos e não entram no fluxo financeiro. Não existe conciliação automática ou garantia de que o mesmo recurso não foi atribuído a metas distintas.
- Histórico corrigível mediante exclusão confirmada; a validação impede saldo acumulado negativo em qualquer data. A data inicial é a data do cadastro e permanece imutável. Registre um aporte inicial para recursos já acumulados.
- Estimativa linear sem rendimentos: aportes futuros começam um mês após a referência, com vencimentos mensais limitados ao último dia do mês. O aporte necessário é arredondado para cima em centavos e usa apenas as datas mensais que cabem no prazo; se não houver uma, o valor restante é mostrado, sem estimativa mensal. A data estimada é limitada a 1.200 meses.
- Posição atual no dashboard; PDF inclui posição na referência e, no formato completo, contribuições do período até a referência, mediante seleção da seção Metas financeiras. Não reconstrói versões anteriores dos alvos ou prazos editados.
- Campo opcional `goals` no snapshot v3, preservando backups anteriores. Limpeza financeira remove metas com aviso, e restauração de fábrica remove todos os registros. Backups novos não devem ser restaurados em versões antigas.
- Não foram adicionadas dependências, permissões Android ou tabelas SQLite. Testes funcionais de interface permanecem pendentes.

Validação: `npm run typecheck` e `node --test tests/*.test.cjs`.

### UX10L1 — Revisão visual das categorias

Grupos principais em cartões compactos expansíveis, filhos em linhas com divisórias, ações contextuais por classificação, ícones de referência por grupo e prévia de personalização com paletas recolhíveis. Seletores hierárquicos, favoritos e mais utilizadas com linhas consistentes, preservando seleção do pai e dos filhos. Alteração restrita à apresentação: sem nova migração, mudança de regras financeiras ou dependências. Validações manuais pendentes.

### UX10L2 — Refinamentos finais antes do APK de testes

- Seletor hierárquico em janela própria com pesquisa fixa, rolagem independente, favoritos, mais utilizadas e seleção imediata do pai ou filho; fechar sem selecionar preserva o valor. Aplica-se aos seletores hierárquicos já utilizados nos lançamentos, edição em lote, compras, orçamentos, filtros analíticos e reclassificação. Seletores simples continuam com o comportamento anterior.
- Contadores com flexão no singular/plural; subcategorias padrão ativas deixam de repetir a legenda Padrão na lista. Personalizadas, inativas e favoritas continuam identificáveis; os detalhes do menu conservam as informações de origem.
- Ícones de apresentação por identificador estável para as 177 subcategorias padrão, inclusive nos cartões de registros; preferências explícitas do filho e do pai continuam prioritárias. Os 22 ícones personalizáveis e as 12 cores persistidas permanecem inalterados. Nenhuma migração de catálogo.
- Formulários de classificação com ações Salvar e Cancelar fixas; aparência, lembretes e proteção sem títulos redundantes; recuperação local, backup externo e limpeza separados; formulários de PIN e backup seguem o cabeçalho e a rolagem compartilhados. Regras de cálculo, armazenamento, permissões e versão permanecem inalterados.
- O usuário optou por concentrar as validações manuais restantes no celular, com uso cotidiano após a verificação de atualização e backup. Operações destrutivas e restauração completa devem ser verificadas exclusivamente com dados fictícios em ambiente isolado. A publicação fica condicionada à validação Android e às correções identificadas.


### UX10M20 — Projeção diária e recorrências (fundação)

- Recorrências abertas são estendidas em memória até o horizonte solicitado, sem persistir registros durante a consulta. Novas séries mantêm a âncora; séries legadas só reaproveitam a âncora original quando compatível com a última ocorrência. Preservam-se encerramentos, exclusões e alterações já registradas. O limite de 600 novas ocorrências por série é sinalizado no extrato.
- Consolidado, fluxo do Dashboard, categorias, saúde financeira e extrato reutilizam a projeção de leitura; a ocorrência estimada é identificada no PDF, sem ser incluída na lista de pendências cadastradas fora do período. Registros editáveis mantêm a materialização existente por ciclo.
- Motor diário, até 12 meses a partir da referência, separa saldo contábil, recursos de contas ativas, limite utilizado e falta de recursos por conta. Faturas e parcelas diretas entram uma única vez; consignados em folha e benefícios não integram o caixa. Compromissos sem conta entram apenas no consolidado. A ordem dos créditos e débitos no dia não é presumida.
- PDF: no resumo, menor saldo diário, maior uso previsto de limites vinculados, maior falta por conta somada, insuficiência mesmo somando os limites e compromissos sem conta. O horizonte de risco é explícito; coincidências entre fatura e despesa e recorrência de 13º não anual são avisos de revisão, não decisões automáticas.
- Sem mudanças de versão, schema, dependências, navegação ou layout do Dashboard. Conta prevista por fatura, alertas contextuais na interface, datas planejadas e demais melhorias de relatórios ficam para entregas posteriores.

### UX10M21 — Alertas de risco e previsão por fatura

- Alerta único no Dashboard, abaixo do saldo, independente do ciclo selecionado: horizonte de 30 dias a partir de hoje. A primeira insuficiência tem prioridade sobre a utilização do limite; quando o risco é individual, indica a conta, e quando depende de compromissos sem conta, não presume a origem do dinheiro. O uso agregado dos limites é apenas uma estimativa. Valores, ícones e vínculos ficam ocultos quando a privacidade de saldos está ativa.
- Preserva o cartão de saldo, fluxo, gráfico de categorias, vencimentos e navegação existentes. O alerta usa AppCard, AppText, MoneyValue e cores semânticas do tema claro/escuro; Ver compromissos abre a lista contextual em FinancialFormSheet e permite acessar os registros cadastrados. Compromissos estimados permanecem informativos.
- Conta prevista opcional, por cartão e vencimento, nos detalhes da fatura. Salva ao selecionar, permite deixar não definida, não cria pagamento e não altera saldo efetivo. Fatura parcial projeta só o residual; conta inativa ou ainda sem abertura na data permanece sem atribuição elegível. Registro e PDF rotulam a conta prevista; pagamentos efetivos permanecem separados.
- Vínculos preservados nas edições de cartão e backups existentes (campo opcional, mesmo formato/schema). Exclusão de fatura remove sua previsão; limpeza de lançamentos também limpa previsões, e exclusão de conta referenciada exige corrigir o vínculo. Qualidade dos registros sinaliza coincidência de fatura e frequência de 13º para revisão voluntária, sem alteração automática.
- Datas planejadas, classificação de estimativas e modalidade Acompanhamento financeiro permanecem para entregas seguintes. Sem nova dependência, menu principal, mudança de versão ou build Expo.

### UX10M22 — Datas planejadas e valores estimados

- RF-04: despesas pendentes e faturas permitem adiar o pagamento individualmente. O vencimento original continua identificando o compromisso e o atraso; a data prevista desloca o fluxo de caixa e os alertas, inclusive entre ciclos. É possível voltar ao vencimento original sem registrar pagamento.
- RF-05: valor confirmado é o padrão; estimativas opcionais positivas podem ser informadas em lançamentos pendentes, séries e faturas consolidadas. Registros, previsão, alertas e extrato identificam estimativas sem tratá-las como valores efetivados. A confirmação de um lançamento solicita data e valor realizados e preserva as datas anteriores; faturas estimadas exigem confirmação do total antes de receber pagamento.
- Adiar, confirmar ou reabrir não altera outras ocorrências nem o modelo de uma série. Edição coletiva não sobrescreve datas planejadas, e a situação de estimativas não pode ser efetivada em lote sem confirmação individual. Não há novas entidades, migração destrutiva ou mudança da versão do snapshot.
- Mantêm-se o modelo de cartões, as telas atuais, a identidade do ciclo de cada fatura e os componentes visuais compartilhados. Não são acrescentadas novas telas principais, cálculos de juros ou alterações em contratos de dívida.

### UX10M23 — Relatório de acompanhamento financeiro

- RF-17/18/19: modalidade Acompanhamento financeiro em Extrato financeiro em PDF, com período independente da posição de hoje e previsão de 30, 60 ou 90 dias futuros. Mantém Resumo financeiro e Extrato detalhado com seleção de seções; o acompanhamento reúne as cinco seções públicas e apresenta uma prévia antes de compartilhar.
- Saldo diário, entradas, saídas, ajustes, riscos por conta, falta consolidada, limites e compromissos sem conta usam o motor diário do Dashboard. Totais por ciclo se limitam ao horizonte; despesas adiadas, recebimentos estimados, faturas residuais e parcelas diretas são exibidos sem duplicar o fluxo. O consignado em folha é informativo.
- RF-12: propostas de quitação informam origem, datas, saldo de referência, valor e economia aplicável. Proposta vencida ou incompatível não reduz a estimativa; validade ausente exige confirmação com o credor. Nenhuma proposta altera o saldo ou registra pagamento.
- Relatório textual em BRL, com identificação da versão, data de geração, sumário, páginas numeradas, cabeçalhos repetidos nas tabelas compactas e pontos a revisar. Não reativa módulos ocultos, não corrige dados automaticamente, não modifica schema persistido ou dependências. Mantém o compartilhamento local existente; PDF não anonimizado nem criptografado.

### UX10M24 — Segurança, compatibilidade e preparação do release

- RNF-03/CT-10: a inicialização distingue armazenamento ausente de conteúdo existente inválido, valida versões, integridade de referências e preservação dos dados antes de gravar. Não normaliza uma versão desconhecida para a atual, não substitui registros inválidos por uma base vazia e evita escrita quando a base já está atualizada. Mantém schema 3 e as migrações de catálogo anteriores.
- RNF-04: o backup externo mantém o formato autenticado AES-256-GCM v1, sem PIN ou credenciais. Depois de validar um arquivo, é possível concluir sem restaurar. A restauração efetiva continua substitutiva, com confirmação explícita; não mescla dados. A falta da credencial do PIN não desativa o bloqueio automaticamente. A configuração Android desabilita o Auto Backup em nuvem (allowBackup=false); a transferência entre dispositivos pode variar por fabricante. O arquivo externo continua sendo o mecanismo independente da instalação.
- RNF-06: benchmark local reproduzível de projeção, modelo e PDF, com bases sintéticas de 500, 3.000 e 10.000 lançamentos; sem alterar limites existentes sem evidência de necessidade. O período de referência pode ser reduzido para documentos extensos.
- RNF-07: preservados componentes e estilos; seleção de formato do PDF se adapta a fontes ampliadas, modal informa sua natureza ao leitor de tela e o alerta de risco fecha quando valores são ocultados. Acessibilidade funcional depende da validação em dispositivo.
- Identidade do aplicativo, versão declarada, projeto EAS e perfis mantidos. Sem novas dependências, mudança de schema, novo menu ou publicação. Recursos P2 e formatos CSV/JSON permanecem adiados.

### UX10M26 — Conta principal e alternativas de pagamento

- Reutiliza isDefault com seleção exclusiva e gravação atômica. A única conta ativa não benefício pode ser a principal automaticamente; se houver várias e nenhuma preferência inequívoca, não escolhe arbitrariamente. Nas bases e backups anteriores, somente a preferência booleana pode ser normalizada; registros, IDs, valores e vínculos não são modificados.
- Faturas sem conta específica e parcelas diretas sem vínculo usam a conta principal na data da previsão. Vínculo explícito prevalece; se estiver indisponível não é substituído automaticamente. Consignados continuam fora do caixa. Datas, saldo efetivo, totais consolidados e histórico de pagamentos são preservados.
- Alertas mantêm o horizonte de 30 dias e indicam recursos próprios e limite disponível na data. Uma alternativa simula somente a cobertura da diferença em outra conta, respeita todos os compromissos atribuídos até o fim do horizonte, prioriza saldo próprio e distingue crédito, inclusive quando o uso adicional ocorre em data posterior. Não soma limites como se fossem compartilhados nem transfere, reatribui ou paga automaticamente. Dados parciais, compromissos sem conta, falta consolidada ou múltiplas faltas locais impedem sugestão de cobertura individual.
- Próximos vencimentos, Registros, detalhes de fatura e relatório de acompanhamento apresentam a conta prevista, indicando quando vem da preferência principal. Valores ocultos não revelam novos valores ou contas no alerta. Conta realmente utilizada continua sendo confirmada no registro de pagamento. Sem versão, schema, dependência ou build Expo novos.

## UX10M27 — identidade visual azul e verde

- Temas claro e escuro seguem a combinação aprovada, com cores centralizadas e contraste verificado: azul para navegação/ações, verde complementar da marca, verde semântico para receitas, vermelho para despesas e âmbar para atenção. Splash e arquivos de imagem originais permanecem intactos. Marca interna de três barras em dois tons; gradientes controlados nos blocos de destaque e ações principais, sem pintar todas as superfícies.
- Botão Adicionar mantém posição, diâmetro de 56dp e área de toque de 60dp. O gradiente azul/verde possui glifo explícito branco no claro e azul-marinho no escuro, independente do estado selecionado; seleção modifica o gradiente e acrescenta contorno interno de alto contraste, sem alterar dimensões. Demais itens ativos usam ícone verde da marca e rótulo azul. As cores dos gráficos são centralizadas, preservando as cores personalizadas de categorias já cadastradas.
- Títulos e margens compactas reaproveitam a largura disponível. Seletor de período considera o comprimento do título, a largura útil medida e a escala da fonte; quebra o conjunto em duas linhas quando necessário, sem truncar texto ou desativar fontes ampliadas. Ciclos personalizados mantêm datas completas. Adicionar empilha os atalhos em telas insuficientes/fonte ampliada, e os menus reservam mais espaço ao texto. Títulos extensos ainda podem ocupar várias linhas naturalmente em telas estreitas.
- Somente apresentação e documentação. Não altera domínio financeiro, dados, migrações, backup, versão, dependências, permissões ou navegação funcional.

## UX10M28 — refinamento visual dos cartões

- Duas ondas arredondadas do cartão de saldo recebem gradientes distintos e mais opacos nos temas claro e escuro, preservando o fundo, a geometria e o conteúdo do cartão.
- Nova despesa utiliza degradê vermelho semântico com a mesma transição para a superfície de Nova receita; as demais ações mantêm sua aparência.
- Ajuste restrito à apresentação e aos tokens de cor, sem alteração de dados, domínio, navegação, versão ou dependências.

## UX10M29 — arcos envolventes no cartão de saldo

- Substituição das duas formas diagonais por dois arcos elípticos sobrepostos, recortados pelo canto superior direito do cartão, conforme a opção 1 aprovada para os temas claro e escuro.
- Mantidos os gradientes e cores da UX10M28, o ícone de visualização alinhado à direita, sua área de toque e comportamento, conteúdo, dimensões e demais elementos do layout. Sem mudanças em dados, dependências, versão, splash ou outros componentes.

## UX10M30 — compatibilidade da restauração criptografada no Android

- Após falha de restauração de um backup demonstrativo íntegro, a entrada de AESSealedData.fromCombined passa a ser Uint8Array, conforme o contrato ByteArray da ponte Expo Crypto 57 no Android.
- A representação Base64 do AAD é derivada dos mesmos bytes do contrato v1. Mantidos AES-256-GCM, chave de 256 bits, IV de 12 bytes, tag de 16 bytes, validação do envelope e dados, limites e limpeza de buffers de texto em claro. Sem alteração de layout, dependências, migrações, dados existentes ou versão.
