
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type ExchangePair = {
  id: string;
  exchange: string;
  marketType: "spot";
  symbol: string;
  price: number;
  change24h: number;
  quoteVolume: number;
  high24h: number;
  low24h: number;
};

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

async function getJSON(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }

  return response.json();
}

function makePair(
  exchange: string,
  symbol: string,
  price: unknown,
  change: unknown,
  volume: unknown,
  high: unknown,
  low: unknown,
  separator = "-"
): ExchangePair {
  return {
    id: `${exchange.toLowerCase()}-${symbol}`,
    exchange,
    marketType: "spot",
    symbol: symbol.replace(separator, "/"),
    price: num(price),
    change24h: num(change),
    quoteVolume: num(volume),
    high24h: num(high),
    low24h: num(low),
  };
}

async function getBinance(): Promise<ExchangePair[]> {
  const data = await getJSON(
    "https://api.binance.com/api/v3/ticker/24hr"
  );

  return data
    .filter((x: any) => x.symbol?.endsWith("USDT"))
    .map((x: any) =>
      makePair(
        "Binance",
        x.symbol,
        x.lastPrice,
        x.priceChangePercent,
        x.quoteVolume,
        x.highPrice,
        x.lowPrice,
        ""
      )
    )
    .filter((x: ExchangePair) => x.price > 0);
}

async function getOKX(): Promise<ExchangePair[]> {
  const result = await getJSON(
    "https://www.okx.com/api/v5/market/tickers?instType=SPOT"
  );

  if (result.code !== "0") throw new Error("OKX API error");

  return (result.data ?? [])
    .filter((x: any) => x.instId?.endsWith("-USDT"))
    .map((x: any) => {
      const last = num(x.last);
      const open = num(x.open24h);

      return makePair(
        "OKX",
        x.instId,
        last,
        open > 0 ? ((last - open) / open) * 100 : 0,
        x.volCcy24h,
        x.high24h,
        x.low24h
      );
    })
    .filter((x: ExchangePair) => x.price > 0);
}

async function getBybit(): Promise<ExchangePair[]> {
  const result = await getJSON(
    "https://api.bybit.com/v5/market/tickers?category=spot"
  );

  if (result.retCode !== 0) throw new Error("Bybit API error");

  return (result.result?.list ?? [])
    .filter((x: any) => x.symbol?.endsWith("USDT"))
    .map((x: any) =>
      makePair(
        "Bybit",
        x.symbol,
        x.lastPrice,
        num(x.price24hPcnt) * 100,
        x.turnover24h,
        x.highPrice24h,
        x.lowPrice24h,
        ""
      )
    )
    .filter((x: ExchangePair) => x.price > 0);
}

async function getKuCoin(): Promise<ExchangePair[]> {
  const result = await getJSON(
    "https://api.kucoin.com/api/v1/market/allTickers"
  );

  if (result.code !== "200000") {
    throw new Error("KuCoin API error");
  }

  return (result.data?.ticker ?? [])
    .filter((x: any) => x.symbol?.endsWith("-USDT"))
    .map((x: any) =>
      makePair(
        "KuCoin",
        x.symbol,
        x.last,
        num(x.changeRate) * 100,
        x.volValue,
        x.high,
        x.low
      )
    )
    .filter((x: ExchangePair) => x.price > 0);
}

async function getGate(): Promise<ExchangePair[]> {
  const result = await getJSON(
    "https://api.gateio.ws/api/v4/spot/tickers"
  );

  return (result ?? [])
    .filter((x: any) => x.currency_pair?.endsWith("_USDT"))
    .map((x: any) =>
      makePair(
        "Gate.io",
        x.currency_pair,
        x.last,
        x.change_percentage,
        x.quote_volume,
        x.high_24h,
        x.low_24h,
        "_"
      )
    )
    .filter((x: ExchangePair) => x.price > 0);
}

async function getBitget(): Promise<ExchangePair[]> {
  const result = await getJSON(
    "https://api.bitget.com/api/v3/market/tickers?category=SPOT"
  );

  if (result.code !== "00000") {
    throw new Error("Bitget API error");
  }

  return (result.data ?? [])
    .filter((x: any) => x.symbol?.endsWith("USDT"))
    .map((x: any) =>
      makePair(
        "Bitget",
        x.symbol,
        x.lastPrice,
        num(x.price24hPcnt) * 100,
        x.turnover24h,
        x.highPrice24h,
        x.lowPrice24h,
        ""
      )
    )
    .filter((x: ExchangePair) => x.price > 0);
}

export async function GET() {
  const exchanges = [
    { name: "Binance", fn: getBinance },
    { name: "OKX", fn: getOKX },
    { name: "Bybit", fn: getBybit },
    { name: "KuCoin", fn: getKuCoin },
    { name: "Gate.io", fn: getGate },
    { name: "Bitget", fn: getBitget },
  ];

  const results = await Promise.allSettled(
    exchanges.map((exchange) => exchange.fn())
  );

  const data: ExchangePair[] = [];
  const errors: string[] = [];
  const connected: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      data.push(...result.value);
      connected.push(exchanges[index].name);
    } else {
      errors.push(exchanges[index].name);
    }
  });

  data.sort((a, b) => b.quoteVolume - a.quoteVolume);

  return NextResponse.json(
    {
      data,
      connected,
      errors,
      total: data.length,
      updatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
