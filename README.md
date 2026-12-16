# Trade

Um gráfico de Bitcoin feito para duas pessoas acompanharem o mercado do jeito que já
acompanhavam no TradingView: candles, médias, RSI, algumas linhas desenhadas e um e-mail
quando o preço chega onde interessa. Só isso, sem assinatura.

![Tela do Trade: gráfico de 1 hora do Bitcoin com EMAs, RSI Levels e RSI, e a lista de ativos ao lado](docs/tela.png)

O projeto não tenta substituir uma plataforma de trading. Ele junta numa tela só os poucos
gráficos que a gente realmente olha todo dia e deixa de fora o resto.

## O que tem

**Ativos**

| Símbolo  | O que é                                  | Fonte                     |
| -------- | ---------------------------------------- | ------------------------- |
| BTCUSDT  | Bitcoin em tempo real                    | Binance                   |
| BTCUSD   | Bitcoin com histórico desde 2011         | Bitstamp                  |
| NQ1!     | Futuros da Nasdaq 100 (atraso de ~10 min) | Yahoo Finance             |
| BTC/NQ   | Bitcoin dividido pela Nasdaq             | calculado                 |
| BTC.D    | Dominância do Bitcoin                    | CoinMarketCap             |
| USDT.D   | Dominância do USDT                       | CoinMarketCap             |
| TOTAL    | Valor de mercado de todas as criptos     | CoinMarketCap             |
| BTC/M2   | Bitcoin contra a liquidez global (M2)    | Bitstamp e bancos centrais |

**No gráfico**

- Tempos de 1 minuto a 1 ano.
- EMAs 12, 26, 50 e 200, volume e RSI 14 com a média dele.
- RSI Levels: faixas sobre o preço mostrando onde o RSI entraria em sobrecompra ou
  sobrevenda. Ajuda a ver a que preço o candle atual "estica" demais.
- Relógio com o tempo até o candle fechar e variação do dia calculada como no TradingView
  (fechamento do dia anterior; na Nasdaq, a sessão da CME).
- Desenhos: linha de tendência, linha estendida, horizontal, raio horizontal, Fibonacci, régua e texto.
  Ficam salvos por ativo e por usuário.
- Tema claro e escuro.

**Alertas por e-mail**

O alerta é um cruzamento conferido no fechamento do candle: preço contra um valor, preço
contra uma EMA, RSI contra um nível ou RSI contra a média dele. Pode disparar uma vez só ou
toda vez que cruzar.

**Bitcoin x M2 global**

A soma do M2 dos Estados Unidos, da zona do euro, do Japão e do Reino Unido, convertida em
dólares e adiantada em cerca de 70 dias. A linha é ajustada ao preço do Bitcoin num período
escolhido, e a legenda mostra quanto o preço está acima ou abaixo dela. Os dados vêm direto
do Federal Reserve, do BCE, do Banco do Japão e do Banco da Inglaterra. A China fica de
fora por não ter uma fonte gratuita atualizada.

## Como funciona

É um app Next.js com um banco Postgres pequeno. O navegador recebe o BTCUSDT direto da
Binance, ao vivo; os outros ativos passam pelo servidor, que busca nas fontes e guarda em
cache para não sobrecarregar ninguém. O banco guarda só usuários, desenhos, preferências e
alertas.

Os alertas rodam numa rota (`/api/cron/alerts`) chamada a cada minuto por um agendador
externo, como o cron-job.org.

Não existe cadastro pelo site. Os usuários são criados por linha de comando.

Feito com Next.js 16, React 19, [Lightweight Charts](https://github.com/tradingview/lightweight-charts),
Tailwind CSS 4, Postgres e Nodemailer. Roda no plano gratuito da Vercel com o banco no Neon.

## Rodando no seu computador

Precisa de Node.js 20 ou mais novo e de um Postgres. O jeito mais rápido de ter um é o Docker:

```bash
docker run -d --name trade-pg -p 5433:5432 \
  -e POSTGRES_USER=trade -e POSTGRES_PASSWORD=trade -e POSTGRES_DB=trade postgres:17
```

Crie um `.env.local` na raiz:

```bash
DATABASE_URL=postgres://trade:trade@127.0.0.1:5433/trade
SESSION_SECRET=   # openssl rand -base64 32
CRON_SECRET=      # openssl rand -hex 32
ALERTS_LOOP=1     # confere os alertas pelo próprio servidor local
```

E então:

```bash
npm install
npm run db:setup                           # cria as tabelas
npm run user -- voce@exemplo.com "Seu nome" # pede a senha no terminal
npm run dev                                # http://localhost:3010
```

Para receber os alertas por e-mail, configure um Gmail com senha de app ou uma conta no
Resend. Os detalhes estão em [`src/lib/server/email.ts`](src/lib/server/email.ts).

## Publicando

1. Importe o repositório na Vercel e crie um banco Neon pela aba Storage do projeto.
   A `DATABASE_URL` entra sozinha.
2. Cadastre `SESSION_SECRET`, `CRON_SECRET` e, se quiser e-mail, `SMTP_URL` e `EMAIL_FROM`.
   Não use `ALERTS_LOOP` na Vercel.
3. Coloque a `DATABASE_URL` do Neon num `.env.production.local` e rode
   `npm run db:setup:prod` e `npm run user:prod -- email "Nome"`.
4. No cron-job.org, chame `https://seu-app.vercel.app/api/cron/alerts` a cada minuto com o
   cabeçalho `Authorization: Bearer <CRON_SECRET>`.

As funções rodam em São Paulo (`vercel.json`). Vale criar o banco na mesma região.

## Avisos

Yahoo Finance e CoinMarketCap são usados pelas APIs públicas dos sites, que não são
oficiais e podem mudar sem aviso. O app consulta pouco e guarda tudo em cache, mas não
há garantia de que continuem funcionando.

Nada aqui é recomendação de investimento. É uma ferramenta pessoal, compartilhada como está.
