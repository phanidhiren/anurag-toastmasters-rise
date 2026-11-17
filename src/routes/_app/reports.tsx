import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/screens/pages/staff/Reports";

export const Route = createFileRoute("/_app/reports")({
  head: () => ({
    meta: [{ title: "Reports · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: ReportsPage,
});
