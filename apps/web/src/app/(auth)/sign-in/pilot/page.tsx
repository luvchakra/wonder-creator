import { ClosedDoorForm } from "../closed-door-form";

export const metadata = { title: "Pilot sign-in", robots: { index: false, follow: false } };

export default function PilotSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ClosedDoorForm who="pilot" searchParams={searchParams} />;
}
