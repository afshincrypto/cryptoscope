
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { MarketCoin, NewPool } from "@/lib/types";

type Tab = "market" | "pools";
type SortMode = "change" | "losers" | "volume";
type ExchangeFilter = "all" | "Binance" | "OKX";

function getArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.coins)) return value.coins;
  if (Array.isArray(value?.pools)) return value.pools;
  return [];
}

function toNumber(value: any): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value < 1 ? 8 : 4,
  }).format(value);
}

function formatVolume(value: number): string {
  if (!Number.isFinite(value)) return "—";

  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("fa-IR");
}

function normalizeCoin(obj: any): MarketCoin {
  const symbol = String(obj.symbol ?? obj.id ?? "UNKNOWN");

  return {
    symbol,
    name: String(obj.name ?? symbol),
    price: toNumber(obj.price ?? obj.lastPrice),
    change24h: toNumber(obj.change24h ?? obj.priceChangePercent),
    quoteVolume: toNumber(obj.quoteVolume ?? obj.volume),
    high24h: toNumber(obj.high24h ?? obj.highPrice),
    low24h: toNumber(obj.low24h ?? obj.lowPrice),
    source: String(obj.exchange ?? obj.source ?? "Unknown"),
  };
}

function normalizePool(obj: any): NewPool {
  return {
    id: String(obj.id ?? ""),
    name: String(obj.name ?? obj.symbol ?? "Unknown"),
    address: String(obj.address ?? ""),
    network: String(obj.network ?? "Unknown"),
    priceUsd:
      obj.priceUsd == null ? null : String(obj.priceUsd),
    volume24h:
      obj.volume24h == null ? null : String(obj.volume24h),
    createdAt:
      obj.createdAt == null ? null : String(obj.createdAt),
    source: String(obj.source ?? "Unknown"),
  };
}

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

