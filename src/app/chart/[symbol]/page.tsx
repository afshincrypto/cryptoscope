
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";

import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
} from "lightweight-charts";

// ========================================
// TYPES
// ========================================

type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Point = {
  time: number;
  value: number;
};

type IndicatorLine = {
  name: string;
  color: string;
  data: Point[];
};

type MarketCoin = {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  quoteVolume: number;
  source: string;
};

type MAKey = "high" | "low" | "ma55" | "ma99" | "ma200";

const MA_CONFIG: {
  key: MAKey;
  label: string;
  color: string;
  field: "high" | "low" | "close";
}[] = [
  { key: "high", label: "MA 20 HIGH", color: "#22c55e", field: "high" },
  { key: "low", label: "MA 20 LOW", color: "#ef4444", field: "low" },
  { key: "ma55", label: "MA 55", color: "#facc15", field: "close" },
  { key: "ma99", label: "MA 99", color: "#38bdf8", field: "close" },
  { key: "ma200", label: "MA 200", color: "#c084fc", field: "close" },
];

const EXCHANGES = [
  "binance",
  "okx",
  "bybit",
  "kucoin",
  "gate",
  "bitget",
];

const INTERVALS = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1h",
  "4h",
  "1d",
  "1w",
];

const INDICATOR_NAMES = [
  "RSI",
  "EMA",
  "Bollinger Bands",
  "MACD",
  "Stochastic RSI",
  "ATR",
  "VWAP",
  "Ichimoku",
  "OBV",
] as const;

type IndicatorName = (typeof INDICATOR_NAMES)[number];

const controlStyle: CSSProperties = {
  background: "#172033",
  color: "#e2e8f0",
  border: "1px solid #334155",
  borderRadius: 6,
  padding: "7px 10px",
  cursor: "pointer",
  fontSize: 12,
};

const panelStyle: CSSProperties = {
  background: "#101a2b",
  border: "1px solid #263449",
  borderRadius: 8,
  padding: 10,
};

const timeValue = (time: number) => Math.floor(time) as any;

// ========================================
// MARKET HELPERS
// ========================================

function getArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.coins)) return value.coins;
  return [];
}

function toNumber(value: any): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function normalizeCoin(obj: any): MarketCoin {
  const symbol = String(obj.symbol ?? obj.id ?? "UNKNOWN");

  return {
    symbol,
    name: String(obj.name ?? symbol),
    price: toNumber(obj.price ?? obj.lastPrice),
    change24h: toNumber(obj.change24h ?? obj.priceChangePercent),
    quoteVolume: toNumber(obj.quoteVolume ?? obj.volume),
    source: String(obj.exchange ?? obj.source ?? "Unknown"),
  };
}

// تبدیل نمادهای BTC/USDT یا BTC-USDT به BTCUSDT
function toChartSymbol(value: string): string {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\/\-_:\s]/g, "");
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value < 1 ? 8 : 4,
  }).format(value);
}

function normalizeCandles(data: unknown): Candle[] {
  if (!Array.isArray(data)) return [];

  return data
    .map((item: any): Candle | null => {
      if (!item || typeof item !== "object") return null;

      const time = Number(item.time);
      const open = Number(item.open);
      const high = Number(item.high);
      const low = Number(item.low);
      const close = Number(item.close);
      const volume = Number(item.volume ?? 0);

      if (
        !Number.isFinite(time) ||
        !Number.isFinite(open) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low) ||
        !Number.isFinite(close) ||
        !Number.isFinite(volume) ||
        time <= 0 ||
        high < low
      ) {
        return null;
      }

      return { time, open, high, low, close, volume };
    })
    .filter((candle): candle is Candle => candle !== null)
    .sort((a, b) => a.time - b.time)
    .filter((candle, index, array) => {
      return index === 0 || candle.time !== array[index - 1].time;
    });
}

// ========================================
// INDICATOR CALCULATIONS
// ========================================

function calculateSMA(
  candles: Candle[],
  period: number,
  field: "high" | "low" | "close"
): Point[] {
  if (period < 1 || candles.length < period) return [];

  const result: Point[] = [];
  let sum = 0;

  for (let i = 0; i < candles.length; i++) {
    sum += candles[i][field];

    if (i >= period) sum -= candles[i - period][field];

    if (i >= period - 1) {
      result.push({
        time: timeValue(candles[i].time),
        value: sum / period,
      });
    }
  }

  return result;
}

function calculateEMA(candles: Candle[], period: number): Point[] {
  if (period < 1 || candles.length < period) return [];

  const result: Point[] = [];
  const multiplier = 2 / (period + 1);
  let previous = 0;

  for (let i = 0; i < candles.length; i++) {
    const price = candles[i].close;

    if (i === period - 1) {
      const first = candles
        .slice(0, period)
        .reduce((sum, candle) => sum + candle.close, 0);

      previous = first / period;
      result.push({
        time: timeValue(candles[i].time),
        value: previous,
      });
    } else if (i >= period) {
      previous = (price - previous) * multiplier + previous;
      result.push({
        time: timeValue(candles[i].time),
        value: previous,
      });
    }
  }

  return result;
}

