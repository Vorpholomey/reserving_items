"use server";

import fs from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth";

// ─── Constants ─────────────────────────────────────────────────────

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
const MAX_FILES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/bmp"];
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/bmp": "bmp",
};

// ─── Upload Images ─────────────────────────────────────────────────

export async function uploadImages(files: File[]): Promise<string[]> {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Требуется авторизация для загрузки изображений");
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("Необходимо выбрать хотя бы одно изображение");
  }

  if (files.length > MAX_FILES) {
    throw new Error(`Максимальное количество изображений: ${MAX_FILES}`);
  }

  // Ensure upload directory exists
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
  } catch {
    throw new Error("Не удалось создать директорию для загрузки");
  }

  const uploadedUrls: string[] = [];

  for (const file of files) {
    // Validate MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      throw new Error(
        `Неподдерживаемый тип файла: ${file.name}. Разрешены: JPG, PNG, BMP`
      );
    }

    // Validate size
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(
        `Файл ${file.name} превышает максимальный размер 5 MB`
      );
    }

    // Validate size is not zero
    if (file.size === 0) {
      throw new Error(`Файл ${file.name} является пустым`);
    }

    // Generate unique filename: {timestamp}-{uuid}.{ext}
    const timestamp = Date.now();
    const uuid = crypto.randomUUID();
    const ext = MIME_TO_EXT[file.type] || "jpg";
    const filename = `${timestamp}-${uuid}.${ext}`;
    const filePath = path.join(UPLOAD_DIR, filename);

    // Read file as ArrayBuffer and convert to Buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Write file to disk
    try {
      await fs.writeFile(filePath, buffer);
    } catch {
      throw new Error(`Не удалось сохранить файл: ${file.name}`);
    }

    // Build URL
    const url = `/uploads/${filename}`;
    uploadedUrls.push(url);
  }

  return uploadedUrls;
}

// ─── Delete Image ──────────────────────────────────────────────────

export async function deleteImage(imageUrl: string): Promise<void> {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Требуется авторизация для удаления изображений");
  }

  // Extract filename from URL
  const filename = path.basename(imageUrl);
  const filePath = path.join(UPLOAD_DIR, filename);

  // Security check: ensure the file is inside UPLOAD_DIR
  const resolvedPath = path.resolve(filePath);
  const resolvedUploadDir = path.resolve(UPLOAD_DIR);
  if (!resolvedPath.startsWith(resolvedUploadDir)) {
    throw new Error("Недопустимый путь к файлу");
  }

  try {
    await fs.unlink(filePath);
  } catch {
    // File might not exist — don't fail
  }
}
