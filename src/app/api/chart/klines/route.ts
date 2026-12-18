
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type MarketType = "spot" | "futures";

type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const EXCHANGES = [
  "binance",
  "okx",
  "bybit",
  "kucoin",
  "gate",
  "gateio",
  "bitget",
];

const INTERVALS = [
  "1m", "3m", "5m", "15m", "30m",
  "1h", "2h", "4h", "6h", "8h", "12h",
  "1d", "3d", "1w", "1M",
];

function number(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function splitSymbol(input: string) {
  const cleaned = input.toUpperCase().replace(/[-_/]/g, "");

  const quotes = [
    "USDT", "USDC", "BUSD", "BTC", "ETH", "EUR", "USD",
  ];

  const quote = quotes.find((q) => cleaned.endsWith(q));

  if (!quote || cleaned.length <= quote.length) {
    throw new Error("Invalid symbol. Example: BTCUSDT");
  }

  return {
    base: cleaned.slice(0, -quote.length),
    quote,
  };
}

function symbolFor(
  exchange: string,
  symbol: string,
  marketType: MarketType
) {
  const { base, quote } = splitSymbol(symbol);

  switch (exchange) {
    case "okx":
      return marketType === "futures"
        ? `${base}-${quote}-SWAP`
        : `${base}-${quote}`;

    case "gate":
    case "gateio":
      return `${base}_${quote}`;

    case "kucoin":
      if (marketType === "futures") {
        const kucoinBase = base === "BTC" ? "XBT" : base;
        return `${kucoinBase}${quote}M`;
      }
      return `${base}-${quote}`;

    default:
      return `${base}${quote}`;
  }
}

function okxInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1m", "3m": "3m", "5m": "5m",
    "15m": "15m", "30m": "30m",
    "1h": "1H", "2h": "2H", "4h": "4H",
    "6h": "6H", "12h": "12H",
    "1d": "1D", "3d": "3D", "1w": "1W", "1M": "1M",
  };

  return map[interval] || "1m";
}

function bybitInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1", "3m": "3", "5m": "5",
    "15m": "15", "30m": "30",
    "1h": "60", "2h": "120", "4h": "240",
    "6h": "360", "12h": "720",
    "1d": "D", "1w": "W", "1M": "M",
  };

  if (interval === "3d") {
    throw new Error("Bybit does not support native 3-day candles.");
  }

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported Bybit interval: ${interval}`);
  }

  return result;
}

function kucoinSpotInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1min", "5m": "5min", "15m": "15min",
    "30m": "30min", "1h": "1hour", "2h": "2hour",
    "4h": "4hour", "6h": "6hour", "8h": "8hour",
    "12h": "12hour", "1d": "1day", "1w": "1week",
  };

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported KuCoin Spot interval: ${interval}`);
  }

  return result;
}

function kucoinFuturesInterval(interval: string) {
  const map: Record<string, number> = {
    "1m": 1, "5m": 5, "15m": 15, "30m": 30,
    "1h": 60, "2h": 120, "4h": 240,
    "8h": 480, "12h": 720, "1d": 1440, "1w": 10080,
  };

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported KuCoin Futures interval: ${interval}`);
  }

  return result;
}

function bitgetSpotInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1min", "3m": "3min", "5m": "5min",
    "15m": "15min", "30m": "30min",
    "1h": "1hour", "4h": "4hour", "6h": "6hour",
    "12h": "12hour", "1d": "1day", "3d": "3day",
    "1w": "1week", "1M": "1M",
  };

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported Bitget Spot interval: ${interval}`);
  }

  return result;
}

function bitgetFuturesInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1m", "3m": "3m", "5m": "5m",
    "15m": "15m", "30m": "30m",
    "1h": "1H", "4h": "4H", "6h": "6H",
    "12h": "12H", "1d": "1D", "3d": "3D",
    "1w": "1W", "1M": "1M",
  };

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported Bitget Futures interval: ${interval}`);
  }

  return result;
}

function gateInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1m", "5m": "5m", "15m": "15m",
    "30m": "30m", "1h": "1h", "4h": "4h",
    "8h": "8h", "1d": "1d", "1w": "7d",
  };

  const result = map[interval];

  if (!result) {
    throw new Error(`Unsupported Gate interval: ${interval}`);
  }

  return result;
}

async function getJson(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Exchange HTTP error: ${response.status}${body ? ` - ${body.slice(0, 250)}` : ""}`
    );
  }

  return response.json();
}

