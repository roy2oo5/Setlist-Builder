// Headers the API believes only from the Bandbook Worker
// (backend/internal/httpx/clientip.go). Kept out of worker.js because the
// Workers runtime treats every export of the main module as an entry point.
export const CLIENT_IP_HEADER = 'X-Bandbook-Client-IP';
export const PROXY_SECRET_HEADER = 'X-Bandbook-Proxy-Secret';
