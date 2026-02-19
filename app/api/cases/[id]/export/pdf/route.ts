import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { NextRequest, NextResponse } from 'next/server';
import { requireSessionUserId } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { prisma } from '@/lib/prisma';
import { reportSchema } from '@/lib/types';

function chunkLines(text: string, size = 90): string[] {
  const lines: string[] = [];
  let rest = text;
  while (rest.length > size) {
    lines.push(rest.slice(0, size));
    rest = rest.slice(size);
  }
  if (rest) lines.push(rest);
  return lines;
}

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const userId = await requireSessionUserId();
    const c = await prisma.case.findFirst({ where: { id: params.id, createdBy: userId }, include: { report: true } });
    if (!c || !c.report) return NextResponse.json({ error: 'Report not found' }, { status: 404 });

    const report = reportSchema.parse(c.report.reportJson);

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);

    let y = 800;
    const draw = (line: string, size = 10) => {
      page.drawText(line, { x: 40, y, size, font, color: rgb(0.1, 0.1, 0.1) });
      y -= size + 6;
    };

    draw(`MedDoc QA Report - ${c.title}`, 14);
    draw(`RiskScore: ${report.summary.riskScore} / Issues: ${report.summary.issueCount}`);
    y -= 8;

    for (const issue of report.issues) {
      draw(`[${issue.severity.toUpperCase()}] ${issue.title}`, 11);
      for (const line of chunkLines(issue.rationale)) draw(`- ${line}`);
      y -= 4;
      if (y < 80) break;
    }

    const bytes = await pdf.save();
    const base64 = Buffer.from(bytes).toString('base64');

    await writeAuditLog({ request, userId, caseId: params.id, action: 'report.export.pdf' });

    return NextResponse.json({ fileName: `meddoc-report-${params.id}.pdf`, base64 });
  } catch {
    return NextResponse.json({ error: 'Unauthorized or export failed' }, { status: 401 });
  }
}
