 "use client";

import { useEffect, useMemo, useState } from "react";

import {
Activity,
ArrowDownRight,
ArrowUpRight,
BarChart3,
Bell,
Globe2,
Search,
Settings2,
Waves
} from "lucide-react";

import type { MarketCoin, NewPool } from "@/lib/types";

type Tab = "all" | "gainers" | "losers" | "new";

const fmt = (n: number) =>
n >= 1
? n.toLocaleString("en-US", { maximumFractionDigits: 4 })
: n.toPrecision(5);

const money = (n: number) =>
"$" +
Intl.NumberFormat("en-US", {
notation: "compact",
maximumFractionDigits: 2
}).format(n);

export default function Home() {
const [coins, setCoins] = useState<MarketCoin[]>([]);
const [pools, setPools] = useState<NewPool[]>([]);
const [query, setQuery] = useState("");
const [tab, setTab] = useState<Tab>("all");
const [busy, setBusy] = useState(true);
const [updated, setUpdated] = useState("");
const [error, setError] = useState("");
const [poolError, setPoolError] = useState("");
const [lang, setLang] = useState<"fa" | "en">("fa");

async function load() {
// Market data is independent from New Pools.
try {
const marketResponse = await fetch("/api/market", {
cache: "no-store"
});

  if (!marketResponse.ok) {
    throw new Error("Market feed unavailable");
  }

  const marketData = await marketResponse.json();

  setCoins(marketData.data ?? []);
  setUpdated(
    marketData.updatedAt ?? new Date().toISOString()
  );
  setError("");
} catch (e) {
  setError(
    "اتصال به منبع داده بازار با مشکل روبه‌رو شد. چند لحظه دیگر تلاش کنید."
  );
}

// New Pools failures must never stop the market.
try {
  const poolsResponse = await fetch("/api/new-pools", {
    cache: "no-store"
  });

  if (!poolsResponse.ok) {
    throw new Error("New Pools feed unavailable");
  }

  const poolsData = await poolsResponse.json();

  setPools(poolsData.data ?? []);
  setPoolError(
    poolsData.failedNetworks?.length
      ? "برخی شبکه‌ها فعلاً پاسخ نمی‌دهند."
      : ""
  );
} catch (e) {
  setPoolError("دریافت اطلاعات استخرهای جدید موقتاً ناموفق بود.");
}

setBusy(false);
}

useEffect(() => {
load();

const t = setInterval(load, 30000);

return () => clearInterval(t);
}, []);

// Binance live price updates.
useEffect(() => {
if (!coins.length) return;

const ws = new WebSocket(
  "wss://stream.binance.com:9443/ws/!ticker@arr"
);

ws.onmessage = (event) => {
  try {
    const tickers = JSON.parse(event.data);

    const map = new Map<string, any>(
      tickers.map((t: any) => [t.s, t])
    );

    setCoins((prev) =>
      prev.map((c) => {
        const t = map.get(c.symbol + "USDT");

        return t
          ? {
              ...c,
              price: Number(t.c),
              change24h: Number(t.P),
              quoteVolume: Number(t.q),
              high24h: Number(t.h),
              low24h: Number(t.l)
            }
          : c;
      })
    );
  } catch {}
};

return () => ws.close();
}, [coins.length > 0]);

const filtered = useMemo(() => {
let list = coins.filter(
(c) =>
c.symbol.toLowerCase().includes(query.toLowerCase()) ||
c.name.toLowerCase().includes(query.toLowerCase())
);

if (tab === "gainers") {
  list = list
    .filter((c) => c.change24h > 0)
    .sort((a, b) => b.change24h - a.change24h);
} else if (tab === "losers") {
  list = list
    .filter((c) => c.change24h < 0)
    .sort((a, b) => a.change24h - b.change24h);
} else {
  list = [...list].sort(
    (a, b) => b.quoteVolume - a.quoteVolume
  );
}

return list.slice(0, 100);
}, [coins, query, tab]);

const gainers = [...coins]
.sort((a, b) => b.change24h - a.change24h)
.slice(0, 1)[0];

const losers = [...coins]
.sort((a, b) => a.change24h - b.change24h)
.slice(0, 1)[0];

const totalVolume = coins.reduce(
(s, c) => s + c.quoteVolume,
0
);

const labels =
lang === "fa"
? {
market: "بازار",
new: "توکن‌های تازه",
gainers: "بیشترین رشد",
losers: "بیشترین ریزش",
search: "جست‌وجوی نام یا نماد ارز...",
assets: "دارایی‌ها",
price: "قیمت",
change: "تغییر ۲۴ ساعت",
volume: "حجم ۲۴ ساعت",
high: "بیشترین",
low: "کمترین",
source: "منبع داده",
loading: "در حال دریافت داده‌ها..."
}
: {
market: "Market",
new: "New Tokens",
[19/09/1405 07:00 ق.ظ] Afshin Alinia: gainers: "Top Gainers",
losers: "Top Losers",
search: "Search asset or symbol...",
assets: "Assets",
price: "Price",
change: "24h Change",
volume: "24h Volume",
high: "24h High",
low: "24h Low",
source: "Data source",
loading: "Loading market data..."
};

return (
<main className="shell" dir={lang === "fa" ? "rtl" : "ltr"}>
<header className="topbar">
<div className="brand">
<div className="brandmark">
<Activity size={21} />
</div>
<div>
<b>CryptoScope</b>
<small>MARKET INTELLIGENCE</small>
</div>
</div>

    <nav>
      <button
        className={tab !== "new" ? "navactive" : ""}
        onClick={() => setTab("all")}
      >
        <BarChart3 size={16} /> {labels.market}
      </button>

      <button
        className={tab === "new" ? "navactive" : ""}
        onClick={() => setTab("new")}
      >
        <Waves size={16} /> {labels.new}
      </button>
    </nav>

    <div className="topactions">
      <span className="live">
        <i /> LIVE MARKET
      </span>

      <button className="iconbtn" aria-label="Notifications">
        <Bell size={18} />
      </button>

      <button
        className="iconbtn"
        onClick={() => setLang(lang === "fa" ? "en" : "fa")}
      >
        <Globe2 size={18} />
        <span>{lang.toUpperCase()}</span>
      </button>
    </div>
  </header>

  <section className="hero">
    <div>
      <div className="eyebrow">
        <span /> GLOBAL CRYPTO MARKET
      </div>

      <h1>
        بازار را <em>زنده</em> رصد کنید.
      </h1>

      <p>
        جست‌وجوی بازار، شناسایی حرکت‌ها و کشف توکن‌های تازه در یک ترمینال.
      </p>
    </div>

    <div className="heroRight">
      <div className="updated">
        آخرین دریافت:{" "}
        {updated
          ? new Date(updated).toLocaleTimeString()
          : "—"}
      </div>

      <button className="refresh" onClick={load}>
        <Activity size={15} /> بروزرسانی
      </button>
    </div>
  </section>

  {error && <div className="notice">{error}</div>}

  <section className="stats">
    <article className="stat">
      <div className="stathead">
        بیشترین رشد ۲۴ ساعت <ArrowUpRight size={17} />
      </div>
      <strong className="positive">
        {gainers
          ? "+" + gainers.change24h.toFixed(2) + "%"
          : "—"}
      </strong>
      <small>{gainers?.symbol ?? "در انتظار داده"}</small>
    </article>

    <article className="stat">
      <div className="stathead">
        بیشترین ریزش ۲۴ ساعت <ArrowDownRight size={17} />
      </div>
      <strong className="negative">
        {losers
          ? losers.change24h.toFixed(2) + "%"
          : "—"}
      </strong>
      <small>{losers?.symbol ?? "در انتظار داده"}</small>
    </article>

    <article className="stat">
      <div className="stathead">
        حجم تجمیعی نمادهای USDT <BarChart3 size={17} />
      </div>
      <strong>{money(totalVolume)}</strong>
      <small>Binance Spot • 24h</small>
    </article>

    <article className="stat">
      <div className="stathead">
        نمادهای دریافت‌شده <Activity size={17} />
      </div>
      <strong>{coins.length.toLocaleString("en-US")}</strong>
      <small>نمادهای دارای جفت USDT</small>
    </article>
  </section>

  <section className="workspace">
    <div className="panel marketpanel">
      <div className="panelhead">
        <div>
          <h2>غربالگر بازار</h2>
          <p>جست‌وجو و مرتب‌سازی دارایی‌ها</p>
        </div>

        <span className="subtle">
          <i className="greenDot" /> اتصال قیمت زنده
        </span>
      </div>

      <div className="toolbar">
        <div className="searchbox">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.search}
          />
        </div>

        <div className="tabs">
          <button
            className={tab === "all" ? "selected" : ""}
            onClick={() => setTab("all")}
          >
            همه
          </button>

          <button
            className={tab === "gainers" ? "selected" : ""}
[19/09/1405 07:00 ق.ظ] Afshin Alinia: onClick={() => setTab("gainers")}
          >
            {labels.gainers}
          </button>

          <button
            className={tab === "losers" ? "selected" : ""}
            onClick={() => setTab("losers")}
          >
            {labels.losers}
          </button>

          <button
            className={tab === "new" ? "selected" : ""}
            onClick={() => setTab("new")}
          >
            {labels.new}
          </button>
        </div>
      </div>

      {tab === "new" ? (
        <div className="poolgrid">
          {pools.slice(0, 30).map((p) => (
            <div className="pool" key={p.id}>
              <div className="coinicon purple">
                {p.network.slice(0, 2).toUpperCase()}
              </div>

              <div className="poolname">
                <b>{p.name}</b>
                <small>
                  {p.network} · {p.address.slice(0, 8)}…
                </small>
              </div>

              <div className="poolprice">
                <b>
                  {p.priceUsd
                    ? "$" + fmt(Number(p.priceUsd))
                    : "—"}
                </b>
                <small>
                  حجم ۲۴h:{" "}
                  {p.volume24h
                    ? money(Number(p.volume24h))
                    : "—"}
                </small>
              </div>
            </div>
          ))}

          {!pools.length && (
            <div className="empty">
              {busy
                ? labels.loading
                : poolError ||
                  "فعلاً استخر تازه‌ای از منابع انتخاب‌شده دریافت نشد."}
            </div>
          )}
        </div>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{labels.assets}</th>
                <th>{labels.price}</th>
                <th>{labels.change}</th>
                <th>{labels.volume}</th>
                <th>{labels.high}</th>
                <th>{labels.low}</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((c, i) => (
                <tr key={c.symbol}>
                  <td>
                    <div className="asset">
                      <span className="rank">{i + 1}</span>
                      <div className="coinicon">
                        {c.symbol.slice(0, 1)}
                      </div>
                      <div>
                        <b>{c.symbol}</b>
                        <small>{c.name}</small>
                      </div>
                    </div>
                  </td>

                  <td className="mono">
                    ${fmt(c.price)}
                  </td>

                  <td>
                    <span
                      className={
                        c.change24h >= 0
                          ? "change positive"
                          : "change negative"
                      }
                    >
                      {c.change24h >= 0 ? "+" : ""}
                      {c.change24h.toFixed(2)}%
                    </span>
                  </td>

                  <td className="mono">
                    {money(c.quoteVolume)}
                  </td>

                  <td className="mono muted">
                    ${fmt(c.high24h)}
                  </td>

                  <td className="mono muted">
                    ${fmt(c.low24h)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!filtered.length && (
            <div className="empty">
              {busy ? labels.loading : "نتیجه‌ای پیدا نشد."}
            </div>
          )}
        </div>
      )}

      <div className="panelfoot">
        <span>نمایش حداکثر ۱۰۰ ردیف در این نسخه</span>
        <span>{labels.source}: Binance + GeckoTerminal</span>
      </div>
    </div>

    <aside className="sidecol">
      <div className="panel sidepanel">
        <div className="panelhead">
          <div>
            <h2>توکن‌های تازه</h2>
            <p>استخرهای جدید در چند شبکه</p>
[19/09/1405 07:00 ق.ظ] Afshin Alinia: </div>
          <Waves size={18} />
        </div>

        {pools.slice(0, 5).map((p) => (
          <div className="minirow" key={p.id}>
            <div className="coinicon purple">
              {p.network.slice(0, 2).toUpperCase()}
            </div>

            <div className="poolname">
              <b>{p.name}</b>
              <small>{p.network}</small>
            </div>

            <span className="tinybadge">NEW</span>
          </div>
        ))}

        {!pools.length && (
          <div className="empty small">
            {busy
              ? "در حال دریافت..."
              : poolError || "داده‌ای در دسترس نیست"}
          </div>
        )}

        <button
          className="outlinebtn"
          onClick={() => setTab("new")}
        >
          مشاهده همه توکن‌های تازه
        </button>
      </div>

      <div className="panel sidepanel">
        <div className="panelhead">
          <div>
            <h2>وضعیت منابع</h2>
            <p>سلامت اتصال داده‌ها</p>
          </div>
          <Settings2 size={18} />
        </div>

        <div className="sourceRow">
          <span>
            <i className="greenDot" /> Binance Spot
          </span>
          <b>REST + WebSocket</b>
        </div>

        <div className="sourceRow">
          <span>
            <i className="greenDot" /> GeckoTerminal
          </span>
          <b>REST</b>
        </div>

        <div className="sourceRow">
          <span>
            <i className="grayDot" /> CoinGlass
          </span>
          <b>نیازمند API Key</b>
        </div>

        <div className="sourceRow">
          <span>
            <i className="grayDot" /> CoinGecko
          </span>
          <b>نیازمند تنظیم کلید</b>
        </div>
      </div>
    </aside>
  </section>

  <footer>
    <span>CRYPTOSCOPE © 2026</span>
    <span>
      Market data is informational only · Not investment advice
    </span>
    <span>Built for multi-source market intelligence</span>
  </footer>
</main>
);
}
