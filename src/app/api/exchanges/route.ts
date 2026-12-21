
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type MarketType = "spot" | "futures";

type ExchangePair = {
  id: string;
  exchange: string;
  marketType: MarketType;
  symbol: string;
  price: number;
  change24h: number;
  quoteVolume: number;
  high24h: number;
  low24h: number;
};

const TIMEOUT = 15000;

async function getJson(url: string): Promise<any> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

function num(value: any): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function pairName(value: string): string {
  const quotes = [
    "USDT", "USDC", "BUSD", "FDUSD", "TUSD",
    "USDE", "USD1", "DAI", "BTC", "ETH", "BNB",
    "EUR", "TRY", "BRL", "GBP", "AUD", "USD",
  ];

  for (const quote of quotes) {
    if (value.endsWith(quote) && value.length > quote.length) {
      return `${value.slice(0, -quote.length)}/${quote}`;
    }
  }

  return value;
}

function makePair(
  exchange: string,
  marketType: MarketType,
  symbol: string,
  price: any,
  change24h: any,
  quoteVolume: any,
  high24h: any,
  low24h: any
): ExchangePair | null {
  const last = num(price);

  if (!symbol || last <= 0) return null;

  return {
    id: `${exchange.toLowerCase()}-${marketType}-${symbol}`,
    exchange,
    marketType,
    symbol,
    price: last,
    change24h: num(change24h),
    quoteVolume: num(quoteVolume),
    high24h: num(high24h),
    low24h: num(low24h),
  };
}

function clean(items: Array<ExchangePair | null>): ExchangePair[] {
  return items.filter((item): item is ExchangePair => item !== null);
}

/* -------------------- BINANCE -------------------- */

async function getBinanceSpot(): Promise<ExchangePair[]> {
  const [info, tickers] = await Promise.all([
    getJson("https://api.binance.com/api/v3/exchangeInfo"),
    getJson("https://api.binance.com/api/v3/ticker/24hr"),
  ]);

  const active = new Map<string, any>();

  for (const item of info.symbols ?? []) {
    if (
      item.status === "TRADING" &&
      item.isSpotTradingAllowed !== false
    ) {
      active.set(item.symbol, item);
    }
  }

  return clean(
    (tickers ?? [])
      .filter((ticker: any) => active.has(ticker.symbol))
      .map((ticker: any) => {
        const instrument = active.get(ticker.symbol);

        return makePair(
          "Binance",
          "spot",
          `${instrument.baseAsset}/${instrument.quoteAsset}`,
          ticker.lastPrice,
          ticker.priceChangePercent,
          ticker.quoteVolume,
          ticker.highPrice,
          ticker.lowPrice
        );
      })
  );
}

async function getBinanceUsdFutures(): Promise<ExchangePair[]> {
  const [info, tickers] = await Promise.all([
    getJson("https://fapi.binance.com/fapi/v1/exchangeInfo"),
    getJson("https://fapi.binance.com/fapi/v1/ticker/24hr"),
  ]);

  const active = new Map<string, any>();

  for (const item of info.symbols ?? []) {
    if (item.status === "TRADING") {
      active.set(item.symbol, item);
    }
  }

  return clean(
    (tickers ?? [])
      .filter((ticker: any) => active.has(ticker.symbol))
      .map((ticker: any) => {
        const instrument = active.get(ticker.symbol);

        return makePair(
          "Binance",
          "futures",
          `${instrument.baseAsset}/${instrument.quoteAsset}`,
          ticker.lastPrice,
          ticker.priceChangePercent,
          ticker.quoteVolume,
          ticker.highPrice,
          ticker.lowPrice
        );
      })
  );
}

async function getBinanceCoinFutures(): Promise<ExchangePair[]> {
  const [info, tickers] = await Promise.all([
    getJson("https://dapi.binance.com/dapi/v1/exchangeInfo"),
    getJson("https://dapi.binance.com/dapi/v1/ticker/24hr"),
  ]);

  const active = new Map<string, any>();

  for (const item of info.symbols ?? []) {
    if (item.contractStatus === "TRADING") {
      active.set(item.symbol, item);
    }
  }

  return clean(
    (tickers ?? [])
      .filter((ticker: any) => active.has(ticker.symbol))
      .map((ticker: any) => {
        const instrument = active.get(ticker.symbol);

        return makePair(
          "Binance",
          "futures",
          `${instrument.baseAsset}/${instrument.quoteAsset} (Coin-M)`,
          ticker.lastPrice,
          ticker.priceChangePercent,
          ticker.quoteVolume,
          ticker.highPrice,
          ticker.lowPrice
        );
      })
  );
}

