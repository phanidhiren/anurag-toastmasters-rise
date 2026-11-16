import { createFileRoute } from "@tanstack/react-router";
import { RolesPage } from "@/screens/pages/Roles";

export const Route = createFileRoute("/_app/roles")({
  head: () => ({
    meta: [{ title: "Roles & speeches · ATM Rise" }, { name: "robots", content: "noindex" }],
  }),
  component: RolesPage,
});
