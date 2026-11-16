import { createFileRoute } from "@tanstack/react-router";
import { HomeSoon } from "@/screens/HomeSoon";

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — ATM Rise" }, { name: "robots", content: "noindex" }] }),
  component: HomeSoon,
});
