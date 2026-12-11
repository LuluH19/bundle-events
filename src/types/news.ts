export interface NewsImage {
  /** Our storage (`…/storage/v1/object/public/news-images/…`) or a path under `public/`. */
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
  credit?: string;
}

export type NewsBlock =
  | { type: "h2"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "img"; image: NewsImage };

export interface NewsSource {
  title: string;
  publisher: string;
  url: string;
}

export interface NewsArticle {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt?: string;
  author: string;
  tags: string[];
  lead: string;
  /** Image en avant: top of the article, list card, share image and JSON-LD. */
  cover?: NewsImage;
  blocks: NewsBlock[];
  sources: NewsSource[];
}
