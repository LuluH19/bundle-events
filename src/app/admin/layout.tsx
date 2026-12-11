import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Administration",
  robots: { index: false, follow: false },
};

// No access check here: a layout is not re-rendered on client navigation. Each page checks the admin itself.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
