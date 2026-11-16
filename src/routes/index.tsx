import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ATM Rise — Anurag Toastmasters Club" },
      { name: "description", content: "ATM Rise, the club tracker for Anurag Toastmasters Club. Coming soon." },
      { property: "og:title", content: "ATM Rise" },
      { property: "og:description", content: "The club tracker for Anurag Toastmasters Club. Coming soon." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <h1 className="text-5xl font-bold tracking-tight text-foreground">ATM Rise</h1>
      <p className="mt-3 text-lg text-muted-foreground">Coming soon</p>
    </main>
  );
}
