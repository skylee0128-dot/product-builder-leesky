import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireSessionUserId();
    const c = await prisma.case.findFirst({
      where: { id: params.id, createdBy: userId },
      include: { caseInput: true, redactions: true, report: true }
    });

    if (!c) {
      return NextResponse.json({ error: 'Case not found' }, { status: 404 });
    }

    await writeAuditLog({ request, userId, caseId: params.id, action: 'cases.get' });

    return NextResponse.json({ case: c });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
