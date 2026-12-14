
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { CSSProperties } from "react";

import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
} from "lightweight-charts";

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

const EMA_PERIODS = [9, 20, 50, 100];

function calculateEMA(
  candles: Candle[],
  period: number
) {
  if (candles.length < period) return [];

  const multiplier = 2 / (period + 1);

  const firstAverage =
    candles
      .slice(0, period)
      .reduce((sum, candle) => sum + candle.close, 0) /
    period;

  let previousEMA = firstAverage;

  const result = [
    {
      time: Math.floor(candles[period - 1].time) as any,
      value: previousEMA,
    },
  ];

  for (let i = period; i < candles.length; i++) {
    previousEMA =
      candles[i].close * multiplier +
      previousEMA * (1 - multiplier);

    result.push({
      time: Math.floor(candles[i].time) as any,
      value: previousEMA,
    });
  }

  return result;
}

export default function ChartPage({
  params,
}: {
  params: { symbol: string };
}) {
  const symbol = decodeURIComponent(
    params.symbol
  ).toUpperCase();

  const chartContainer = useRef<HTMLDivElement>(null);

  const chartRef = useRef<any>(null);
  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);
  const emaSeriesRef = useRef<any>(null);

  const lastViewKeyRef = useRef("");

  const [exchange, setExchange] = useState("binance");
  const [marketType, setMarketType] = useState("spot");
  const [interval, setInterval] = useState("1m");

  const [candles, setCandles] = useState<Candle[]>([]);

  const [chartType, setChartType] = useState<
    "candles" | "heikin"
  >("candles");

  const [showEMA, setShowEMA] = useState(false);
  const [emaPeriod, setEmaPeriod] = useState(20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const displayCandles = useMemo(() => {
    if (chartType === "candles") return candles;

    let previousOpen = 0;
    let previousClose = 0;

    return candles.map((c, index) => {
      const haClose =
        (c.open + c.high + c.low + c.close) / 4;

      const haOpen =
        index === 0
          ? (c.open + c.close) / 2
          : (previousOpen + previousClose) / 2;

      const haHigh = Math.max(c.high, haOpen, haClose);
      const haLow = Math.min(c.low, haOpen, haClose);

      previousOpen = haOpen;
      previousClose = haClose;

      return {
        ...c,
        open: haOpen,
        high: haHigh,
        low: haLow,
        close: haClose,
      };
    });
  }, [candles, chartType]);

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

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(
          result.error || `خطای API: ${response.status}`
        );
      }

      if (
        !Array.isArray(result.candles) ||
        result.candles.length === 0
      ) {
        throw new Error("هیچ کندلی دریافت نشد.");
      }

      setCandles(result.candles);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطای نامشخص"
      );
    } finally {
      setLoading(false);
    }
  }, [exchange, symbol, marketType, interval]);

  // دریافت اولیه و بروزرسانی خودکار
  useEffect(() => {
    loadCandles();

    const timer = window.setInterval(() => {
      loadCandles();
    }, 10000);

    return () => window.clearInterval(timer);
  }, [loadCandles]);

  // ساخت نمودار
  useEffect(() => {
    if (!chartContainer.current) return;

    const chart = createChart(chartContainer.current, {
      autoSize: true,

      layout: {
        background: {
          type: ColorType.Solid,
          color: "#0b1220",
        },
        textColor: "#cbd5e1",
      },

      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },

      rightPriceScale: {
        borderColor: "#334155",
      },

      timeScale: {
        borderColor: "#334155",
        timeVisible: true,
        secondsVisible: false,
      },

      crosshair: {
        vertLine: { color: "#64748b" },
        horzLine: { color: "#64748b" },
      },
    });

    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor: "#16a34a",
        downColor: "#ef4444",
        borderUpColor: "#16a34a",
        borderDownColor: "#ef4444",
        wickUpColor: "#16a34a",
        wickDownColor: "#ef4444",
      }
    );

    const volumeSeries = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: "volume" },
        priceScaleId: "",
        lastValueVisible: false,
        priceLineVisible: false,
      }
    );

    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.82,
        bottom: 0,
      },
    });

    const emaSeries = chart.addSeries(
      LineSeries,
      {
        color: "#facc15",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
      }
    );

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    emaSeriesRef.current = emaSeries;

    return () => {
      chart.remove();

      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      emaSeriesRef.current = null;
    };
  }, []);

  // نمایش کندل‌ها و حجم معاملات
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const chart = chartRef.current;

    if (!candleSeries || !volumeSeries || !chart) return;
    if (displayCandles.length === 0) return;

    const sorted = [...displayCandles].sort(
      (a, b) => a.time - b.time
    );

    const candleData = sorted.map((c) => ({
      time: Math.floor(c.time) as any,
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
    }));

    const volumeData = sorted.map((c) => ({
      time: Math.floor(c.time) as any,
      value: Number(c.volume),
      color:
        c.close >= c.open
          ? "rgba(22,163,74,0.55)"
          : "rgba(239,68,68,0.55)",
    }));

    candleSeries.setData(candleData);
    volumeSeries.setData(volumeData);

    // فقط هنگام تغییر نماد یا بازار یا تایم‌فریم
    // محدوده نمودار تنظیم می‌شود.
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
  ]);

  // محاسبه و نمایش EMA
  useEffect(() => {
    const emaSeries = emaSeriesRef.current;

    if (!emaSeries) return;

    if (!showEMA) {
      emaSeries.setData([]);
      return;
    }

    const emaData = calculateEMA(
      displayCandles,
      emaPeriod
    );

    emaSeries.setData(emaData);
  }, [displayCandles, showEMA, emaPeriod]);

  const last = candles[candles.length - 1];

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#080e19",
        color: "#e2e8f0",
        padding: 20,
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>

        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
            marginBottom: 20,
          }}
        >
          <div>
            <h1 style={{ fontSize: 26, margin: 0 }}>
              {symbol}
            </h1>

            <p style={{ color: "#94a3b8" }}>
              CryptoScope Professional Chart
            </p>
          </div>

          {last && (
            <div>
              <strong style={{ fontSize: 24 }}>
                {last.close.toLocaleString("en-US", {
                  maximumFractionDigits: 8,
                })}
              </strong>

              <p style={{ color: "#94a3b8", margin: 4 }}>
                آخرین قیمت دریافتی
              </p>
            </div>
          )}
        </header>

        <section
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 16,
          }}
        >
          <button
            onClick={() => setChartType("candles")}
            style={{
              ...controlStyle,
              background:
                chartType === "candles"
                  ? "#2563eb"
                  : "#172033",
            }}
          >
            Candlestick
          </button>

          <button
            onClick={() => setChartType("heikin")}
            style={{
              ...controlStyle,
              background:
                chartType === "heikin"
                  ? "#2563eb"
                  : "#172033",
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
                background:
                  interval === item
                    ? "#2563eb"
                    : "#172033",
              }}
            >
              {item}
            </button>
          ))}

          <button
            onClick={loadCandles}
            style={controlStyle}
          >
            بروزرسانی
          </button>
        </section>

        {/* بخش اندیکاتورها */}
        <section
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            padding: 14,
            marginBottom: 16,
            border: "1px solid #263449",
            borderRadius: 10,
            background: "#101a2b",
          }}
        >
          <strong style={{ color: "#facc15" }}>
            Indicators
          </strong>

          <button
            onClick={() => setShowEMA(!showEMA)}
            style={{
              ...controlStyle,
              background: showEMA ? "#854d0e" : "#172033",
              borderColor: showEMA ? "#facc15" : "#334155",
            }}
          >
            {showEMA ? "✓ EMA روشن" : "EMA خاموش"}
          </button>

          <select
            value={emaPeriod}
            onChange={(e) =>
              setEmaPeriod(Number(e.target.value))
            }
            style={controlStyle}
          >
            {EMA_PERIODS.map((period) => (
              <option key={period} value={period}>
                EMA {period}
              </option>
            ))}
          </select>

          {showEMA && (
            <span
              style={{
                color: "#facc15",
                fontSize: 13,
              }}
            >
              ● EMA {emaPeriod}
            </span>
          )}
        </section>

        {loading && (
          <p style={{ color: "#93c5fd" }}>
            در حال دریافت کندل‌ها...
          </p>
        )}

        {error && (
          <p style={{ color: "#f87171" }}>
            {error}
          </p>
        )}

        <div
          style={{
            border: "1px solid #263449",
            borderRadius: 12,
            padding: 8,
            background: "#0b1220",
          }}
        >
          <div
            ref={chartContainer}
            style={{
              width: "100%",
              height: 620,
            }}
          />
        </div>

        <p style={{ color: "#64748b", marginTop: 12 }}>
          داده‌های نمودار از API کندل CryptoScope دریافت می‌شوند.
          بروزرسانی خودکار هر ۱۰ ثانیه انجام می‌شود.
        </p>

      </div>
    </main>
  );
}

const controlStyle: CSSProperties = {
  background: "#172033",
  color: "#e2e8f0",
  border: "1px solid #334155",
  borderRadius: 7,
  padding: "10px 13px",
  cursor: "pointer",
  fontSize: 13,
};