export default function Home() {
  const [coins, setCoins] = useState<MarketCoin[]>([]);
  const [pools, setPools] = useState<NewPool[]>([]);

  const [activeTab, setActiveTab] = useState<Tab>("market");
  const [sortMode, setSortMode] = useState<SortMode>("volume");
  const [exchangeFilter, setExchangeFilter] =
    useState<ExchangeFilter>("all");

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [poolLoading, setPoolLoading] = useState(false);
  const [error, setError] = useState("");
  const [poolError, setPoolError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");

  const loadMarket = useCallback(async () => {
    try {
      setError("");

      const response = await fetch("/api/exchanges", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("دریافت اطلاعات بازار ناموفق بود");
      }

      const data = await response.json();
      const result = getArray(data).map(normalizeCoin);

      if (result.length === 0) {
        throw new Error("اطلاعاتی از صرافی‌ها دریافت نشد");
      }

      setCoins(result);
      setLastUpdated(new Date().toLocaleTimeString("fa-IR"));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "خطا در اتصال به منابع اطلاعاتی"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPools = useCallback(async () => {
    try {
      setPoolLoading(true);
      setPoolError("");

      const response = await fetch("/api/new-pools", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("دریافت استخرهای جدید ناموفق بود");
      }

      const data = await response.json();
      const result = getArray(data).map(normalizePool);

      setPools(result);
    } catch (err) {
      setPoolError(
        err instanceof Error
          ? err.message
          : "خطا در دریافت استخرهای جدید"
      );
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarket();
    loadPools();

    const interval = setInterval(() => {
      loadMarket();
      loadPools();
    }, 30000);

    return () => clearInterval(interval);
  }, [loadMarket, loadPools]);

  const filteredCoins = useMemo(() => {
    let result = [...coins];

    if (exchangeFilter !== "all") {
      result = result.filter(
        (coin) => coin.source.toLowerCase() === exchangeFilter.toLowerCase()
      );
    }

    if (search.trim()) {
      const query = search.trim().toLowerCase();

      result = result.filter(
        (coin) =>
          coin.symbol.toLowerCase().includes(query) ||
          coin.name.toLowerCase().includes(query) ||
          coin.source.toLowerCase().includes(query)
      );
    }

    if (sortMode === "change") {
      result.sort((a, b) => b.change24h - a.change24h);
    } else if (sortMode === "losers") {
      result.sort((a, b) => a.change24h - b.change24h);
    } else {
      result.sort((a, b) => b.quoteVolume - a.quoteVolume);
    }

    return result;
  }, [coins, exchangeFilter, search, sortMode]);

  const gainers = useMemo(
    () => [...coins].sort((a, b) => b.change24h - a.change24h).slice(0, 5),
    [coins]
  );

  const losers = useMemo(
    () => [...coins].sort((a, b) => a.change24h - b.change24h).slice(0, 5),
    [coins]
  );

  const binanceCount = coins.filter(
    (coin) => coin.source.toLowerCase() === "binance"
  ).length;

  const okxCount = coins.filter(
    (coin) => coin.source.toLowerCase() === "okx"
  ).length;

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
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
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
              پایش بازار ارزهای دیجیتال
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
            <div style={{ color: "#94a3b8", fontSize: 13 }}>
              مجموع جفت‌ارزها
            </div>
            <div style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>
              {coins.length.toLocaleString("en-US")}
            </div>
          </div>

          <div style={cardStyle}>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>
              بازار Binance
            </div>
            <div style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>
              {binanceCount.toLocaleString("en-US")}
            </div>
          </div>

          <div style={cardStyle}>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>
              بازار OKX
            </div>
            <div style={{ fontSize: 27, fontWeight: 800, marginTop: 10 }}>
              {okxCount.toLocaleString("en-US")}
            </div>
          </div>

          <div style={cardStyle}>
            <div style={{ color: "#94a3b8", fontSize: 13 }}>
              آخرین بروزرسانی
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 13 }}>
              {lastUpdated || "در انتظار اطلاعات"}
            </div>
          </div>
        </section>

        <nav
          style={{
            display: "flex",
            gap: 10,
            marginBottom: 20,
            flexWrap: "wrap",
          }}
        >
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
                gap: 12,
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>
                  انتخاب صرافی
                </h2>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    onClick={() => setExchangeFilter("all")}
                    style={buttonStyle(exchangeFilter === "all")}
                  >
                    همه صرافی‌ها
                  </button>

                  <button
                    onClick={() => setExchangeFilter("Binance")}
                    style={buttonStyle(exchangeFilter === "Binance")}
                  >
                    Binance
                  </button>

                  <button
                    onClick={() => setExchangeFilter("OKX")}
                    style={buttonStyle(exchangeFilter === "OKX")}
                  >
                    OKX
                  </button>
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

            <section
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 16,
              }}
            >
              <button
                onClick={() => setSortMode("volume")}
                style={buttonStyle(sortMode === "volume")}
              >
                بیشترین حجم معاملات
              </button>

              <button
                onClick={() => setSortMode("change")}
                style={buttonStyle(sortMode === "change")}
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
              <div
                style={{
                  ...cardStyle,
                  color: "#fca5a5",
                  marginBottom: 16,
                }}
              >
                {error}
              </div>
            )}

            <section
              style={{
                ...cardStyle,
                padding: 0,
                overflowX: "auto",
              }}
            >
              <table
                style={{
                  width: "100%",
                  minWidth: 850,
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
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          padding: 15,
                          fontSize: 13,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {filteredCoins.map((coin) => (
                    <tr
                      key={`${coin.source}-${coin.symbol}`}
                      style={{ borderTop: "1px solid #26334b" }}
                    >
                      <td style={{ padding: 14, fontWeight: 700 }}>
                        {coin.symbol}
                      </td>

                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.price)}
                      </td>

                      <td
                        style={{
                          padding: 14,
                          direction: "ltr",
                          color:
                            coin.change24h >= 0 ? "#4ade80" : "#fb7185",
                          fontWeight: 700,
                        }}
                      >
                        {coin.change24h >= 0 ? "+" : ""}
                        {coin.change24h.toFixed(2)}%
                      </td>

                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatVolume(coin.quoteVolume)}
                      </td>

                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.high24h)}
                      </td>

                      <td style={{ padding: 14, direction: "ltr" }}>
                        ${formatPrice(coin.low24h)}
                      </td>

                      <td style={{ padding: 14 }}>
                        <span
                          style={{
                            color:
                              coin.source === "Binance"
                                ? "#fbbf24"
                                : "#7dd3fc",
                            fontWeight: 700,
                          }}
                        >
                          {coin.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!loading && filteredCoins.length === 0 && (
                <div
                  style={{
                    padding: 35,
                    textAlign: "center",
                    color: "#94a3b8",
                  }}
                >
                  ارزی برای نمایش پیدا نشد.
                </div>
              )}

              {loading && (
                <div
                  style={{
                    padding: 25,
                    textAlign: "center",
                    color: "#94a3b8",
                  }}
                >
                  در حال دریافت اطلاعات بازار...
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
                    key={`gainer-${coin.source}-${coin.symbol}`}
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
                    key={`loser-${coin.source}-${coin.symbol}`}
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

            {poolError && (
              <p style={{ color: "#fca5a5" }}>{poolError}</p>
            )}

            {poolLoading && (
              <p style={{ color: "#94a3b8" }}>
                در حال دریافت استخرهای جدید...
              </p>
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
                  {[
                    "نام استخر",
                    "شبکه",
                    "قیمت",
                    "حجم ۲۴ ساعته",
                    "آدرس",
                    "زمان ایجاد",
                  ].map((heading) => (
                    <th
                      key={heading}
                      style={{ padding: 12, whiteSpace: "nowrap" }}
                    >
                      {heading}
                    </th>
                  ))}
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
                    <td
                      style={{
                        padding: 12,
                        direction: "ltr",
                        color: "#7dd3fc",
                      }}
                    >
                      {pool.address
                        ? `${pool.address.slice(0, 5)}...${pool.address.slice(-5)}`
                        : "—"}
                    </td>
                    <td style={{ padding: 12 }}>
                      {formatDate(pool.createdAt)}
                    </td>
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
          CryptoScope Pro · اطلاعات بازار از Binance و OKX
        </footer>
      </div>
    </main>
  );
}
