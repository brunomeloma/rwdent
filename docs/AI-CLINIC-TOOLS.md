# Consultas determinísticas do assistente
O módulo `lib/ai-clinic-tools.js` não consulta rede, não recebe prontuário e não grava nada. A rota chamadora autentica, verifica clínica e vínculo ativo e usa RLS. Ela lê somente a configuração daquela clínica: `procs,taxas_cfg` para preço/orçamento; `mats,estoque` para estoque. Não envie entradas ou resultados ao modelo.

- `buscar_preco_procedimento`: `{id}` ou `{nome}`, nome exato após normalização. Se ambíguo, selecionar item; sem preço salvo ou se preço variável, revisar no app.
- `consultar_estoque`: `{id}`, `{nome}` ou `{somente_baixo:true}`. Estoque baixo segue os limites de mínimo e compra configurados. Não retorna receita, custo, ou outros registros.
- `rascunho_orcamento`: `{itens:[{id|nome,dentes?:[FDI],quantidade?:inteiro}], pagamento?:{forma,parcelas,desconto?:{tipo,valor},entrada?}}`. Dentes explícitos para cobrança por dente, nenhuma inferência clínica. O subtotal usa o preço final cadastrado. O pagamento opcional usa fórmula da Venda Rápida, somente com taxa cadastrada e desconto explicitamente informado. Em caso de dúvida, devolve rascunho sem simulação ou orienta revisão no fluxo nativo. Não salva orçamento, venda, preço, receita de insumos ou estoque.

Renderize textos como texto (não HTML). Rode `node --test tests/ai-clinic-tools.test.js` para comparar os cálculos e regras com os trechos nativos de `app.js`, usando dados fictícios.
