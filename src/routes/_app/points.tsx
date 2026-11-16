import { createFileRoute } from "@tanstack/react-router";
import { PointsPage } from "@/screens/pages/Points";

export const Route = createFileRoute("/_app/points")({
  head: () => ({
    meta: [{ title: "How points work · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: PointsPage,
});
