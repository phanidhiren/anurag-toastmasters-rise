import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getClaimOptions,
  getDcp,
  getLeaderboard,
  getMe,
  getMyFeedback,
  getMyProfile,
  getMyRoles,
  getMySubmissions,
  getNextSteps,
  getRules,
  saveGoal,
  saveMyRoles,
  sendFeedback,
  setPreview,
  submitClaim,
  submitUpdate,
} from "./api.functions";
import {
  decide,
  getAccess,
  getActivity,
  getApprovals,
  getMeetingDetail,
  getMeetings,
  getMemberDetail,
  getMembers,
  resolveMeeting,
  saveAccess,
  saveMeeting,
  saveMember,
} from "./staff.functions";
import {
  adminControl,
  getCheckins,
  getFeedbackInbox,
  getPlan,
  getPlanner,
  getPulse,
  getReport,
  replyFeedback,
  saveCalendar,
  savePlan,
} from "./planner.functions";

/** Turns a server error into a sentence a member can read. */
export function errorText(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (/unauthori[sz]ed/i.test(msg)) return "Please sign in again.";
  try {
    // Zod errors arrive as a JSON list of issues.
    const issues = JSON.parse(msg) as { message?: string }[];
    if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
  } catch {
    /* not JSON */
  }
  return msg || "Something went wrong. Please try again.";
}

export const useMe = (enabled = true) =>
  useQuery({ queryKey: ["me"], queryFn: () => getMe(), enabled, staleTime: 30_000 });
export const useMyProfile = () =>
  useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
export const useNextSteps = () => useQuery({ queryKey: ["next"], queryFn: () => getNextSteps() });
export const useLeaderboard = (month: string) =>
  useQuery({
    queryKey: ["leaderboard", month],
    queryFn: () => getLeaderboard({ data: { month } }),
  });
export const useMyRoles = () => useQuery({ queryKey: ["roles"], queryFn: () => getMyRoles() });
export const useMySubmissions = () =>
  useQuery({ queryKey: ["submissions"], queryFn: () => getMySubmissions() });
export const useMyFeedback = () =>
  useQuery({ queryKey: ["feedback"], queryFn: () => getMyFeedback() });
export const useRules = () =>
  useQuery({ queryKey: ["rules"], queryFn: () => getRules(), staleTime: 300_000 });
export const useDcp = () => useQuery({ queryKey: ["dcp"], queryFn: () => getDcp() });
export const useClaimOptions = (enabled: boolean) =>
  useQuery({ queryKey: ["claim-options"], queryFn: () => getClaimOptions(), enabled });

/** A mutation that shows a toast and refreshes the given queries. */
function useAction<I, O extends { summary?: string }>(
  fn: (input: I) => Promise<O>,
  refresh: string[],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (r.summary) toast.success(r.summary);
      for (const key of refresh) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
}

type GoalInput = Parameters<typeof saveGoal>[0]["data"];
type RolesInput = Parameters<typeof saveMyRoles>[0]["data"];
type UpdateInput = Parameters<typeof submitUpdate>[0]["data"];
type FeedbackInput = Parameters<typeof sendFeedback>[0]["data"];

export const useSaveGoal = () =>
  useAction((data: GoalInput) => saveGoal({ data }), ["profile", "next", "member"]);
export const useSaveMyRoles = () =>
  useAction((data: RolesInput) => saveMyRoles({ data }), ["roles", "next"]);
export const useSubmitUpdate = () =>
  useAction((data: UpdateInput) => submitUpdate({ data }), ["submissions", "next"]);
export const useSendFeedback = () =>
  useAction((data: FeedbackInput) => sendFeedback({ data }), ["feedback"]);
export const useSubmitClaim = () =>
  useAction(
    async (data: { memberId: number }) => ({
      ...(await submitClaim({ data })),
      summary: "Request sent to the VP-Ed team",
    }),
    ["me"],
  );
export const useSetPreview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => setPreview({ data: { on } }),
    onSuccess: (_r, on) => {
      qc.invalidateQueries();
      toast.success(on ? "Now previewing as a member" : "Back to your full view");
    },
    onError: (e) => toast.error(errorText(e)),
  });
};

// ---------------------------------------------------------------- VP-Ed side (Phase 2a)

