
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

type CandleResult = {
  candles: Candle[];
  sourceExchange: string;
};

type CacheEntry = {
  result: CandleResult;
  expiresAt: number;
  savedAt: number;
};

const CACHE_TTL = 60_000;
const STALE_TTL = 10 * 60_000;
const MAX_CACHE_ENTRIES = 500;

const candleCache = new Map<string, CacheEntry>();
const pendingRequests = new Map<string, Promise<CandleResult>>();
const hostCooldowns = new Map<string, number>();

const INTERVALS = [
  "1m", "3m", "5m", "15m", "30m",
  "1h", "2h", "4h", "6h", "8h", "12h",
  "1d", "3d", "1w", "1M",
];

// ========================================
// CACHE
// ========================================

async function getCachedCandles(
  key: string,
  loader: () => Promise<CandleResult>
): Promise<CandleResult> {
  const now = Date.now();
  const cached = candleCache.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.result;
  }

  const pending = pendingRequests.get(key);
  if (pending) return pending;

  const request = (async () => {
    try {
      const result = await loader();

      if (!result.candles.length) {
        throw new Error("No candles received from exchange.");
      }

      if (candleCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = candleCache.keys().next().value;
        if (oldestKey) candleCache.delete(oldestKey);
      }

      const savedAt = Date.now();

      candleCache.set(key, {
        result,
        expiresAt: savedAt + CACHE_TTL,
        savedAt,
      });

      return result;
    } catch (error) {
      const latest = candleCache.get(key);

      if (latest && Date.now() - latest.savedAt < STALE_TTL) {
        console.warn("Using previous chart candles:", error);
        return latest.result;
      }

      throw error;
    } finally {
      pendingRequests.delete(key);
    }
  })();

  pendingRequests.set(key, request);
  return request;
}

// ========================================
// SYMBOLS
// ========================================

function splitSymbol(input: string) {
  const cleaned = input.toUpperCase().replace(/[-_/]/g, "");
  const quotes = ["USDT", "USDC", "BTC", "ETH", "EUR", "USD"];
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

  if (exchange === "okx") {
    return marketType === "futures"
      ? `${base}-${quote}-SWAP`
      : `${base}-${quote}`;
  }

  if (exchange === "gate" || exchange === "gateio") {
    return `${base}_${quote}`;
  }

  if (exchange === "kucoin" && marketType === "futures") {
    return `${base}${quote}M`;
  }

  return `${base}${quote}`;
}

// ========================================
// INTERVALS
// ========================================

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
    "1d": "D", "3d": "D", "1w": "W", "1M": "M",
  };
  return map[interval] || "1";
}

function kucoinInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1min", "5m": "5min", "15m": "15min",
    "30m": "30min", "1h": "1hour", "2h": "2hour",
    "4h": "4hour", "6h": "6hour", "8h": "8hour",
    "12h": "12hour", "1d": "1day", "1w": "1week",
  };
  return map[interval] || "1min";
}

function bitgetInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1min", "3m": "3min", "5m": "5min",
    "15m": "15min", "30m": "30min",
    "1h": "1H", "2h": "2H", "4h": "4H",
    "6h": "6H", "12h": "12H",
    "1d": "1D", "1w": "1W", "1M": "1M",
  };
  return map[interval] || "1min";
}

// ========================================
// HTTP + RATE LIMIT PROTECTION
// ========================================

function retryAfterMs(value: string | null): number {
  if (!value) return 120_000;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 3 * 24 * 60 * 60 * 1000);
  }

  const date = Date.parse(value);

  if (Number.isFinite(date)) {
    return Math.min(
      Math.max(date - Date.now(), 120_000),
      3 * 24 * 60 * 60 * 1000
    );
  }

  return 120_000;
}

async function getJson(url: string): Promise<any> {
  const host = new URL(url).host;
  const blockedUntil = hostCooldowns.get(host) || 0;

  if (blockedUntil > Date.now()) {
    const seconds = Math.ceil((blockedUntil - Date.now()) / 1000);
    throw new Error(
      `${host} is temporarily rate-limited. Retry in ${seconds} seconds.`
    );
  }

  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "User-Agent": "CryptoScope/1.0",
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (response.status === 418 || response.status === 429) {
    const wait = retryAfterMs(response.headers.get("Retry-After"));
    const until = Date.now() + wait;

    hostCooldowns.set(host, until);

    const seconds = Math.ceil(wait / 1000);

    console.error(
      `Exchange rate limit: ${host}, HTTP ${response.status}, retry in ${seconds}s`
    );

    throw new Error(
      `Binance rate limit (HTTP ${response.status}). Please wait ${seconds} seconds before retrying.`
    );
  }

  if (!response.ok) {
    throw new Error(`Exchange HTTP error: ${response.status}`);
  }

  return response.json();
}

