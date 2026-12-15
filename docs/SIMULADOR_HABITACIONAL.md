# Simulador habitacional — documentação técnica e evolução

[Documentação inicial](../README.md) · [Validação](VALIDACAO.md)

Os sete registros da etapa 09C foram preservados em ordem cronológica. As regras, fontes, datas de vigência, limitações e resultados referem-se às respectivas etapas. Não representam verificação jurídica atualizada nem oferta bancária. Consultar o módulo e os parâmetros vigentes antes de qualquer simulação ou release.

## UX10I — revisão visual do simulador

- Perfil financeiro: renda bruta elegível em destaque, faixa estimada em cartão, capacidade manual ou consultada no orçamento. Capacidade não informada continua distinta de zero confirmado. A confirmação do orçamento e a invalidação por mudança de dados/data permanecem obrigatórias.
- Imóvel e financiamento: resumo do perfil, destaque do valor do imóvel, campos de entrada e FGTS separados, prazo, região, condição de cotista, tipo do imóvel e opções de custos/subsídio. As taxas continuam provenientes dos parâmetros públicos existentes; não há novo campo de taxa manual, atualização de regras ou cálculo de subsídio automático.
- Resultado: valor financiado, taxa nominal anual, limite por renda e limite mensal considerado, comparação gráfica das prestações e cartões SAC/Price com primeira, última, maior prestação, juros e total das prestações. Encargos, recursos próprios, desembolso pessoal, limites, cronograma e alertas continuam disponíveis. Total das prestações não equivale ao desembolso pessoal total.
- Capacidade pelo orçamento e projeção de entrada: destaque dos totais, margem, capacidade mensal, saldo da meta e aporte. Nenhum dado financeiro é gravado. Geração do PDF continua exclusiva do Android, com as mesmas proteções e revisão da prévia.
- Navegação: progresso das três etapas, cabeçalho fixo, fechamento explícito, área interna rolável e ações Voltar/Fechar no rodapé. Retorno nativo volta uma etapa ou fecha no perfil; toque no fundo não fecha. Sem título repetido no acesso externo.

## UX10J — correções complementares

- Capacidade mensal: texto condicional distingue ausência de informação, zero confirmado e valor positivo; continua valendo o menor valor entre capacidade informada e referência sobre renda bruta. Nenhuma alteração em cálculo, conciliação ou persistência.
- Resultado: valores longos dos cartões de métricas habitacionais ocupam uma linha, com largura integral quando necessário e rolagem horizontal de contingência. Cotas máximas de referência são separadas do estado de enquadramento; intervalos reais permanecem visíveis e valores desconhecidos continuam não disponíveis.
- Cronograma: seis parcelas por página; controles no início para primeira/última e anterior/próxima, repetição de anterior/próxima ao final; troca de SAC/Price retorna à primeira página. Todas as parcelas, inclusive o saldo final zero, permanecem disponíveis com os valores originais do motor.
- Web, Android, temas, capacidade pelo orçamento e projeção futura dependem de validação local. Nenhuma mudança nos parâmetros publicados ou na autorização de exportação.

---

**Origem histórica:** `ETAPA_09C1_REGRAS_MCMV.md`

# Etapa 09C1 — Parâmetros habitacionais públicos

Base: projeto consolidado 09A/09B, versão 1.1.6. Esta etapa não altera telas, dependências, permissões, snapshots, backups ou registros financeiros. Não realiza requisições de rede.

## Fonte única e atualização

`src/infrastructure/configuration/mcmv.json` é a configuração inicial embarcada e o arquivo a ser copiado (sem alterações) para `financas-em-dia/configuracoes/mcmv.json` no repositório GitHub Pages existente. A URL prevista é `https://v1-andreflores.github.io/financas-em-dia/configuracoes/mcmv.json`. Não substituir index.html, arquivos de privacidade ou páginas existentes. A disponibilização e leitura remota ficam para a etapa 09C2; não há necessidade de publicar agora.

