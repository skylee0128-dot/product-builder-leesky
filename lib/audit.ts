import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getClientIp } from '@/lib/auth';

export async function writeAuditLog(params: {
  request: NextRequest;
  userId: string;
  action: string;
  caseId?: string;
  meta?: Record<string, unknown>;
}) {
  await prisma.auditLog.create({
    data: {
      userId: params.userId,
      caseId: params.caseId,
      action: params.action,
      metaJson: (params.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      ip: getClientIp(params.request),
      userAgent: params.request.headers.get('user-agent')
    }
  });
}