function num(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

// ========================================
// NORMALIZE
// ========================================

function normalize(rows: unknown[], format: string): Candle[] {
  return rows
    .map((item: any): Candle => {
      let time: number;
      let open: number;
      let high: number;
      let low: number;
      let close: number;
      let volume: number;

      if (format === "gate") {
        time = num(item[0]);
        volume = num(item[1]);
        close = num(item[2]);
        high = num(item[3]);
        low = num(item[4]);
        open = num(item[5]);
      } else if (format === "kucoin") {
        time = num(item[0]);
        open = num(item[1]);
        close = num(item[2]);
        high = num(item[3]);
        low = num(item[4]);
        volume = num(item[5]);
      } else {
        time = num(item[0]);
        open = num(item[1]);
        high = num(item[2]);
        low = num(item[3]);
        close = num(item[4]);
        volume = num(item[5]);
      }

      if (time > 100000000000) {
        time = Math.floor(time / 1000);
      }

      return { time, open, high, low, close, volume };
    })
    .filter(
      (c) =>
        c.time > 0 &&
        c.open > 0 &&
        c.high > 0 &&
        c.low > 0 &&
        c.close > 0 &&
        c.high >= c.low
    )
    .sort((a, b) => a.time - b.time)
    .filter((c, i, arr) => i === 0 || c.time !== arr[i - 1].time);
}

// ========================================
// BINANCE
// ========================================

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

// ========================================
// OKX
// ========================================

async function getOKX(
  symbol: string,
  interval: string,
  limit: number
): Promise<Candle[]> {
  const url =
    "https://www.okx.com/api/v5/market/candles" +
    `?instId=${encodeURIComponent(symbol)}` +
    `&bar=${okxInterval(interval)}&limit=${limit}`;

  const json = await getJson(url);

  if (json.code !== "0") {
    throw new Error(json.msg || "OKX request failed");
  }

  return normalize(json.data || [], "standard");
}

// ========================================
// BYBIT
// ========================================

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
    `&interval=${bybitInterval(interval)}` +
    `&limit=${limit}`;

  const json = await getJson(url);

  if (json.retCode !== 0) {
    throw new Error(json.retMsg || "Bybit request failed");
  }

  return normalize(json.result?.list || [], "standard");
}

// ========================================
// KUCOIN
// ========================================

async function getKucoin(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  if (marketType === "futures") {
    throw new Error("KuCoin Futures adapter is not configured.");
  }

  const endAt = Math.floor(Date.now() / 1000);

  const seconds: Record<string, number> = {
    "1m": 60, "5m": 300, "15m": 900,
    "30m": 1800, "1h": 3600, "2h": 7200,
    "4h": 14400, "6h": 21600, "8h": 28800,
    "12h": 43200, "1d": 86400, "1w": 604800,
  };

  const startAt = endAt - (seconds[interval] || 60) * limit;

  const url =
    "https://api.kucoin.com/api/v1/market/candles" +
    `?symbol=${encodeURIComponent(symbol)}` +
    `&type=${kucoinInterval(interval)}` +
    `&startAt=${startAt}&endAt=${endAt}`;

  const json = await getJson(url);

  if (json.code !== "200000") {
    throw new Error(json.msg || "KuCoin request failed");
  }

  return normalize(json.data || [], "kucoin");
}

// ========================================
// GATE
// ========================================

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
    `&interval=${encodeURIComponent(interval)}&limit=${limit}`;

  return normalize(await getJson(url), "gate");
}

// ========================================
// BITGET
// ========================================

async function getBitget(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  if (marketType === "futures") {
    throw new Error("Bitget Futures adapter is not configured.");
  }

  const url =
    "https://api.bitget.com/api/v2/spot/market/candles" +
    `?symbol=${encodeURIComponent(symbol)}` +
    `&granularity=${bitgetInterval(interval)}&limit=${limit}`;

  const json = await getJson(url);

  if (json.code !== "00000") {
    throw new Error(json.msg || "Bitget request failed");
  }

  return normalize(json.data || [], "standard");
}

