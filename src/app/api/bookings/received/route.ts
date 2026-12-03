import { NextResponse } from 'next/server';
import prisma, { serializeDecimal } from '@/lib/prisma';
import { auth } from '@/lib/auth';

/**
 * GET /api/bookings/received
 * Входящие брони (для владельца вещи).
 * Требуется аутентификация.
 * Возвращает все бронирования где item.ownerId === current user.
 * Включает данные арендатора (renter).
 * Сортировка по createdAt DESC.
 */
export async function GET() {
  try {
    const session = await auth();

    if (!session || !session.user?.id) {
      console.error('[bookings/received] No session or user id:', { session });
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    console.log('[bookings/received] Fetching bookings for owner:', session.user.id);
    const bookings = await prisma.booking.findMany({
      where: {
        item: {
          ownerId: session.user.id,
        },
      },
      include: {
        renter: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
        item: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    console.log('[bookings/received] Found bookings:', bookings.length);
    return NextResponse.json(serializeDecimal(bookings));
  } catch (error) {
    console.error('Error fetching received bookings:', error);
    if (error instanceof Error) {
      console.error('Error details:', { message: error.message, stack: error.stack });
    }
    return NextResponse.json(
      { error: 'Failed to fetch bookings' },
      { status: 500 }
    );
  }
}
