import type { Metadata } from "next";
import { AddListing } from "@/components/agent/AddListing";

export const metadata: Metadata = {
  title: "Add a listing · Terrain",
  robots: { index: false, follow: false },
};

/** An independent agent adds a property: the app's listing wizard on the web. */
export default function AddListingPage() {
  return <AddListing />;
}
