# Odontograma anatômico – candidata isolada

## Objetivo
Mapa FDI permanente (32) e decíduo (20), opção de dentição mista/decíduo retido, quadrantes, frontal com raízes esquemáticas independentes, superfície incisal ou oclusal por tipo. A face lingual do superior aparece como palatina na interface/orçamento sem alterar códigos legados. Mesial/distal espelhados por quadrante, vestibular/lingual/palatina com direção convencional. Molars superiores têm regiões mesiovestibular, distovestibular, palatina; inferiores mesial e distal. Pré-molar superior primeiro tem representação separada vestibular/palatina; outros tipicamente única. Raiz adicional 1/2, observações e aviso de variação para sisos, dentes com fusão ou variação. Implante desenhado como implante esquemático, sem inferir raiz natural. Não inferir número de canais pela raiz; profissional deve conferir exame clínico e radiografia.

## Referências anatômicas consultadas
- [ISO 3950:2016, Dentistry – Designation system for teeth and areas of the oral cavity](https://www.iso.org/standard/68292.html) e [explicação dos quadrantes FDI](https://pmc.ncbi.nlm.nih.gov/articles/PMC9374817/).
- [Oral Surgery, Extraction of Roots](https://www.ncbi.nlm.nih.gov/books/NBK589696/) – padrões, raízes palatinas/vestibulares e mesial/distal, variações dos pré-molares e sisos.
- [Anatomy, Head and Neck, Primary Dentition](https://www.ncbi.nlm.nih.gov/books/NBK573074/) e [revisão sistemática da anatomia radicular de molares decíduos](https://pubmed.ncbi.nlm.nih.gov/40325295/).
- [Revisão de raízes e canais de primeiro molar superior permanente](https://pubmed.ncbi.nlm.nih.gov/16934622/) e [estudo de variabilidade de terceiros molares](https://pubmed.ncbi.nlm.nih.gov/10219121/).
- [ADA Surface Designations and Codes](https://www.ada.org/-/media/project/ada-organization/ada/ada-org/files/publications/cdt/v2024_completioninstructions_adaclaimform_202.pdf#page=10) – faces incisal/oclusal, distal, mesial, lingual/vestibular.

É um diagrama interativo, não imagem radiográfica ou atlas certificado. Variações e diagnóstico devem ser registrados pelo cirurgião-dentista após avaliação. A seleção de regiões não sugere procedimento nem altera o número de canais ou o preço.

## Vínculo com o orçamento
Marcação local até salvar; escolher procedimento exato por ID do catálogo; captar regiões por procedimento; preço do catálogo preservado (sem alterações em tabela ou fórmula). A linha comercial usa unidade por dente conforme regra existente, jamais multiplica por raízes. Histórico já existente não vira cobrança automática. A operação verifica o escopo e lê o registro de dente/linha de plano; mantém rascunho quando ocorre falha e não cria novo orçamento se a linha já está vinculada. Regiões acompanham plano e orçamento, incluindo apresentação/PDF. Aprovação em lote/individual só muda status depois de gravar e conferir orçamento. Sem migração de banco: regiões no campo Face/metadado de observações existentes.

## Validação
Node: 6 testes, incluindo todos os 52 códigos FDI, orientação dos lados, nomes e variações típicas; teste local de Chromium no fixture isolado: seleção de três raízes no dente 16, Endodontia - 3 canais de exemplo com preço manual R$987,65, uma única quantidade e orçamento salvo com as três regiões, proteção de histórico, troca de paciente, erro de gravação do plano, reintento, erro financeiro, aprovação individual, região adicional e marcação sem lançamento. Catálogo, insumos, estoque, taxas e 14 funções de cálculo/conversão comparados e preservados. Nenhum dado real, cobrança, implantação ou migração foi feito.

Para repetir: `node --test tests/odontogram-anatomy.test.cjs`. O teste UI requer cópia descartável desta candidata, `rw-fixture-db.js` obtido da branch demo já existente (commit d9e84a78d6c86244c51b890cf96aa8896368812d), troca local das URLs/chave Supabase por fixture.invalid/fixture-only; substituir script UMD Supabase por fixture; no fixture fixar ID 25 em 987.65 manual; bloquear conexão, service worker e chamadas /api. Execute com `RWDENT_ODONTO_FIXTURE_ROOT=/copia-isolada CHROMIUM_PATH=/bin/chromium python3 tests/odontogram-anatomy-ui.test.py`. Não aponte para produção. O teste bloqueia todas as conexões externas e exige fixture.invalid.

## Limites antes de publicar
Ainda precisa de revisão clínica pela responsável técnica e homologação integrada em banco isolado (esquema/RLS reais, pagamentos, concorrência entre dois aparelhos, recuperação após falha ambígua). A sequência de tabelas não é uma transação distribuída; a lógica reduz duplicações em uma sessão e confirma status, não promete atomicidade multiusuário. Não incluir na publicação visual oficial já agendada; mantenha esta candidata separada até validar e obter a decisão do titular.

### Vista incisal/oclusal refinada

As vistas anteriores foram mantidas. A vista superior usa contornos, relevos, fossas e sulcos esquemáticos diferenciados por grupo dentário e arcada. A seleção grossa continua disponível nas cinco faces e nos botões. Nos dentes posteriores, cinco locais esquemáticos da face oclusal (mesiovestibular, distovestibular, mesiolingual/mesiopalatino, distolingual/distopalatino, central) podem ser marcados separadamente no detalhe ampliado e por botão. Os pontos não representam medidas ou lesões detectadas, nem substituem fotografia ou exame clínico. Oclusal inteira continua uma seleção distinta. As marcações existentes não são migradas nem substituídas. Os nomes das regiões acompanham o procedimento selecionado no catálogo, a ficha e o orçamento; nunca multiplicam a quantidade ou o preço. A dentista confirma o procedimento, inclusive endodontia; um ponto ou raiz marcada não diagnostica ou gera cobrança.

Referências complementares:
- Anatomy, Permanent Dentition: https://www.ncbi.nlm.nih.gov/books/NBK570590/
- Anatomy, Head and Neck, Primary Dentition (figura 4): https://www.ncbi.nlm.nih.gov/books/NBK573074/figure/article-131377.image.f4/
- First Molars in Permanent Dentition: https://pmc.ncbi.nlm.nih.gov/articles/PMC8375929/
- Translating sensory input into motor output: https://pmc.ncbi.nlm.nih.gov/articles/PMC12569855/

Verificar o ajuste visual e nomenclatura com a dentista antes de uso clínico. O desenho representa as formas mais comuns, não variantes individuais.

### Separação do registro clínico e do orçamento

Cada dente tem duas ações explícitas distintas. **Registrar no histórico** grava as marcações, condição, procedimentos selecionados e observações no próprio registro clínico; não cria plano, venda, orçamento ou movimentação de estoque. O nome e a região, quando escolhidos no catálogo, ficam documentados com a data do registro, não a data presumida do tratamento. A ação **Adicionar ao orçamento** exige seleção de procedimento e validação do preço cadastrado, e só vincula o dente em edição ao plano. Rascunhos de outros dentes permanecem separados e precisam da sua própria confirmação. Marcas já existentes não entram automaticamente em um novo procedimento; a dentista pode vincular todas as regiões marcadas de propósito. Foi retirada a sugestão automática a partir de registros históricos. Nenhum valor pré-existente é recalculado.
