# GCE · Gestão e Controle Empresarial

O GCE reúne estoque, pedidos e vendas para empresas que trabalham com produtos de diferentes tamanhos, cores e personalizações. A proposta é responder à seguinte pergunta antes de fechar a venda. **Quantas peças ainda estão disponíveis depois das reservas?**

Por exemplo, se há 12 camisetas pretas tamanho M e 4 já estão reservadas, a equipe pode vender 8. O sistema acompanha a reserva até a entrega ou o cancelamento e registra as movimentações para conferência.

## Como o projeto funciona

- **Estoque e vendas** — cadastro de variantes, entradas, contagens, ajustes, trocas e devoluções.
- **Atendimento** — clientes, pedidos em preparação e acompanhamento das entregas.
- **Gestão** — indicadores por período, relatórios e permissões por empresa.

A interface usa React e TypeScript. As [regras de negócio](src/domain.ts) separam o saldo físico do reservado e tratam operações repetidas. Os [testes](src/domain.test.ts) mostram os cenários cobertos. O [estado da aplicação](src/store.tsx) integra a interface ao Supabase. As [migrações SQL](supabase/migrations) documentam a evolução do banco.

## Executar localmente

Use Node.js 22 e npm. Prepare um projeto Supabase isolado seguindo o [guia de configuração](docs/OPERACAO.md). Copie .env.example para .env.local e preencha as variáveis de teste. Mantenha as credenciais do servidor fora do frontend.

~~~sh
npm ci
npm test
npm run build
npm run dev
~~~

O Vite inicia apenas a interface. A API fiscal é experimental e restrita à homologação. Consulte o [relatório técnico](docs/ENTREGA.md) antes de testar integrações.

O histórico Git cobre o código e as migrações. Os dados do Supabase, arquivos enviados e credenciais exigem backup separado.

