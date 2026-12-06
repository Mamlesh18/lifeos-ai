import type { IconName } from "@/components/Icon";

export const APPS: { href: string; name: string; icon: IconName; blurb: string }[] = [
  { href: "/notes", name: "Notes", icon: "notes", blurb: "Weekly tasks, goals and plans" },
  { href: "/gym", name: "Gym", icon: "gym", blurb: "Workouts, cardio and steps" },
  { href: "/diet", name: "Diet", icon: "diet", blurb: "Meals, calories and protein" },
  { href: "/finance", name: "Finance", icon: "finance", blurb: "Spending from Axis and ICICI" },
];
