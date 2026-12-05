'use client';

import { useState, useEffect, useCallback, useRef, type FormEvent, type ChangeEvent } from 'react';
import { createItem, updateItem, type CreateItemInput } from '@/actions/item-actions';
import { uploadImages } from '@/actions/upload-actions';
import { useRouter } from 'next/navigation';
import LocationPicker from './LocationPicker';

export interface ItemFormInitialValues {
  id: string;
  title: string;
  description: string;
  pricePerDay: number;
  depositAmount: number;
  category: string;
  images: string[];
  latitude: number | null;
  longitude: number | null;
}

const MAX_FILES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/bmp'];

interface ItemFormProps {
  initialValues?: ItemFormInitialValues;
}

export default function ItemForm({ initialValues }: ItemFormProps) {
  const router = useRouter();
  const isEditMode = Boolean(initialValues);
  const [title, setTitle] = useState(initialValues?.title ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [pricePerDay, setPricePerDay] = useState(
    initialValues ? String(initialValues.pricePerDay) : ''
  );
  const [depositAmount, setDepositAmount] = useState(
    initialValues ? String(initialValues.depositAmount) : ''
  );
  const [category, setCategory] = useState(initialValues?.category ?? '');
  const [latitude, setLatitude] = useState<number | undefined>(
    initialValues?.latitude ?? undefined
  );
  const [longitude, setLongitude] = useState<number | undefined>(
    initialValues?.longitude ?? undefined
  );
  const [locationStatus, setLocationStatus] = useState<'loading' | 'success' | 'error'>(
    initialValues?.latitude != null && initialValues?.longitude != null ? 'success' : 'loading'
  );
  const [locationMode, setLocationMode] = useState<'gps' | 'manual'>(
    initialValues?.latitude != null && initialValues?.longitude != null ? 'manual' : 'gps'
  );
  const [manualLocation, setManualLocation] = useState<{ lat: number; lng: number } | null>(
    initialValues?.latitude != null && initialValues?.longitude != null
      ? { lat: initialValues.latitude, lng: initialValues.longitude }
      : null
  );
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Image upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Existing images (edit mode)
  const [existingImages, setExistingImages] = useState<string[]>(
    initialValues?.images ?? []
  );

  const fetchLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationStatus('error');
      return;
    }

    setLocationStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setLocationStatus('success');
      },
      () => {
        setLocationStatus('error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  useEffect(() => {
    if (locationMode === 'gps') {
      fetchLocation();
    }
  }, [locationMode, fetchLocation]);

  const handleManualLocationSelect = useCallback((lat: number, lng: number) => {
    setManualLocation({ lat, lng });
  }, []);

  // ─── Image handling ──────────────────────────────────────────

  // Cleanup preview URLs on unmount
  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  const validateFile = (file: File): string | null => {
    if (!ALLOWED_TYPES.includes(file.type)) {
      return `Файл "${file.name}" имеет неподдерживаемый формат. Разрешены: JPG, PNG, BMP`;
    }
    if (file.size > MAX_FILE_SIZE) {
      return `Файл "${file.name}" превышает 5 MB`;
    }
    if (file.size === 0) {
      return `Файл "${file.name}" является пустым`;
    }
    return null;
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newFiles = Array.from(files);

    // Check total count
    if (selectedFiles.length + newFiles.length > MAX_FILES) {
      setError(`Максимальное количество изображений: ${MAX_FILES}`);
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    // Validate each file
    for (const file of newFiles) {
      const validationError = validateFile(file);
      if (validationError) {
        setError(validationError);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        return;
      }
    }

    // Create previews
    const newPreviews = newFiles.map((file) => URL.createObjectURL(file));

    setSelectedFiles((prev) => [...prev, ...newFiles]);
    setPreviewUrls((prev) => [...prev, ...newPreviews]);
    setError('');

    // Reset input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeFile = (index: number) => {
    URL.revokeObjectURL(previewUrls[index]);
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    setPreviewUrls((prev) => prev.filter((_, i) => i !== index));
  };

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const files = Array.from(e.dataTransfer.files).filter(
      (f) => f.type.startsWith('image/')
    );

    if (files.length === 0) {
      setError('Выберите файлы изображений');
      return;
    }

    // Check total count
    if (selectedFiles.length + files.length > MAX_FILES) {
      setError(`Максимальное количество изображений: ${MAX_FILES}`);
      return;
    }

    // Validate
    for (const file of files) {
      const validationError = validateFile(file);
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    const newPreviews = files.map((file) => URL.createObjectURL(file));
    setSelectedFiles((prev) => [...prev, ...files]);
    setPreviewUrls((prev) => [...prev, ...newPreviews]);
    setError('');
  };

  const removeExistingImage = (index: number) => {
    setExistingImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    // Validate images: в режиме редактирования достаточно существующих или новых
    const hasImages = isEditMode
      ? selectedFiles.length > 0 || existingImages.length > 0
      : selectedFiles.length > 0;
    if (!hasImages) {
      setError('Добавьте хотя бы одно изображение');
      return;
    }

    // Validate geolocation in manual mode
    if (locationMode === 'manual' && !manualLocation) {
      setError('Пожалуйста, выберите точку на карте');
      return;
    }

    setIsSubmitting(true);

    try {
      // Upload new images (если выбраны)
      let newImageUrls: string[] = [];
      if (selectedFiles.length > 0) {
        setIsUploading(true);
        newImageUrls = await uploadImages(selectedFiles);
        setIsUploading(false);
      }

      const finalLat = locationMode === 'gps' ? latitude : manualLocation?.lat;
      const finalLng = locationMode === 'gps' ? longitude : manualLocation?.lng;

      const finalImages = [...existingImages, ...newImageUrls];

      if (isEditMode && initialValues) {
        const result = await updateItem({
          id: initialValues.id,
          title: title.trim(),
          description: description.trim(),
          pricePerDay: Number(pricePerDay),
          depositAmount: Number(depositAmount),
          category: category.trim(),
          images: finalImages,
          latitude: finalLat,
          longitude: finalLng,
        });
        router.push(`/items/${result.id}`);
      } else {
        const data: CreateItemInput = {
          title: title.trim(),
          description: description.trim(),
          pricePerDay: Number(pricePerDay),
          depositAmount: Number(depositAmount),
          category: category.trim(),
          images: finalImages,
          latitude: finalLat,
          longitude: finalLng,
        };

        const result = await createItem(data);
        router.push(`/items/${result.id}`);
      }
    } catch (err) {
      setIsUploading(false);
      setError(
        err instanceof Error
          ? err.message
          : isEditMode
            ? 'Ошибка при сохранении вещи'
            : 'Ошибка при создании вещи'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Title */}
      <div>
        <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-1">
          Название *
        </label>
        <input
          id="title"
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          placeholder="Например: Камера Canon EOS R6"
        />
      </div>

      {/* Description */}
      <div>
        <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">
          Описание *
        </label>
        <textarea
          id="description"
          required
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
          placeholder="Подробно опишите вещь: состояние, комплектация, особенности использования..."
        />
      </div>

      {/* Price & Deposit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="pricePerDay" className="block text-sm font-medium text-gray-700 mb-1">
            Цена за день (₽) *
          </label>
          <input
            id="pricePerDay"
            type="number"
            required
            min="0"
            step="0.01"
            value={pricePerDay}
            onChange={(e) => setPricePerDay(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            placeholder="1500"
          />
        </div>
        <div>
          <label htmlFor="depositAmount" className="block text-sm font-medium text-gray-700 mb-1">
            Залог (₽) *
          </label>
          <input
            id="depositAmount"
            type="number"
            required
            min="0"
            step="0.01"
            value={depositAmount}
            onChange={(e) => setDepositAmount(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            placeholder="5000"
          />
        </div>
      </div>

      {/* Category */}
      <div>
        <label htmlFor="category" className="block text-sm font-medium text-gray-700 mb-1">
          Категория *
        </label>
        <input
          id="category"
          type="text"
          required
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          placeholder="Например: Фотоаппараты"
        />
      </div>

      {/* Images Upload */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Изображения {isEditMode ? '' : '*'}
        </label>
        <p className="text-xs text-gray-500 mb-3">
          {isEditMode
            ? 'Можно оставить текущие изображения или добавить новые. JPG, PNG, BMP • До 5 MB каждый'
            : `JPG, PNG, BMP • До ${MAX_FILES} файлов • До 5 MB каждый`}
        </p>

        {/* Existing images (edit mode) */}
        {isEditMode && existingImages.length > 0 && (
          <div className="mb-4">
            <p className="text-xs text-gray-500 mb-2">Текущие изображения</p>
            <div className="flex flex-wrap gap-3">
              {existingImages.map((url, index) => (
                <div key={url} className="relative group">
                  <img
                    src={url}
                    alt={`Изображение ${index + 1}`}
                    className="h-20 w-20 rounded-lg object-cover border border-gray-200"
                  />
                  <button
                    type="button"
                    onClick={() => removeExistingImage(index)}
                    className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    aria-label={`Удалить изображение ${index + 1}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Drop zone */}
        <div
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-8 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <svg
            className="h-10 w-10 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z"
            />
          </svg>
          <p className="mt-2 text-sm text-gray-600">
            <span className="font-medium text-blue-600">Нажмите для выбора</span> или перетащите
            изображения
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/bmp"
          onChange={handleFileSelect}
          className="hidden"
          aria-label="Выбрать файлы изображений"
        />

        {/* Preview grid */}
        {previewUrls.length > 0 && (
          <div className="mt-4">
            <div className="flex flex-wrap gap-3">
              {previewUrls.map((url, index) => (
                <div key={index} className="relative group">
                  <img
                    src={url}
                    alt={`Изображение ${index + 1}`}
                    className="h-20 w-20 rounded-lg object-cover border border-gray-200"
                  />
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    aria-label={`Удалить изображение ${index + 1}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Новых изображений: {selectedFiles.length}
              {isEditMode
                ? ` • Будет сохранено всего: ${existingImages.length + selectedFiles.length}`
                : ` из ${MAX_FILES}`}
            </p>
          </div>
        )}
      </div>

      {/* Geolocation */}
      <div className="rounded-lg border px-4 py-3">
        <p className="text-sm font-medium text-gray-700 mb-3">📍 Способ указания локации</p>

        {/* Mode selector */}
        <div className="space-y-2 mb-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="locationMode"
              value="gps"
              checked={locationMode === 'gps'}
              onChange={() => setLocationMode('gps')}
              className="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700">Текущее местоположение (GPS)</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="locationMode"
              value="manual"
              checked={locationMode === 'manual'}
              onChange={() => setLocationMode('manual')}
              className="h-4 w-4 text-blue-600 border-gray-300 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-700">Указать на карте</span>
          </label>
        </div>

        {/* GPS mode content */}
        {locationMode === 'gps' && (
          <div>
            {locationStatus === 'loading' && (
              <p className="text-sm text-gray-500">Определение местоположения...</p>
            )}
            {locationStatus === 'success' && (
              <p className="text-sm text-green-600">
                ✓ Локация определена: {latitude?.toFixed(6)}, {longitude?.toFixed(6)}
              </p>
            )}
            {locationStatus === 'error' && (
              <div>
                <p className="text-sm text-amber-600 mb-2">
                  ⚠ Не удалось определить локацию
                </p>
                <button
                  type="button"
                  onClick={fetchLocation}
                  className="text-sm text-blue-600 hover:text-blue-700 underline focus:outline-none"
                >
                  Повторить попытку
                </button>
              </div>
            )}
          </div>
        )}

        {/* Manual mode content */}
        {locationMode === 'manual' && (
          <div className="mt-2">
            {(() => {
              const gpsLocation = (latitude !== undefined && longitude !== undefined)
                ? { lat: latitude, lng: longitude }
                : null;
              return (
                <LocationPicker
                  onLocationSelect={handleManualLocationSelect}
                  initialLocation={manualLocation || gpsLocation}
                />
              );
            })()}
          </div>
        )}
      </div>

      {/* Error message */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          {error}
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isUploading
          ? 'Загрузка изображений...'
          : isSubmitting
            ? isEditMode
              ? 'Сохранение...'
              : 'Создание...'
            : isEditMode
              ? 'Сохранить изменения'
              : 'Создать вещь'}
      </button>
    </form>
  );
}
