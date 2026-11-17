import { createFileRoute } from "@tanstack/react-router";
import { ActivityPage } from "@/screens/pages/staff/Admin";

export const Route = createFileRoute("/_app/activity")({
  head: () => ({
    meta: [{ title: "Activity log · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: ActivityPage,
});
