import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';

const FASTAPI_URL = process.env.CAROUSEL_SERVICE_URL || 'http://127.0.0.1:8002';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

async function requireAdminApi(): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
  if (dbUser?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return null;
}

export async function GET(req: NextRequest) {
  const authErr = await requireAdminApi();
  if (authErr) return authErr;

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('session');
  if (!sessionId || !SAFE_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: 'Invalid session' }, { status: 400 });
  }
  const res = await fetch(`${FASTAPI_URL}/download/${encodeURIComponent(sessionId)}`);
  if (!res.ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const buf = await res.arrayBuffer();
  return new NextResponse(buf, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="vireyou_carousel.zip"',
    },
  });
}
