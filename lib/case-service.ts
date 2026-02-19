import { Case, CaseStatus, ModuleType, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { redactText } from '@/lib/redaction';
import { generateReport } from '@/lib/analysis';

export type CreateCaseInput = {
  facilityType: 'dental_clinic' | 'clinic' | 'hospital';
  moduleType: ModuleType;
  title: string;
  rawText?: string;
  payload: Record<string, unknown>;
  userId: string;
};

export async function createCaseAndInput(input: CreateCaseInput): Promise<Case> {
  return prisma.case.create({
    data: {
      facilityType: input.facilityType,
      moduleType: input.moduleType,
      title: input.title,
      status: 'queued',
      createdBy: input.userId,
      caseInput: {
        create: {
          rawText: input.rawText,
          jsonPayload: input.payload as Prisma.InputJsonValue
        }
      }
    }
  });
}

export async function runRedaction(caseId: string) {
  const c = await prisma.case.findUnique({
    where: { id: caseId },
    include: { caseInput: true }
  });
  if (!c || !c.caseInput) {
    throw new Error('CASE_NOT_FOUND');
  }

  const source = c.caseInput.rawText || JSON.stringify(c.caseInput.jsonPayload ?? {}, null, 2);
  const redacted = redactText(source);

  await prisma.redaction.deleteMany({ where: { caseId } });

  if (redacted.matches.length > 0) {
    await prisma.redaction.createMany({
      data: redacted.matches.map((m) => ({
        caseId,
        kind: m.kind,
        before: m.before,
        after: m.after,
        context: m.context
      }))
    });
  }

  await prisma.caseInput.update({
    where: { caseId },
    data: {
      rawText: redacted.sanitizedText
    }
  });

  return redacted;
}

export async function runAnalysis(caseId: string) {
  const c = await prisma.case.findUnique({
    where: { id: caseId },
    include: { caseInput: true }
  });

  if (!c || !c.caseInput) {
    throw new Error('CASE_NOT_FOUND');
  }

  await prisma.case.update({ where: { id: caseId }, data: { status: CaseStatus.processing } });

  try {
    const report = await generateReport({
      moduleType: c.moduleType,
      facilityType: c.facilityType,
      title: c.title,
      sanitizedText: c.caseInput.rawText || '',
      payload: (c.caseInput.jsonPayload as Record<string, unknown>) || {}
    });

    await prisma.report.upsert({
      where: { caseId },
      create: {
        caseId,
        riskScore: report.summary.riskScore,
        issueCount: report.summary.issueCount,
        reportJson: report
      },
      update: {
        riskScore: report.summary.riskScore,
        issueCount: report.summary.issueCount,
        reportJson: report
      }
    });

    await prisma.case.update({ where: { id: caseId }, data: { status: CaseStatus.done } });
  } catch (error) {
    await prisma.case.update({ where: { id: caseId }, data: { status: CaseStatus.failed } });
    throw error;
  }
}
