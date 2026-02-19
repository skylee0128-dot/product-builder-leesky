import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { runAnalysis } from '@/lib/case-service';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireSessionUserId();
    await writeAuditLog({ request, userId, caseId: params.id, action: 'cases.analyze.start' });
    await runAnalysis(params.id);
    await writeAuditLog({ request, userId, caseId: params.id, action: 'cases.analyze.done' });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const status = error instanceof Error && error.message === 'UNAUTHORIZED' ? 401 : 500;
    return NextResponse.json({ error: '분석 처리 실패' }, { status });
  }
}
