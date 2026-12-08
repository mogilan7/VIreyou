import prisma from '@/lib/prisma';
import { createClient } from '@/utils/supabase/server';
import type { ToolViewer } from './catalog';

/** Server-only: resolve authenticated user and role strictly from session + DB. */
export async function resolveToolViewer(): Promise<ToolViewer> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return { userId: null, role: null };
    let role: string | null = null;
    try {
      const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true } });
      role = dbUser?.role || null;
    } catch {
      role = null;
    }
    return { userId: user.id, role };
  } catch {
    return { userId: null, role: null };
  }
}

