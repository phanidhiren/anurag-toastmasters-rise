import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/screens/pages/Home";

export const Route = createFileRoute("/_app/home")({
  head: () => ({ meta: [{ title: "Home · ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: HomePage,
});
