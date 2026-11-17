import { createFileRoute } from "@tanstack/react-router";
import { MembersPage } from "@/screens/pages/staff/Members";

export const Route = createFileRoute("/_app/members/")({
  head: () => ({ meta: [{ title: "Members · ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: MembersPage,
});