function calculateRSI(candles: Candle[], period: number): Point[] {
  if (period < 1 || candles.length <= period) return [];

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = candles[i].close - candles[i - 1].close;
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  const getRSI = () => {
    if (avgGain === 0 && avgLoss === 0) return 50;
    if (avgLoss === 0) return 100;
    return 100 - 100 / (1 + avgGain / avgLoss);
  };

  const result: Point[] = [{
    time: timeValue(candles[period].time),
    value: getRSI(),
  }];

  for (let i = period + 1; i < candles.length; i++) {
    const change = candles[i].close - candles[i - 1].close;

    avgGain =
      (avgGain * (period - 1) + Math.max(change, 0)) / period;

    avgLoss =
      (avgLoss * (period - 1) + Math.max(-change, 0)) / period;

    result.push({
      time: timeValue(candles[i].time),
      value: getRSI(),
    });
  }

  return result;
}

function calculateBollinger(
  candles: Candle[],
  period: number,
  multiplier: number
) {
  const upper: Point[] = [];
  const middle: Point[] = [];
  const lower: Point[] = [];

  if (period < 1 || candles.length < period) {
    return { upper, middle, lower };
  }

  for (let i = period - 1; i < candles.length; i++) {
    const values = candles
      .slice(i - period + 1, i + 1)
      .map((c) => c.close);

    const average =
      values.reduce((sum, value) => sum + value, 0) / period;

    const variance =
      values.reduce(
        (sum, value) => sum + Math.pow(value - average, 2),
        0
      ) / period;

    const deviation = Math.sqrt(variance);
    const time = timeValue(candles[i].time);

    upper.push({ time, value: average + multiplier * deviation });
    middle.push({ time, value: average });
    lower.push({ time, value: average - multiplier * deviation });
  }

  return { upper, middle, lower };
}

function calculateVWAP(candles: Candle[]): Point[] {
  let totalPV = 0;
  let totalVolume = 0;

  return candles.map((candle) => {
    const typical =
      (candle.high + candle.low + candle.close) / 3;

    totalPV += typical * candle.volume;
    totalVolume += candle.volume;

    return {
      time: timeValue(candle.time),
      value: totalVolume > 0 ? totalPV / totalVolume : typical,
    };
  });
}

function calculateIchimoku(candles: Candle[]) {
  const conversion: Point[] = [];
  const base: Point[] = [];
  const spanA: Point[] = [];
  const spanB: Point[] = [];

  const midpoint = (index: number, period: number) => {
    if (index < period - 1) return null;

    const section = candles.slice(index - period + 1, index + 1);
    const highest = Math.max(...section.map((c) => c.high));
    const lowest = Math.min(...section.map((c) => c.low));

    return (highest + lowest) / 2;
  };

  for (let i = 0; i < candles.length; i++) {
    const time = timeValue(candles[i].time);
    const tenkan = midpoint(i, 9);
    const kijun = midpoint(i, 26);
    const senkouB = midpoint(i, 52);

    if (tenkan !== null) conversion.push({ time, value: tenkan });
    if (kijun !== null) base.push({ time, value: kijun });

    if (tenkan !== null && kijun !== null) {
      spanA.push({ time, value: (tenkan + kijun) / 2 });
    }

    if (senkouB !== null) spanB.push({ time, value: senkouB });
  }

  return { conversion, base, spanA, spanB };
}

