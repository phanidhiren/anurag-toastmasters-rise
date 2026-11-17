import { createFileRoute } from "@tanstack/react-router";
import { ApprovalsPage } from "@/screens/pages/staff/Admin";

export const Route = createFileRoute("/_app/approvals")({
  head: () => ({
    meta: [{ title: "Approvals · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: ApprovalsPage,
});
