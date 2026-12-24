import Dashboard from "@/components/library/Dashboard";

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ upload?: string }> }) {
  return <Dashboard upload={!!(await searchParams).upload} />;
}