function calculateMACD(
  candles: Candle[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
) {
  const fastEMA = calculateEMA(candles, fast);
  const slowEMA = calculateEMA(candles, slow);

  const slowMap = new Map<number, number>(
    slowEMA.map((point): [number, number] => [
      point.time,
      point.value,
    ])
  );

  const macd: Point[] = fastEMA
    .filter((point) => slowMap.has(point.time))
    .map((point) => ({
      time: point.time,
      value: point.value - (slowMap.get(point.time) ?? 0),
    }));

  const signal: Point[] = [];

  if (macd.length >= signalPeriod) {
    const multiplier = 2 / (signalPeriod + 1);
    let previous = 0;

    for (let i = 0; i < macd.length; i++) {
      if (i === signalPeriod - 1) {
        previous =
          macd
            .slice(0, signalPeriod)
            .reduce((sum, point) => sum + point.value, 0) /
          signalPeriod;

        signal.push({ time: macd[i].time, value: previous });
      } else if (i >= signalPeriod) {
        previous =
          (macd[i].value - previous) * multiplier + previous;

        signal.push({ time: macd[i].time, value: previous });
      }
    }
  }

  return { macd, signal };
}

function calculateStochasticRSI(
  candles: Candle[],
  rsiPeriod = 14,
  stochPeriod = 14
) {
  const rsi = calculateRSI(candles, rsiPeriod);
  const raw: Point[] = [];

  for (let i = stochPeriod - 1; i < rsi.length; i++) {
    const section = rsi.slice(i - stochPeriod + 1, i + 1);
    const values = section.map((point) => point.value);
    const lowest = Math.min(...values);
    const highest = Math.max(...values);

    const value =
      highest === lowest
        ? 50
        : ((rsi[i].value - lowest) / (highest - lowest)) * 100;

    raw.push({ time: rsi[i].time, value });
  }

  const d: Point[] = [];

  for (let i = 2; i < raw.length; i++) {
    d.push({
      time: raw[i].time,
      value:
        (raw[i].value + raw[i - 1].value + raw[i - 2].value) / 3,
    });
  }

  return { k: raw, d };
}

function calculateATR(candles: Candle[], period = 14): Point[] {
  if (period < 1 || candles.length <= period) return [];

  const trueRanges: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const current = candles[i];
    const previous = candles[i - 1];

    trueRanges.push(
      Math.max(
        current.high - current.low,
        Math.abs(current.high - previous.close),
        Math.abs(current.low - previous.close)
      )
    );
  }

  let average =
    trueRanges.slice(0, period).reduce((a, b) => a + b, 0) /
    period;

  const result: Point[] = [{
    time: timeValue(candles[period].time),
    value: average,
  }];

  for (let i = period; i < trueRanges.length; i++) {
    average =
      (average * (period - 1) + trueRanges[i]) / period;

    result.push({
      time: timeValue(candles[i + 1].time),
      value: average,
    });
  }

  return result;
}

function calculateOBV(candles: Candle[]): Point[] {
  if (!candles.length) return [];

  let obv = 0;

  return candles.map((candle, index) => {
    if (index > 0) {
      if (candle.close > candles[index - 1].close) {
        obv += candle.volume;
      } else if (candle.close < candles[index - 1].close) {
        obv -= candle.volume;
      }
    }

    return { time: timeValue(candle.time), value: obv };
  });
}

// ========================================
// INDICATOR PANEL
// ========================================

function IndicatorPanel({
  title,
  lines,
}: {
  title: string;
  lines: IndicatorLine[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);
  const seriesRef = useRef<any[]>([]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      autoSize: true,
      height: 150,
      layout: {
        background: { type: ColorType.Solid, color: "#0b1220" },
        textColor: "#cbd5e1",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: { borderColor: "#334155" },
      timeScale: {
        borderColor: "#334155",
        timeVisible: true,
      },
      handleScroll: true,
      handleScale: true,
    });

    const series = lines.map((line) =>
      chart.addSeries(LineSeries, {
        color: line.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false,
        title: line.name,
      })
    );

    chartRef.current = chart;
    seriesRef.current = series;

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    seriesRef.current.forEach((series, index) => {
      if (series && lines[index]) {
        series.setData(lines[index].data);
      }
    });

    chartRef.current?.timeScale().fitContent();
  }, [lines]);

  return (
    <section
      style={{
        marginTop: 9,
        padding: 8,
        background: "#0b1220",
        border: "1px solid #263449",
        borderRadius: 9,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 5,
          fontSize: 11,
        }}
      >
        <strong style={{ color: "#c084fc" }}>{title}</strong>

        {lines.map((line) => (
          <span key={line.name} style={{ color: line.color }}>
            {line.name}
          </span>
        ))}
      </div>

      <div ref={containerRef} style={{ width: "100%", height: 150 }} />
    </section>
  );
}

// ========================================
// MAIN CHART PAGE
// ========================================

