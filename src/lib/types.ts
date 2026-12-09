import { NextResponse } from "next/server";
import type { NewPool } from "@/lib/types";

export const revalidate = 0;
export const dynamic = "force-dynamic";

const networks = ["solana", "eth", "bsc", "base"];

export async function GET() {
  const results = await Promise.allSettled(
    networks.map(async (network) => {
      const url = https://api.geckoterminal.com/api/v2/networks/${network}/new_pools?page=1;

      const response = await fetch(url, {
        cache: "no-store",
        headers: {
          Accept: "application/json;version=20230302",
        },
      });

      if (!response.ok) {
        throw new Error(`${network}: ${response.status}`);
      }

      const json = await response.json();

      return (json.data ?? []).map((pool: any): NewPool => {
        const attributes = pool.attributes ?? {};

        return {
          id: String(pool.id ?? ""),
          name: attributes.name ?? "Unknown pool",
          address: attributes.address ?? "",
          network,
          priceUsd: attributes.base_token_price_usd ?? null,
          volume24h: attributes.volume_usd?.h24 ?? null,
          createdAt: attributes.pool_created_at ?? null,
          source: "GeckoTerminal",
        };
      });
    })
  );

  const data = results
    .flatMap((result) =>
      result.status === "fulfilled" ? result.value : []
    )
    .sort((a, b) => {
      const dateA = a.createdAt
        ? new Date(a.createdAt).getTime()
        : 0;
      const dateB = b.createdAt
        ? new Date(b.createdAt).getTime()
        : 0;

      return dateB - dateA;
    });

  const failedNetworks = results.flatMap((result, index) =>
    result.status === "rejected" ? [networks[index]] : []
  );

  return NextResponse.json(
    {
      data,
      count: data.length,
      source: "GeckoTerminal",
      updatedAt: new Date().toISOString(),
      failedNetworks,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
