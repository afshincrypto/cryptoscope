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

const CACHE_TTL = 30_000;
const STALE_TTL = 10 * 60_000;
const MAX_CACHE_ENTRIES = 500;

const candleCache = new Map<string, CacheEntry>();
const pendingRequests = new Map<string, Promise<CandleResult>>();

const INTERVALS = [
  "1m", "3m", "5m", "15m", "30m",
  "1h", "2h", "4h", "6h", "8h", "12h",
  "1d", "3d", "1w", "1M",
];

async function getCachedCandles(
  key: string,
  loader: () => Promise<CandleResult>
): Promise<CandleResult> {
  const now = Date.now();
  const cached = candleCache.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.result;