function normalize(
  rows: unknown[],
  format:
    | "standard"
    | "gate"
    | "gate-futures"
    | "kucoin-spot"
    | "kucoin-futures"
): Candle[] {
  return rows
    .map((item: any): Candle => {
      let time = 0;
      let open = 0;
      let high = 0;
      let low = 0;
      let close = 0;
      let volume = 0;

      if (format === "gate-futures") {
        // Gate Futures response format: object fields.
        time = number(item.t);
        open = number(item.o);
        high = number(item.h);
        low = number(item.l);
        close = number(item.c);
        volume = number(item.v);
      } else if (format === "gate") {
        // Gate Spot response format: array.
        time = number(item[0]);
        volume = number(item[1]);
        close = number(item[2]);
        high = number(item[3]);
        low = number(item[4]);
        open = number(item[5]);
      } else if (format === "kucoin-spot") {
        time = number(item[0]);
        open = number(item[1]);
        close = number(item[2]);
        high = number(item[3]);
        low = number(item[4]);
        volume = number(item[5]);
      } else if (format === "kucoin-futures") {
        time = number(item[0]);
        open = number(item[1]);
        high = number(item[2]);
        low = number(item[3]);
        close = number(item[4]);
        volume = number(item[5]);
      } else {
        time = number(item[0]);
        open = number(item[1]);
        high = number(item[2]);
        low = number(item[3]);
        close = number(item[4]);
        volume = number(item[5]);
      }

      if (time > 100000000000) {
        time = Math.floor(time / 1000);
      }

      return { time, open, high, low, close, volume };
    })
    .filter((c) =>
      c.time > 0 &&
      c.open > 0 &&
      c.high > 0 &&
      c.low > 0 &&
      c.close > 0
    )
    .sort((a, b) => a.time - b.time);
  type CandleCacheEntry = {
  candles: Candle[];
  expiresAt: number;
  savedAt: number;
};

const candleCache = new Map<string, CandleCacheEntry>();
const candleRequests = new Map<string, Promise<Candle[]>>();

async function getCachedCandles(
  key: string,
  loader: () => Promise<Candle[]>
): Promise<Candle[]> {
  const now = Date.now();
  const cached = candleCache.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.candles;
  }

  const pending = candleRequests.get(key);
  if (pending) return pending;

  const request = loader();
  candleRequests.set(key, request);

  try {
    const candles = await request;

    candleCache.set(key, {
      candles,
      expiresAt: Date.now() + 30_000,
      savedAt: Date.now(),
    });

    return candles;
  } catch (error) {
    if (cached && Date.now() - cached.savedAt < 10 * 60_000) {
      return cached.candles;
    }

    throw error;
  } finally {
    candleRequests.delete(key);
  }
}
}

async function getBinance(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  const host =
    marketType === "futures"
      ? "https://fapi.binance.com"
      : "https://api.binance.com";

  const path =
    marketType === "futures"
      ? "/fapi/v1/klines"
      : "/api/v3/klines";

  const url =
    `${host}${path}?symbol=${encodeURIComponent(symbol)}` +
    `&interval=${encodeURIComponent(interval)}&limit=${limit}`;

  return normalize(await getJson(url), "standard");
}

async function getOKX(
  symbol: string,
  interval: string,
  limit: number
): Promise<Candle[]> {
  const url =
    "https://www.okx.com/api/v5/market/candles" +
    `?instId=${encodeURIComponent(symbol)}` +
    `&bar=${encodeURIComponent(okxInterval(interval))}` +
    `&limit=${limit}`;

  const json = await getJson(url);

  if (json.code !== "0") {
    throw new Error(json.msg || "OKX candle request failed");
  }

  return normalize(json.data || [], "standard");
}

async function getBybit(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  const category = marketType === "futures" ? "linear" : "spot";

  const url =
    "https://api.bybit.com/v5/market/kline" +
    `?category=${category}` +
    `&symbol=${encodeURIComponent(symbol)}` +
    `&interval=${encodeURIComponent(bybitInterval(interval))}` +
    `&limit=${limit}`;

  const json = await getJson(url);

  if (json.retCode !== 0) {
    throw new Error(json.retMsg || "Bybit candle request failed");
  }

  return normalize(json.result?.list || [], "standard");
}

async function getKucoin(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  const endAt = Date.now();

  if (marketType === "futures") {
    const granularity = kucoinFuturesInterval(interval);
    const startAt = endAt - granularity * 60 * 1000 * limit;

    const url =
      "https://api-futures.kucoin.com/api/v1/kline/query" +
      `?symbol=${encodeURIComponent(symbol)}` +
      `&granularity=${granularity}` +
      `&from=${startAt}` +
      `&to=${endAt}`;

    const json = await getJson(url);

    if (json.code !== "200000") {
      throw new Error(json.msg || "KuCoin Futures request failed");
    }

    return normalize(json.data || [], "kucoin-futures");
  }

  const seconds: Record<string, number> = {
    "1m": 60, "5m": 300, "15m": 900, "30m": 1800,
    "1h": 3600, "2h": 7200, "4h": 14400,
    "6h": 21600, "8h": 28800, "12h": 43200,
    "1d": 86400, "1w": 604800,
  };

  const intervalSeconds = seconds[interval];

  if (!intervalSeconds) {
    throw new Error(`Unsupported KuCoin Spot interval: ${interval}`);
  }

  const startAt = Math.floor(endAt / 1000) - intervalSeconds * limit;

  const url =
    "https://api.kucoin.com/api/v1/market/candles" +
    `?symbol=${encodeURIComponent(symbol)}` +
    `&type=${encodeURIComponent(kucoinSpotInterval(interval))}` +
    `&startAt=${startAt}` +
    `&endAt=${Math.floor(endAt / 1000)}`;

  const json = await getJson(url);

  if (json.code !== "200000") {
    throw new Error(json.msg || "KuCoin Spot request failed");
  }

  return normalize(json.data || [], "kucoin-spot");
}

