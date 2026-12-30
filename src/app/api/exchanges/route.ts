
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type MarketType = "spot" | "futures";

type ExchangePair = {
  id: string;
  exchange: string;
  marketType: MarketType;
  symbol: string;
  price: number;
  change24h: number;
  quoteVolume: number;
  high24h: number;
  low24h: number;
};

const TIMEOUT = 20000;

const BINANCE_SPOT_HOSTS = [
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com",
  "https://api3.binance.com",
  "https://api4.binance.com",
  "https://api-gcp.binance.com",
];

const BINANCE_USDM_HOSTS = [
  "https://fapi.binance.com",
  "https://fapi1.binance.com",
  "https://fapi2.binance.com",
  "https://fapi3.binance.com",
  "https://fapi4.binance.com",
];

const BINANCE_COINM_HOSTS = [
  "https://dapi.binance.com",
];

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function num(value: any): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
