# Vibe-Trading Hybrid Analyst

Full-stack AI trading analyst and quantitative research workspace built with React, Vite, Express, Gemini (`@google/genai`), and Convex.

## Features

- **AI Analyst Chat & Chart Vision**: Analyze TradingView screenshots or tickers with live exchange data (Binance, OKX, Bybit, Gate.io, Yahoo Finance), Google Search market news grounding, and platform-specific execution guides (MetaTrader 5, Bybit, Exness, and spot/CFD apps).
- **Convex Self-Learning Memory**: Persists chat sessions, paper trade journal records, and distilled trading lessons (`mistake_lesson`, `winning_pattern`, `user_preference`, `market_insight`) so the AI audits past mistakes before new trade recommendations.
- **Live Market Scanner, Backtest Lab & Quant Studio**: Multi-asset bullish/bearish scanner, historical strategy backtester, correlation regime network, alpha factor evaluator, and options payoff visualizer.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY` and `CONVEX_URL`:
   ```bash
   cp .env.example .env
   ```
3. Run development server on port 3000:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```
