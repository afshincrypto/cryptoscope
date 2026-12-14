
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
const RSI_PERIODS = [7, 14, 21];

const controlStyle: CSSProperties = {
  background: "#172033",
  color: "#e2e8f0",
  border: "1px solid #334155",
  borderRadius: 7,
  padding: "10px 13px",
  cursor: "pointer",
  fontSize: 13,
};

// ===============================
// EMA CALCULATION
// ===============================

function calculateEMA(
  candles: Candle[],
  period: number
) {
  if (candles.length < period) return [];

  const multiplier = 2 / (period + 1);

  let previousEMA =
    candles
      .slice(0, period)
      .reduce((sum, candle) => sum + candle.close, 0) /
    period;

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

// ===============================
// RSI CALCULATION - WILDER
// ===============================

function calculateRSI(
  candles: Candle[],
  period: number
) {
  if (candles.length <= period) return [];

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change =
      candles[i].close - candles[i - 1].close;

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

  const result = [
    {
      time: Math.floor(candles[period].time) as any,
      value: getRSI(),
    },
  ];

  for (let i = period + 1; i < candles.length; i++) {
    const change =
      candles[i].close - candles[i - 1].close;

    avgGain =
      (avgGain * (period - 1) +
        Math.max(change, 0)) /
      period;

    avgLoss =
      (avgLoss * (period - 1) +
        Math.max(-change, 0)) /
      period;

    result.push({
      time: Math.floor(candles[i].time) as any,
      value: getRSI(),
    });
  }

  return result;
}

// ===============================
// MAIN CHART PAGE
// ===============================

export default function ChartPage({
  params,
}: {
  params: { symbol: string };
}) {
  const symbol = decodeURIComponent(
    params.symbol
  ).toUpperCase();

  // Main chart references
  const chartContainer = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);

  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);
  const emaSeriesRef = useRef<any>(null);

  // RSI references
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const rsiChartRef = useRef<any>(null);
  const rsiSeriesRef = useRef<any>(null);
  const rsi70Ref = useRef<any>(null);
  const rsi30Ref = useRef<any>(null);

  // Prevent resetting zoom on automatic updates
  const lastViewKeyRef = useRef("");
  const rsiInitialFitRef = useRef(false);

  // Main settings
  const [exchange, setExchange] = useState("binance");
  const [marketType, setMarketType] = useState("spot");
  const [interval, setInterval] = useState("1m");

  const [candles, setCandles] = useState<Candle[]>([]);

  const [chartType, setChartType] = useState<
    "candles" | "heikin"
  >("candles");

  // EMA settings
  const [showEMA, setShowEMA] = useState(false);
  const [emaPeriod, setEmaPeriod] = useState(20);

  // RSI settings
  const [showRSI, setShowRSI] = useState(false);
  const [rsiPeriod, setRsiPeriod] = useState(14);

  // Loading and errors
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ===============================
  // HEIKIN ASHI
  // ===============================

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

      const haHigh = Math.max(
        c.high,
        haOpen,
        haClose
      );

      const haLow = Math.min(
        c.low,
        haOpen,
        haClose
      );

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

  // ===============================
  // LOAD MARKET DATA
  // ===============================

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
          result.error || `API Error: ${response.status}`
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

  // Automatic update every 10 seconds
  useEffect(() => {
    loadCandles();

    const timer = window.setInterval(() => {
      loadCandles();
    }, 10000);

    return () => window.clearInterval(timer);
  }, [loadCandles]);

  // ===============================
  // CREATE MAIN CHART
  // ===============================

  useEffect(() => {
    if (!chartContainer.current) return;

    const chart = createChart(
      chartContainer.current,
      {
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
      }
    );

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

  // ===============================
  // UPDATE MAIN CHART DATA
  // ===============================

  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;

    if (!chart || !candleSeries || !volumeSeries) return;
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

    // Fit only when market settings change,
    // not on every automatic data update.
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

  // ===============================
  // UPDATE EMA
  // ===============================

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

  // ===============================
  // CREATE RSI CHART
  // ===============================

  useEffect(() => {
    if (!showRSI || !rsiContainerRef.current) return;

    const chart = createChart(
      rsiContainerRef.current,
      {
        autoSize: true,
        height: 190,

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
          scaleMargins: {
            top: 0.1,
            bottom: 0.1,
          },
        },

        timeScale: {
          borderColor: "#334155",
          timeVisible: true,
          secondsVisible: false,
        },
      }
    );

    const rsiSeries = chart.addSeries(
      LineSeries,
      {
        color: "#a78bfa",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
      }
    );

    const level70 = chart.addSeries(
      LineSeries,
      {
        color: "#ef4444",
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      }
    );

    const level30 = chart.addSeries(
      LineSeries,
      {
        color: "#22c55e",
        lineWidth: 1,
        lineStyle: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      }
    );

    rsiChartRef.current = chart;
    rsiSeriesRef.current = rsiSeries;
    rsi70Ref.current = level70;
    rsi30Ref.current = level30;

    rsiInitialFitRef.current = false;

    return () => {
      chart.remove();

      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
      rsi70Ref.current = null;
      rsi30Ref.current = null;

      rsiInitialFitRef.current = false;
    };
  }, [showRSI]);

  // ===============================
  // UPDATE RSI DATA
  // ===============================

  useEffect(() => {
    if (!showRSI) return;

    const chart = rsiChartRef.current;
    const rsiSeries = rsiSeriesRef.current;
    const level70 = rsi70Ref.current;
    const level30 = rsi30Ref.current;

    if (!chart || !rsiSeries || !level70 || !level30) {
      return;
    }

    if (displayCandles.length <= rsiPeriod) {
      rsiSeries.setData([]);
      level70.setData([]);
      level30.setData([]);
      return;
    }

    const data = calculateRSI(
      displayCandles,
      rsiPeriod
    );

    rsiSeries.setData(data);

    level70.setData(
      data.map((item) => ({
        time: item.time,
        value: 70,
      }))
    );

    level30.setData(
      data.map((item) => ({
        time: item.time,
        value: 30,
      }))
    );

    // Initial fit only. Automatic updates preserve RSI zoom.
    if (!rsiInitialFitRef.current) {
      chart.timeScale().fitContent();
      rsiInitialFitRef.current = true;
    }
  }, [displayCandles, showRSI, rsiPeriod]);

  // ===============================
  // LAST PRICE
  // ===============================

  const last = candles[candles.length - 1];

  // ===============================
  // USER INTERFACE
  // ===============================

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

        {/* HEADER */}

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

        {/* CHART CONTROLS */}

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

        {/* INDICATORS */}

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
            INDICATORS
          </strong>

          {/* EMA */}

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

          {/* RSI */}

          <button
            onClick={() => setShowRSI(!showRSI)}
            style={{
              ...controlStyle,
              background: showRSI ? "#5b21b6" : "#172033",
              borderColor: showRSI ? "#a78bfa" : "#334155",
            }}
          >
            {showRSI ? "✓ RSI روشن" : "RSI خاموش"}
          </button>

          <select
            value={rsiPeriod}
            onChange={(e) =>
              setRsiPeriod(Number(e.target.value))
            }
            style={controlStyle}
          >
            {RSI_PERIODS.map((period) => (
              <option key={period} value={period}>
                RSI {period}
              </option>
            ))}
          </select>
        </section>

        {/* STATUS */}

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

        {/* MAIN CHART */}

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

        {/* RSI PANEL */}

        {showRSI && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              background: "#0b1220",
              border: "1px solid #263449",
              borderRadius: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 18,
                marginBottom: 8,
              }}
            >
              <strong style={{ color: "#a78bfa" }}>
                RSI ({rsiPeriod})
              </strong>

              <span style={{ color: "#ef4444", fontSize: 12 }}>
                ━ Overbought 70
              </span>

              <span style={{ color: "#22c55e", fontSize: 12 }}>
                ━ Oversold 30
              </span>
            </div>

            {displayCandles.length <= rsiPeriod ? (
              <p style={{ color: "#94a3b8" }}>
                برای محاسبه RSI کندل بیشتری لازم است.
              </p>
            ) : (
              <div
                ref={rsiContainerRef}
                style={{
                  width: "100%",
                  height: 190,
                }}
              />
            )}
          </div>
        )}

        {/* FOOTER */}

        <p
          style={{
            color: "#64748b",
            marginTop: 12,
            fontSize: 12,
          }}
        >
          داده‌های نمودار از API کندل CryptoScope دریافت می‌شوند.
          بروزرسانی خودکار هر ۱۰ ثانیه انجام می‌شود.
        </p>

      </div>
    </main>
  );
}
