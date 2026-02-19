import { NextRequest, NextResponse } from 'next/server';
import { ensureDemoUser, setSessionCookie } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const password = String(body?.password || '');

    if (!process.env.DEMO_PASSWORD) {
      return NextResponse.json({ error: 'DEMO_PASSWORD is not configured.' }, { status: 500 });
    }

    if (password !== process.env.DEMO_PASSWORD) {
      return NextResponse.json({ error: '비밀번호가 올바르지 않습니다.' }, { status: 401 });
    }

    const user = await ensureDemoUser();
    const response = setSessionCookie(NextResponse.json({ ok: true, user: { id: user.id, name: user.name } }), user.id);

    await writeAuditLog({
      request,
      userId: user.id,
      action: 'auth.login',
      meta: { result: 'success' }
    });

    return response;
  } catch (error) {
    return NextResponse.json({ error: '로그인 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