- `schemaVersion`: contrato de dados V1, não a versão das regras.
- `revision`: inteiro crescente; toda alteração publicada deve incrementar a revisão. A proteção contra retrocesso e revisão igual com conteúdo divergente será implementada no cache da 09C2.
- `reviewedAt`, `validFrom`, `reviewBy`: datas ISO (UTC para comparação de calendário). São datas de revisão e ativação da configuração local, não datas de vigência jurídica do programa. A revisão inicial é de 13/12/2026; janela operacional de 90 dias. Depois dela o enquadramento vigente não é apresentado sem nova revisão.
- Valores monetários em centavos inteiros; taxas nominais anuais, cotas e referências em pontos-base (766 = 7,66%; 3000 = 30%).
- Escopo: aquisição residencial urbana na linha financiada. Exclui rural, provisão subsidiada, Pró-Cotista e construção. Renda familiar bruta elegível deve ser confirmada pelo usuário. Renda zero significa não informada, não inelegibilidade.
- As oito subfaixas de juros seguem o quadro ministerial atualizado em 28/10/2026. Condição de cotista é informada, não inferida pelo saldo FGTS. Região/condição desconhecida resulta em faixa de taxas, não em taxa mínima presumida.
- Faixas 1/2: intervalo dos tetos municipais, não limite garantido de cada cidade. A tabela municipal vinculada pelo Ministério não pôde ser baixada nesta revisão; não foi fabricado cadastro municipal.
- Subsídio: apenas tetos públicos por região e renda, não cálculo individual nem desconto automático. Classe Média: cotas máximas do programa, não promessa de cota ofertada pelo banco. Não há cotas específicas de outras faixas nesta entrega. Referência de 30% conforme informação habitacional da Caixa, não análise de crédito.
- Fontes: links oficiais no JSON. A atualização das condições foi anunciada pela Caixa para 22/04/2026; datas de configuração não pretendem reconstruir regras históricas.

## Validação

`parseMcmvRules` valida tamanho, estrutura exata, centavos, taxas, datas, continuidade das faixas, cobertura de subfaixas e origem dos links. `loadBundledMcmvRules` entrega uma cópia independente. A verificação estrutural não comprova autenticidade: HTTPS, cache, revisão monotônica, política de integridade e falhas de rede serão tratados na 09C2. Não há execução de código remoto.

O enquadramento é somente indicativo por renda. Não constitui elegibilidade, aprovação, concessão de crédito ou proposta oficial. Cálculo SAC/Price, capacidade de pagamento, encargos, interface e integração financeira são etapas posteriores. Nenhum dado pessoal é necessário para validar os parâmetros públicos.

## Testes da entrega

```powershell
npm run typecheck
node --test tests/*.test.cjs
```

---

**Origem histórica:** `ETAPA_09C2_ATUALIZACAO_MCMV.md`

# Etapa 09C2 — Consulta e cache dos parâmetros habitacionais

Pré-requisito: 09C1 aplicada. A URL publicada e validada no navegador é `https://v1-andreflores.github.io/financas-em-dia/configuracoes/mcmv.json`. Nenhuma alteração no site, versão do aplicativo, dependências, permissões, SQLite, backups ou snapshots.

## Serviço

- `mcmvRulesDownload.ts`: GET para a URL fixa HTTPS, sem query, corpo, credenciais ou cabeçalhos pessoais. Não segue redirecionamentos. Exige HTTP 200, URL final idêntica, MIME JSON e corpo em fluxo. Limite de 64 KiB após decodificação de transporte, antes do parser; timeout de 10 segundos também cobre a leitura. A resposta nunca é executada como código.
- `mcmvRulesService.ts`: valida a configuração embarcada e o cache, aplica comparação canônica das revisões, não aceita revisão inferior ou conteúdo diferente sob a mesma revisão, nem datas de revisão retroativas. Rejeita respostas ainda não ativas ou com revisão vencida. Só troca a configuração depois da gravação bem-sucedida. Mantém a última revisão conhecida mesmo vencida (não a apresenta como vigente). Retorna cópias independentes e status para a interface.
- `mcmvRulesClient.ts`: adaptador com `expo/fetch` e AsyncStorage já instalados. A chave `@financas-em-dia/mcmv-public-rules-v1` contém somente parâmetros públicos e horário da última consulta aceita, sem dados pessoais. Não entra no snapshot, no PDF nem no backup financeiro. Não há chamada na importação nem no início do app. A futura tela chama `getLocal()` para leitura imediata e `refresh()` para atualização. A chamada manual usa `refresh({ force: true })`.

