import { auth } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import prisma from "@/lib/prisma";
import ItemForm, { type ItemFormInitialValues } from "@/components/ItemForm";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditItemPage({ params }: PageProps) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const item = await prisma.item.findUnique({
    where: { id },
    select: {
      id: true,
      ownerId: true,
      title: true,
      description: true,
      pricePerDay: true,
      depositAmount: true,
      category: true,
      images: true,
      latitude: true,
      longitude: true,
    },
  });

  if (!item) {
    notFound();
  }

  if (item.ownerId !== session.user.id) {
    redirect(`/items/${id}`);
  }

  const initialValues: ItemFormInitialValues = {
    id: item.id,
    title: item.title,
    description: item.description,
    pricePerDay: Number(item.pricePerDay),
    depositAmount: Number(item.depositAmount),
    category: item.category,
    images: item.images,
    latitude: item.latitude,
    longitude: item.longitude,
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6">
        <Link
          href={`/items/${id}`}
          className="inline-flex items-center gap-1 text-sm text-gray-600 transition-colors hover:text-blue-600"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
          Назад к вещи
        </Link>
      </div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900 sm:text-3xl">
        Редактировать вещь
      </h1>
      <p className="mb-8 text-gray-600">
        Измените данные вещи и сохраните результаты.
      </p>
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <ItemForm initialValues={initialValues} />
      </div>
    </div>
  );
}