
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { NewPool } from "@/lib/types";

type MarketType = "spot" | "futures";
type Tab = "market" | "pools";
type SortMode = "volume" | "gainers" | "losers";

type Coin = {
  id: string;
  symbol: string;
  name: string;
  exchange: string;
  marketType: MarketType;
  price: number;
  change24h: number;
  quoteVolume: number;
  high24h: number;
  low24h: number;
};

const exchanges = ["All", "Binance", "OKX", "KuCoin", "Bybit", "Gate.io", "Bitget"];

const cardStyle: CSSProperties = {
  background: "#151d2e",
  border: "1px solid #26334b",
  borderRadius: 14,
  padding: 18,
};

const buttonStyle = (active: boolean): CSSProperties => ({
  border: active ? "1px solid #38bdf8" : "1px solid #334155",
  background: active ? "#12334a" : "#182337",
  color: active ? "#7dd3fc" : "#cbd5e1",
  borderRadius: 9,
  padding: "9px 15px",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 600,
});

function number(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value < 1 ? 8 : 4,
  }).format(value);
}

function formatVolume(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

function normalizeCoin(item: any): Coin {
  return {
    id: String(item.id ?? `${item.exchange}-${item.symbol}`),
    symbol: String(item.symbol ?? "UNKNOWN"),
    name: String(item.name ?? item.symbol ?? "Unknown"),
    exchange: String(item.exchange ?? "Unknown"),
    marketType: item.marketType === "futures" ? "futures" : "spot",
    price: number(item.price),
    change24h: number(item.change24h),
    quoteVolume: number(item.quoteVolume),
    high24h: number(item.high24h),
    low24h: number(item.low24h),
  };
}

function normalizePool(item: any): NewPool {
  return {
    id: String(item.id ?? ""),
    name: String(item.name ?? item.symbol ?? "Unknown"),
    address: String(item.address ?? ""),
    network: String(item.network ?? "Unknown"),
    priceUsd: item.priceUsd == null ? null : String(item.priceUsd),
    volume24h: item.volume24h == null ? null : String(item.volume24h),
    createdAt: item.createdAt == null ? null : String(item.createdAt),
    source: String(item.source ?? "Unknown"),
  };
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("fa-IR");
}

export default function Home() {
  const [coins, setCoins] = useState<Coin[]>([]);
  const [pools, setPools] = useState<NewPool[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("market");
  const [marketType, setMarketType] = useState<MarketType>("spot");
  const [exchangeFilter, setExchangeFilter] = useState("All");
  const [sortMode, setSortMode] = useState<SortMode>("volume");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [poolLoading, setPoolLoading] = useState(false);
  const [error, setError] = useState("");
  const [apiErrors, setApiErrors] = useState<string[]>([]);
  const [poolError, setPoolError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const loadMarket = useCallback(async () => {
    try {
      setError("");
      const response = await fetch("/api/exchanges", { cache: "no-store" });
      const result = await response.json();

      if (!response.ok && !Array.isArray(result.data)) {
        throw new Error("دریافت اطلاعات بازار ناموفق بود");
      }

      const rows = Array.isArray(result.data)
        ? result.data.map(normalizeCoin)
        : [];

      if (rows.length === 0) {
        throw new Error("اطلاعاتی از صرافی‌ها دریافت نشد");
      }

      setCoins(rows);
      setApiErrors(Array.isArray(result.errors) ? result.errors : []);
      setLastUpdated(new Date().toLocaleTimeString("fa-IR"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات بازار");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPools = useCallback(async () => {
    try {
      setPoolLoading(true);
      setPoolError("");

      const response = await fetch("/api/new-pools", { cache: "no-store" });
      if (!response.ok) throw new Error("دریافت استخرهای جدید ناموفق بود");

      const result = await response.json();
      const rows = Array.isArray(result)
        ? result
        : Array.isArray(result.data)
          ? result.data
          : Array.isArray(result.pools)
            ? result.pools
            : [];

      setPools(rows.map(normalizePool));
    } catch (err) {
      setPoolError(err instanceof Error ? err.message : "خطا در دریافت استخرها");
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarket();
    loadPools();

    const interval = setInterval(loadMarket, 60000);
    const poolInterval = setInterval(loadPools, 60000);

    return () => {
      clearInterval(interval);
      clearInterval(poolInterval);
    };
  }, [loadMarket, loadPools]);

  const marketCoins = useMemo(() => {
    let rows = coins.filter((coin) => coin.marketType === marketType);

    if (exchangeFilter !== "All") {
      rows = rows.filter(
        (coin) => coin.exchange.toLowerCase() === exchangeFilter.toLowerCase()
      );
    }

    if (search.trim()) {
      const query = search.trim().toLowerCase();
      rows = rows.filter(
        (coin) =>
          coin.symbol.toLowerCase().includes(query) ||
          coin.name.toLowerCase().includes(query) ||
          coin.exchange.toLowerCase().includes(query)
      );
    }

    if (sortMode === "gainers") {
      rows.sort((a, b) => b.change24h - a.change24h);
    } else if (sortMode === "losers") {
      rows.sort((a, b) => a.change24h - b.change24h);
    } else {
      rows.sort((a, b) => b.quoteVolume - a.quoteVolume);
    }

    return rows;
  }, [coins, marketType, exchangeFilter, search, sortMode]);

  const marketOnly = useMemo(
    () => coins.filter((coin) => coin.marketType === marketType),
    [coins, marketType]
  );

  const gainers = useMemo(
    () => [...marketOnly].sort((a, b) => b.change24h - a.change24h).slice(0, 5),
    [marketOnly]
  );

  const losers = useMemo(
    () => [...marketOnly].sort((a, b) => a.change24h - b.change24h).slice(0, 5),
    [marketOnly]
  );

  const exchangeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const coin of marketOnly) {
      counts[coin.exchange] = (counts[coin.exchange] ?? 0) + 1;
    }
    return counts;
  }, [marketOnly]);

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        background: "#0b1120",
        color: "#e2e8f0",
        padding: "24px 16px 50px",
        fontFamily: "Tahoma, Arial, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
            marginBottom: 25,
          }}
        >
          <div>
            <h1 style={{ fontSize: 27, fontWeight: 800, margin: 0 }}>
              CryptoScope Pro
            </h1>
            <p style={{ color: "#94a3b8", marginTop: 8 }}>
              پایش لحظه‌ای بازار ارزهای دیجیتال
            </p>
          </div>

          <button
            onClick={() => {
              loadMarket();
              loadPools();
            }}
            style={buttonStyle(false)}
          >
            ↻ بروزرسانی اطلاعات
          </button>
        </header>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 14,
            marginBottom: 22,
          }}
        >
          <div style={cardStyle}>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>مجموع بازار انتخاب‌شده</div>
            <div style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>
              {marketOnly.length.toLocaleString("en-US")}
            </div>
          </div>

          {exchanges.slice(1).map((exchange) => (
            <div key={exchange} style={cardStyle}>
              <div style={{ color: "#94a3b8", fontSize: 13 }}>{exchange}</div>
              <div style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>
                {(exchangeCounts[exchange] ?? 0).toLocaleString("en-US")}
              </div>
            </div>
          ))}

          <div style={cardStyle}>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>آخرین بروزرسانی</div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 13 }}>
              {lastUpdated || "در انتظار اطلاعات"}
            </div>
          </div>
        </section>

        <nav style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
          <button
            onClick={() => setActiveTab("market")}
            style={buttonStyle(activeTab === "market")}
          >
            بازار ارزها
          </button>
          <button
            onClick={() => setActiveTab("pools")}
            style={buttonStyle(activeTab === "pools")}
          >
            استخرهای جدید
          </button>
        </nav>

        {activeTab === "market" && (
          <>
            <section
              style={{
                ...cardStyle,
                marginBottom: 18,
                display: "flex",
                gap: 14,
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>نوع بازار</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    onClick={() => setMarketType("spot")}
                    style={buttonStyle(marketType === "spot")}
                  >
                    Spot
                  </button>
                  <button
                    onClick={() => setMarketType("futures")}
                    style={buttonStyle(marketType === "futures")}
                  >
                    Futures
                  </button>
                </div>
              </div>

              <div>
                <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>انتخاب صرافی</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {exchanges.map((exchange) => (
                    <button
                      key={exchange}
                      onClick={() => setExchangeFilter(exchange)}
                      style={buttonStyle(exchangeFilter === exchange)}
                    >
                      {exchange === "All" ? "همه صرافی‌ها" : exchange}
                    </button>
                  ))}
                </div>
              </div>

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="جستجوی نماد ارز..."
                style={{
                  background: "#0b1120",
                  color: "#e2e8f0",
                  border: "1px solid #334155",
                  borderRadius: 9,
                  padding: "12px 14px",
                  minWidth: 220,
                  outline: "none",
                }}
              />
            </section>

            <section style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              <button
                onClick={() => setSortMode("volume")}
                style={buttonStyle(sortMode === "volume")}
              >
                بیشترین حجم معاملات
              </button>
              <button
                onClick={() => setSortMode("gainers")}
                style={buttonStyle(sortMode === "gainers")}
              >
                بیشترین رشد
              </button>
              <button
                onClick={() => setSortMode("losers")}
                style={buttonStyle(sortMode === "losers")}
              >
                بیشترین افت
              </button>
            </section>

            {error && (
              <div style={{ ...cardStyle, color: "#fca5a5", marginBottom: 16 }}>
                {error}
              </div>
            )}

            {apiErrors.length > 0 && (
              <div style={{ ...cardStyle, color: "#fbbf24", marginBottom: 16 }}>
                بعضی منابع فعلاً پاسخ نداده‌اند: {apiErrors.join("، ")}
              </div>
            )}

            <section style={{ ...cardStyle, padding: 0, overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  minWidth: 1000,
                  borderCollapse: "collapse",
                  textAlign: "right",
                }}
              >
                <thead>
                  <tr style={{ background: "#1e293b", color: "#cbd5e1" }}>
                    {[
                      "ارز",
                      "قیمت",
                      "تغییر ۲۴ ساعته",
                      "حجم معاملات",
                      "بالاترین قیمت",
                      "پایین‌ترین قیمت",
                      "صرافی",
                      "بازار",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{ padding: 15, fontSize: 13, whiteSpace: "nowrap" }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {marketCoins.map((coin) => (
                    <tr key={coin.id} style={{ borderTop: "1px solid #26334b" }}>
                      <td style={{ padding: 14, fontWeight: 700, direction: "ltr" }}>
                        {coin.symbol}
                      </td>
                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.price)}
                      </td>
                      <td
                        style={{
                          padding: 14,
                          direction: "ltr",
                          color: coin.change24h >= 0 ? "#4ade80" : "#fb7185",
                          fontWeight: 700,
                        }}
                      >
                        {coin.change24h >= 0 ? "+" : ""}
                        {coin.change24h.toFixed(2)}%
                      </td>
                      <td style={{ padding: 14, direction: "ltr" }}>
                        {formatVolume(coin.quoteVolume)}
                      </td>
                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.high24h)}
                      </td>
                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.low24h)}
                      </td>
                      <td style={{ padding: 14, fontWeight: 700 }}>{coin.exchange}</td>
                      <td style={{ padding: 14 }}>
                        {coin.marketType.toUpperCase()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {loading && (
                <div style={{ padding: 25, textAlign: "center", color: "#94a3b8" }}>
                  در حال دریافت اطلاعات بازار...
                </div>
              )}

              {!loading && marketCoins.length === 0 && (
                <div style={{ padding: 35, textAlign: "center", color: "#94a3b8" }}>
                  بازاری با این فیلتر پیدا نشد.
                </div>
              )}
            </section>

            <section
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 15,
                marginTop: 22,
              }}
            >
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "#4ade80" }}>
                  پنج ارز برتر از نظر رشد
                </h3>
                {gainers.map((coin) => (
                  <div
                    key={`g-${coin.id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "9px 0",
                      borderTop: "1px solid #26334b",
                    }}
                  >
                    <span>{coin.symbol}</span>
                    <span style={{ color: "#4ade80", direction: "ltr" }}>
                      +{coin.change24h.toFixed(2)}%
                    </span>
                  </div>
                ))}
              </div>

              <div style={cardStyle}>
                <h3 style={{ marginTop: 0, color: "#fb7185" }}>
                  پنج ارز با بیشترین افت
                </h3>
                {losers.map((coin) => (
                  <div
                    key={`l-${coin.id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "9px 0",
                      borderTop: "1px solid #26334b",
                    }}
                  >
                    <span>{coin.symbol}</span>
                    <span style={{ color: "#fb7185", direction: "ltr" }}>
                      {coin.change24h.toFixed(2)}%
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {activeTab === "pools" && (
          <section style={{ ...cardStyle, overflowX: "auto" }}>
            <h2 style={{ marginTop: 0 }}>استخرهای تازه ایجادشده</h2>

            {poolError && <p style={{ color: "#fca5a5" }}>{poolError}</p>}
            {poolLoading && (
              <p style={{ color: "#94a3b8" }}>در حال دریافت استخرهای جدید...</p>
            )}

            <table
              style={{
                width: "100%",
                minWidth: 700,
                borderCollapse: "collapse",
                textAlign: "right",
              }}
            >
              <thead>
                <tr style={{ color: "#94a3b8" }}>
                  {["نام استخر", "شبکه", "قیمت", "حجم ۲۴ ساعته", "آدرس", "زمان ایجاد"].map(
                    (heading) => (
                      <th key={heading} style={{ padding: 12, whiteSpace: "nowrap" }}>
                        {heading}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {pools.map((pool) => (
                  <tr
                    key={pool.id || `${pool.network}-${pool.address}`}
                    style={{ borderTop: "1px solid #26334b" }}
                  >
                    <td style={{ padding: 12 }}>{pool.name}</td>
                    <td style={{ padding: 12 }}>{pool.network}</td>
                    <td style={{ padding: 12, direction: "ltr" }}>
                      {pool.priceUsd ?? "—"}
                    </td>
                    <td style={{ padding: 12, direction: "ltr" }}>
                      {pool.volume24h ?? "—"}
                    </td>
                    <td style={{ padding: 12, direction: "ltr", color: "#7dd3fc" }}>
                      {pool.address
                        ? `${pool.address.slice(0, 5)}...${pool.address.slice(-5)}`
                        : "—"}
                    </td>
                    <td style={{ padding: 12 }}>{formatDate(pool.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!poolLoading && pools.length === 0 && (
              <p style={{ color: "#94a3b8", textAlign: "center" }}>
                در حال حاضر استخری برای نمایش وجود ندارد.
              </p>
            )}
          </section>
        )}

        <footer
          style={{
            textAlign: "center",
            color: "#64748b",
            marginTop: 35,
            fontSize: 12,
          }}
        >
          CryptoScope Pro · Multi-Exchange Market Data
        </footer>
      </div>
    </main>
  );
}
