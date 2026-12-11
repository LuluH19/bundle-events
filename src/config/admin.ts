const MIN = 60 * 1000;

export const adminConfig = {
  /** Value of `app_metadata.role` that grants admin rights. Only the service-role key can write `app_metadata`. */
  role: "admin",
  path: "/admin",
  newsPath: "/admin/actualites",
  newsWritesPerUser: { max: 30, windowMs: 10 * MIN },
  newsMaxBodyBytes: 100_000,
  newsTable: "news_articles",
  newsCacheTag: "news",
  newsImageBucket: "news-images",
  /** Vercel refuses request bodies over 4.5 MB: larger photos are resized in the browser first. */
  newsImageMaxBytes: 4_000_000,
  newsImageMaxSide: 2400,
  newsImageMaxPixels: 40_000_000,
  newsImageUploadsPerUser: { max: 60, windowMs: 10 * MIN },
} as const;
