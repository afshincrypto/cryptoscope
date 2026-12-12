 "use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import type { MarketCoin, NewPool } from "@/lib/types";

type Tab = "market" | "pools";
type SortMode = "change" | "losers" | "volume";

function getArray(data: unknown): unknown[] {
if (Array.isArray(data)) return data;

if (data && typeof data === "object") {
const obj = data as Record<string, unknown>;

for (const key of ["data", "coins", "results", "pools", "items"]) {
  if (Array.isArray(obj[key])) return obj[key] as unknown[];
}
}

return [];
}

function toNumber(value: unknown): number {
if (typeof value === "number") {
return Number.isFinite(value) ? value : 0;
}

if (typeof value === "string") {
const parsed = Number(value.replace(/,/g, ""));
return Number.isFinite(parsed) ? parsed : 0;
}

return 0;
}

function formatPrice(value: number): string {
if (!Number.isFinite(value)) return "—";

return new Intl.NumberFormat("en-US", {
maximumFractionDigits: value < 1 ? 8 : 2,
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

function normalizeCoin(item: unknown): MarketCoin | null {
if (!item || typeof item !== "object") return null;

const obj = item as Record<string, unknown>;
const symbol = String(obj.symbol ?? "").trim();

if (!symbol) return null;

return {
symbol,
name: String(obj.name ?? symbol),
price: toNumber(obj.price),
change24h: toNumber(obj.change24h),
quoteVolume: toNumber(obj.quoteVolume),
high24h: toNumber(obj.high24h),
low24h: toNumber(obj.low24h),
source: String(obj.exchange ?? obj.source ?? "API"),
};
}

function normalizePool(item: unknown): NewPool | null {
if (!item || typeof item !== "object") return null;

const obj = item as Record<string, unknown>;
const id = String(obj.id ?? obj.address ?? "").trim();

if (!id) return null;

return {
id,
name: String(obj.name ?? "Unknown pool"),
address: String(obj.address ?? ""),
network: String(obj.network ?? "unknown"),
priceUsd: obj.priceUsd == null ? null : String(obj.priceUsd),
volume24h: obj.volume24h == null ? null : String(obj.volume24h),
createdAt: obj.createdAt == null ? null : String(obj.createdAt),
source: String(obj.source ?? "GeckoTerminal"),
};
}

export default function Home() {
const [coins, setCoins] = useState<MarketCoin[]>([]);
const [pools, setPools] = useState<NewPool[]>([]);
const [activeTab, setActiveTab] = useState<Tab>("market");
const [sortMode, setSortMode] = useState<SortMode>("change");
const [query, setQuery] = useState("");
const [loading, setLoading] = useState(true);
const [poolLoading, setPoolLoading] = useState(true);
const [marketError, setMarketError] = useState("");
const [poolError, setPoolError] = useState("");
const [lastUpdated, setLastUpdated] = useState("");

async function loadMarket() {
try {
setMarketError("");

  const response = await fetch("/api/exchanges", {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Market API error: ${response.status}`);
  }

  const data: unknown = await response.json();

  const result = getArray(data)
    .map(normalizeCoin)
    .filter((coin): coin is MarketCoin => coin !== null);

  if (result.length === 0) {
    throw new Error("No market data received");
  }

  setCoins(result);
  setLastUpdated( data && typeof data === "object" && "updatedAt" in data && typeof data.updatedAt === "string"
    ? new Date(data.updatedAt).toLocaleString("fa-IR")
    : new Date().toLocaleString("fa-IR"));
} catch (error) {
  console.error("Market loading error:", error);
  setMarketError("دریافت اطلاعات بازار با مشکل مواجه شد.");
} finally {
  setLoading(false);
}
}

async function loadPools() {
try {
setPoolError("");

  const response = await fetch("/api/new-pools", {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Pools API error: ${response.status}`);
  }

  const data: unknown = await response.json();

  const result = getArray(data)
    .
 map(normalizePool)
    .filter((pool): pool is NewPool => pool !== null);

  setPools(result);
} catch (error) {
  console.error("New pools loading error:", error);
  setPoolError("دریافت استخرهای تازه با مشکل مواجه شد.");
} finally {
  setPoolLoading(false);
}
}

async function refreshAll() {
await Promise.all([loadMarket(), loadPools()]);
}

useEffect(() => {
refreshAll();

const timer = window.setInterval(() => {
  loadMarket();
  loadPools();
}, 30000);

return () => window.clearInterval(timer);
}, []);

const filteredCoins = useMemo(() => {
const search = query.trim().toLowerCase();

let list = coins.filter(
  (coin) =>
    coin.symbol.toLowerCase().includes(search) ||
    coin.name.toLowerCase().includes(search)
);

if (sortMode === "change") {
  list = [...list].sort(
    (a, b) => b.change24h - a.change24h
  );
} else if (sortMode === "losers") {
  list = [...list].sort(
    (a, b) => a.change24h - b.change24h
  );
} else {
  list = [...list].sort(
    (a, b) => b.quoteVolume - a.quoteVolume
  );
}

return list;
}, [coins, query, sortMode]);

const gainers = useMemo(
() =>
[...coins]
.sort((a, b) => b.change24h - a.change24h)
.slice(0, 5),
[coins]
);

const losers = useMemo(
() =>
[...coins]
.sort((a, b) => a.change24h - b.change24h)
.slice(0, 5),
[coins]
);

const pageStyle: CSSProperties = {
minHeight: "100vh",
background: "#080d18",
color: "#e5e7eb",
padding: "24px",
fontFamily: "Arial, sans-serif",
direction: "rtl",
};

const panelStyle: CSSProperties = {
background: "#111827",
border: "1px solid #263244",
borderRadius: "14px",
padding: "18px",
marginBottom: "20px",
};

const buttonStyle = (active: boolean): CSSProperties => ({
background: active ? "#2563eb" : "#1f2937",
color: "#fff",
border: "1px solid #374151",
borderRadius: "9px",
padding: "10px 16px",
cursor: "pointer",
fontSize: "14px",
});

const inputStyle: CSSProperties = {
width: "100%",
maxWidth: "360px",
background: "#0b1220",
color: "#fff",
border: "1px solid #374151",
borderRadius: "9px",
padding: "12px",
fontSize: "14px",
outline: "none",
};

const tableStyle: CSSProperties = {
width: "100%",
borderCollapse: "collapse",
minWidth: "720px",
fontSize: "13px",
};

const cellStyle: CSSProperties = {
padding: "13px 10px",
borderBottom: "1px solid #263244",
textAlign: "right",
whiteSpace: "nowrap",
};

function changeColor(value: number): string {
return value >= 0 ? "#22c55e" : "#ef4444";
}

return (
<main style={pageStyle}>
<div style={{ maxWidth: "1400px", margin: "0 auto" }}>
<header
style={{
display: "flex",
justifyContent: "space-between",
alignItems: "center",
flexWrap: "wrap",
gap: "15px",
marginBottom: "25px",
}}
>
<div>
<h1 style={{ fontSize: "30px", margin: "0 0 8px" }}>
CryptoScope
</h1>
<p style={{ color: "#9ca3af", margin: 0 }}>
پلتفرم رصد و تحلیل بازار ارزهای دیجیتال
</p>
</div>

      <button
        style={buttonStyle(false)}
        onClick={refreshAll}
      >
        ↻ به‌روزرسانی اطلاعات
      </button>
    </header>

    <section
      style={{
        ...panelStyle,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "12px",
      }}
    >
      <div>
        <strong style={{ color: "#22c55e" }}>
          ● وضعیت سامانه
        </strong>
        <span style={{ color: "#9ca3af", marginRight: "12px" }}>
          دریافت اطلاعات از منابع بازار
        </span>
      </div>

      <small style={{ color: "#9ca3af" }}>
        آخرین به‌روزرسانی:{" "}
        {lastUpdated || "در انتظار دریافت اطلاعات"}
      </small>
    </section>

    <section
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        gap: "18px",
        marginBottom: "20px",
      }}
    >
      <div style={panelStyle}>
        <h3 style={{ marginTop: 0, color: "#22c55e" }}>
          بیشترین رشد
        </h3>

        {gainers.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>
            اطلاعاتی موجود نیست.
          </p>
        ) : (
          gainers.map((coin) => (
            <div
              key={coin.symbol}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid #263244",
              }}
            >
              <span>{coin.symbol}</span>
              <strong style={{ color: changeColor(coin.change24h) }}>
                {coin.change24h > 0 ? "+" : ""}
                {coin.change24h.toFixed(2)}%
              </strong>
            </div>
          ))
        )}
      </div>

      <div style={panelStyle}>
        <h3 style={{ marginTop: 0, color: "#ef4444" }}>
          بیشترین ریزش
        </h3>

        {losers.length === 0 ? (
          <p style={{ color: "#9ca3af" }}>
            اطلاعاتی موجود نیست.
          </p>
        ) : (
          losers.map((coin) => (
            <div
              key={coin.symbol}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid #263244",
              }}
            >
              <span>{coin.symbol}</span>
              <strong style={{ color: changeColor(coin.change24h) }}>
                {coin.change24h.toFixed(2)}%
              </strong>
            </div>
          ))
        )}
      </div>
    </section>

    <section style={panelStyle}>
      <div
        style={{
          display: "flex",
          gap: "10px",
          flexWrap: "wrap",
          marginBottom: "20px",
        }}
      >
        <button
          style={buttonStyle(activeTab === "market")}
          onClick={() => setActiveTab("market")}
        >
          بازار ارزها
        </button>

        <button
          style={buttonStyle(activeTab === "pools")}
          onClick={() => setActiveTab("pools")}
        >
          استخرهای تازه
        </button>
      </div>

      {activeTab === "market" && (
        <>
          <h2 style={{ marginTop: 0 }}>نمای کلی بازار</h2>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "18px",
            }}
          >
            <input
              style={inputStyle}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="جستجوی نام یا نماد ارز..."
            />

            <button
              style={buttonStyle(sortMode === "change")}
              onClick={() => setSortMode("change")}
            >
              بیشترین رشد
            </button>

            <button
              style={buttonStyle(sortMode === "losers")}
              onClick={() => setSortMode("losers")}
            >
              بیشترین ریزش
            </button>

            <button
              style={buttonStyle(sortMode === "volume")}
              onClick={() => setSortMode("volume")}
            >
              بیشترین حجم
            </button>
          </div>

          {loading && coins.length === 0 && (
            <p style={{ color: "#9ca3af" }}>
              در حال دریافت اطلاعات بازار...
            </p>
          )}

          {marketError && coins.length === 0 && (
            <p style={{ color: "#ef4444" }}>{marketError}</p>
          )}

          {!loading && coins.length === 0 && !marketError && (
            <p style={{ color: "#9ca3af" }}>
              هنوز اطلاعاتی از بازار دریافت نشده است.
            </p>
          )}

          {coins.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr style={{ color: "#9ca3af" }}>
                    <th style={cellStyle}>ارز</th>
                    <th style={cellStyle}>قیمت</th>
                    <th style={cellStyle}>تغییر ۲۴ ساعت</th>
                    <th style={cellStyle}>حجم معاملات</th>
                    <th style={cellStyle}>بیشترین قیمت</th>
                    <th style={cellStyle}>کمترین قیمت</th>
                    <th style={cellStyle}>منبع</th>
                  </tr>
[20/09/1405 12:12 ق.ظ] Afshin Alinia: </thead>

                <tbody>
                  {filteredCoins.map((coin) => (
                    <tr key={coin.symbol}>
                      <td style={cellStyle}>
                        <strong>{coin.symbol}</strong>
                        <div
                          style={{
                            color: "#9ca3af",
                            marginTop: "4px",
                          }}
                        >
                          {coin.name}
                        </div>
                      </td>

                      <td style={cellStyle}>
                        ${formatPrice(coin.price)}
                      </td>

                      <td
                        style={{
                          ...cellStyle,
                          color: changeColor(coin.change24h),
                          fontWeight: "bold",
                        }}
                      >
                        {coin.change24h > 0 ? "+" : ""}
                        {coin.change24h.toFixed(2)}%
                      </td>

                      <td style={cellStyle}>
                        ${formatVolume(coin.quoteVolume)}
                      </td>

                      <td style={cellStyle}>
                        ${formatPrice(coin.high24h)}
                      </td>

                      <td style={cellStyle}>
                        ${formatPrice(coin.low24h)}
                      </td>

                      <td style={cellStyle}>{coin.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredCoins.length === 0 && (
                <p style={{ color: "#9ca3af" }}>
                  ارزی با این نام یا نماد پیدا نشد.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === "pools" && (
        <>
          <h2 style={{ marginTop: 0 }}>
            استخرهای تازه ایجادشده
          </h2>

          <p style={{ color: "#9ca3af", fontSize: "13px" }}>
            نمایش استخرهای جدید از شبکه‌های پشتیبانی‌شده.
          </p>

          {poolLoading && pools.length === 0 && (
            <p style={{ color: "#9ca3af" }}>
              در حال دریافت استخرهای تازه...
            </p>
          )}

          {poolError && pools.length === 0 && (
            <p style={{ color: "#ef4444" }}>{poolError}</p>
          )}

          {!poolLoading && pools.length === 0 && !poolError && (
            <p style={{ color: "#9ca3af" }}>
              فعلاً استخر تازه‌ای از منابع انتخاب‌شده دریافت نشد.
            </p>
          )}

          {pools.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={tableStyle}>
                <thead>
                  <tr style={{ color: "#9ca3af" }}>
                    <th style={cellStyle}>نام استخر</th>
                    <th style={cellStyle}>شبکه</th>
                    <th style={cellStyle}>قیمت دلاری</th>
                    <th style={cellStyle}>حجم ۲۴ ساعته</th>
                    <th style={cellStyle}>زمان ایجاد</th>
                    <th style={cellStyle}>آدرس</th>
                    <th style={cellStyle}>منبع</th>
                  </tr>
                </thead>

                <tbody>
                  {pools.map((pool) => (
                    <tr key={pool.id}>
                      <td style={cellStyle}>{pool.name}</td>
                      <td style={cellStyle}>{pool.network}</td>
                      <td style={cellStyle}>
                        {pool.priceUsd ?? "—"}
                      </td>
                      <td style={cellStyle}>
                        {pool.volume24h ?? "—"}
                      </td>
                      <td style={cellStyle}>
                        {formatDate(pool.createdAt)}
                      </td>
                      <td style={cellStyle}>
                        {pool.address ? (
                          <span title={pool.address}>
                            {pool.address.slice(0, 8)}...
                            {pool.
 address.slice(-5)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={cellStyle}>{pool.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>

    <footer
      style={{
        textAlign: "center",
        color: "#6b7280",
        padding: "20px 0",
        fontSize: "12px",
      }}
    >
      CryptoScope — Crypto Market Monitoring
    </footer>
  </div>
</main>
);
}
