import { ClosedDoorForm } from "../closed-door-form";

export const metadata = { title: "Administrator sign-in", robots: { index: false, follow: false } };

export default function AdminSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ClosedDoorForm who="admin" searchParams={searchParams} />;
}
