import { rejectUnlessBearer } from '@/lib/bearer-secret';
import { revalidatePath, revalidateTag } from 'next/cache';
import type { NextRequest } from 'next/server';

function collectStrings(single: unknown, many: unknown): string[] {
  const values = [
    ...(typeof single === 'string' ? [single] : []),
    ...(Array.isArray(many) ? many : []),
  ];
  return values.filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
}

export async function POST(request: NextRequest) {
  const rejected = rejectUnlessBearer(request, 'REVALIDATE_SECRET');
  if (rejected) {
    return rejected;
  }
  try {
    const body = await request.json();
    const tags = collectStrings(body.tag, body.tags);
    const paths = collectStrings(body.path, body.paths);

    if (tags.length === 0 && paths.length === 0) {
      return new Response('Bad Request: Provide tag(s) or path(s)', {
        status: 400,
      });
    }

    // layout if a path is sent (manual); seeds bust tags only.
    for (const path of paths) {
      revalidatePath(path, 'layout');
    }
    for (const tag of tags) {
      revalidateTag(tag);
    }

    return Response.json({ revalidated: { tags, paths } }, { status: 200 });
  } catch (error) {
    console.error('Revalidation error:', error);
    return new Response('Internal Server Error', { status: 500 });
  }
}
