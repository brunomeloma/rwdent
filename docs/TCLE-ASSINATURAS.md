# Verificação técnica de consentimento e assinaturas

Candidato para homologação, sem alteração em registros existentes ou publicação.
O TCLE preserva a cópia do texto apresentado, o caso descrito pela profissional,
a identificação do paciente, profissional e, quando aplicável, responsável legal.
As marcas manuscritas ficam ligadas à versão; não reinscrever uma marca em nova
versão nem substituir a anterior pela interface. Guarda histórico anterior e
gera PDF a partir da versão registrada, não do cadastro atual. O PDF é uma cópia,
não um PDF assinado digitalmente com certificado.

A gravação exige retorno do banco e compara o estado esperado. Validar o tipo
da coluna termo_consentimento e políticas do ambiente de homologação antes de
publicar; a versão front-end não cria armazenamento imutável no servidor, prova
forte de identidade, carimbo confiável ou trilha de auditoria independente.
A futura edição versionada da anamnese é distinta: a interface bloqueia
sobrescrita da anamnese já assinada e orienta registrar informações na evolução.
Fluxos remotos legados devem receber revisão separada.

O texto atual é ponto de partida. A dentista revisa adequação ao procedimento,
especifica alternativas e riscos, confirma responsabilidade legal e segue o
fluxo aplicável a documentos específicos. Fontes oficiais consultadas:
- Manual e modelos de prontuário, CFO: https://website.cfo.org.br/modelos-de-prontuarios/
- Código de Ética Odontológica, CFO: https://transparencia.cfo.org.br/ato-normativo/?id=1634
- MP 2.200-2, art. 10: https://www.planalto.gov.br/ccivil_03/mpv/antigas_2001/2200-2.htm

O candidato integrado substitui os filtros JSON de documentos por um número de revisão (`rw_doc_rev`), sem enviar imagens ou texto de assinatura na URL. A migration aditiva `supabase/assinaturas-revisao-candidato.sql` precisa ser testada e instalada apenas no ambiente isolado antes de aceitar novas assinaturas; se não houver revisão confirmável, a gravação falha de forma explícita. O controle de concorrência não é um cofre imutável nem assinatura certificada. A proteção de versões históricas contra qualquer alteração direta no servidor ainda exige uma estratégia de armazenamento/autorizações dedicada.
A mesma migration candidata adiciona gatilhos que preservaram no PostgreSQL sintético as marcas e versões de TCLE existentes, o conteúdo de anamnese assinada e o atendimento assinado. Testamos anexar a segunda marca, impedir substituição e exclusão, e negar revisão desatualizada, inclusive sob role authenticated. Ainda não é armazenamento imutável certificado e não foi executado no Supabase real.
