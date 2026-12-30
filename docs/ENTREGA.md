# GCE | Relatório de evolução

Versão local para avaliação. Nenhuma publicação, mudança no banco em uso, contratação ou emissão real. O projeto anterior permanece separado. O arquivo GCE-Configuracao.md acompanha a distribuição e corresponde a docs/OPERACAO.md.

## 1 • Auditoria anterior às alterações

A aplicação usa React, TypeScript, Vite e Supabase Auth. App.tsx organiza as áreas. Team.tsx trata perfis e convites, store.tsx sincroniza o negócio e domain.ts aplica operações, movimentos, auditorias e idempotência. Identidade já existe. O acesso de superadministrador corresponde a administrador ativo por empresa. A conta anterior selecionava um vínculo sem escolha explícita.

As migrações 0001 a 0004 já existiam. empresas, membros, produtos, variantes, vendas e movimentos têm RLS. Os fluxos atuais escrevem principalmente em gce_estado.dados, JSONB com revisão por empresa. Replicar vendas e produtos nas tabelas antigas criaria duas fontes de dados. Perfis e convites ficam no esquema privado com acesso por funções. O estoque separa saldo físico, reservas e quarentena. O colaborador consulta uma projeção reduzida.

Somente leitura nesta fase. Os 21 testes anteriores passaram. Riscos a monitorar incluem conflitos de revisão entre operadores, crescimento do JSON, permissões amplas dos administradores sobre o próprio estado e referências a vendas dentro de JSON sem chave estrangeira SQL. A auditoria não certifica a infraestrutura externa.

## 2 • Central de Empresas

Alterados src/App.tsx, src/store.tsx e src/Team.tsx. Central criada em src/Fiscal.tsx com estilos em src/fiscal.css, importados por src/main.tsx. Busca por empresa e CNPJ, criação, pendências, acesso e retorno. Colaborador segue para consulta. O administrador só vê vínculos próprios. A seleção troca o contexto e reinicia o conteúdo da tela.

Nova 0005_central.sql cria índice em membros e funções gce_contexto e gce_central. Preserva RLS existente. A função antiga gce_conta continua para vínculo único e bloqueia escolha ambígua. A cópia portátil de 0004 omite duas personalizações de conta e nome da instalação original. Nunca reaplique 0004 em Identidade.

Testes locais passaram para Central, conta anterior, convite, isolamento, seleção indevida e duplicidade. Falta testar login real com vários usuários, convite por e-mail e troca em abas simultâneas. Colaboradores com vários vínculos sem administração não possuem seletor dedicado.

## 3 • Empresa, clientes, pedidos e vendas

Criados src/Clients.tsx, src/cadastro.ts e server/validation.js. Alterados src/types.ts, src/domain.ts, src/Orders.tsx, src/App.tsx e src/Sidebar.tsx. O formulário empresarial está no módulo Fiscal. A busca externa por CNPJ numérico é opcional e pede confirmação. A ficha reutilizável reúne identificação, contato, endereço e histórico. Pedidos vinculam clientes e mantêm reserva e entrega. Em Vendas, o novo campo é o nome. Dados adicionais podem ser completados na revisão fiscal.

Nova 0006_cadastro.sql cria public.gce_fiscal por empresa, leitura via RLS de administrador e gravação por salvar_emitente com revisão. Acrescenta validação por gatilho a gce_estado. Clientes, vínculos e tributação do produto são extensões do JSON da empresa. Sem recadastro obrigatório de vendas antigas.

Passaram testes de documentos, cliente repetido, isolamento, entrega e reserva. Conferir a consulta externa com autorização, homônimos, cadastros históricos, dados incompletos e concorrência em homologação. O endereço cadastral pode mudar. Confira o destinatário na emissão.

## 4 • Área Fiscal

Novos componentes em src/Fiscal.tsx, src/gateway.ts, src/fiscal.css, server/review.js, server/vault.mjs e ícones de Clientes e Fiscal em public/icons. Visão geral, emitente, certificado, tributação de produto, notas e integrações. Reutiliza 0006 e o cofre de 0007. Sem outra política. Passaram validações básicas de GTIN, CST/CSOSN, integridade do cofre e certificado sintético. Falta validar A1 real, cadeia completa, revogação e rotação. O cofre local não instala o certificado no provedor.

## 5 • Backend fiscal experimental

Novos api/fiscal.mjs e server/focus.mjs. Alterados vercel.json, package.json, package-lock.json, tsconfig.json, .gitignore e .env.example. Nova 0007_integracoes.sql cria papel sem login gce_fiscal_backend, validação de vínculo e tabelas privadas a1, notas, eventos e importacoes com política por_empresa. Políticas backend_estado, backend_perfil e backend_nome autorizam leitura restrita de gce_estado, gce_fiscal e empresas. Sem permissão de baixa de estoque pelo papel fiscal.

O servidor verifica a sessão, isola a empresa na transação, protege conteúdos com AES-GCM e registra a tentativa antes da transmissão. Referência única por empresa, venda e ambiente. Há consulta, cancelamento, armazenamento de resposta, protocolo e coleta de XML e DANFE quando disponíveis. Passaram testes com resposta simulada, timeout, bloqueio de origem externa, falta de autorização, RLS e duplicidade. Pendente homologar contrato da API, campos de retorno, arquivos e cancelamento. Não há processamento automático de pendências, reemissão de rejeitadas ou contingência.

## 6 • Revisão manual da NF-e modelo 55

Usa os arquivos e políticas das fases 4 e 5. Seleção de venda válida, vínculo e complemento do destinatário, itens, pendências, prévia no servidor e confirmação. O servidor recalcula o resumo antes do envio. O estado fiscal é separado da venda. A regra depende de revisão específica por venda. Os testes de classificação não aceitam só um HTTP bem-sucedido como autorização. Nenhum ciclo completo foi validado na SEFAZ. Conferência tributária, numeração, impostos, arredondamento e reconciliação externa continuam obrigatórios.

## 7 • TikTok Shop parcial

Novo server/tiktok.mjs integrado à API e interface das fases anteriores. Fila privada de 0007. Consulta assinada das últimas 24 horas com credenciais previamente autorizadas, limitada a cinco páginas de 20. Repetições por loja e pedido são ignoradas. Testes simulados passaram para falta de acesso e repetição. Sem OAuth completo, renovação, conciliação de SKU, atualização de pedidos, associação automática a vendas, emissão ou envio de nota ao canal. Nenhuma loja conectada.

## 8 • Verificação e entrega

Novos src/fiscal.test.ts, tests/backend.mjs, tests/cert.mjs e tests/database.mjs. Ampliado src/equipe.test.tsx. README.md atualizado e docs/ENTREGA.md e docs/OPERACAO.md criados. Nenhuma migração adicional.

Uma verificação de renderização inicialmente mostrou login no lugar da Central sem dados operacionais. A ordem das condições foi corrigida. O teste de renderização passou. Ver roteiro de configuração para repetir testes e acompanhar pendências. Não há autorização para migrar ou publicar.

Resultado final local: 27 testes da aplicação e 6 do backend passaram. As 7 migrações foram executadas em PGlite e as verificações SQL passaram. TypeScript e compilação Vite passaram. O ambiente Windows impediu a carga padrão da configuração via esbuild, portanto Vitest e Vite foram chamados pelas APIs com JSX automático. O teste de layout no Edge falhou na inicialização do processo gráfico em 360 e 1280 px. Responsividade visual e navegação interativa seguem pendentes. Nenhum teste utilizou dados fiscais reais.
