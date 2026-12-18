
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";

import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
} from "lightweight-charts";

// ========================================
// TYPES
// ========================================

type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Point = {
  time: number;
  value: number;
};

type IndicatorLine = {
  name: string;
  color: string;
  data: Point[];
};

type MarketCoin = {
  symbol: string;
  name: string;
  price: number;
