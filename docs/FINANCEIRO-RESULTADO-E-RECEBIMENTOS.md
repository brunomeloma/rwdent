# Resultado e recebimentos (Financeiro)

O painel é somente leitura. Ele reaproveita as vendas finalizadas carregadas no painel da clínica, o critério existente `vendaValorPago`, o custo atual existente `custoProc`, a tabela atual da maquininha e as despesas registradas. Não chama salvamento, não consulta dados adicionais e não muda preço, estoque, parcelamento, insumo ou fórmula original.

- **Base financeira registrada:** valor das vendas finalizadas e recebimentos na mesma seleção de período do painel. Vendas antigas sem extrato seguem a convenção do aplicativo, explicitada no painel. Valores por procedimento saem de um rateio proporcional ao preço das linhas efetivamente registradas, com centavos distribuídos sem perda; não é uma nova cobrança.
- **Taxas projetadas:** incidência da tabela atual nos pagamentos com meio e parcelas informados. Não é taxa histórica confirmada por adquirente ou conciliação. Sem meio ou tabela conhecidos, o resultado não é calculado. 
- **Custo e resultado estimados:** o custo atual do cadastro é aplicado à quantidade inteira do procedimento, mesmo em venda parcialmente paga. O valor recebido rateado menos esse custo e a taxa estimada dá uma visão de contribuição, não lucro contábil. Despesas registradas são mostradas separadamente; não há atribuição fictícia das despesas, comissões, custos de pacotes ou baixas antigas ao procedimento.
- **A receber:** todas as vendas finalizadas, organizadas pelo vencimento registrado do saldo. Sem data não se inventam parcelas. Cartão já contabilizado como recebido não é cobrado do paciente novamente. O ID da venda basta para conferir, sem repetir nomes de pacientes nesta seção.

Testes: `node --test tests/rw-fin-insights.test.cjs`. Inclui centavos, vendas canceladas, vencimento inválido, cartão já recebido, falta de dados, preservação do catálogo e saída HTML escapada.

