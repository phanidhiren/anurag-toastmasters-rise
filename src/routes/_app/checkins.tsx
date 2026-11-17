import { createFileRoute } from "@tanstack/react-router";
import { CheckinsPage } from "@/screens/pages/staff/Checkins";

export const Route = createFileRoute("/_app/checkins")({
  head: () => ({
    meta: [{ title: "Check-ins · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: CheckinsPage,
});
