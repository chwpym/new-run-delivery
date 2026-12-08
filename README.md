# RunDelivery - App de Gestão para Entregadores

RunDelivery é um Progressive Web App (PWA) para ajudar entregadores e motoristas autônomos a gerenciar finanças, rotina de trabalho e manutenção de veículos.

O aplicativo foi projetado com foco no uso mobile e funciona com armazenamento local no dispositivo (offline-first), sem necessidade de login.

## Funcionalidades Principais

*   **Dashboard inteligente:** visão geral do desempenho financeiro mensal, incluindo receita líquida, bruta, despesas e progresso de metas.
*   **Rastreamento GPS automático:** inicia uma rota e detecta paradas para apoiar a contagem de entregas (com configurações de tempo e raio).
*   **Registros diários detalhados:** lançamentos por dia com empresa, veículo, entregas, ganhos e quilometragem. Suporte a dia de folga.
*   **Gestão de custos:** controle de despesas fixas e variáveis.
*   **Controle de abastecimento:** registro de abastecimentos com valor, litros e km.
*   **Histórico de manutenção:** registro de serviços e custos por veículo.
*   **Gerenciamento de ativos:** cadastro de empresas e veículos.
*   **Relatórios financeiros:** análises e gráficos para acompanhamento.
*   **Metas financeiras:** definição e acompanhamento de metas mensais.
*   **Backup e restauração:** exportação/importação de dados em JSON.

## Tecnologias Utilizadas

*   **Framework:** Next.js (React) com App Router
*   **Linguagem:** TypeScript
*   **Estilização:** Tailwind CSS & shadcn/ui
*   **Banco de dados local:** IndexedDB no navegador (via `idb`)
*   **PWA:** suporte para instalação no dispositivo

## Como Começar

1.  **Instale as dependências:**
    ```bash
    npm install
    ```

2.  **Rode o servidor de desenvolvimento:**
    ```bash
    npm run dev
    ```
    O aplicativo estará disponível em `http://localhost:9002`.

## Scripts Disponíveis

*   `npm run dev`: inicia o servidor de desenvolvimento com Turbopack.
*   `npm run build`: compila o aplicativo para produção.
*   `npm run start`: inicia o servidor de produção após o build.
*   `npm run lint`: executa o ESLint.
*   `npm run typecheck`: executa o TypeScript para verificação de tipos.
*   `npm run test`: executa os testes automatizados (Vitest).
