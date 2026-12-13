
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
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
  "1m", "5m", "15m", "30m",
  "1h", "4h", "1d", "1w",
];

export default function ChartPage({
  params,
}: {
  params: { symbol: string };
}) {
  const symbol = decodeURIComponent(params.symbol).toUpperCase();

  const chartContainer = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);
  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);

  const [exchange, setExchange] = useState("binance");
  const [marketType, setMarketType] = useState("spot");
  const [interval, setInterval] = useState("1m");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCandles = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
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

      if (!response.ok || !result.success) {
        throw new Error(result.error || "خطا در دریافت اطلاعات نمودار");
      }

      setCandles(result.candles || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "خطای نامشخص"
      );
      setCandles([]);
    } finally {
      setLoading(false);
    }
  }, [exchange, symbol, marketType, interval]);useEffect(() => {
  loadCandles();

  const timer = window.setInterval(() => {
    loadCandles();
  }, 10000);

  return () => window.clearInterval(timer);
}, [loadCandles]);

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
      scaleMargins: {
        top: 0.82,
        bottom: 0,
      },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;
    if (candles.length === 0) return;

    candleSeriesRef.current.setData(
      candles.map((c) => ({
        time: c.time as any,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    volumeSeriesRef.current.setData(
      candles.map((c) => ({
        time: c.time as any,
        value: c.volume,
        color:
          c.close >= c.open
            ? "rgba(22,163,74,0.55)"
            : "rgba(239,68,68,0.55)",
      }))
    );

    chartRef.current?.timeScale().fitContent();
  }, [candles]);

  const last = candles[candles.length - 1];

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#080e19",
        color: "#e2e8f0",
        padding: "20px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1500,
          margin: "0 auto",
        }}
      >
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
                  interval === item ? "#2563eb" : "#172033",
                borderColor:
                  interval === item ? "#3b82f6" : "#334155",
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

const controlStyle: React.CSSProperties = {
  background: "#172033",
  color: "#e2e8f0",
  border: "1px solid #334155",
  borderRadius: 7,
  padding: "10px 13px",
  cursor: "pointer",
  fontSize: 13,
};
