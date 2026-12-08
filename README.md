# CryptoScope

CryptoScope is a Next.js starter for a multi-source crypto market terminal. This first scaffold includes:
- Binance spot 24-hour market ticker feed (public market data endpoint)
- Binance WebSocket live ticker updates in the browser
- GeckoTerminal newest-pools feed for supported chains
- Search, market sorting, gainers/losers, and market overview
- Dark responsive terminal layout

## Important data limitations
This is a working starter, not a deployed production service. Binance data covers Binance-listed spot symbols, not every token in existence. GeckoTerminal's public newest-pools feed is chain-specific and subject to provider limits. A token's appearance in a pool does not mean it is safe, audited, liquid, or listed on a centralized exchange.

CoinGlass derivatives metrics, broad historical coverage, persistent watchlists, alerts, authentication, rate-limit controls, and a production database are not enabled in this scaffold. They require credentials, provider plan review, and additional implementation. Never put API keys in client-side code.

## Run locally
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local` and add keys only when you have them.
3. Run `npm install`
4. Run `npm run dev`
5. Open http://localhost:3000

## Before production
- Review provider terms, quotas, attribution requirements, and commercial-use rights.
- Add a licensed market-data provider for broad all-market coverage and derivatives.
- Add Postgres + migrations, Redis caching, background ingestion, monitoring, and alerting.
- Add API throttling, schema validation, retries/backoff, stale-data flags, and health checks.
- Add authentication and secure server-side secret storage.
- Deploy to a managed host and configure a domain and TLS.
