const MIN = 60 * 1000;

export const authConfig = {
  sessionCookie: "be-session",
  sessionMaxAgeSeconds: 30 * 24 * 60 * 60,
  maxBodyBytes: 1024,
  maxEmailLength: 254,
  loginPerIp: { max: 5, windowMs: 10 * MIN },
  loginPerEmail: { max: 3, windowMs: 60 * MIN },
  dailyLoginLimit: 1000,
  homeUpdatesPerUser: { max: 10, windowMs: 10 * MIN },
  linkValidityLabel: "1 heure",
  confirmPath: "/connexion/confirmer",
} as const;
