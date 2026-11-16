import { createFileRoute } from "@tanstack/react-router";
import { JourneyPage } from "@/screens/pages/Journey";

export const Route = createFileRoute("/_app/journey")({
  head: () => ({
    meta: [{ title: "My Journey · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: JourneyPage,
});
