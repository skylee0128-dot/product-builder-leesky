import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUserId } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const moduleLabels = {
  noncovered: '비급여 보고 QA',
  consent: '동의서/설명기록',
  contract: '계약서 체크'
} as const;

export default async function DashboardPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect('/login');

  const recentCases = await prisma.case.findMany({
    where: { createdBy: userId },
    include: { report: true },
    orderBy: { createdAt: 'desc' },
    take: 20
  });

  return (
    <main className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">MedDoc QA Dashboard</h1>
          <p className="text-sm text-slate-600">문서 리스크 신호 탐지와 근거 중심 사전 점검</p>
        </div>
        <Link href="/cases/new" className="btn-primary">
          새 케이스 만들기
        </Link>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <article className="card p-4">
          <h2 className="font-semibold">A. 비급여 보고 QA 패키지</h2>
          <p className="mt-2 text-sm text-slate-600">단위 혼재, 가격 이상치, 누락/중복 항목 신호 탐지</p>
        </article>
        <article className="card p-4">
          <h2 className="font-semibold">B. 동의서/설명기록 패키지</h2>
          <p className="mt-2 text-sm text-slate-600">설명 누락 신호 탐지 및 환자용/차트용 문구 초안 생성</p>
        </article>
        <article className="card p-4">
          <h2 className="font-semibold">C. 계약서 체크 패키지</h2>
          <p className="mt-2 text-sm text-slate-600">협상 질문 리스트 및 대체 문구 제안</p>
        </article>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="font-semibold">최근 케이스</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-4 py-2">생성일</th>
                <th className="px-4 py-2">모듈</th>
                <th className="px-4 py-2">리스크 점수</th>
                <th className="px-4 py-2">상태</th>
                <th className="px-4 py-2">이동</th>
              </tr>
            </thead>
            <tbody>
              {recentCases.length === 0 && (
                <tr>
                  <td className="px-4 py-4 text-slate-500" colSpan={5}>
                    아직 생성된 케이스가 없습니다.
                  </td>
                </tr>
              )}
              {recentCases.map((item) => (
                <tr key={item.id} className="border-t border-slate-100">
                  <td className="px-4 py-2">{new Date(item.createdAt).toLocaleString('ko-KR')}</td>
                  <td className="px-4 py-2">{moduleLabels[item.moduleType]}</td>
                  <td className="px-4 py-2">{item.report?.riskScore ?? '-'}</td>
                  <td className="px-4 py-2">{item.status}</td>
                  <td className="px-4 py-2">
                    <Link
                      className="text-brand-700 underline"
                      href={item.status === 'done' ? `/cases/${item.id}/report` : `/cases/${item.id}/redaction`}
                    >
                      열기
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
