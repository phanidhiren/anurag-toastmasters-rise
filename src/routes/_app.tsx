import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/screens/AppShell";

// Signed-in area: everything under here shares the sidebar, mobile bars and sign-in guard.
export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppShell,
});
