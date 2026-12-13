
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

const INTERVALS = [
  "1m", "3m", "5m", "15m", "30m",
  "1h", "2h", "4h", "6h", "8h", "12h",
  "1d", "3d", "1w", "1M",
];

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

  if (exchange === "gate") {
    return `${base}_${quote}`;
  }

  if (exchange === "kucoin" && marketType === "futures") {
    return `${base}${quote}M`;
  }

  return `${base}${quote}`;
}

function okxInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1m", "3m": "3m", "5m": "5m",
    "15m": "15m", "30m": "30m",
    "1h": "1H", "2h": "2H", "4h": "4H",
    "6h": "6H", "12h": "12H",
    "1d": "1D", "3d": "3D",
    "1w": "1W", "1M": "1M",
  };

  return map[interval] || "1m";
}

function bybitInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1", "3m": "3", "5m": "5",
    "15m": "15", "30m": "30",
    "1h": "60", "2h": "120", "4h": "240",
    "6h": "360", "12h": "720",
    "1d": "D", "3d": "D",
    "1w": "W", "1M": "M",
  };

  return map[interval] || "1";
}

function kucoinInterval(interval: string) {
  const map: Record<string, string> = {
    "1m": "1min", "5m": "5min",
    "15m": "15min", "30m": "30min",
    "1h": "1hour", "2h": "2hour",
    "4h": "4hour", "6h": "6hour",
    "8h": "8hour", "12h": "12hour",
    "1d": "1day", "1w": "1week",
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

async function getJson(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Exchange HTTP error: ${response.status}`);
  }

  return response.json();
}

function number(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function normalize(
  rows: unknown[],
  format: string
): Candle[] {
  return rows
    .map((item: any) => {
      let time: number;
      let open: number;
      let high: number;
      let low: number;
      let close: number;
      let volume: number;

      if (format === "gate") {
        time = number(item[0]);
        volume = number(item[1]);
        close = number(item[2]);
        high = number(item[3]);
        low = number(item[4]);
        open = number(item[5]);
      } else if (format === "kucoin") {
        time = number(item[0]);
        open = number(item[1]);
        close = number(item[2]);
        high = number(item[3]);
        low = number(item[4]);
        volume = number(item[5]);
      } else {
        time = number(item[0]);
        open = number(item[1]);
        high = number(item[2]);
        low = number(item[3]);
        close = number(item[4]);
        volume = number(item[5]);
      }

      // Lightweight Charts expects Unix timestamps in seconds.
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
        c.close > 0
    )
    .sort((a, b) => a.time - b.time);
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

  const url = `${host}${path}?symbol=${symbol}&interval=${interval}&limit=${limit}`;

  return normalize(await getJson(url), "standard");
}

async function getOKX(
  symbol: string,
  interval: string,
  limit: number
): Promise<Candle[]> {
  const url =
    `https://www.okx.com/api/v5/market/candles` +
    `?instId=${symbol}&bar=${okxInterval(interval)}&limit=${limit}`;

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
    `https://api.bybit.com/v5/market/kline` +
    `?category=${category}` +
    `&symbol=${symbol}` +
    `&interval=${bybitInterval(interval)}` +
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
  if (marketType === "futures") {
    throw new Error(
      "KuCoin Futures candles need a separate adapter."
    );
  }

  const endAt = Math.floor(Date.now() / 1000);
  const seconds: Record<string, number> = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "2h": 7200,
    "4h": 14400,
    "6h": 21600,
    "8h": 28800,
    "12h": 43200,
    "1d": 86400,
    "1w": 604800,
  };

  const startAt =
    endAt - (seconds[interval] || 60) * limit;

  const url =
    `https://api.kucoin.com/api/v1/market/candles` +
    `?symbol=${symbol}` +
    `&type=${kucoinInterval(interval)}` +
    `&startAt=${startAt}&endAt=${endAt}`;

  const json = await getJson(url);

  if (json.code !== "200000") {
    throw new Error(json.msg || "KuCoin candle request failed");
  }

  return normalize(json.data || [], "kucoin");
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

  const url =
    `${endpoint}?${marketType === "futures" ? "contract" : "currency_pair"}=${symbol}` +
    `&interval=${interval}&limit=${limit}`;

  return normalize(await getJson(url), "gate");
}

async function getBitget(
  symbol: string,
  interval: string,
  limit: number,
  marketType: MarketType
): Promise<Candle[]> {
  if (marketType === "futures") {
    throw new Error(
      "Bitget Futures candles need a separate adapter."
    );
  }

  const url =
    `https://api.bitget.com/api/v2/spot/market/candles` +
    `?symbol=${symbol}` +
    `&granularity=${bitgetInterval(interval)}` +
    `&limit=${limit}`;

  const json = await getJson(url);

  if (json.code !== "00000") {
    throw new Error(json.msg || "Bitget candle request failed");
  }

  return normalize(json.data || [], "standard");
}

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;

    const exchange = (
      params.get("exchange") || "binance"
    ).toLowerCase();

    const rawSymbol = params.get("symbol") || "BTCUSDT";
    const interval = params.get("interval") || "1m";

    const marketType =
      (params.get("marketType") || "spot").toLowerCase() as MarketType;

    const limit = Math.min(
      1000,
      Math.max(1, Number(params.get("limit") || 500))
    );

    if (!INTERVALS.includes(interval)) {
      return NextResponse.json(
        { error: "Invalid interval", allowed: INTERVALS },
        { status: 400 }
      );
    }

    if (!["spot", "futures"].includes(marketType)) {
      return NextResponse.json(
        { error: "marketType must be spot or futures" },
        { status: 400 }
      );
    }

    const symbol = symbolFor(exchange, rawSymbol, marketType);

    let candles: Candle[];

    switch (exchange) {
      case "binance":
        candles = await getBinance(
          symbol, interval, limit, marketType
        );
        break;

      case "okx":
        candles = await getOKX(symbol, interval, limit);
        break;

      case "bybit":
        candles = await getBybit(
          symbol, interval, limit, marketType
        );
        break;

      case "kucoin":
        candles = await getKucoin(
          symbol, interval, limit, marketType
        );
        break;

      case "gate":
      case "gateio":
        candles = await getGate(
          symbol, interval, limit, marketType
        );
        break;

      case "bitget":
        candles = await getBitget(
          symbol, interval, limit, marketType
        );
        break;

      default:
        return NextResponse.json(
          { error: "Unsupported exchange" },
          { status: 400 }
        );
    }

    return NextResponse.json(
      {
        success: true,
        exchange,
        symbol: rawSymbol.toUpperCase(),
        marketType,
        interval,
        count: candles.length,
        candles,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to load candles",
      },
      { status: 500 }
    );
  }
}
