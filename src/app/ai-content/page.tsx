import { redirect } from "next/navigation";
import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** AI Notes was removed 2026-12-15; old links land on the free notes library. */
export default function AIContentPage() {
  redirect("/notes");
}
