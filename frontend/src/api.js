import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  timeout: 120000,
  headers: { 'Content-Type': 'application/json' },
});

export const fmtCurrency = (v) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: v >= 1000 ? 0 : 2,
  }).format(Number(v || 0));

export const fmtCompactCurrency = (v) => {
  const n = Number(v || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return fmtCurrency(n);
};

export const fmtNumber = (v) => new Intl.NumberFormat('en-US').format(Number(v || 0));
