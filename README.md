# Trade

Gráficos estilo TradingView para uso pessoal (2 usuários): BTC e outros ativos, EMAs, RSI,
RSI Levels, desenhos, alertas por e-mail e Bitcoin x M2 global.

## Rodar no computador

```bash
npm install
npm run db:setup                         # cria as tabelas no Postgres do .env.local
npm run user -- email@exemplo.com "Nome" # cria/atualiza usuário (senha pedida no terminal)
npm run dev                              # http://localhost:3010
```

## Produção (Vercel + Neon)

Variáveis na Vercel (Settings → Environment Variables):

| Variável        | O que é                                                          |
| --------------- | ---------------------------------------------------------------- |
| `DATABASE_URL`  | Criada pela integração do Neon (endereço com `-pooler`)          |
| `SESSION_SECRET`| Chave do cookie de login: `openssl rand -base64 32`              |
| `CRON_SECRET`   | Chave do agendador de alertas: `openssl rand -hex 32`            |
| `SMTP_URL`      | Opcional, para e-mail dos alertas (ver `src/lib/server/email.ts`) |
| `EMAIL_FROM`    | Opcional, remetente dos e-mails                                  |

Não defina `ALERTS_LOOP` na Vercel. Os alertas são checados por um agendador externo
(cron-job.org, a cada minuto) chamando `GET /api/cron/alerts` com o cabeçalho
`Authorization: Bearer <CRON_SECRET>`.

Banco de produção: coloque `DATABASE_URL=...` do Neon em `.env.production.local`
(fica fora do git) e rode:

```bash
npm run db:setup:prod
npm run user:prod -- email@exemplo.com "Nome"
```

As funções rodam em São Paulo (`gru1`, ver `vercel.json`); crie o banco Neon em
`aws-sa-east-1` para ficar perto.
