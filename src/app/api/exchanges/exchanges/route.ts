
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

async function getBinance(): Promise<ExchangePair[]> {
  const response = await fetch(
    "https://api.binance.com/api/v3/ticker/24hr",
    { cache: "no-store", signal: AbortSignal.timeout(15000) }
  );

  if (!response.ok) throw new Error("Binance unavailable");

  const data = await response.json();

  return data
    .filter((x: any) => x.symbol?.endsWith("USDT"))
    .map((x: any) => ({
      id: `binance-${x.symbol}`,
      exchange: "Binance",
      marketType: "spot" as const,
      symbol: x.symbol.replace("USDT", "/USDT"),
      price: Number(x.lastPrice),
      change24h: Number(x.priceChangePercent),
      quoteVolume: Number(x.quoteVolume),
      high24h: Number(x.highPrice),
      low24h: Number(x.lowPrice),
    }))
    .filter((x: ExchangePair) => x.price > 0);
}

async function getOKX(): Promise<ExchangePair[]> {
  const response = await fetch(
    "https://www.okx.com/api/v5/market/tickers?instType=SPOT",
    { cache: "no-store", signal: AbortSignal.timeout(15000) }
  );

  if (!response.ok) throw new Error("OKX unavailable");

  const result = await response.json();

  if (result.code !== "0") throw new Error("OKX API error");

  return (result.data ?? [])
    .filter((x: any) => x.instId?.endsWith("-USDT"))
    .map((x: any) => {
      const last = Number(x.last);
      const open = Number(x.open24h);

      return {
        id: `okx-${x.instId}`,
        exchange: "OKX",
        marketType: "spot" as const,
        symbol: x.instId.replace("-", "/"),
        price: last,
        change24h: open > 0 ? ((last - open) / open) * 100 : 0,
        quoteVolume: Number(x.volCcy24h),
        high24h: Number(x.high24h),
        low24h: Number(x.low24h),
      };
    })
    .filter((x: ExchangePair) => x.price > 0);
}

export async function GET() {
  const results = await Promise.allSettled([
    getBinance(),
    getOKX(),
  ]);

  const data: ExchangePair[] = [];
  const errors: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      data.push(...result.value);
    } else {
      errors.push(index === 0 ? "Binance" : "OKX");
    }
  });

  if (data.length === 0) {
    return NextResponse.json(
      { data: [], errors },
      { status: 502 }
    );
  }

  return NextResponse.json({
    data,
    errors,
    updatedAt: new Date().toISOString(),
  }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
