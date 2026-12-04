# Архитектура загрузки изображений

## Анализ текущей ситуации

### Проект
- Next.js 16.4.6, `output: 'standalone'`, Docker + docker-compose деплой
- Prisma ORM + PostgreSQL, модель `Item` имеет `images: String[]` (JSONB)
- Компонент [`ImageGallery`](src/components/ImageGallery.tsx) работает с URL-строками
- Форма [`ItemForm`](src/components/ItemForm.tsx) принимает URL изображений вручную (input type="url")
- Server Actions в [`item-actions.ts`](src/actions/item-actions.ts)
- Dockerfile: 4 стадии (deps → builder → runner → migrator), standalone output копируется в `/app`
- Docker-compose: сервис `app` (Next.js) + `db` (PostgreSQL с volume), нет volume для файлов

### Ограничения Docker + Standalone
1. **Standalone output** копирует только `.next/standalone` + `.next/static` + `public/` — любые файлы, сохранённые в runtime в контейнер, **исчезнут** при пересоздании контейнера
2. Пользователь `nextjs` (non-root) в runner-стадии — нужны права на запись
3. Next.js serve'ит `public/` как статику — но в standalone эта папка скопирована на стадии билда
4. Без volume данные будут потеряны при рестарте

---

## Рекомендуемая архитектура

### 1. Хранилище: Docker Volume + `public/uploads/`

**Решение:** Использовать Docker volume, примонтированный в `/app/public/uploads`.

**Почему именно так:**
- Next.js автоматически serve'ит всё из `public/` как статику — никаких дополнительных прокси или API не нужно
- Volume сохраняет данные между рестартами контейнера
- Минимальные изменения в конфигурации
- Не требует внешних зависимостей (S3, Cloudinary и т.д.)

**Альтернативы, которые отвергнуты:**
- *Внутреннее хранилище контейнера* — данные теряются при рестарте
- *S3/Cloudinary* — избыточно для текущего масштаба, внешняя зависимость
- *Хранение в БД (bytea)* — замедляет запросы, усложняет отдачу
- *Отдельный Nginx/MinIO* — избыточная сложность

### 2. Загрузка: Server Action с FormData

**Решение:** Создать отдельный Server Action `uploadImages` в новом файле `src/actions/upload-actions.ts`.

**Почему именно так:**
- Проект уже использует Server Actions ([`item-actions.ts`](src/actions/item-actions.ts))
- FormData нативно поддерживает файлы в браузере
- Не требует создания API Route
- Работает без дополнительной конфигурации
- Проще для клиента (вызывается как функция)

**Почему не API Route:**
- Лишний файл и маршрут
- Server Action уже работает в проекте
- Меньше boilerplate

### 3. Генерация имён файлов

**Формат:** `{timestamp}-{uuid}.{ext}`

Пример: `1701700000000-a1b2c3d4-e5f6-7890-abcd-ef1234567890.jpg`

**Реализация:**
- `Date.now()` — временная метка в миллисекундах
- `crypto.randomUUID()` — уникальный UUID v4
- Оригиналное расширение файла (из MIME-типа или имени)

**Почему:** Уникальность + сортировка по времени + читаемость

### 4. Валидация

#### Клиентская (в [`ItemForm`](src/components/ItemForm.tsx)):
- Тип файла: `.jpg`, `.jpeg`, `.png`, `.bmp`
- Размер: до 5 MB
- Количество: до 10 файлов
- Превью выбранных изображений перед загрузкой

#### Серверная (в Server Action):
- MIME-тип: `image/jpeg`, `image/png`, `image/bmp`
- Размер: до 5 MB (5 * 1024 * 1024 байт)
- Количество: до 10 файлов
- Магические байты (опционально, на будущее)

**Важно:** Серверная валидация обязательна — клиентскую можно обойти.

### 5. Изменения в конфигурации

#### `next.config.ts`:
- Добавить `serverFiles` или увеличить `serverActions.bodySizeLimit` для поддержки файлов до 50 MB (10 файлов × 5 MB)

```ts
const nextConfig: NextConfig = {
  output: 'standalone',
  serverActions: {
    bodySizeLimit: '50mb',
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};
```

#### `Dockerfile`:
- Создать директорию `public/uploads` в runner стадии
- Установить правильные права (пользователь `nextjs`)

#### `docker-compose.yml`:
- Добавить volume `uploads_data` для сервиса `app`
- Монтировать в `/app/public/uploads`

---

## Схема данных потока

