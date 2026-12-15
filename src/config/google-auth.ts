import "server-only";

export const googleAuthConfig = {
  clientId: process.env.GOOGLE_CLIENT_ID || "",
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  timeoutMs: 8000,
  flowCookie: "be-google",
  flowMaxAgeSeconds: 10 * 60,
};
