import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CryptoScope — Live Crypto Market Terminal",
  description: "Multi-source cryptocurrency market intelligence terminal"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="fa" dir="rtl"><body>{children}</body></html>;
}
