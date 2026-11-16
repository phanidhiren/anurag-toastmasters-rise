import { createFileRoute } from "@tanstack/react-router";
import { SignIn } from "@/screens/SignIn";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ATM Rise — Anurag Toastmasters Club" },
      {
        name: "description",
        content: "Track your Toastmasters roles, speeches and points at Anurag Toastmasters Club.",
      },
      { property: "og:title", content: "ATM Rise" },
      { property: "og:description", content: "The club tracker for Anurag Toastmasters Club." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SignIn,
});
