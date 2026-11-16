import { createFileRoute } from "@tanstack/react-router";
import { StandingPage } from "@/screens/pages/Standing";

export const Route = createFileRoute("/_app/standing")({
  head: () => ({
    meta: [{ title: "My standing · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: StandingPage,
});
