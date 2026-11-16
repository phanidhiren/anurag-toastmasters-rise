import { Compass, Crown, Flag, GraduationCap, Medal, Mic, Sparkles, Star } from "lucide-react";
import type { MemberBadge } from "@/lib/club/types";

const ICONS = {
  level: GraduationCap,
  crown: Crown,
  mic: Mic,
  star: Star,
  compass: Compass,
  flag: Flag,
  medal: Medal,
  spark: Sparkles,
};

export function BadgeIcon({ icon, size = 24 }: { icon: MemberBadge["icon"]; size?: number }) {
  const Icon = ICONS[icon];
  return <Icon size={size} aria-hidden="true" />;
}
