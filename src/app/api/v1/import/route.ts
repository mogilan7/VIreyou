import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';

function safeSecretEqual(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Reference Start Date in UTC: Monday, June 1, 2026
function resolveScheduledDate(weekNumber: number, dayOfWeek: string, timeStr: string): Date | null {
  try {
    const baseMonday = new Date(Date.UTC(2026, 5, 1));
    
    const dayMap: { [key: string]: number } = {
      'ПОНЕДЕЛЬНИК': 0, 'MONDAY': 0, 'ПН': 0,
      'ВТОРНИК': 1, 'TUESDAY': 1, 'ВТ': 1,
      'СРЕДА': 2, 'WEDNESDAY': 2, 'СР': 2,
      'ЧЕТВЕРГ': 3, 'THURSDAY': 3, 'ЧТ': 3,
      'ПЯТНИЦА': 4, 'FRIDAY': 4, 'ПТ': 4,
      'СУББОТА': 5, 'SATURDAY': 5, 'СБ': 5,
      'ВОСКРЕСЕНЬЕ': 6, 'SUNDAY': 6, 'ВС': 6
    };

    const cleanDay = dayOfWeek.toUpperCase().trim();
    const dayOffset = dayMap[cleanDay] !== undefined ? dayMap[cleanDay] : 0;

    baseMonday.setUTCDate(baseMonday.getUTCDate() + (weekNumber - 1) * 7 + dayOffset);

    let hours = 8;
    let minutes = 30;

    const timeUpper = timeStr.toUpperCase().trim();
    if (timeUpper.includes('ВЕЧЕР') || timeUpper.includes('EVENING')) {
      hours = 20;
      minutes = 0;
    } else if (timeUpper.includes('УТРО') || timeUpper.includes('MORNING')) {
      hours = 8;
      minutes = 30;
    } else if (timeUpper.includes('ДЕНЬ') || timeUpper.includes('AFTERNOON')) {
      hours = 14;
      minutes = 0;
    } else {
      const timeMatch = timeStr.match(/(\d{1,2})[:.-](\d{2})/);
      if (timeMatch) {
        hours = parseInt(timeMatch[1], 10);
        minutes = parseInt(timeMatch[2], 10);
      }
    }

    const pad = (num: number) => String(num).padStart(2, '0');
    const datePart = baseMonday.toISOString().split('T')[0];
    const isoStr = `${datePart}T${pad(hours)}:${pad(minutes)}:00+03:00`;
    
    return new Date(isoStr);
  } catch (err) {
    console.error('[API resolveScheduledDate] error:', err);
    return null;
  }
}

interface PostInput {
  platform: 'telegram' | 'max';
  postNumber: number;
  day: string;
  time: string;
  title: string;
  bodyText: string;
  polls?: any;
  telegraph_url?: string;
  insta_type?: string;
  carousel_slides?: any[];
}

interface ImportRequest {
  apiKey: string;
  projectId?: string;
  createNewProject?: boolean;
  newProjectName?: string;
  weekNumber: number;
  weekTitle: string;
  posts: PostInput[];
}

export async function POST(req: Request) {
  try {
    const body: ImportRequest = await req.json();
    const { apiKey, projectId, weekNumber, weekTitle, posts } = body;

    // 1. Authenticate with a dedicated import key ONLY (SEC-001).
    //    No fallback to SUPABASE_SERVICE_ROLE_KEY; if the key is not configured, import is disabled (fail-closed).
    const contentImportKey = process.env.CONTENT_IMPORT_API_KEY;
    if (!contentImportKey || contentImportKey.length < 32) {
      return NextResponse.json({ success: false, error: 'Import endpoint is not configured.' }, { status: 503 });
    }
    if (typeof apiKey !== 'string' || !safeSecretEqual(apiKey, contentImportKey)) {
      return NextResponse.json({ success: false, error: 'Unauthorized. Invalid API Key.' }, { status: 401 });
    }

    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 520) {
      return NextResponse.json({ success: false, error: 'weekNumber must be an integer 1..520' }, { status: 400 });
    }

    if (!posts || !Array.isArray(posts) || posts.length === 0 || posts.length > 100) {
      return NextResponse.json({ success: false, error: 'posts must be an array of 1..100 items' }, { status: 400 });
    }

    // Scope of allowed import: only known platforms, bounded text. Posts are ALWAYS created as
    // 'pending_review' (never auto-published); no scientific/knowledge-card content is touched here.
    const ALLOWED_PLATFORMS = new Set(['telegram', 'max', 'instagram']);
    const ALLOWED_INSTA_TYPES = new Set(['reel', 'carousel', 'post', 'stories']);
    for (const p of posts) {
      if (
        !p ||
        !ALLOWED_PLATFORMS.has(p.platform) ||
        typeof p.bodyText !== 'string' ||
        p.bodyText.length > 20000 ||
        (p.insta_type && !ALLOWED_INSTA_TYPES.has(p.insta_type))
      ) {
        return NextResponse.json({ success: false, error: 'Invalid post payload (platform/bodyText).' }, { status: 400 });
      }
    }

    // 2. Resolve Project
    let targetProjectId = projectId;
    if (!targetProjectId) {
      if (body.newProjectName) {
        const existingProj = await prisma.projects.findFirst({
          where: { name: body.newProjectName }
        });
        if (existingProj) {
          targetProjectId = existingProj.id;
        } else if (body.createNewProject) {
          const newProj = await prisma.projects.create({
            data: { name: body.newProjectName }
          });
          targetProjectId = newProj.id;
        }
      }
      
      if (!targetProjectId) {
        const latestProject = await prisma.projects.findFirst({
          orderBy: { created_at: 'desc' }
        });
        if (latestProject) {
          targetProjectId = latestProject.id;
        } else {
          // Fallback: create a default project if none exists
          const defaultProj = await prisma.projects.create({
            data: { name: 'Default Project' }
          });
          targetProjectId = defaultProj.id;
        }
      }
    }

    // 3. Find or Create Weekly Hub
    let hub = await prisma.weekly_hubs.findFirst({
      where: {
        week_number: weekNumber,
        project_id: targetProjectId
      }
    });

    if (!hub) {
      hub = await prisma.weekly_hubs.create({
        data: {
          week_number: weekNumber,
          theme_title: weekTitle || `Неделя ${weekNumber}`,
          project_id: targetProjectId
        }
      });
    } else if (weekTitle) {
      // Update title if provided
      hub = await prisma.weekly_hubs.update({
        where: { id: hub.id },
        data: { theme_title: weekTitle }
      });
    }

    // 4. Delete old posts for platforms present in the incoming payload
    const incomingPlatforms = Array.from(new Set(posts.map((p: any) => p.platform)));
    await prisma.posts.deleteMany({
      where: {
        hub_id: hub.id,
        platform: { in: incomingPlatforms }
      }
    });

    // 5. Create new posts
    const createdPosts = [];
    for (const post of posts) {
      const scheduledAt = resolveScheduledDate(weekNumber, post.day, post.time);
      const newPost = await prisma.posts.create({
        data: {
          hub_id: hub.id,
          platform: post.platform,
          insta_type: (post.insta_type as 'reel' | 'carousel' | 'post' | 'stories' | undefined) || null,
          title: post.title || `Пост ${post.postNumber}`,
          body_text: post.bodyText,
          telegram_polls: post.polls ? JSON.parse(JSON.stringify(post.polls)) : null,
          telegraph_url: post.telegraph_url || null,
          scheduled_at: scheduledAt,
          status: 'pending_review',
          ...(post.carousel_slides && Array.isArray(post.carousel_slides) ? {
            carousel_slides: {
              create: post.carousel_slides.map((slide: any) => ({
                slide_order: slide.slide_order,
                slide_layout: slide.slide_layout,
                main_title: slide.main_title || null,
                subtitle: slide.subtitle || null,
                list_items: slide.list_items || []
              }))
            }
          } : {})
        }
      });
      createdPosts.push(newPost);
    }

    return NextResponse.json({
      success: true,
      message: `Successfully imported ${createdPosts.length} posts for Week ${weekNumber} (${weekTitle})`,
      hubId: hub.id,
      importedCount: createdPosts.length
    });

  } catch (err: any) {
    console.error('[API import] error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
