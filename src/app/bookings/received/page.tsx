import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getReceivedBookings } from "@/actions/booking-actions";
import ReceivedBookingsClient from "./ReceivedBookingsClient";

interface Booking {
  id: string;
  itemId: string;
  renterId: string;
  startDate: string;
  endDate: string;
  totalAmount: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  item: {
    id: string;
    title: string;
  };
  renter: {
    id: string;
    name: string | null;
    email: string;
  };
}

async function loadBookings(): Promise<Booking[]> {
  const session = await auth();
  if (!session || !session.user?.id) {
    redirect("/login");
  }

  const { bookings, error } = await getReceivedBookings();
  if (error) {
    console.error('[bookings/received] Error loading bookings:', error);
    return [];
  }
  return bookings as Booking[];
}

export default async function ReceivedBookingsPage() {
  const bookings = await loadBookings();
  return <ReceivedBookingsClient bookings={bookings} />;
}