```mermaid
sequenceDiagram
    participant User as Пользователь
    participant Form as ItemForm
    participant UploadAction as uploadImages
    participant FS as Файловая система
    participant CreateAction as createItem
    participant DB as PostgreSQL

    User->>Form: Выбирает файлы
    Form->>Form: Валидация клиента
    Form->>Form: Показывает превью
    User->>Form: Нажимает "Создать вещь"
    Form->>UploadAction: Вызывает uploadImages files
    UploadAction->>UploadAction: Валидация сервера
    UploadAction->>FS: Сохраняет файлы в public/uploads
    FS-->>UploadAction: Возвращает URL массив
    UploadAction-->>Form: Возвращает imageUrls
    Form->>CreateAction: Вызывает createItem с imageUrls
    CreateAction->>DB: Сохраняет Item с images String
    DB-->>CreateAction: Возвращает созданный Item
    CreateAction-->>Form: Возвращает Item
    Form-->>User: Редирект на страницу вещи
```

## Схема хранения

```
Docker Volume: uploads_data
  └── /app/public/uploads/
      ├── 1701700000000-a1b2c3d4-e5f6-7890-abcd-ef1234567890.jpg
      ├── 1701700001000-b2c3d4e5-f6a7-8901-bcde-f12345678901.png
      └── ...

URL доступ: http://localhost:3000/uploads/1701700000000-....jpg
```

---

## Подробный план реализации

### Шаг 1: Конфигурация Next.js
- **Файл:** [`next.config.ts`](next.config.ts)
- **Изменение:** Добавить `serverActions.bodySizeLimit: '50mb'`
- **Причина:** По умолчанию Next.js ограничивает размер тела Server Actions до 1MB

### Шаг 2: Конфигурация Docker
- **Файл:** [`Dockerfile`](Dockerfile)
- **Изменение:** В стадии `runner` создать директорию `public/uploads` с правами `nextjs:nodejs`
- **Файл:** [`docker-compose.yml`](docker-compose.yml)
- **Изменение:** Добавить volume `uploads_data` и примонтировать в `/app/public/uploads` для сервиса `app`

### Шаг 3: Server Action для загрузки
- **Файл:** `src/actions/upload-actions.ts` (новый)
- **Функция:** `uploadImages(files: FileList): Promise<string[]>`
- **Логика:**
  1. Валидация количества (до 10)
  2. Для каждого файла:
     - Валидация MIME-типа (`image/jpeg`, `image/png`, `image/bmp`)
     - Валидация размера (до 5MB)
     - Генерация имени файла (`{timestamp}-{uuid}.{ext}`)
     - Чтение файла как Buffer
     - Запись в `public/uploads/` через `fs.promises.writeFile`
     - Формирование URL (`/uploads/{filename}`)
  3. Возврат массива URL

### Шаг 4: Обновление ItemForm
- **Файл:** [`src/components/ItemForm.tsx`](src/components/ItemForm.tsx)
- **Изменения:**
  1. Заменить поля URL изображений на `<input type="file" multiple>` с drag-and-drop зоной
  2. Добавить состояние `selectedFiles: File[]` и `imagePreviewUrls: string[]`
  3. Добавить состояние `uploadedImageUrls: string[]`
  4. При выборе файлов — валидация на клиенте + создание превью через `URL.createObjectURL()`
  5. При отправке формы:
     - Сначала вызвать `uploadImages(selectedFiles)`
     - Полученные URL сохранить в `uploadedImageUrls`
     - Передать `uploadedImageUrls` в `createItem()`
  6. Очистка `URL.revokeObjectURL()` при размонтировании
  7. Индикатор прогресса загрузки

### Шаг 5: Обновление README.md
- **Файл:** [`README.md`](README.md)
- **Добавить:** Раздел о загрузке изображений, требования к Docker volume, ограничения файлов

---

## Файлы, которые будут созданы/изменены

| Файл | Действие | Описание |
|------|----------|----------|
| `next.config.ts` | Изменение | `serverActions.bodySizeLimit` |
| `Dockerfile` | Изменение | Создание `public/uploads` в runner |
| `docker-compose.yml` | Изменение | Volume для uploads |
| `src/actions/upload-actions.ts` | Создание | Server Action для загрузки |
| `src/components/ItemForm.tsx` | Изменение | Загрузка файлов вместо URL |
| `README.md` | Изменение | Документация |

## Риски и mitigation

| Риск | Влияние | Mitigation |
|------|---------|------------|
| Диск заполняется | Приложение не может сохранять файлы | Очистка неиспользуемых изображений при удалении Item (на будущее) |
| Конкурентные загрузки | Перекрытие файлов | UUID гарантирует уникальность имён |
| Злоумышленник загружает вредоносный файл | Безопасность | Валидация MIME-типа + размера на сервере |
| Volume не примонтирован | Ошибка записи | Проверка существования директории в action |

## Дальнейшее развитие (не в scope)

- Оптимизация изображений (сжатие, ресайз) — Sharp или类似
- Генерация миниатюр
- Удаление старых изображений при обновлении Item
- Миграция на S3 при росте нагрузки
- CDN для статики
