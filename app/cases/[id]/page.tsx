import { redirect } from 'next/navigation';

export default function CaseRootPage({ params }: { params: { id: string } }) {
  redirect(`/cases/${params.id}/redaction`);
}
