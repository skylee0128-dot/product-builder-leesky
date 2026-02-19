import { ModuleType } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { createCaseAndInput, runRedaction } from '@/lib/case-service';
import { prisma } from '@/lib/prisma';
import { tryExtractPdfText } from '@/lib/pdf';

export const runtime = 'nodejs';

type ParsedPayload = {
  facilityType: 'dental_clinic' | 'clinic' | 'hospital';
  moduleType: ModuleType;
  title: string;
  rawText?: string;
  payload: Record<string, unknown>;
};

async function parseRequest(request: NextRequest): Promise<ParsedPayload> {
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    const body = await request.json();
    return {
      facilityType: body.facilityType,
      moduleType: body.moduleType,
      title: body.title,
      rawText: body.rawText,
      payload: body.payload || {}
    };
  }

  const form = await request.formData();
  const file = form.get('file');
  let rawText = String(form.get('rawText') || '');

  const payloadJson = String(form.get('payload') || '{}');
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(payloadJson);
  } catch {
    payload = {};
  }

  if (file instanceof File) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const name = file.name.toLowerCase();

    if (name.endsWith('.pdf')) {
      const text = await tryExtractPdfText(buffer);
      if (text) rawText = [rawText, text].filter(Boolean).join('\n\n');
    } else if (name.endsWith('.txt') || name.endsWith('.csv')) {
      rawText = [rawText, buffer.toString('utf-8')].filter(Boolean).join('\n\n');
    }

    payload.uploadedFileName = file.name;
  }

  return {
    facilityType: String(form.get('facilityType')) as ParsedPayload['facilityType'],
    moduleType: String(form.get('moduleType')) as ModuleType,
    title: String(form.get('title') || 'Untitled case'),
    rawText,
    payload
  };
}

export async function GET(request: NextRequest) {
  try {
    const userId = await requireSessionUserId();
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Number(searchParams.get('limit') || 20), 50);

    const cases = await prisma.case.findMany({
      where: { createdBy: userId },
      orderBy: { createdAt: 'desc' },
      take: Number.isNaN(limit) ? 20 : limit,
      include: {
        report: true
      }
    });

    await writeAuditLog({ request, userId, action: 'cases.list', meta: { limit } });

    return NextResponse.json({ cases });
  } catch (error) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await requireSessionUserId();
    const parsed = await parseRequest(request);

    if (!parsed.title || !parsed.moduleType || !parsed.facilityType) {
      return NextResponse.json({ error: '필수 필드가 누락되었습니다.' }, { status: 400 });
    }

    const created = await createCaseAndInput({
      ...parsed,
      userId
    });

    const redactionResult = await runRedaction(created.id);

    await writeAuditLog({
      request,
      userId,
      caseId: created.id,
      action: 'cases.create',
      meta: {
        moduleType: created.moduleType,
        redactionCount: redactionResult.matches.length
      }
    });

    return NextResponse.json({
      caseId: created.id,
      status: created.status,
      redactionCount: redactionResult.matches.length
    });
  } catch (error) {
    const message = error instanceof Error && error.message === 'UNAUTHORIZED' ? 'Unauthorized' : '케이스 생성 실패';
    const status = message === 'Unauthorized' ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
