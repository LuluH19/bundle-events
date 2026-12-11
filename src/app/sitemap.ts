import type { MetadataRoute } from "next";
import { getAllNews } from "@/src/services/news";
import { buildSitemap } from "@/src/utils/seo";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(undefined, new Date(), await getAllNews());
}
