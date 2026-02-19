import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import { reportSchema } from '@/lib/types';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireSessionUserId();
    const body = await request.json();
    const index = Number(body?.index);
    const done = Boolean(body?.done);

    const c = await prisma.case.findFirst({ where: { id: params.id, createdBy: userId }, include: { report: true } });
    if (!c || !c.report) return NextResponse.json({ error: 'Report not found' }, { status: 404 });

    const parsed = reportSchema.parse(c.report.reportJson);
    if (index < 0 || index >= parsed.checklist.length) {
      return NextResponse.json({ error: 'Invalid checklist index' }, { status: 400 });
    }

    parsed.checklist[index].done = done;

    await prisma.report.update({
      where: { caseId: params.id },
      data: { reportJson: parsed }
    });

    await writeAuditLog({
      request,
      userId,
      caseId: params.id,
      action: 'report.checklist.update',
      meta: { index, done }
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