// ========================================
// EXCHANGE LOADER - NO AUTOMATIC FALLBACK
// ========================================

async function loadCandles(
  exchange: string,
  rawSymbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<CandleResult> {
  switch (exchange) {
    case "binance": {
      const candles = await getBinance(
        rawSymbol.replace(/[-_/]/g, ""),
        interval,
        limit,
        marketType
      );

      return { candles, sourceExchange: "binance" };
    }

    case "okx": {
      const candles = await getOKX(
        symbolFor("okx", rawSymbol, marketType),
        interval,
        limit
      );

      return { candles, sourceExchange: "okx" };
    }

    case "bybit": {
      const candles = await getBybit(
        symbolFor("bybit", rawSymbol, marketType),
        interval,
        limit,
        marketType
      );

      return { candles, sourceExchange: "bybit" };
    }

    case "kucoin": {
      const candles = await getKucoin(
        symbolFor("kucoin", rawSymbol, marketType),
        interval,
        limit,
        marketType
      );

      return { candles, sourceExchange: "kucoin" };
    }

    case "gate":
    case "gateio": {
      const candles = await getGate(
        symbolFor("gate", rawSymbol, marketType),
        interval,
        limit,
        marketType
      );

      return { candles, sourceExchange: "gate" };
    }

    case "bitget": {
      const candles = await getBitget(
        symbolFor("bitget", rawSymbol, marketType),
        interval,
        limit,
        marketType
      );

      return { candles, sourceExchange: "bitget" };
    }

    default:
      throw new Error("Unsupported exchange");
  }
}

// ========================================
// GET API
// ========================================

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;

    const exchange = (
      params.get("exchange") || "binance"
    ).toLowerCase();

    const rawSymbol = (
      params.get("symbol") || "BTCUSDT"
    ).toUpperCase();

    const interval = params.get("interval") || "1m";

    const marketType = (
      params.get("marketType") || "spot"
    ).toLowerCase() as MarketType;

    const requestedLimit = Number(params.get("limit") || 500);

    if (!Number.isFinite(requestedLimit) || requestedLimit < 1) {
      return NextResponse.json(
        { success: false, error: "Invalid candle limit" },
        { status: 400 }
      );
    }

    const limit = Math.min(1000, Math.max(1, requestedLimit));

    if (!INTERVALS.includes(interval)) {
      return NextResponse.json(
        { success: false, error: "Invalid interval" },
        { status: 400 }
      );
    }

    if (!["spot", "futures"].includes(marketType)) {
      return NextResponse.json(
        { success: false, error: "Invalid marketType" },
        { status: 400 }
      );
    }

    if (!/^[A-Z0-9/_-]{3,30}$/.test(rawSymbol)) {
      return NextResponse.json(
        { success: false, error: "Invalid symbol" },
        { status: 400 }
      );
    }

    const supportedExchanges = [
      "binance", "okx", "bybit", "kucoin",
      "gate", "gateio", "bitget",
    ];

    if (!supportedExchanges.includes(exchange)) {
      return NextResponse.json(
        { success: false, error: "Unsupported exchange" },
        { status: 400 }
      );
    }

    const cacheKey = [
      exchange, rawSymbol, marketType, interval, limit,
    ].join(":");

    const result = await getCachedCandles(
      cacheKey,
      () =>
        loadCandles(
          exchange,
          rawSymbol,
          interval,
          limit,
          marketType
        )
    );

    return NextResponse.json(
      {
        success: true,
        exchange,
        sourceExchange: result.sourceExchange,
        symbol: rawSymbol,
        marketType,
        interval,
        count: result.candles.length,
        candles: result.candles,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (error) {
    console.error("Chart Klines API Error:", error);

    const message =
      error instanceof Error ? error.message : "Unable to load candles";

    const isRateLimit =
      message.includes("rate limit") ||
      message.includes("temporarily rate-limited");

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      {
        status: isRateLimit ? 429 : 500,
        headers: {
          "Cache-Control": "no-store",
          ...(isRateLimit ? { "Retry-After": "120" } : {}),
        },
      }
    );
  }
}