async function getGate(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  const endpoint =
    marketType === "futures"
      ? "https://api.gateio.ws/api/v4/futures/usdt/candlesticks"
      : "https://api.gateio.ws/api/v4/spot/candlesticks";

  const parameter =
    marketType === "futures" ? "contract" : "currency_pair";

  const url =
    `${endpoint}?${parameter}=${encodeURIComponent(symbol)}` +
    `&interval=${encodeURIComponent(gateInterval(interval))}` +
    `&limit=${limit}`;

  const rows = await getJson(url);

  return normalize(
    Array.isArray(rows) ? rows : [],
    marketType === "futures" ? "gate-futures" : "gate"
  );
}

async function getBitget(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  let url: string;

  if (marketType === "futures") {
    const params = new URLSearchParams({
      symbol,
      productType: "USDT-FUTURES",
      granularity: bitgetFuturesInterval(interval),
      limit: String(limit),
    });

    url =
      "https://api.bitget.com/api/v2/mix/market/candles?" +
      params.toString();
  } else {
    const params = new URLSearchParams({
      symbol,
      granularity: bitgetSpotInterval(interval),
      limit: String(Math.min(limit, 1000)),
    });

    url =
      "https://api.bitget.com/api/v2/spot/market/candles?" +
      params.toString();
  }

  const json = await getJson(url);

  if (json.code !== "00000") {
    throw new Error(json.msg || "Bitget candle request failed");
  }

  return normalize(json.data || [], "standard");
}

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;

    const exchange = (params.get("exchange") || "binance").toLowerCase();
    const rawSymbol = (params.get("symbol") || "BTCUSDT").toUpperCase();
    const interval = params.get("interval") || "1m";

    const marketType = (
      params.get("marketType") || "spot"
    ).toLowerCase() as MarketType;

    const requestedLimit = Number(params.get("limit") || 500);

    if (!EXCHANGES.includes(exchange)) {
      return NextResponse.json(
        {
          success: false,
              const cacheKey = [
      exchange,
      symbol,
      marketType,
      interval,
      limit,
    ].join(":");

    const candles = await getCachedCandles(
      cacheKey,
      async () => {
        switch (exchange) {
          case "binance":
            return getBinance(symbol, interval, limit, marketType);

          case "okx":
            return getOKX(symbol, interval, limit);

          case "bybit":
            return getBybit(symbol, interval, limit, marketType);

          case "kucoin":
            return getKucoin(symbol, interval, limit, marketType);

          case "gate":
          case "gateio":
            return getGate(symbol, interval, limit, marketType);

          case "bitget":
            return getBitget(symbol, interval, limit, marketType);

          default:
            throw new Error("Unsupported exchange");
        }
      }
    );
          error: "Unsupported exchange",
          allowed: EXCHANGES,
        },
        { status: 400 }
      );
    }

    if (!INTERVALS.includes(interval)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid interval",
          allowed: INTERVALS,
        },
        { status: 400 }
      );
    }

    if (marketType !== "spot" && marketType !== "futures") {
      return NextResponse.json(
        {
          success: false,
          error: "marketType must be spot or futures",
        },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(requestedLimit) ||
      requestedLimit < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid candle limit",
        },
        { status: 400 }
      );
    }

    const limit = Math.min(1000, requestedLimit);

    const symbol = symbolFor(exchange, rawSymbol, marketType);

    let candles: Candle[];

    switch (exchange) {
      case "binance":
        candles = await getBinance(symbol, interval, limit, marketType);
        break;

      case "okx":
        candles = await getOKX(symbol, interval, limit);
        break;

      case "bybit":
        candles = await getBybit(symbol, interval, limit, marketType);
        break;

      case "kucoin":
        candles = await getKucoin(symbol, interval, limit, marketType);
        break;

      case "gate":
      case "gateio":
        candles = await getGate(symbol, interval, limit, marketType);
        break;

      case "bitget":
        candles = await getBitget(symbol, interval, limit, marketType);
        break;

      default:
        throw new Error("Unsupported exchange");
    }

    if (candles.length === 0) {
      throw new Error(
        `No candle data found for ${rawSymbol} on ${exchange}.`
      );
    }

    return NextResponse.json(
      {
        success: true,
        exchange,
        symbol: rawSymbol,
        marketType,
        interval,
        count: candles.length,
        candles,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
                  headers: {
          "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
        },
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unable to load candles";

    return NextResponse.json(
      {
        success: false,
        error: message,
        updatedAt: new Date().toISOString(),
      },
      { status: 502 }
    );
  }
}
