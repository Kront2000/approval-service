# Approval Service

Backend-сервис для управления процессом согласования контента перед публикацией.

## Описание

**Approval Service** — это микросервис, который обеспечивает управление заявками на согласование контента. Сервис позволяет создавать заявки, получать их список, просматривать детали и фиксировать итоговые решения (одобрение, отклонение, отмена).

### Основные возможности

- ✅ Создание заявок на согласование контента
- ✅ Просмотр списка заявок в рабочем пространстве
- ✅ Получение деталей отдельной заявки с историей изменений
- ✅ Одобрение, отклонение и отмена заявок
- ✅ Предотвращение дублирования запросов (идемпотентность)
- ✅ Разделение доступа по рабочим пространствам
- ✅ Ведение полной истории всех действий (события)
- ✅ Базовая аутентификация через заголовки

## Технологический стек

- **Runtime**: Node.js 22+
- **Framework**: Express.js 5.x
- **Language**: TypeScript
- **Database**: PostgreSQL 15+
- **ORM**: Prisma 7.x
- **Testing**: Jest + Supertest
- **Container**: Docker + Docker Compose

## Структура проекта

```
approval-service/
├── src/
│   ├── app.ts                 # Инициализация Express приложения
│   ├── controllers/
│   │   └── approval.controllers.ts    # Бизнес-логика endpoints
│   ├── lib/
│   │   └── prisma.ts          # Конфигурация подключения к БД
│   └── middleware/
│       ├── authMiddleware.ts  # Аутентификация и авторизация
│       └── index.ts
├── prisma/
│   ├── schema.prisma          # Схема БД
│   └── migrations/            # Миграции БД
├── tests/
│   ├── setup.ts               # Настройка тестового окружения
│   └── tests/
│       └── approval.test.ts   # Интеграционные тесты
├── index.ts                   # Точка входа приложения
├── package.json
├── tsconfig.json
├── jest.config.ts
├── Dockerfile                 # Docker образ
├── docker-compose.yml         # Оркестрация контейнеров
├── .env.prod                  # Production конфиг
├── .env.test                  # Test конфиг
└── README.md
```

## Установка и запуск

### Предварительные требования

- Node.js 22+
- Docker и Docker Compose
- PostgreSQL 15+ (или использование Docker)

### Локальный запуск с Docker Compose

**1. Клонируйте репозиторий:**

```bash
git clone https://github.com/Kront2000/approval-service.git
cd approval-service
```

**2. Запустите сервис:**

```bash
docker-compose up -d
```

Это запустит:
- PostgreSQL базу данных (порт 5432)
- Тестовую БД для тестирования (порт 5433)
- Backend сервис (порт 3000)

**3. Проверьте работу:**

```bash
curl http://localhost:3000/health
# Ответ: {"status":"ok"}

curl http://localhost:3000/ready
# Ответ: {"status":"ready"}
```

### Локальный запуск без Docker

**1. Установите зависимости:**

```bash
npm ci
```

**2. Запустите PostgreSQL:**

```bash
# Убедитесь, что PostgreSQL запущен на localhost:5432
# или обновите DATABASE_URL в .env.prod
```

**3. Создайте файл `.env.prod`:**

```bash
cp .env.prod.example .env.prod  # если существует
# или создайте с содержимым:
DATABASE_URL=postgresql://postgres:prisma@localhost:5432/approval_service
PORT=3000
NODE_ENV=production
```

**4. Выполните миграции:**

```bash
npm run db:deploy
```

**5. Запустите сервис:**

```bash
npm run dev
```

Сервис будет доступен на `http://localhost:3000`

## API Endpoints

### Health Check

```bash
# Проверка статуса сервиса
GET /health
# Ответ: 200 OK
# {"status": "ok"}

# Проверка готовности (БД доступна)
GET /ready
# Ответ: 200 OK
# {"status": "ready"}
```

### Управление заявками

#### 1. Создать заявку на согласование

```bash
POST /api/v1/workspaces/{workspace_id}/approval-requests

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:create

Body:
{
  "sourceType": "publication",  # publication | scenario | edit | external
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "description": "Needs final approval",
  "reviewerUserIds": ["usr_1", "usr_2"]
}

Response: 201 Created
{
  "id": "req_uuid",
  "workspaceId": "workspace_456",
  "sourceType": "publication",
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "description": "Needs final approval",
  "reviewerUserIds": ["usr_1", "usr_2"],
  "status": "PENDING",
  "createdAt": "2024-07-15T10:30:00Z",
  "updatedAt": "2024-07-15T10:30:00Z"
}
```