## Política de atualização

A consulta automática é limitada a uma tentativa a cada 24 horas por sessão; a última consulta bem-sucedida é persistida e também limita novas consultas após reinício. Falhas não sobrescrevem o cache. A atualização manual ignora o intervalo. Chamadas concorrentes compartilham uma operação. Caso o armazenamento esteja indisponível, não tenta substituir uma revisão que não pôde ler. Cache inválido é descartado em favor da configuração embarcada; perder os dados locais também perde o histórico de revisões posteriores à versão embarcada. A data de referência usa o calendário local. O período de revisão não constitui validade jurídica.

Confiança: HTTPS e controle editorial do repositório, validação de esquema e revisão monotônica; não há assinatura digital independente nesta entrega. HTTPS não comprova que os parâmetros são oficialmente corretos nem protege contra comprometimento do repositório. O mantenedor deve revisar as fontes oficiais e incrementar `revision` a cada alteração, inclusive datas. Não são enviados registros financeiros, renda, localização, identificadores ou autenticação; o provedor de hospedagem pode registrar IP e metadados normais de conexão. A consulta real em Android/Web, a interface e o acionamento de atualização ficam para as etapas posteriores. Os testes atuais simulam o transporte e armazenamento; não dependem de internet.

## Validação local

```powershell
npm run typecheck
node --test tests/*.test.cjs
```

---

**Origem histórica:** `ETAPA_09C3_CALCULO_HABITACIONAL.md`

# Etapa 09C3 — Motor de cálculo habitacional

Pré-requisito: etapas 09C1 e 09C2 aplicadas. Serviço de domínio puro `src/domain/services/mcmvMortgage.ts`. Não acessa Redux, armazenamento, rede nem altera os registros financeiros. O consumidor deve fornecer regras já validadas e a data local da simulação.

## Modelo

- `buildMortgageSchedule`: cronograma SAC/Price, principal, juros, encargos fixos informados, saldo e totais em centavos. Taxa mensal nominal anual em pontos-base dividida por 120.000. Juros arredondados a centavos por mês. SAC distribui o resíduo de centavos nas primeiras amortizações. Price arredonda a prestação para cima e, se necessário para cobrir juros mensais arredondados, acrescenta um centavo; a última prestação é ajustada. Valores muito pequenos podem terminar antes do prazo solicitado. Principal zero não gera parcelas nem encargos mensais.
- `maxMortgagePrincipal`: busca binária do máximo principal pela maior prestação modelada, incluindo encargos fixos. Não é limite de crédito concedido pelo banco.
- `simulateMcmvMortgage`: enquadramento por renda, faixa e intervalo de taxas; usa o maior juro do intervalo se houver informação desconhecida. Usa somente os parâmetros vigentes segundo a janela de revisão da aplicação. A renda é familiar bruta elegível, informada pelo consumidor. Não calcula aprovação, direito ao FGTS ou subsídio. Entrada em dinheiro, FGTS e subsídio hipotético são separados. Custos iniciais não são financiados; saídas pessoais incluem o FGTS utilizado, mas não o subsídio. Encargos mensais constantes são informados explicitamente; não são estimativas automáticas de seguros.
- Teto municipal desconhecido: dentro do menor teto publicado, sinaliza apenas compatibilidade com o limite conhecido; entre menor e maior, exige confirmação; acima do maior, sinaliza excesso. Limite municipal informado deve estar no intervalo publicado. Não presume município. Para teto fora do limite ou pendente, `maxPrincipalForPropertyInCents` e `extraFundingNeededInCents` são nulos: aumentar a entrada não resolve o enquadramento do imóvel.
- Cota Classe Média: 60% para usado no Sul/Sudeste e demais casos conforme SAC/Price do JSON. Incerteza de região/tipo retorna intervalo; limite conservador na estimativa. Para outras faixas, `ltvStatus=unavailable`: não existe cota específica no JSON; o máximo para o imóvel é apenas estimativa por capacidade e valor, sem confirmação da cota. Valor de compra é referência matemática, não avaliação bancária. A regra é descrita nas fontes oficiais já referenciadas no JSON.
- Capacidade: menor entre o percentual de referência sobre renda bruta e o limite sustentável informado. Se desconhecido, usa somente o teto de referência e `sustainableCapacityKnown=false`. Não presume despesas, dívidas, idade ou outras condições bancárias. A integração com os dados financeiros ocorrerá depois.
- `compareMcmvMortgages`: até 12 cenários, com prazo e amortização explícitos, sem alterações no cenário original.

