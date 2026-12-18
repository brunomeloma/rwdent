# Revisão defensiva de segurança — 18/12/2026
Escopo: exclusivamente o candidato isolado e banco/arquivos fictícios; não foram enviados ataques ao domínio oficial, acessados dados privados de pacientes, modificadas senhas/estoque/preços nem executados deployments.

## Correções
- Portal: limite de tamanho real do corpo, origem HTTPS e proxy confiáveis, contadores globais e por rede pseudonimizados, bloqueio em caso de falha, limites de acesso em PostgreSQL, expiração e remoção oportunista de cópias. Encerrar sessão remove a cópia. O acesso do titular também nega associações e múltiplas clínicas ambíguas.
- Agenda online: rejeição de contexto ambíguo no servidor, limites globais/públicos e por operador, CSP estrita na página pública. Não inclui DDoS real nem proteção de borda verificada.
- Assinaturas: quatro botões tratam o nome de atendimento/paciente como texto de dado, não como JavaScript. Assinaturas e valores existentes ficam intactos.
- PDF: PDF.js 6.5.438 e jsPDF 4.2.1, URL fixada; jsPDF tem verificação de integridade (SHA-384 conferido com artefato oficial). Leitura sem avaliação de código, com limites de arquivo, páginas, imagens e dimensões, e liberação do worker. Evita truncar silenciosamente notas extensas. Referências: https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq ; https://github.com/advisories/GHSA-hq66-cqwq-w95j ; https://github.com/parallax/jsPDF/security/advisories/GHSA-67pg-wm7f-q7fj ; https://github.com/advisories/GHSA-wfv2-pwc8-crg5 .
- npm audit das dependências servidor declaradas, resolução atual em diretório descartável: zero alertas conhecidos; não significa ausência de falhas futuras.

## Evidência
Testes de HTTP com adaptadores isolados, cenários de payload grande, cabeçalhos/origens incorretos, ausência de sessão, escopo ambíguo e excesso de tentativas. PGlite com RLS e revogação de acessos diretos; PostgreSQL 17.6 de teste com duas sessões, no agendamento e operações de financeiro/notas. Navegador local com texto fictício e PDFs válidos de exemplo. Nenhuma carga maliciosa real enviada ao sistema oficial.

## Gates de liberação
Validação integrada dos serviços reais em homologação: autenticação, storage, PostgREST, provider de pagamentos, OCR e push. Configurar WAF, limites e logs sem informação pessoal, proteção de API/credenciais, retenção periódica e rollback. Portal/agenda online continuam desligados por padrão. O candidato não está autorizado a substituir a atualização visual separada agendada. Nenhum teste garante segurança absoluta.
