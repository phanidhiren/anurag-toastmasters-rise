import { createFileRoute } from "@tanstack/react-router";
import { MeetingDetailPage } from "@/screens/pages/staff/Meetings";

export const Route = createFileRoute("/_app/meetings/$meetingNumber")({
  head: ({ params }) => ({
    meta: [
      { title: `Meeting #${params.meetingNumber} · ATM Rise` },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: function MeetingRoute() {
    const { meetingNumber } = Route.useParams();
    return <MeetingDetailPage key={meetingNumber} meetingNumber={Number(meetingNumber)} />;
  },
});