export default function ChartPage({
  params,
}: {
  params: { symbol: string };
}) {
  const router = useRouter();
  const symbol = decodeURIComponent(params.symbol).toUpperCase();

  const chartContainer = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);
  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);
  const overlaySeriesRef = useRef<Record<string, any>>({});
  const lastViewKeyRef = useRef("");

  const [exchange, setExchange] = useState("binance");
  const [marketType, setMarketType] = useState("spot");
  const [interval, setInterval] = useState("1m");

  const [candles, setCandles] = useState<Candle[]>([]);
  const [chartType, setChartType] = useState<"candles" | "heikin">("candles");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // MARKET SYMBOL SELECTOR
  const [marketCoins, setMarketCoins] = useState<MarketCoin[]>([]);
  const [marketSearch, setMarketSearch] = useState("");
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState("");
  const [showMarketList, setShowMarketList] = useState(false);

  const [maEnabled, setMaEnabled] = useState<Record<MAKey, boolean>>({
    high: true,
    low: true,
    ma55: true,
    ma99: true,
    ma200: true,
  });

  const [maPeriods, setMaPeriods] = useState<Record<MAKey, number>>({
    high: 20,
    low: 20,
    ma55: 55,
    ma99: 99,
    ma200: 200,
  });

  const [enabled, setEnabled] = useState<Record<IndicatorName, boolean>>({
    RSI: true,
    EMA: true,
    "Bollinger Bands": false,
    MACD: true,
    "Stochastic RSI": false,
    ATR: false,
    VWAP: false,
    Ichimoku: false,
    OBV: false,
  });

  const [rsiPeriod, setRsiPeriod] = useState(14);
  const [emaPeriod, setEmaPeriod] = useState(20);
  const [bollingerPeriod, setBollingerPeriod] = useState(20);
  const [bollingerMultiplier, setBollingerMultiplier] = useState(2);
  const [macdFast, setMacdFast] = useState(12);
  const [macdSlow, setMacdSlow] = useState(26);
  const [macdSignal, setMacdSignal] = useState(9);
  const [atrPeriod, setAtrPeriod] = useState(14);

  // ========================================
  // LOAD MARKET SYMBOLS
  // ========================================

  const loadMarketCoins = useCallback(async () => {
    try {
      setMarketError("");

      const response = await fetch("/api/exchanges", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("دریافت فهرست ارزها ناموفق بود.");
      }

      const data = await response.json();
      const result = getArray(data)
        .map(normalizeCoin)
        .filter((coin) => coin.symbol && coin.symbol !== "UNKNOWN");

      setMarketCoins(result);
    } catch (err) {
      setMarketError(
        err instanceof Error
          ? err.message
          : "خطا در دریافت فهرست ارزها"
      );
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarketCoins();

    const timer = window.setInterval(loadMarketCoins, 30000);

    return () => window.clearInterval(timer);
  }, [loadMarketCoins]);

  const filteredMarketCoins = useMemo(() => {
    const query = marketSearch.trim().toLowerCase();

    let result = [...marketCoins];

    if (query) {
      result = result.filter(
        (coin) =>
          coin.symbol.toLowerCase().includes(query) ||
          coin.name.toLowerCase().includes(query) ||
          coin.source.toLowerCase().includes(query)
      );
    }

    return result.sort((a, b) => b.quoteVolume - a.quoteVolume);
  }, [marketCoins, marketSearch]);

  const selectMarketCoin = (coin: MarketCoin) => {
    const nextSymbol = toChartSymbol(coin.symbol);
    const nextExchange = coin.source.toLowerCase();

    if (!nextSymbol) return;

    if (EXCHANGES.includes(nextExchange)) {
      setExchange(nextExchange);
    }

    setMarketSearch("");
    setShowMarketList(false);

    router.push(`/chart/${encodeURIComponent(nextSymbol)}`);
  };

  // ========================================
  // HEIKIN ASHI
  // ========================================

  const displayCandles = useMemo(() => {
    if (chartType === "candles") return candles;

    let previousOpen = 0;
    let previousClose = 0;

    return candles.map((candle, index) => {
      const haClose =
        (candle.open + candle.high + candle.low + candle.close) / 4;

      const haOpen =
        index === 0
          ? (candle.open + candle.close) / 2
          : (previousOpen + previousClose) / 2;

      const haHigh = Math.max(candle.high, haOpen, haClose);
      const haLow = Math.min(candle.low, haOpen, haClose);

      previousOpen = haOpen;
      previousClose = haClose;

      return {
        ...candle,
        open: haOpen,
        high: haHigh,
        low: haLow,
        close: haClose,
      };
    });
  }, [candles, chartType]);

  // ========================================
  // LOAD CANDLE DATA
  // ========================================

  const loadCandles = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const query = new URLSearchParams({
        exchange,
        symbol,
        marketType,
        interval,
        limit: "500",
      });

      const response = await fetch(
        `/api/chart/klines?${query.toString()}`,
        { cache: "no-store" }
      );

      let result: any;

      try {
        result = await response.json();
      } catch {
        throw new Error("پاسخ API معتبر نیست.");
      }

      if (!response.ok || result?.success !== true) {
        throw new Error(
          result?.error || `API Error: ${response.status}`
        );
      }

      const normalized = normalizeCandles(result.candles);

      if (!normalized.length) {
        throw new Error("هیچ کندل معتبری دریافت نشد.");
      }

      setCandles(normalized);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطای نامشخص در دریافت اطلاعات"
      );
    } finally {
      setLoading(false);
    }
  }, [exchange, symbol, marketType, interval]);

  useEffect(() => {
    loadCandles();

    const timer = window.setInterval(loadCandles, 10000);

    return () => window.clearInterval(timer);
  }, [loadCandles]);

  // ========================================
  // CALCULATED INDICATORS
  // ========================================

  const indicators = useMemo(() => {
    const data = displayCandles;

    const bollinger = calculateBollinger(
      data,
      bollingerPeriod,
      bollingerMultiplier
    );

    const ichimoku = calculateIchimoku(data);
    const macd = calculateMACD(data, macdFast, macdSlow, macdSignal);
    const stoch = calculateStochasticRSI(data);

    return {
      rsi: calculateRSI(data, rsiPeriod),
      ema: calculateEMA(data, emaPeriod),
      bollinger,
      vwap: calculateVWAP(data),
      ichimoku,
      macd,
      stoch,
      atr: calculateATR(data, atrPeriod),
      obv: calculateOBV(data),
    };
  }, [
    displayCandles,
    rsiPeriod,
    emaPeriod,
    bollingerPeriod,
    bollingerMultiplier,
    macdFast,
    macdSlow,
    macdSignal,
    atrPeriod,
  ]);

  // ========================================
  // CREATE MAIN CHART
  // ========================================

  useEffect(() => {
    const container = chartContainer.current;
    if (!container) return;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#0b1220" },
        textColor: "#cbd5e1",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: { borderColor: "#334155" },
      timeScale: {
        borderColor: "#334155",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "#64748b" },
        horzLine: { color: "#64748b" },
      },
      handleScroll: true,
      handleScale: true,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#16a34a",
      downColor: "#ef4444",
      borderUpColor: "#16a34a",
      borderDownColor: "#ef4444",
      wickUpColor: "#16a34a",
      wickDownColor: "#ef4444",
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      lastValueVisible: false,
      priceLineVisible: false,
    });

    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    const overlayConfig = [
      { key: "maHigh", title: "MA 20 High", color: "#22c55e" },
      { key: "maLow", title: "MA 20 Low", color: "#ef4444" },
      { key: "ma55", title: "MA 55", color: "#facc15" },
      { key: "ma99", title: "MA 99", color: "#38bdf8" },
      { key: "ma200", title: "MA 200", color: "#c084fc" },
      { key: "ema", title: "EMA", color: "#f97316" },
      { key: "bbUpper", title: "BB Upper", color: "#60a5fa" },
      { key: "bbMiddle", title: "BB Middle", color: "#94a3b8" },
      { key: "bbLower", title: "BB Lower", color: "#60a5fa" },
      { key: "vwap", title: "VWAP", color: "#facc15" },
      { key: "ichimokuConversion", title: "Tenkan", color: "#06b6d4" },
      { key: "ichimokuBase", title: "Kijun", color: "#f97316" },
      { key: "ichimokuA", title: "Senkou A", color: "#22c55e" },
      { key: "ichimokuB", title: "Senkou B", color: "#ef4444" },
    ];

    const overlays: Record<string, any> = {};

    overlayConfig.forEach((config) => {
      overlays[config.key] = chart.addSeries(LineSeries, {
        color: config.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        title: config.title,
      });
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    overlaySeriesRef.current = overlays;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      overlaySeriesRef.current = {};
    };
  }, []);

  // ========================================
  // UPDATE MAIN CHART
  // ========================================

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const overlays = overlaySeriesRef.current;

    if (!chart || !candleSeries || !volumeSeries) return;
    if (!displayCandles.length) return;

    const sorted = [...displayCandles].sort((a, b) => a.time - b.time);

    candleSeries.setData(
      sorted.map((candle) => ({
        time: timeValue(candle.time),
        open: Number(candle.open),
        high: Number(candle.high),
        low: Number(candle.low),
        close: Number(candle.close),
      }))
    );

    volumeSeries.setData(
      sorted.map((candle) => ({
        time: timeValue(candle.time),
        value: Number(candle.volume),
        color:
          candle.close >= candle.open
            ? "rgba(22,163,74,0.55)"
            : "rgba(239,68,68,0.55)",
      }))
    );

    const setOverlay = (
      key: string,
      data: Point[],
      visible: boolean
    ) => {
      const series = overlays[key];
      if (!series) return;
      series.setData(visible ? data : []);
    };

    MA_CONFIG.forEach((config) => {
      const key =
        config.key === "high"
          ? "maHigh"
          : config.key === "low"
            ? "maLow"
            : config.key;

      setOverlay(
        key,
        calculateSMA(sorted, maPeriods[config.key], config.field),
        maEnabled[config.key]
      );
    });

    setOverlay("ema", indicators.ema, enabled.EMA);

    setOverlay(
      "bbUpper",
      indicators.bollinger.upper,
      enabled["Bollinger Bands"]
    );

    setOverlay(
      "bbMiddle",
      indicators.bollinger.middle,
      enabled["Bollinger Bands"]
    );

    setOverlay(
      "bbLower",
      indicators.bollinger.lower,
      enabled["Bollinger Bands"]
    );

    setOverlay("vwap", indicators.vwap, enabled.VWAP);

    setOverlay(
      "ichimokuConversion",
      indicators.ichimoku.conversion,
      enabled.Ichimoku
    );

    setOverlay(
      "ichimokuBase",
      indicators.ichimoku.base,
      enabled.Ichimoku
    );

    setOverlay(
      "ichimokuA",
      indicators.ichimoku.spanA,
      enabled.Ichimoku
    );

    setOverlay(
      "ichimokuB",
      indicators.ichimoku.spanB,
      enabled.Ichimoku
    );

    const viewKey =
      `${exchange}:${symbol}:${marketType}:${interval}:${chartType}`;

    if (lastViewKeyRef.current !== viewKey) {
      chart.timeScale().fitContent();
      lastViewKeyRef.current = viewKey;
    }
  }, [
    displayCandles,
    exchange,
    symbol,
    marketType,
    interval,
    chartType,
    maEnabled,
    maPeriods,
    enabled,
    indicators,
  ]);

  // ========================================
  // INDICATOR PANEL DATA
  // ========================================

  const rsiLines = useMemo<IndicatorLine[]>(() => {
    const data = indicators.rsi;

    return [
      { name: "RSI", color: "#c084fc", data },
      {
        name: "70",
        color: "#ef4444",
        data: data.map((point) => ({ time: point.time, value: 70 })),
      },
      {
        name: "30",
        color: "#22c55e",
        data: data.map((point) => ({ time: point.time, value: 30 })),
      },
    ];
  }, [indicators.rsi]);

  const macdLines = useMemo<IndicatorLine[]>(
    () => [
      { name: "MACD", color: "#38bdf8", data: indicators.macd.macd },
      { name: "Signal", color: "#f97316", data: indicators.macd.signal },
    ],
    [indicators.macd]
  );

  const stochLines = useMemo<IndicatorLine[]>(
    () => [
      { name: "%K", color: "#38bdf8", data: indicators.stoch.k },
      { name: "%D", color: "#f97316", data: indicators.stoch.d },
    ],
    [indicators.stoch]
  );

  const atrLines = useMemo<IndicatorLine[]>(
    () => [{
      name: `ATR ${atrPeriod}`,
      color: "#facc15",
      data: indicators.atr,
    }],
    [indicators.atr, atrPeriod]
  );

  const obvLines = useMemo<IndicatorLine[]>(
    () => [{
      name: "OBV",
      color: "#22c55e",
      data: indicators.obv,
    }],
    [indicators.obv]
  );

  // ========================================
  // SETTINGS
  // ========================================

  const toggleIndicator = (name: IndicatorName) => {
    setEnabled((previous) => ({
      ...previous,
      [name]: !previous[name],
    }));
  };

  const toggleMA = (key: MAKey) => {
    setMaEnabled((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  };

  const changeMAPeriod = (key: MAKey, value: string) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return;

    setMaPeriods((previous) => ({
      ...previous,
      [key]: Math.max(2, Math.min(500, number)),
    }));
  };

  const last = candles[candles.length - 1];

  // ========================================
  // USER INTERFACE
  // ========================================

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        background: "#080e19",
        color: "#e2e8f0",
        padding: 12,
        fontFamily: "Arial, Tahoma, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <h1 style={{ fontSize: 22, margin: 0 }}>{symbol}</h1>
            <p style={{ color: "#94a3b8", fontSize: 12, margin: "5px 0" }}>
              CryptoScope Professional Chart
            </p>
          </div>

          {last && (
            <div style={{ textAlign: "left" }}>
              <strong style={{ fontSize: 20 }}>
                {last.close.toLocaleString("en-US", {
                  maximumFractionDigits: 8,
                })}
              </strong>
              <p style={{ color: "#94a3b8", fontSize: 11, margin: 3 }}>
                آخرین قیمت
              </p>
            </div>
          )}
        </header>

        {/* MARKET SYMBOL SEARCH AND SELECTOR */}

        <section
          style={{
            ...panelStyle,
            marginBottom: 10,
            position: "relative",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <strong style={{ color: "#38bdf8", fontSize: 13 }}>
              جست‌وجو و انتخاب ارز
            </strong>

            <span style={{ color: "#94a3b8", fontSize: 11 }}>
              {marketCoins.length.toLocaleString("en-US")} جفت‌ارز
            </span>
          </div>

          <input
            value={marketSearch}
            onChange={(event) => {
              setMarketSearch(event.target.value);
              setShowMarketList(true);
            }}
            onFocus={() => setShowMarketList(true)}
            placeholder="نام ارز، نماد یا صرافی را جست‌وجو کن..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "#0b1220",
              color: "#e2e8f0",
              border: "1px solid #334155",
              borderRadius: 8,
              padding: "12px 14px",
              outline: "none",
              fontSize: 13,
            }}
          />

          {marketError && (
            <p style={{ color: "#f87171", fontSize: 12 }}>
              {marketError}
            </p>
          )}

          {marketLoading && (
            <p style={{ color: "#93c5fd", fontSize: 12 }}>
              در حال دریافت فهرست ارزها...
            </p>
          )}

          {showMarketList && (
            <div
              style={{
                marginTop: 8,
                maxHeight: 300,
                overflowY: "auto",
                border: "1px solid #334155",
                borderRadius: 8,
                background: "#0b1220",
              }}
            >
              {filteredMarketCoins.slice(0, 100).map((coin, index) => (
                <button
                  key={`${coin.source}-${coin.symbol}-${index}`}
                  onClick={() => selectMarketCoin(coin)}
                  style={{
                    width: "100%",
                    display: "grid",
                    gridTemplateColumns: "minmax(90px,1fr) minmax(100px,1fr) auto auto",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 12px",
                    background: toChartSymbol(coin.symbol) === symbol
                      ? "#12334a"
                      : "transparent",
                    color: "#e2e8f0",
                    border: "none",
                    borderBottom: "1px solid #263449",
                    cursor: "pointer",
                    textAlign: "right",
                    fontSize: 12,
                  }}
                >
                  <strong>{coin.symbol}</strong>

                  <span style={{ color: "#94a3b8" }}>
                    {coin.name}
                  </span>

                  <span style={{ direction: "ltr" }}>
                    ${formatPrice(coin.price)}
                  </span>

                  <span
                    style={{
                      color: coin.change24h >= 0 ? "#4ade80" : "#fb7185",
                      direction: "ltr",
                    }}
                  >
                    {coin.change24h >= 0 ? "+" : ""}
                    {coin.change24h.toFixed(2)}%
                  </span>

                  <span style={{ color: "#94a3b8" }}>
                    {coin.source}
                  </span>
                </button>
              ))}

              {!marketLoading && filteredMarketCoins.length === 0 && (
                <div
                  style={{
                    padding: 18,
                    textAlign: "center",
                    color: "#94a3b8",
                    fontSize: 12,
                  }}
                >
                  ارزی با این مشخصات پیدا نشد.
                </div>
              )}

              {filteredMarketCoins.length > 100 && (
                <p
                  style={{
                    color: "#94a3b8",
                    textAlign: "center",
                    fontSize: 11,
                    padding: 8,
                  }}
                >
                  برای مشاهده نتایج بیشتر، جست‌وجو را دقیق‌تر کن.
                </p>
              )}
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginTop: 9,
            }}
          >
            <span style={{ color: "#94a3b8", fontSize: 11 }}>
              ارز فعلی: <strong style={{ color: "#7dd3fc" }}>{symbol}</strong>
            </span>

            <button
              onClick={() => {
                setShowMarketList(false);
                setMarketSearch("");
              }}
              style={controlStyle}
            >
              بستن فهرست
            </button>
          </div>
        </section>

        {/* MARKET CONTROLS */}

        <section
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            marginBottom: 10,
          }}
        >
          <button
            onClick={() => setChartType("candles")}
            style={{
              ...controlStyle,
              background: chartType === "candles" ? "#2563eb" : "#172033",
            }}
          >
            Candlestick
          </button>

          <button
            onClick={() => setChartType("heikin")}
            style={{
              ...controlStyle,
              background: chartType === "heikin" ? "#2563eb" : "#172033",
            }}
          >
            Heikin Ashi
          </button>

          <select
            value={exchange}
            onChange={(e) => setExchange(e.target.value)}
            style={controlStyle}
          >
            {EXCHANGES.map((item) => (
              <option key={item} value={item}>
                {item.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={marketType}
            onChange={(e) => setMarketType(e.target.value)}
            style={controlStyle}
          >
            <option value="spot">Spot</option>
            <option value="futures">Futures</option>
          </select>

          {INTERVALS.map((item) => (
            <button
              key={item}
              onClick={() => setInterval(item)}
              style={{
                ...controlStyle,
                background: interval === item ? "#2563eb" : "#172033",
              }}
            >
              {item}
            </button>
          ))}

          <button onClick={loadCandles} style={controlStyle}>
            بروزرسانی
          </button>
        </section>

        {/* MOVING AVERAGES */}

        <section style={{ ...panelStyle, marginBottom: 10 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <strong style={{ color: "#facc15", fontSize: 13 }}>
              MOVING AVERAGES
            </strong>

            <span style={{ color: "#94a3b8", fontSize: 11 }}>
              تنظیم مستقل هر خط
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))",
              gap: 8,
            }}
          >
            {MA_CONFIG.map((config) => (
              <div
                key={config.key}
                style={{
                  background: "#0b1220",
                  border: "1px solid #263449",
                  borderRadius: 7,
                  padding: 8,
                }}
              >
                <button
                  onClick={() => toggleMA(config.key)}
                  style={{
                    ...controlStyle,
                    width: "100%",
                    marginBottom: 7,
                    borderColor: config.color,
                    color: config.color,
                  }}
                >
                  {maEnabled[config.key] ? "● روشن" : "○ خاموش"}{" "}
                  {config.label}
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>
                    Period
                  </span>

                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={maPeriods[config.key]}
                    onChange={(e) =>
                      changeMAPeriod(config.key, e.target.value)
                    }
                    style={{
                      width: "100%",
                      minWidth: 0,
                      boxSizing: "border-box",
                      background: "#172033",
                      color: "#fff",
                      border: `1px solid ${config.color}`,
                      borderRadius: 5,
                      padding: 6,
                      fontSize: 12,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* INDICATOR SELECTOR */}

        <section style={{ ...panelStyle, marginBottom: 10 }}>
          <strong
            style={{
              color: "#38bdf8",
              fontSize: 13,
              display: "block",
              marginBottom: 10,
            }}
          >
            TECHNICAL INDICATORS
          </strong>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {INDICATOR_NAMES.map((name) => (
              <button
                key={name}
                onClick={() => toggleIndicator(name)}
                style={{
                  ...controlStyle,
                  background: enabled[name] ? "#164e63" : "#172033",
                  borderColor: enabled[name] ? "#0891b2" : "#334155",
                  color: enabled[name] ? "#67e8f9" : "#cbd5e1",
                }}
              >
                {enabled[name] ? "✓ " : "+ "}
                {name}
              </button>
            ))}
          </div>
        </section>

        {/* INDICATOR PARAMETERS */}

        <section
          style={{
            ...panelStyle,
            marginBottom: 10,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
          }}
        >
          <strong style={{ color: "#facc15", fontSize: 12 }}>
            PARAMETERS
          </strong>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            RSI
            <input
              type="number"
              min={2}
              max={100}
              value={rsiPeriod}
              onChange={(e) =>
                setRsiPeriod(Math.max(2, Math.min(100, Number(e.target.value) || 14)))
              }
              style={{ ...controlStyle, width: 65, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            EMA
            <input
              type="number"
              min={2}
              max={500}
              value={emaPeriod}
              onChange={(e) =>
                setEmaPeriod(Math.max(2, Math.min(500, Number(e.target.value) || 20)))
              }
              style={{ ...controlStyle, width: 65, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            BB Period
            <input
              type="number"
              min={2}
              max={200}
              value={bollingerPeriod}
              onChange={(e) =>
                setBollingerPeriod(Math.max(2, Math.min(200, Number(e.target.value) || 20)))
              }
              style={{ ...controlStyle, width: 65, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            BB Deviation
            <input
              type="number"
              min={0.5}
              max={5}
              step={0.5}
              value={bollingerMultiplier}
              onChange={(e) =>
                setBollingerMultiplier(Math.max(0.5, Math.min(5, Number(e.target.value) || 2)))
              }
              style={{ ...controlStyle, width: 65, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            MACD Fast
            <input
              type="number"
              min={2}
              max={100}
              value={macdFast}
              onChange={(e) =>
                setMacdFast(Math.max(2, Math.min(100, Number(e.target.value) || 12)))
              }
              style={{ ...controlStyle, width: 60, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            MACD Slow
            <input
              type="number"
              min={2}
              max={200}
              value={macdSlow}
              onChange={(e) =>
                setMacdSlow(Math.max(2, Math.min(200, Number(e.target.value) || 26)))
              }
              style={{ ...controlStyle, width: 60, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            MACD Signal
            <input
              type="number"
              min={2}
              max={100}
              value={macdSignal}
              onChange={(e) =>
                setMacdSignal(Math.max(2, Math.min(100, Number(e.target.value) || 9)))
              }
              style={{ ...controlStyle, width: 60, marginLeft: 5 }}
            />
          </label>

          <label style={{ fontSize: 11, color: "#94a3b8" }}>
            ATR
            <input
              type="number"
              min={2}
              max={100}
              value={atrPeriod}
              onChange={(e) =>
                setAtrPeriod(Math.max(2, Math.min(100, Number(e.target.value) || 14)))
              }
              style={{ ...controlStyle, width: 60, marginLeft: 5 }}
            />
          </label>
        </section>

        {/* STATUS */}

        {loading && (
          <p style={{ color: "#93c5fd", fontSize: 12 }}>
            در حال دریافت کندل‌ها...
          </p>
        )}

        {error && (
          <p style={{ color: "#f87171", fontSize: 13 }}>
            {error}
          </p>
        )}

        {/* MAIN CHART */}

        <div
          style={{
            border: "1px solid #263449",
            borderRadius: 9,
            padding: 5,
            background: "#0b1220",
            overflow: "hidden",
          }}
        >
          <div ref={chartContainer} style={{ width: "100%", height: 430 }} />
        </div>

        {enabled.RSI && (
          <IndicatorPanel title={`RSI (${rsiPeriod})`} lines={rsiLines} />
        )}

        {enabled.MACD && (
          <IndicatorPanel title="MACD" lines={macdLines} />
        )}

        {enabled["Stochastic RSI"] && (
          <IndicatorPanel title="Stochastic RSI" lines={stochLines} />
        )}

        {enabled.ATR && (
          <IndicatorPanel title="Average True Range" lines={atrLines} />
        )}

        {enabled.OBV && (
          <IndicatorPanel title="On Balance Volume" lines={obvLines} />
        )}

        <p style={{ color: "#64748b", marginTop: 10, fontSize: 11 }}>
          CryptoScope Market Data API
          {" | "}
          بروزرسانی خودکار هر ۱۰ ثانیه
        </p>
      </div>
    </main>
  );
}
