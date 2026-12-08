import { NextResponse } from "next/server";
import type { MarketCoin } from "@/lib/types";

export const revalidate = 0;

export async function GET() {
  try {
    const response = await fetch("https://api.binance.com/api/v3/ticker/24hr", {
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    if (!response.ok) throw new Error(`Binance responded ${response.status}`);
    const raw = await response.json();
    const rows: MarketCoin[] = raw
      .filter((x: any) => x.symbol?.endsWith("USDT") && Number(x.lastPrice) > 0)
      .map((x: any) => ({
        symbol: x.symbol.replace(/USDT$/, ""),
        name: x.symbol,
        price: Number(x.lastPrice),
        change24h: Number(x.priceChangePercent),
        quoteVolume: Number(x.quoteVolume),
        high24h: Number(x.highPrice),
        low24h: Number(x.lowPrice),
        source: "Binance Spot"
      }))
      .sort((a: MarketCoin, b: MarketCoin) => b.quoteVolume - a.quoteVolume);
    return NextResponse.json({ data: rows, source: "Binance Spot", updatedAt: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json(
      { error: "Market data temporarily unavailable", detail: String(error) },
      { status: 502 }
    );
  }
}