## Limites da estimativa

Não inclui TR, correção monetária, juros diários, CET, seguros MIP/DFI calculados, tarifas variáveis, avaliação do imóvel, verificação da idade, elegibilidade individual ou análise de crédito. Nenhuma estimativa substitui o simulador oficial. Não altera JSON, cache, dependências, permissões, banco ou backups. Tela e integração financeira ainda pendentes.

## Validação

`npm run typecheck` e `node --test tests/*.test.cjs`. Os testes abrangem as fórmulas, os centavos, o saldo residual, a capacidade inversa, limites, hipóteses e regressão.

---

**Origem histórica:** `ETAPA_09C4_INTERFACE_HABITACIONAL.md`

# Etapa 09C4 — Interface do simulador habitacional

- Acesso: Relatórios > Minha casa própria > Abrir simulador habitacional.
- Formulário manual, sem persistência de cenários nem alteração dos dados financeiros. A integração com renda, despesas, dívidas e metas pertence às próximas etapas.
- Ao abrir, carrega configuração local e consulta o serviço de atualização pública. O serviço limita as consultas automáticas a cada 24h; atualização manual explícita. Enquanto aberto e ativo, reavalia a data e verifica periodicamente a necessidade de atualização. Nenhuma consulta habitacional é iniciada no startup do app.
- Compara SAC e Price com os mesmos parâmetros, apresenta limites conhecidos, avisos, encargos informados, custos iniciais e cronograma paginado em 12 registros.
- Se uma revisão ou data mudar, o resultado anterior não é apresentado como atual. Alterar qualquer campo exige novo cálculo. O limite de capacidade não informado é distinto de zero.
- Links externos oficiais são abertos por ação explícita. Simulador independente; não garante elegibilidade ou aprovação. TR, CET, avaliação bancária e demais encargos não são calculados automaticamente.
- TypeScript e testes automatizados: `npm run typecheck` e `node --test tests/*.test.cjs`. A validação real de interface, tema, teclado, acessibilidade, rede e cache em Android permanece para a etapa funcional.

---

**Origem histórica:** `ETAPA_09C5_CAPACIDADE_HABITACIONAL.md`

# Etapa 09C5 — Capacidade habitacional pelo orçamento

- Relatórios → Minha casa própria → Abrir simulador habitacional → Calcular com dados cadastrados.
- Selecionar uma competência salarial, por padrão a mais recente até o mês atual. Somar as fontes regulares somente dessa competência; deduções já integram o líquido. Benefícios e complementos não compõem automaticamente a renda. Receitas manuais são informativas para evitar dupla contagem. Confirmar a renda elegível de toda a família, inclusive fontes ausentes.
- Usar o ciclo financeiro atual configurado, incluindo despesas manuais efetivadas e previstas, pendências anteriores, baixas bancárias de cartões/dívidas no ciclo e compromissos em aberto até seu fim. Excluir transferências e contas de benefícios. Recorrências projetadas somente em memória.
- Cartões e dívidas: pagamentos registrados e valores em aberto não se repetem. Não é possível detectar automaticamente duplicidades entre lançamentos manuais independentes e os módulos; informar explicitamente valores sobrepostos, limitados aos respectivos totais e às despesas manuais. Parcelas em folha são informativas; revisar se estão no líquido. Pagamentos informativos e dívidas sem cronograma exigem conferência.
- Substituição do aluguel somente mediante seleção explícita e valor já presente nas despesas manuais do ciclo. Preservar custos que continuarão existindo e não usar o mesmo valor em duas conciliações. Acrescentar despesas faltantes e margem mensal.
- Capacidade estimada = máximo entre zero e renda líquida menos despesas conciliadas e margem. O motor compara com a referência percentual do JSON sobre a renda bruta, adotando o menor limite. Não é análise de crédito. O saldo bancário, limite de crédito, FGTS, meta financeira e benefício não são renda mensal.
- Revisar e confirmar antes de preencher o formulário. Alterar a renda bruta limpa a capacidade importada; alteração da data exige nova estimativa ou edição manual. Valores importados representam uma consulta pontual, não sincronização automática. Não persistir a simulação nem alterar dados financeiros. Não enviar dados pessoais ao endpoint público.
- Esta estimativa de um ciclo inclui pendências antigas por prudência. Não é previsão de toda a vigência do contrato; projeções de ciclos futuros, metas e PDF serão tratados na próxima etapa. Testes de interface nativa e consulta HTTP real continuam pendentes.

