import { createFileRoute } from "@tanstack/react-router";
import { PlannerPage } from "@/screens/pages/staff/Planner";

export const Route = createFileRoute("/_app/planner/")({
  head: () => ({
    meta: [{ title: "Meeting planner · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: PlannerPage,
});
