"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import prisma, { serializeDecimal } from "@/lib/prisma";

type StatusAction =
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED"
  | "ACTIVE"
  | "RETURNED"
  | "COMPLETED";

/**
 * Базовая функция обновления статуса бронирования через Prisma напрямую.
 */
async function _updateBookingStatus(
  bookingId: string,
  status: StatusAction
): Promise<{ ok: boolean; error?: string }> {
  const session = await auth();

  if (!session || !session.user?.id) {
    return { ok: false, error: "Требуется аутентификация" };
  }

  try {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { item: true },
    });

    if (!booking) {
      return { ok: false, error: "Бронирование не найдено" };
    }

    // Проверка прав доступа
    const isRenter = booking.renterId === session.user.id;
    const isOwner = booking.item.ownerId === session.user.id;

    if (!isRenter && !isOwner) {
      return { ok: false, error: "Нет прав доступа" };
    }

    await prisma.booking.update({
      where: { id: bookingId },
      data: { status },
    });

    revalidatePath("/bookings/my");
    revalidatePath("/bookings/received");
    revalidatePath(`/bookings/${bookingId}`);

    return { ok: true };
  } catch (error) {
    console.error('Error updating booking status:', error);
    return { ok: false, error: "Ошибка при обновлении статуса" };
  }
}

/**
 * Получить мои брони как арендатора.
 */
export async function getMyBookings() {
  const session = await auth();

  if (!session || !session.user?.id) {
    return { bookings: [], error: "Требуется аутентификация" };
  }

  try {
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

    return { bookings: serializeDecimal(bookings) as unknown[], error: null };
  } catch (error) {
    console.error('Error fetching my bookings:', error);
    return { bookings: [], error: "Не удалось загрузить брони" };
  }
}

/**
 * Получить входящие брони (для владельца вещи).
 */
export async function getReceivedBookings() {
  const session = await auth();

  if (!session || !session.user?.id) {
    return { bookings: [], error: "Требуется аутентификация" };
  }

  try {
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

    return { bookings: serializeDecimal(bookings) as unknown[], error: null };
  } catch (error) {
    console.error('Error fetching received bookings:', error);
    return { bookings: [], error: "Не удалось загрузить брони" };
  }
}

/**
 * Универсальное обновление статуса бронирования.
 */
export async function updateBookingStatus(
  bookingId: string,
  status: StatusAction
) {
  const result = await _updateBookingStatus(bookingId, status);
  if (!result.ok) {
    throw new Error(result.error);
  }
}

/**
 * Арендатор подтверждает получение вещи (CONFIRMED → ACTIVE).
 */
export async function confirmReceipt(bookingId: string) {
  const result = await _updateBookingStatus(bookingId, "ACTIVE");
  if (!result.ok) {
    throw new Error(result.error);
  }
}

/**
 * Владелец подтверждает возврат вещи (ACTIVE → RETURNED → COMPLETED).
 */
export async function confirmReturn(bookingId: string) {
  const result = await _updateBookingStatus(bookingId, "RETURNED");
  if (!result.ok) {
    throw new Error(result.error);
  }
}

/**
 * Отмена бронирования (любой участник, любой допустимый статус).
 */
export async function cancelBooking(bookingId: string) {
  const result = await _updateBookingStatus(bookingId, "CANCELLED");
  if (!result.ok) {
    throw new Error(result.error);
  }
}