---

**Origem histórica:** `ETAPA_09C6_PLANEJAMENTO_HABITACIONAL.md`

# Etapa 09C6 — Planejamento habitacional e PDF

## Escopo

- Relatórios > Minha casa própria > Abrir simulador habitacional > Comparar SAC e Price > Planejar entrada e capacidade futura.
- Integração de leitura com uma meta do tipo Imóvel. Alvo = entrada com recursos próprios + despesas iniciais informadas. Recursos adicionais exigidos pelo cenário são mostrados no resultado da simulação, não acrescidos automaticamente ao alvo.
- Projeção de 3, 6 ou 12 ciclos completos após o ciclo que contém a data-base, respeitando o início personalizado do mês financeiro. Valores em centavos.
- Renda líquida constante revisada, despesas manuais pelo maior valor entre piso mensal confirmado e despesas conhecidas no ciclo, mais faturas e parcelas diretas conhecidas, despesas adicionais e margem. Recorrências são estendidas somente em memória. Compromissos de folha são informativos; não há aumento automático de salário.
- Pendências anteriores e do ciclo atual são apresentadas separadamente: o cenário pressupõe a regularização antes do próximo ciclo. Não se projetam novos gastos de cartão, renda extra, reajustes, descontos ou quitações não cadastrados. Conciliações e retirada de aluguel do cálculo pontual não são extrapoladas automaticamente. Caso haja compromissos duplicados em cadastros distintos, a projeção pode superestimar as despesas; o usuário deve revisar as premissas. Não há previsão de saldo bancário futuro nem análise de crédito.
- Aportes hipotéticos antes da contratação limitados ao aporte planejado, à sobra mensal e ao alvo. Não acumulam juros nem alteram contas/metas; não são acrescidos à entrada utilizada no cálculo de poder de compra.
- Capacidade mensal limitada pelo orçamento e percentual de referência. Principal máximo pela prestação e teto teórico de aquisição com recursos atuais, teto conservador de imóvel e cota mínima conhecida. Quando a cota não está disponível, o resultado não a presume. Condições, taxas e parâmetros da data-base mantidos constantes como hipótese; não há enquadramento oficial para as datas futuras.
- PDF independente, somente Android, revisão explícita e inclusão opcional da projeção/meta. Não exporta IDs, nomes de metas, contas ou lançamentos. Utiliza o renderizador textual e o serviço de compartilhamento local existentes, inclusive limpeza e retenção temporária. Não criptografado; nenhuma transmissão automática. Não inclui o cronograma integral de amortização (permanece na interface).
- Mudanças de dados, revisão, data ou formulário invalidam resultados/previews dependentes. Não há mudanças no snapshot, backup, dependências, permissões ou JSON publicado.

## Validação

Aplicar somente sobre a etapa 09C5. Executar `npm run typecheck` e `node --test tests/*.test.cjs` na raiz do projeto. Usar dados fictícios. Testes de domínio, integração do relatório e regressão; testes visuais, compartilhamento real e navegação no Android ainda pendentes para a etapa 10. Não publicar.