export const useMembers = (enabled = true) =>
  useQuery({ queryKey: ["members"], queryFn: () => getMembers(), enabled });
export const useMemberDetail = (memberId: number) =>
  useQuery({
    queryKey: ["member", memberId],
    queryFn: () => getMemberDetail({ data: { memberId } }),
  });
export const useMeetings = (enabled = true) =>
  useQuery({ queryKey: ["meetings"], queryFn: () => getMeetings(), enabled });
export const useMeetingDetail = (meetingNumber: number | null) =>
  useQuery({
    queryKey: ["meeting", meetingNumber],
    queryFn: () => getMeetingDetail({ data: { meetingNumber: meetingNumber! } }),
    enabled: meetingNumber !== null,
  });
export const useApprovals = () =>
  useQuery({ queryKey: ["approvals"], queryFn: () => getApprovals() });
export const useAccess = () => useQuery({ queryKey: ["access"], queryFn: () => getAccess() });
export const useActivity = (before: number | null) =>
  useQuery({ queryKey: ["activity", before], queryFn: () => getActivity({ data: { before } }) });

const STAFF_REFRESH = [
  "pulse",
  "members",
  "member",
  "meetings",
  "meeting",
  "approvals",
  "access",
  "activity",
  "leaderboard",
  "profile",
  "next",
  "dcp",
  "me",
];

type MemberInput = Parameters<typeof saveMember>[0]["data"];
type MeetingInput = Parameters<typeof saveMeeting>[0]["data"];
type ResolveInput = Parameters<typeof resolveMeeting>[0]["data"];
type DecideInput = Parameters<typeof decide>[0]["data"];
type AccessInput = Parameters<typeof saveAccess>[0]["data"];

export const useSaveMember = () =>
  useAction((data: MemberInput) => saveMember({ data }), STAFF_REFRESH);
export const useSaveMeeting = () =>
  useAction((data: MeetingInput) => saveMeeting({ data }), STAFF_REFRESH);
export const useResolveMeeting = () =>
  useAction((data: ResolveInput) => resolveMeeting({ data }), STAFF_REFRESH);
export const useDecide = () => useAction((data: DecideInput) => decide({ data }), STAFF_REFRESH);
export const useSaveAccess = () =>
  useAction((data: AccessInput) => saveAccess({ data }), STAFF_REFRESH);

// ---------------------------------------------------------------- planner, reports (Phase 2b)

export const usePulse = (enabled: boolean) =>
  useQuery({ queryKey: ["pulse"], queryFn: () => getPulse(), enabled, staleTime: 30_000 });
export const usePlanner = () => useQuery({ queryKey: ["planner"], queryFn: () => getPlanner() });
export const usePlan = (planId: number) =>
  useQuery({ queryKey: ["plan", planId], queryFn: () => getPlan({ data: { planId } }) });
export const useCheckins = (days: number | null) =>
  useQuery({ queryKey: ["checkins", days], queryFn: () => getCheckins({ data: { days } }) });
export const useFeedbackInbox = (enabled: boolean) =>
  useQuery({ queryKey: ["feedback-inbox"], queryFn: () => getFeedbackInbox(), enabled });
export const useReport = (period: string) =>
  useQuery({ queryKey: ["report", period], queryFn: () => getReport({ data: { period } }) });

const PLAN_REFRESH = ["pulse", "planner", "plan", "checkins", "activity", "next", "roles"];
type PlanInput = Parameters<typeof savePlan>[0]["data"];
type CalendarInput = Parameters<typeof saveCalendar>[0]["data"];
type ReplyInput = Parameters<typeof replyFeedback>[0]["data"];
type AdminInput = Parameters<typeof adminControl>[0]["data"];

export const useSavePlan = () => useAction((data: PlanInput) => savePlan({ data }), PLAN_REFRESH);
export const useSaveCalendar = () =>
  useAction((data: CalendarInput) => saveCalendar({ data }), PLAN_REFRESH);
export const useReplyFeedback = () =>
  useAction(
    (data: ReplyInput) => replyFeedback({ data }),
    ["feedback-inbox", "feedback", "activity"],
  );
export const useAdminControl = () =>
  useAction(
    (data: AdminInput) => adminControl({ data }),
    ["leaderboard", "dcp", "report", "activity", "profile"],
  );
