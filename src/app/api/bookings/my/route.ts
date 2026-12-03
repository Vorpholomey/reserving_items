import { NextResponse } from 'next/server';
import prisma, { serializeDecimal } from '@/lib/prisma';
import { auth } from '@/lib/auth';

/**
 * GET /api/bookings/my
 * Мои брони как арендатора.
 * Требуется аутентификация.
 * Сортировка по createdAt DESC.
 */
export async function GET() {
  try {
    const session = await auth();

    if (!session || !session.user?.id) {
      console.error('[bookings/my] No session or user id:', { session });
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    console.log('[bookings/my] Fetching bookings for user:', session.user.id);
    const bookings = await prisma.booking.findMany({
      where: {
        renterId: session.user.id,
      },
      include: {
        item: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    console.log('[bookings/my] Found bookings:', bookings.length);
    return NextResponse.json(serializeDecimal(bookings));
  } catch (error) {
    console.error('Error fetching my bookings:', error);
    if (error instanceof Error) {
      console.error('Error details:', { message: error.message, stack: error.stack });
    }
    return NextResponse.json(
      { error: 'Failed to fetch bookings' },
      { status: 500 }
    );
  }
}
