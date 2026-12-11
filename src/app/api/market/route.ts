
import { NextResponse } from "next/server";
import type { MarketCoin } from "@/lib/types";

export const revalidate = 0;

async function getBinance(): Promise<MarketCoin[]> {
  const response = await fetch(
    "https://api.binance.com/api/v3/ticker/24hr",
    { cache: "no-store" }
  );

  if (!response.ok) {
    throw new Error(`Binance: ${response.status}`);
  }

  const raw = await response.json();

  return raw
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
}

async function getCoinGecko(): Promise<MarketCoin[]> {
  const response = await fetch(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=volume_desc&per_page=250&page=1&sparkline=false&price_change_percentage=24h",
    { cache: "no-store" }
  );

  if (!response.ok) {
    throw new Error(`CoinGecko: ${response.status}`);
  }

  const raw = await response.json();

  return raw
    .filter((x: any) => Number(x.current_price) > 0)
    .map((x: any) => ({
      symbol: String(x.symbol).toUpperCase(),
      name: x.name,
      price: Number(x.current_price),
      change24h: Number(x.price_change_percentage_24h ?? 0),
      quoteVolume: Number(x.total_volume ?? 0),
      high24h: Number(x.high_24h ?? x.current_price),
      low24h: Number(x.low_24h ?? x.current_price),
      source: "CoinGecko"
    }))
    .sort((a: MarketCoin, b: MarketCoin) => b.quoteVolume - a.quoteVolume);
}

async function getCoinCap(): Promise<MarketCoin[]> {
  const response = await fetch(
    "https://api.coincap.io/v2/assets?limit=200",
    { cache: "no-store" }
  );

  if (!response.ok) {
    throw new Error(`CoinCap: ${response.status}`);
  }

  const result = await response.json();

  return (result.data ?? [])
    .filter((x: any) => Number(x.priceUsd) > 0)
    .map((x: any) => ({
      symbol: String(x.symbol).toUpperCase(),
      name: x.name,
      price: Number(x.priceUsd),
      change24h: Number(x.changePercent24Hr ?? 0),
      quoteVolume: Number(x.volumeUsd24Hr ?? 0),
      high24h: Number(x.priceUsd),
      low24h: Number(x.priceUsd),
      source: "CoinCap"
    }))
    .sort((a: MarketCoin, b: MarketCoin) => b.quoteVolume - a.quoteVolume);
}

export async function GET() {
  const sources = [
    { name: "Binance Spot", run: getBinance },
    { name: "CoinGecko", run: getCoinGecko },
    { name: "CoinCap", run: getCoinCap }
  ];

  const errors: string[] = [];

  for (const source of sources) {
    try {
      const data = await source.run();

      if (data.length > 0) {
        return NextResponse.json({
          data,
          source: source.name,
          updatedAt: new Date().toISOString()
        });
      }

      errors.push(`${source.name}: empty data`);
    } catch (error) {
      errors.push(`${source.name}: ${String(error)}`);
    }
  }

  return NextResponse.json(
    {
      error: "All market data sources are unavailable",
      details: errors,
      data: []
    },
    { status: 502 }
  );
}