/* -------------------- OKX -------------------- */

async function getOKXMarket(
  instrumentType: "SPOT" | "SWAP" | "FUTURES"
): Promise<ExchangePair[]> {
  const result = await getJson(
    `https://www.okx.com/api/v5/market/tickers?instType=${instrumentType}`
  );

  if (result.code !== "0") {
    throw new Error(result.msg || "OKX API error");
  }

  return clean(
    (result.data ?? []).map((ticker: any) => {
      const last = num(ticker.last);
      const open = num(ticker.open24h);
      const change = open > 0 ? ((last - open) / open) * 100 : 0;

      const isSpot = instrumentType === "SPOT";
      const volume = num(ticker.volCcy24h);

      // In OKX derivatives, volCcy24h is expressed in base currency.
      const quoteVolume = isSpot ? volume : volume * last;

      return makePair(
        "OKX",
        isSpot ? "spot" : "futures",
        ticker.instId?.replace(/-/g, "/") ?? "",
        last,
        change,
        quoteVolume,
        ticker.high24h,
        ticker.low24h
      );
    })
  );
}

/* -------------------- KUCOIN -------------------- */

async function getKuCoinSpot(): Promise<ExchangePair[]> {
  const result = await getJson(
    "https://api.kucoin.com/api/v1/market/allTickers"
  );

  if (result.code !== "200000") {
    throw new Error("KuCoin Spot API error");
  }

  return clean(
    (result.data?.ticker ?? []).map((ticker: any) =>
      makePair(
        "KuCoin",
        "spot",
        ticker.symbol?.replace(/-/g, "/") ?? "",
        ticker.last,
        num(ticker.changeRate) * 100,
        ticker.volValue,
        ticker.high,
        ticker.low
      )
    )
  );
}

async function getKuCoinFutures(): Promise<ExchangePair[]> {
  const [contractsResult, tickersResult] = await Promise.all([
    getJson("https://api-futures.kucoin.com/api/v1/contracts/active"),
    getJson("https://api-futures.kucoin.com/api/v1/allTickers"),
  ]);

  if (
    contractsResult.code !== "200000" ||
    tickersResult.code !== "200000"
  ) {
    throw new Error("KuCoin Futures API error");
  }

  const tickerMap = new Map<string, any>();

  for (const ticker of tickersResult.data ?? []) {
    tickerMap.set(ticker.symbol, ticker);
  }

  return clean(
    (contractsResult.data ?? []).map((contract: any) => {
      const ticker = tickerMap.get(contract.symbol);
      const last = num(
        ticker?.price ??
        contract.lastTradePrice ??
        contract.markPrice
      );

      return makePair(
        "KuCoin",
        "futures",
        contract.displaySymbol ?? contract.symbol ?? "",
        last,
        num(contract.priceChgPct) * 100,
        contract.turnoverOf24h,
        contract.highPrice,
        contract.lowPrice
      );
    })
  );
}

/* -------------------- BYBIT -------------------- */

async function getBybitCategory(
  category: "spot" | "linear" | "inverse"
): Promise<ExchangePair[]> {
  const result = await getJson(
    `https://api.bybit.com/v5/market/tickers?category=${category}`
  );

  if (result.retCode !== 0) {
    throw new Error(result.retMsg || "Bybit API error");
  }

  const isSpot = category === "spot";

  return clean(
    (result.result?.list ?? []).map((ticker: any) =>
      makePair(
        "Bybit",
        isSpot ? "spot" : "futures",
        pairName(ticker.symbol ?? ""),
        ticker.lastPrice,
        num(ticker.price24hPcnt) * 100,
        ticker.turnover24h,
        ticker.highPrice24h,
        ticker.lowPrice24h
      )
    )
  );
}

/* -------------------- GATE.IO -------------------- */

async function getGateSpot(): Promise<ExchangePair[]> {
  const tickers = await getJson(
    "https://api.gateio.ws/api/v4/spot/tickers"
  );

  return clean(
    (tickers ?? []).map((ticker: any) =>
      makePair(
        "Gate.io",
        "spot",
        ticker.currency_pair?.replace(/_/g, "/") ?? "",
        ticker.last,
        ticker.change_percentage,
        ticker.quote_volume,
        ticker.high_24h,
        ticker.low_24h
      )
    )
  );
}

