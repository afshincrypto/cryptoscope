<CodeBlock language="typescript" editable>
import { NextResponse } from "next/server";
import type { NewPool } from "@/lib/types";
export const revalidate = 0;
export const dynamic = "force-dynamic";
const networks = ["solana", "eth", "bsc", "base"];
export async function GET() {
const results = await Promise.allSettled(
networks.map(async (network) => {
const url = https://api.geckoterminal.com/api/v2/networks/$DIL0/new_pools?page=1;
const response = await fetch(url, {
        cache: "no-store",
        headers: {
          Accept: "application/json;version=20230302",
        },
      });
if (!response.ok) {
throw new Error($DIL0: $DIL1);
}
      const json = await response.json();
      return (json.data ?? []).map((pool: any): NewPool =>
