export const sncfConfig = {
  apiKey: process.env.SNCF_API_KEY || "",
  baseUrl: "https://api.sncf.com/v1",
  timeoutMs: 4000,
  /** Local transit access: must stay below LOCAL_TRANSIT_CLIENT_TIMEOUT_MS (services/transit.ts). */
  transitTimeoutMs: 2000,
} as const;
