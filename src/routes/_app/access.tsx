import { createFileRoute } from "@tanstack/react-router";
import { AccessPage } from "@/screens/pages/staff/Admin";

export const Route = createFileRoute("/_app/access")({
  head: () => ({ meta: [{ title: "Access · ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: AccessPage,
});