---

**Origem histórica:** `ETAPA_09C7_REVISAO_HABITACIONAL.md`

# Etapa 09C7 — Revisão técnica do módulo habitacional

Base: etapa 09C6 (235 testes aprovados no ambiente do desenvolvedor). Sem mudanças no schema financeiro, versão, dependências, permissões ou parâmetros publicados.

## Correções

- Vigência: data de referência do dispositivo fora do intervalo do esquema ou inválida não libera classificação e não provoca exceção na renderização. O parser de regras publicadas permanece estrito; a seção de capacidade somente é disponibilizada com parâmetros dentro da janela local.
- Download: cancela explicitamente corpos HTTP rejeitados antes da leitura e streams rejeitados durante a leitura, sem aguardar cancelamento de um transporte indisponível. Preserva GET fixo, timeout, HTTPS, ausência de credenciais e limite de 64 KiB.
- Formulário: descartar capacidade importada ao alterar renda ou alternar para preenchimento manual também descarta o valor anterior; valores manuais explicitamente informados continuam possíveis.
- Projeção: confirmação de premissas vinculada às referências financeiras, ao cenário e à revisão. Alterações exigem confirmação renovada; prévia e autorização do PDF continuam vinculadas aos dados, data e ciclo de vida.

## Revisão de limites

- Motor SAC/Price nominal mensal e valores em centavos, ajuste residual, maior parcela como referência. Não constitui CET ou oferta bancária; TR, seguros e outros encargos não são presumidos.
- Cotas, subsídios e regras dependem da informação pública e das confirmações individuais. Cotas das faixas 1–3 não estão no JSON; tetos municipais não são determinados automaticamente. Projeções são hipotéticas, sem novas despesas de cartão presumidas ou aumento de renda pelo término de consignado.
- O JSON público não contém dados de usuário. Validação estrutural e HTTPS não equivalem a assinatura independente do conteúdo; proteger o repositório e revisar toda atualização. A janela local de revisão não comprova vigência jurídica.
- PDF local sem senha, compartilhamento explícito e limpeza temporária pelo serviço existente. Não há garantia de exclusão de cópias externas. Não exporta registros individuais no relatório habitacional.

## Pendências para etapa 10 (não executar nesta entrega)

- Testar abertura, atualização real HTTPS, resposta MIME e fluxo no Android, modo avião/reabertura, falhas de rede e cache, temas, teclado, acessibilidade, bloqueio do app e exportação real do PDF.
- Validar atualização da versão publicada sem perda de dados, dependências e permissões do artefato Android de release.
- Conferir declaração de recursos financeiros, declaração de apps governamentais, descrição da loja com fontes oficiais e declaração de independência, política de privacidade e formulário de segurança dos dados (incluindo acesso ao GitHub Pages e tratamento do IP pelo provedor). Não declarar ausência de coleta sem verificar o comportamento final.
- Referências Google Play: https://support.google.com/googleplay/android-developer/answer/9876821 ; https://support.google.com/googleplay/android-developer/answer/13849271 ; https://support.google.com/googleplay/android-developer/answer/9514050 ; https://support.google.com/googleplay/android-developer/answer/10144311 .

A etapa 10, a atualização da loja e a publicação exigem autorização separada. Os testes desta etapa não substituem validação em dispositivo nem aprovação pela Google Play.

## UX10M5 — apresentação simplificada

O assistente mantém as três etapas, validações de renda elegível e capacidade conhecida, parâmetros públicos, cotas, cálculos e cronogramas anteriores. Os campos essenciais são mais explícitos, o prazo em meses exibe a equivalência em anos/meses e os botões de avanço e simulação ficam no rodapé. Os cartões SAC/Price destacam a primeira e a maior prestação, entrada própria informada mais custos iniciais e recursos adicionais estimados; juros totais, última prestação, total de prestações e gráfico de evolução permanecem acessíveis nos detalhes. Não houve atualização de parâmetros públicos, cálculo de subsídio, mudança de regras ou promessa de crédito. Validar visualmente no Android após a etapa final de experiência.