#### 2. Получить список заявок в workspace

```bash
GET /api/v1/workspaces/{workspace_id}/approval-requests

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:read

Response: 200 OK
[
  {
    "id": "req_uuid_1",
    "workspaceId": "workspace_456",
    "title": "Draft 1",
    "status": "PENDING",
    "createdAt": "2024-07-15T10:30:00Z",
    ...
  },
  {
    "id": "req_uuid_2",
    "workspaceId": "workspace_456",
    "title": "Draft 2",
    "status": "APPROVED",
    "createdAt": "2024-07-15T09:15:00Z",
    ...
  }
]
```

#### 3. Получить одну заявку

```bash
GET /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:read

Response: 200 OK
{
  "id": "req_uuid",
  "workspaceId": "workspace_456",
  "sourceType": "publication",
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "status": "PENDING",
  "createdAt": "2024-07-15T10:30:00Z",
  "updatedAt": "2024-07-15T10:30:00Z",
  "events": [
    {
      "id": "evt_uuid_1",
      "requestId": "req_uuid",
      "actorUserId": "usr_123",
      "action": "CREATE",
      "payload": {"title": "Instagram reel draft", "sourceType": "publication", "sourceId": "pub_123"},
      "createdAt": "2024-07-15T10:30:00Z"
    }
  ]
}
```

#### 4. Одобрить заявку

```bash
POST /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/approve

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:decide

Body (опционально):
{
  "comment": "Looks good to publish"
}

Response: 200 OK
{
  "id": "req_uuid",
  "status": "APPROVED",
  "updatedAt": "2024-07-15T11:45:00Z",
  ...
}
```

#### 5. Отклонить заявку

```bash
POST /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/reject

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:decide

Body (обязательно):
{
  "reason": "Brand tone is wrong"
}

Response: 200 OK
{
  "id": "req_uuid",
  "status": "REJECTED",
  "updatedAt": "2024-07-15T11:45:00Z",
  ...
}
```

#### 6. Отменить заявку

```bash
POST /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/cancel

Headers:
  X-User-Id: usr_123
  X-Workspace-Id: workspace_456
  X-Permissions: approval:cancel

Body (опционально):
{
  "reason": "Content was removed"
}

Response: 200 OK
{
  "id": "req_uuid",
  "status": "CANCELLED",
  "updatedAt": "2024-07-15T11:45:00Z",
  ...
}
```

## Аутентификация

Сервис использует **mock-аутентификацию** через HTTP-заголовки (подходит для локальной разработки).

### Требуемые заголовки

```
X-User-Id: <user_identifier>          # ID текущего пользователя
X-Workspace-Id: <workspace_identifier> # ID рабочего пространства
X-Permissions: <comma_separated_list>  # Список разрешений
```

### Доступные разрешения (permissions)

| Permission | Действие |
|-----------|----------|
| `approval:read` | Чтение заявок |
| `approval:create` | Создание заявок |
| `approval:decide` | Одобрение/отклонение заявок |
| `approval:cancel` | Отмена заявок |

### Пример запроса с заголовками

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/ws_123/approval-requests \
  -H "X-User-Id: usr_456" \
  -H "X-Workspace-Id: ws_123" \
  -H "X-Permissions: approval:create" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceType": "publication",
    "sourceId": "pub_789",
    "title": "New post",
    "description": "Review needed",
    "reviewerUserIds": ["usr_1"]
  }'
```

## Тестирование

### Запуск тестов

```bash
# Запустить все тесты один раз
npm test

# Запустить тесты в режиме наблюдения
npm run test:watch
```

### Структура тестов

Тесты находятся в `tests/tests/approval.test.ts` и покрывают:

- ✅ Health check endpoints (`/health`, `/ready`)
- ✅ Создание заявок
- ✅ Получение списка и деталей заявок
- ✅ Одобрение заявок
- ✅ Отклонение заявок
- ✅ Отмену заявок

### Запуск тестов с Docker

```bash
docker-compose exec server npm test
```

## Переменные окружения

### .env.prod (Production)

```env
DATABASE_URL=postgresql://postgres:prisma@postgres_db:5432/approval_service
PORT=3000
NODE_ENV=production
```

### .env.test (Testing)

```env
DATABASE_URL=postgresql://admin_test:password123_test@localhost:5433/approval_service_test
NODE_ENV=test
```

## Миграции БД

Миграции управляются через **Prisma Migrate**.

### Выполнить все миграции

```bash
npm run db:deploy
```

### Создать новую миграцию

```bash
npx prisma migrate dev --name <migration_name>
```

### Просмотреть статус миграций

```bash
npx prisma migrate status
```

## Логирование и мониторинг

### Логи приложения

Сервис выводит логи в консоль:

```bash
# При запуске
Approval service is running on port 3000

