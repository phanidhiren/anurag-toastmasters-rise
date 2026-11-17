import { createFileRoute } from "@tanstack/react-router";
import { PlanDetailPage } from "@/screens/pages/staff/PlanDetail";

export const Route = createFileRoute("/_app/planner/$planId")({
  head: () => ({
    meta: [{ title: "Planned meeting · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: function PlanRoute() {
    const { planId } = Route.useParams();
    return <PlanDetailPage key={planId} planId={Number(planId)} />;
  },
});
