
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

type MAKey = "high" | "low" | "ma55" | "ma99" | "ma200";

const MA_CONFIG: {
  key: MAKey;
  label: string;
  color: string;
  field: "high" | "low" | "close";
  defaultPeriod: number;
}[] = [
  {
    key: "high",
    label: "MA 20 HIGH",
    color: "#22c55e",
    field: "high",
    defaultPeriod: 20,
  },
  {
    key: "low",
    label: "MA 20 LOW",
    color: "#ef4444",
    field: "low",
    defaultPeriod: 20,
  },
  {
    key: "ma55",
    label: "MA 55",
    color: "#facc15",
    field: "close",
    defaultPeriod: 55,
  },
  {
    key: "ma99",
    label: "MA 99",
    color: "#38bdf8",
    field: "close",
    defaultPeriod: 99,
  },
  {
    key: "ma200",
    label: "MA 200",
    color: "#c084fc",
    field: "close",
    defaultPeriod: 200,
  },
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

const RSI_PERIODS = [7, 14, 21];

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

// ===============================
// SIMPLE MOVING AVERAGE
// ===============================

function calculateSMA(
  candles: Candle[],
  period: number,
  field: "high" | "low" | "close"
) {
  if (
    period < 1 ||
    candles.length < period
  ) {
    return [];
  }

  const result: {
    time: number;
    value: number;
  }[] = [];

  let sum = 0;

  for (let i = 0; i < candles.length; i++) {
    sum += candles[i][field];

    if (i >= period) {
      sum -= candles[i - period][field];
    }

    if (i >= period - 1) {
      result.push({
        time: Math.floor(candles[i].time) as any,
        value: sum / period,
      });
    }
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

  // MAIN REFERENCES

  const chartContainer = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);

  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);

  const maSeriesRef = useRef<any[]>([]);

  // RSI REFERENCES

  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const rsiChartRef = useRef<any>(null);
  const rsiSeriesRef = useRef<any>(null);
  const rsi70Ref = useRef<any>(null);
  const rsi30Ref = useRef<any>(null);

  const lastViewKeyRef = useRef("");
  const rsiInitialFitRef = useRef(false);

  // MARKET SETTINGS

  const [exchange, setExchange] = useState("binance");
  const [marketType, setMarketType] = useState("spot");
  const [interval, setInterval] = useState("1m");

  const [candles, setCandles] = useState<Candle[]>([]);

  const [chartType, setChartType] = useState<
    "candles" | "heikin"
  >("candles");

  // MOVING AVERAGE SETTINGS

  const [maEnabled, setMaEnabled] = useState<
    Record<MAKey, boolean>
  >({
    high: true,
    low: true,
    ma55: true,
    ma99: true,
    ma200: true,
  });

  const [maPeriods, setMaPeriods] = useState<
    Record<MAKey, number>
  >({
    high: 20,
    low: 20,
    ma55: 55,
    ma99: 99,
    ma200: 200,
  });

  // RSI SETTINGS

  const [showRSI, setShowRSI] = useState(true);
  const [rsiPeriod, setRsiPeriod] = useState(14);

  // STATUS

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

        handleScroll: true,
        handleScale: true,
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
        top: 0.84,
        bottom: 0,
      },
    });

    // CREATE FIVE MA LINES

    const maSeries = MA_CONFIG.map((config) =>
      chart.addSeries(
        LineSeries,
        {
          color: config.color,
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          title: config.label,
        }
      )
    );

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    maSeriesRef.current = maSeries;

    return () => {
      chart.remove();

      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      maSeriesRef.current = [];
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
  // UPDATE FIVE MOVING AVERAGES
  // ===============================

  useEffect(() => {
    const series = maSeriesRef.current;

    if (series.length !== MA_CONFIG.length) return;

    MA_CONFIG.forEach((config, index) => {
      const line = series[index];

      if (!line) return;

      if (!maEnabled[config.key]) {
        line.setData([]);
        return;
      }

      const period = maPeriods[config.key];

      const data = calculateSMA(
        displayCandles,
        period,
        config.field
      );

      line.setData(data);
    });
  }, [displayCandles, maEnabled, maPeriods]);

  // ===============================
  // CREATE RSI CHART
  // ===============================

  useEffect(() => {
    if (!showRSI || !rsiContainerRef.current) return;

    const chart = createChart(
      rsiContainerRef.current,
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

        handleScroll: true,
        handleScale: true,
      }
    );

    const rsiSeries = chart.addSeries(
      LineSeries,
      {
        color: "#c084fc",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false,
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
  // TOGGLE MA
  // ===============================

  const toggleMA = (key: MAKey) => {
    setMaEnabled((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  };

  // ===============================
  // CHANGE MA PERIOD
  // ===============================

  const changeMAPeriod = (
    key: MAKey,
    value: string
  ) => {
    const number = Number(value);

    if (!Number.isFinite(number)) return;

    setMaPeriods((previous) => ({
      ...previous,
      [key]: Math.max(2, Math.min(500, number)),
    }));
  };

  // ===============================
  // USER INTERFACE
  // ===============================

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#080e19",
        color: "#e2e8f0",
        padding: "12px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1500,
          margin: "0 auto",
        }}
      >

        {/* HEADER */}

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
            <h1
              style={{
                fontSize: 22,
                margin: 0,
              }}
            >
              {symbol}
            </h1>

            <p
              style={{
                color: "#94a3b8",
                fontSize: 12,
                margin: "5px 0",
              }}
            >
              CryptoScope Professional Chart
            </p>
          </div>

          {last && (
            <div style={{ textAlign: "right" }}>
              <strong style={{ fontSize: 20 }}>
                {last.close.toLocaleString("en-US", {
                  maximumFractionDigits: 8,
                })}
              </strong>

              <p
                style={{
                  color: "#94a3b8",
                  fontSize: 11,
                  margin: 3,
                }}
              >
                آخرین قیمت
              </p>
            </div>
          )}
        </header>

        {/* CHART CONTROLS */}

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

        {/* MOVING AVERAGES */}

        <section
          style={{
            ...panelStyle,
            marginBottom: 10,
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
            <strong
              style={{
                color: "#facc15",
                fontSize: 13,
              }}
            >
              MOVING AVERAGES
            </strong>

            <span
              style={{
                color: "#94a3b8",
                fontSize: 11,
              }}
            >
              تنظیم مستقل هر خط
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(155px, 1fr))",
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
                    background: maEnabled[config.key]
                      ? "#172033"
                      : "#080e19",
                  }}
                >
                  {maEnabled[config.key] ? "● روشن" : "○ خاموش"}
                  {" "}
                  {config.label}
                </button>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: "#94a3b8",
                    }}
                  >
                    Period
                  </span>

                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={maPeriods[config.key]}
                    onChange={(e) =>
                      changeMAPeriod(
                        config.key,
                        e.target.value
                      )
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

        {/* RSI SETTINGS */}

        <section
          style={{
            ...panelStyle,
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 9,
            marginBottom: 10,
          }}
        >
          <strong
            style={{
              color: "#c084fc",
              fontSize: 13,
            }}
          >
            RSI
          </strong>

          <button
            onClick={() => setShowRSI(!showRSI)}
            style={{
              ...controlStyle,
              background: showRSI ? "#5b21b6" : "#172033",
              borderColor: "#a78bfa",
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
          <div
            ref={chartContainer}
            style={{
              width: "100%",
              height: 430,
            }}
          />
        </div>

        {/* RSI PANEL */}

        {showRSI && (
          <div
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
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                marginBottom: 5,
                fontSize: 11,
              }}
            >
              <strong style={{ color: "#c084fc" }}>
                RSI ({rsiPeriod})
              </strong>

              <span style={{ color: "#ef4444" }}>
                Overbought 70
              </span>

              <span style={{ color: "#22c55e" }}>
                Oversold 30
              </span>
            </div>

            <div
              style={{
                position: "relative",
                width: "100%",
                height: 145,
              }}
            >
              <div
                ref={rsiContainerRef}
                style={{
                  width: "100%",
                  height: "100%",
                }}
              />

              {displayCandles.length <= rsiPeriod && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#94a3b8",
                    fontSize: 12,
                    pointerEvents: "none",
                  }}
                >
                  برای محاسبه RSI کندل بیشتری لازم است.
                </div>
              )}
            </div>
          </div>
        )}

        {/* FOOTER */}

        <p
          style={{
            color: "#64748b",
            marginTop: 10,
            fontSize: 11,
          }}
        >
          CryptoScope Market Data API
          {" | "}
          بروزرسانی خودکار هر ۱۰ ثانیه
        </p>

      </div>
    </main>
  );
}
