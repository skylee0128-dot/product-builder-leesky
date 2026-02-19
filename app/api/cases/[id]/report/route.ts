import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireSessionUserId();
    const c = await prisma.case.findFirst({
      where: { id: params.id, createdBy: userId },
      include: {
        report: true,
        caseInput: true,
        auditLogs: { orderBy: { createdAt: 'desc' }, take: 50 }
      }
    });

    if (!c) return NextResponse.json({ error: 'Case not found' }, { status: 404 });
    if (!c.report) return NextResponse.json({ error: 'Report not ready' }, { status: 404 });

    await writeAuditLog({ request, userId, caseId: params.id, action: 'report.get' });

    return NextResponse.json({ report: c.report, rawText: c.caseInput?.rawText || '', auditLogs: c.auditLogs });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
