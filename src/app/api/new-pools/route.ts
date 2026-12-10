  if (!response.ok) {
    throw new Error(`${network}: ${response.status}`);
  }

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
})
