
export type MarketCoin = {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  quoteVolume: number;
  high24h: number;
  low24h: number;
  source: string;
};

export type NewPool = {
  id: string;
  name: string;
  address: string;
  network: string;
  priceUsd: string | null;
  volume24h: string | null;
  createdAt: string | null;
  source: string;
};
