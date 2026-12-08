import { NextResponse } from "next/server";
import type { NewPool } from "@/lib/types";

export const revalidate = 0;

// Public GeckoTerminal endpoint. Provider limits and supported networks may change.
const networks = ["solana", "eth", "bsc", "base"];

export async function GET() {
  const results = await Promise.allSettled(networks.map(async (network) => {
    const response = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/${network}/new_pools?page=1`,
      { cache: "no-store", headers: { Accept: "application/json;version=20230302" } }
    );
    if (!response.ok) throw new Error(`${network}: ${response.status}`);
    const json = await response.json();
    return (json.data ?? []).map((pool: any): NewPool => ({
      id: pool.id,
      name: pool.attributes?.name ?? "Unknown pool",
      address: pool.attributes?.address ?? "",
      network,
      priceUsd: pool.attributes?.base_token_price_usd ?? null,
      volume24h: pool.attributes?.volume_usd?.h24 ?? null,
      createdAt: pool.attributes?.pool_created_at ?? null,
      source: "GeckoTerminal"
    }));
  }));

  const data = results.flatMap((r) => r.status === "fulfilled" ? r.value : []);
  const failedNetworks = results.flatMap((r, i) => r.status === "rejected" ? [networks[i]] : []);
  return NextResponse.json({
    data,
    source: "GeckoTerminal",
    updatedAt: new Date().toISOString(),
    failedNetworks
  });
}