# При ошибке
INTERNAL ERROR: [error details]
```

### Health проверки

```bash
# Готовность к работе
curl http://localhost:3000/health

# Готовность к обслуживанию запросов
curl http://localhost:3000/ready
```

## Безопасность

### Защита данных

- ✅ **Workspace isolation**: Данные одного workspace недоступны из другого
- ✅ **Идемпотентность**: Повторные запросы не создают дубли (проверка по хешу в течение 10 сек)
- ✅ **Immutability**: Финальные статусы (APPROVED, REJECTED, CANCELLED) не могут быть изменены
- ✅ **Audit trail**: Все действия логируются в таблицу `approval_events`

### Скрытие чувствительных данных

Сервис гарантирует, что в ответах, логах и событиях **не попадают**:
- ❌ Секреты и токены
- ❌ Email адреса
- ❌ Storage keys и signed URLs
- ❌ Provider URLs
- ❌ Сырые provider payloads

## Примеры использования

### cURL

```bash
# Создать заявку
curl -X POST http://localhost:3000/api/v1/workspaces/ws_001/approval-requests \
  -H "Content-Type: application/json" \
  -H "X-User-Id: user_001" \
  -H "X-Workspace-Id: ws_001" \
  -H "X-Permissions: approval:create" \
  -d '{
    "sourceType": "publication",
    "sourceId": "pub_001",
    "title": "Marketing Post",
    "description": "Spring campaign",
    "reviewerUserIds": ["reviewer_001"]
  }'

# Получить список заявок
curl -H "X-User-Id: user_001" \
  -H "X-Workspace-Id: ws_001" \
  -H "X-Permissions: approval:read" \
  http://localhost:3000/api/v1/workspaces/ws_001/approval-requests

# Одобрить заявку
curl -X POST http://localhost:3000/api/v1/workspaces/ws_001/approval-requests/req_123/approve \
  -H "Content-Type: application/json" \
  -H "X-User-Id: reviewer_001" \
  -H "X-Workspace-Id: ws_001" \
  -H "X-Permissions: approval:decide" \
  -d '{"comment": "Approved"}'
```

### JavaScript/TypeScript

```typescript
const response = await fetch(
  'http://localhost:3000/api/v1/workspaces/ws_001/approval-requests',
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'user_001',
      'X-Workspace-Id': 'ws_001',
      'X-Permissions': 'approval:create'
    },
    body: JSON.stringify({
      sourceType: 'publication',
      sourceId: 'pub_001',
      title: 'New Content',
      description: 'Review needed',
      reviewerUserIds: ['reviewer_001']
    })
  }
);

const result = await response.json();
console.log(result);
```

## Troubleshooting

### Сервис не запускается

```bash
# Проверьте, что PostgreSQL доступна
psql postgresql://postgres:prisma@localhost:5432/approval_service

# Проверьте переменные окружения
cat .env.prod

# Просмотрите логи Docker
docker-compose logs server
```

### Тесты не запускаются

```bash
# Убедитесь, что тестовая БД запущена
docker-compose up -d db_test

# Проверьте подключение к тестовой БД
psql postgresql://admin_test:password123_test@localhost:5433/approval_service_test

# Очистите cache Jest
npm test -- --clearCache
```

### Ошибка базы данных

```bash
# Переустановите миграции
docker-compose exec server npm run db:deploy

# Или полностью пересоздайте контейнер БД
docker-compose down -v
docker-compose up -d
```

## Разработка

### Запуск в режиме разработки с горячей перезагрузкой

```bash
npm run dev
```

Изменения в файлах автоматически перезагружают сервер благодаря **nodemon**.

### Структура кода

- **Controllers** (`src/controllers/`) — обработка HTTP запросов, валидация
- **Middleware** (`src/middleware/`) — аутентификация, авторизация
- **Lib** (`src/lib/`) — утилиты и конфиги (подключение БД)
- **App** (`src/app.ts`) — маршруты и инициализация Express

## Производительность

- ✅ Индексы БД на часто используемых полях
- ✅ Транзакции для атомарности операций
- ✅ Идемпотентность запросов (предотвращение обработки дубликатов)
- ✅ Кешируемые заголовки для health checks

## Лицензия

ISC

## Автор

Kront2000

## Контакты

Для вопросов и предложений откройте issue на GitHub.

---

**Последнее обновление**: 2024-07-15
