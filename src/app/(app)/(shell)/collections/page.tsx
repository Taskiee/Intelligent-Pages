import CollectionsPage from "@/components/library/CollectionsPage";

export default async function CollectionsRoute({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return <CollectionsPage id={(await searchParams).id} />;
}
