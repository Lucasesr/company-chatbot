# Chatbot com os dados da empresa

> **Código para avaliação.** Pode ser lido e executado localmente, só para avaliar o trabalho do autor. Não é permitido usar em outros projetos, distribuir ou vender. Veja [LICENSE](LICENSE).
>
> _Source available for evaluation only: you may read it and run it locally. See [LICENSE](LICENSE)._

**Demonstração no ar:** https://lucaseduardo.com/demos/company-chatbot/ · **Portfólio:** https://lucaseduardo.com

Assistente que responde com documentos (busca híbrida) e com dados do banco (funções), respeita o acesso de cada pessoa e mostra cada etapa da resposta.

> **Demonstração.** A Distribuidora Exemplo, as pessoas, os documentos e os pedidos são fictícios. O login não tem senha de propósito.

## Como rodar

```bash
cd company-chatbot
VITE_ADAPTER=http ./build-web.sh   # interface ligada à API real, em dist-http/
docker compose up -d               # na primeira vez baixa cerca de 3,7 GB de modelos
```

- Interface: http://127.0.0.1:4751/demos/company-chatbot/
- API: http://127.0.0.1:4750 (`/health`, `/api/session`, `/api/ask`)
- `docker compose down` encerra e guarda os dados; `down -v` também apaga banco e modelos.

A versão pública sai de `./build-web.sh` (`dist-web/`): usa o mesmo motor, com vetores simplificados e IA simulada, sem rede.

### Usar uma API de IA no lugar do modelo local

```bash
AI_PROVIDER=api AI_API_URL=https://endereco/v1 AI_API_KEY=... AI_MODEL=... docker compose up -d
```

Serve qualquer serviço compatível com `/chat/completions` e `response_format: json_schema`. Testado pela rota `/v1` do próprio Ollama; nenhuma API paga foi testada. Modelos que "pensam" por padrão ficam bem mais lentos nesse modo. Os vetores continuam no Ollama; só a pergunta e os trechos encontrados vão para a API.

## Caminho de uma pergunta

1. **Entrada** (código): tamanho, comandos para mudar regras, cara de SQL.
2. **Rota** (código): código de pedido, estoque ou saldo de férias vira chamada de função. Se isso basta, a resposta sai sem IA.
3. **Busca híbrida**: palavras (`tsvector`) e sentido (`pgvector`), unidas por posição (Reciprocal Rank Fusion). Sem evidência, a resposta é "não sei", sem chamar a IA.
4. **IA**: recebe pergunta, dados e até três trechos, em JSON, e devolve JSON com resposta e fontes.
5. **Saída** (código): fonte existente, números presentes no material, sem links. Reprovou ou a IA caiu: sai a citação literal.

## Segurança

- **O perfil vem da sessão.** A pergunta não tem campo de usuário nem de perfil.
- **Banco por funções.** A API entra como `assistant`, que não lê tabelas: só executa as cinco funções do schema `api`. Elas filtram pelo usuário e rodam em transação de leitura, com limite de 3 s.
- **Query injection.** O código do pedido é extraído por formato e todo valor vai como parâmetro.
- **Prompt injection.** Há filtro na pergunta e na indexação (o "Aviso do fornecedor" traz um comando escondido de propósito). A resposta só passa se cada número estiver no material consultado: número que veio só da pergunta não conta. Filtro por padrão de texto não pega tudo (troca de letras por parecidas, por exemplo). Por isso a IA nunca recebe o que a pessoa não pode ver, e não tem como executar nada.
- **Personas** mudam só o tom. O acesso fica em `role_access`, no banco.
- Limite de 20 perguntas por minuto por sessão, 60 por endereço e quatro ao mesmo tempo. Atrás de um proxy, configure `trustProxy` no Fastify; sem isso, todos contam como um só endereço. Erros não mostram detalhes internos.

## Testes

```bash
pnpm typecheck && pnpm test                          # motor, proteções e API com dados em memória
CHATBOT_API=http://127.0.0.1:4750 pnpm test          # soma Postgres e modelos reais (exige docker compose up)
pnpm test:e2e                                        # navegador, sobre dist-web/
```

## Limitações conhecidas

- Cada pergunta é tratada sozinha: "e abaixo disso?" não funciona.
- A conferência da saída pega número e fonte errados, não todo erro de interpretação.
- A semelhança mínima (0,47) foi ajustada para o `bge-m3` com cerca de 20 perguntas. Outro modelo ou outro acervo pede nova calibração.
- As sessões ficam na memória da API: reiniciar encerra todas.
