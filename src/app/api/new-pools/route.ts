
import { NextResponse } from "next/server";
import type { NewPool } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const networks = ["solana", "eth", "bsc", "base"];

async function fetchPools(network: string): Promise<NewPool[]> {
  const url = `https://api.geckoterminal.com/api/v2/networks/${network}/new_pools?page=1`;

  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      Accept: "application/json;version=20230302",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`${network}: ${response.status}`);
  }

  const json = await response.json();

  const items = Array.isArray(json.data) ? json.data : [];

  return items.map((pool: any): NewPool => ({
    id: String(pool.id ?? ""),
    name: pool.attributes?.name ?? "Unknown pool",
    address: pool.attributes?.address ?? "",
    network,
    priceUsd: pool.attributes?.base_token_price_usd ?? null,
    volume24h: pool.attributes?.volume_usd?.h24 ?? null,
    createdAt: pool.attributes?.pool_created_at ?? null,
    source: "GeckoTerminal",
  }));
}

export async function GET() {
  const results = await Promise.allSettled(
    networks.map((network) => fetchPools(network))
  );

  const data: NewPool[] = [];
  const failedNetworks: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      data.push(...result.value);
    } else {
      failedNetworks.push(networks[index]);
      console.error(
        `Failed to fetch ${networks[index]} pools:`,
        result.reason
      );
    }
  });

  if (failedNetworks.length === networks.length) {
    return NextResponse.json(
      {
        error: "All pool data sources are unavailable",
        failedNetworks,
        data: [],
      },
      {
        status: 502,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  }

  data.sort((a, b) => {
    const dateA = a.createdAt
      ? new Date(a.createdAt).getTime()
      : 0;

    const dateB = b.createdAt
      ? new Date(b.createdAt).getTime()
      : 0;

    return dateB - dateA;
  });

  return NextResponse.json(
    {
      data,
      failedNetworks,
      updatedAt: new Date().toISOString(),
      source: "GeckoTerminal",
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
