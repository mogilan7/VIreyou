import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';

const FASTAPI_URL = process.env.CAROUSEL_SERVICE_URL || 'http://127.0.0.1:8002';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_FILE_RE = /^[a-zA-Z0-9_.-]{1,128}$/;

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
  if (dbUser?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('session');
  const filename = searchParams.get('file');
  if (!sessionId || !filename || !SAFE_ID_RE.test(sessionId) || !SAFE_FILE_RE.test(filename) || filename.includes('..')) {
    return NextResponse.json({ error: 'Invalid params' }, { status: 400 });
  }
  const res = await fetch(`${FASTAPI_URL}/slide/${encodeURIComponent(sessionId)}/${encodeURIComponent(filename)}`);
  if (!res.ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const buf = await res.arrayBuffer();
  return new NextResponse(buf, { headers: { 'Content-Type': 'image/png' } });
}
