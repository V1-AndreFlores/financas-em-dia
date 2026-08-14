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