async function getGateFutures(): Promise<ExchangePair[]> {
  const tickers = await getJson(
    "https://api.gateio.ws/api/v4/futures/usdt/tickers"
  );

  return clean(
    (tickers ?? []).map((ticker: any) =>
      makePair(
        "Gate.io",
        "futures",
        ticker.contract?.replace(/_/g, "/") ?? "",
        ticker.last,
        ticker.change_percentage,
        ticker.volume_24h_quote,
        ticker.high_24h,
        ticker.low_24h
      )
    )
  );
}

/* -------------------- BITGET -------------------- */

async function getBitgetSpot(): Promise<ExchangePair[]> {
  const result = await getJson(
    "https://api.bitget.com/api/v2/spot/market/tickers"
  );

  if (result.code !== "00000") {
    throw new Error(result.msg || "Bitget Spot API error");
  }

  return clean(
    (result.data ?? []).map((ticker: any) =>
      makePair(
        "Bitget",
        "spot",
        pairName(ticker.symbol ?? ""),
        ticker.lastPr,
        num(ticker.change24h) * 100,
        ticker.quoteVolume,
        ticker.high24h,
        ticker.low24h
      )
    )
  );
}

async function getBitgetFutures(
  productType: "USDT-FUTURES" | "COIN-FUTURES" | "USDC-FUTURES"
): Promise<ExchangePair[]> {
  const result = await getJson(
    `https://api.bitget.com/api/v2/mix/market/tickers?productType=${productType}`
  );

  if (result.code !== "00000") {
    throw new Error(result.msg || `Bitget ${productType} API error`);
  }

  return clean(
    (result.data ?? []).map((ticker: any) =>
      makePair(
        "Bitget",
        "futures",
        `${pairName(ticker.symbol ?? "")} (${productType})`,
        ticker.lastPr,
        num(ticker.change24h) * 100,
        ticker.quoteVolume,
        ticker.high24h,
        ticker.low24h
      )
    )
  );
}

/* -------------------- API RESPONSE -------------------- */

export async function GET() {
  const jobs: Array<{
    name: string;
    run: () => Promise<ExchangePair[]>;
  }> = [
    { name: "Binance Spot", run: getBinanceSpot },
    { name: "Binance USD-M Futures", run: getBinanceUsdFutures },
    { name: "Binance Coin-M Futures", run: getBinanceCoinFutures },

    { name: "OKX Spot", run: () => getOKXMarket("SPOT") },
    { name: "OKX Swap Futures", run: () => getOKXMarket("SWAP") },
    { name: "OKX Expiry Futures", run: () => getOKXMarket("FUTURES") },

    { name: "KuCoin Spot", run: getKuCoinSpot },
    { name: "KuCoin Futures", run: getKuCoinFutures },

    { name: "Bybit Spot", run: () => getBybitCategory("spot") },
    { name: "Bybit Linear Futures", run: () => getBybitCategory("linear") },
    { name: "Bybit Inverse Futures", run: () => getBybitCategory("inverse") },

    { name: "Gate.io Spot", run: getGateSpot },
    { name: "Gate.io Futures", run: getGateFutures },

    { name: "Bitget Spot", run: getBitgetSpot },
    {
      name: "Bitget USDT Futures",
      run: () => getBitgetFutures("USDT-FUTURES"),
    },
    {
      name: "Bitget Coin Futures",
      run: () => getBitgetFutures("COIN-FUTURES"),
    },
    {
      name: "Bitget USDC Futures",
      run: () => getBitgetFutures("USDC-FUTURES"),
    },
  ];

  const results = await Promise.allSettled(
    jobs.map((job) => job.run())
  );

  const data: ExchangePair[] = [];
  const errors: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      data.push(...result.value);
    } else {
      errors.push(jobs[index].name);
    }
  });

  if (data.length === 0) {
    return NextResponse.json(
      {
        data: [],
        errors,
        updatedAt: new Date().toISOString(),
      },
      {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return NextResponse.json(
    {
      data,
      errors,
      updatedAt: new Date().toISOString(),
      totals: {
        all: data.length,
        spot: data.filter((item) => item.marketType === "spot").length,
        futures: data.filter((item) => item.marketType === "futures").length,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
