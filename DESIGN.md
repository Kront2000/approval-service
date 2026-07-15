# Approval Service — Design Document

## 1. Обзор системы

**Approval Service** — это микросервис для управления процессом согласования контента перед публикацией. Сервис обеспечивает создание, отслеживание и фиксирование решений по заявкам на согласование контента.

### Границы сервиса

**Зона ответственности:**
- Управление заявками на согласование
- Фиксирование решений (одобрение, отклонение, отмена)
- Ведение истории всех действий
- Разделение доступа по рабочим пространствам
- Базовая валидация и контроль целостности

**Не входит в зону ответственности:**
- Аутентификация и авторизация пользователей (mock-реализация)
- Хранение самого контента (publications, scenarios и т.д.)
- Отправка уведомлений о решениях
- Интеграция с системой публикации

## 2. Модель данных

### 2.1 Основные сущности

#### ApprovalRequest (Заявка на согласование)

```prisma
model ApprovalRequest {
  id              String        @id @default(uuid())              # Уникальный ID заявки
  workspaceId     String        @map("workspace_id")              # ID рабочего пространства
  sourceType      String        @map("source_type")               # Тип контента: publication|scenario|edit|external
  sourceId        String        @map("source_id")                 # ID контента в исходной системе
  title           String                                          # Название заявки
  description     String?       @map("description")               # Описание/комментарий
  reviewerUserIds String[]      @map("reviewer_user_ids")         # IDs рецензентов
  status          RequestStatus @default(PENDING)                 # Статус: PENDING|APPROVED|REJECTED|CANCELLED
  idempotencyKey  String?       @unique @map("idempotency_key")  # Ключ для идемпотентности (SHA-256 хеш запроса)
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")
  events          ApprovalEvent[]                                  # История изменений
  
  @@index([workspaceId])                                           # Индекс для быстрого поиска по workspace
  @@map("approval_requests")
}

enum RequestStatus {
  PENDING      # Ожидает решения
  APPROVED     # Одобрено
  REJECTED     # Отклонено
  CANCELLED    # Отменено
}
```

#### ApprovalEvent (История действий)

```prisma
model ApprovalEvent {
  id          String   @id @default(uuid())              # Уникальный ID события
  requestId   String   @map("request_id")                # Ссылка на заявку
  workspaceId String   @map("workspace_id")              # ID workspace (для быстрого поиска)
  actorUserId String   @map("actor_user_id")             # ID пользователя, выполнившего действие
  action      String                                     # Тип действия: CREATE|APPROVED|REJECTED|CANCELLED
  payload     Json?                                      # Дополнительные данные (comment, reason и т.д.)
  createdAt   DateTime @default(now()) @map("created_at")
  
  request     ApprovalRequest @relation(fields: [requestId], references: [id], onDelete: Cascade)
  
  @@map("approval_events")
}
```

### 2.2 Диаграмма ER

```
┌─────────────────────────────┐
│    ApprovalRequest          │
├─────────────────────────────┤
│ id (UUID, PK)               │
│ workspaceId (FK)            │
│ sourceType (String)         │
│ sourceId (String)           │
│ title (String)              │
│ description (String?)       │
│ reviewerUserIds (String[])  │
│ status (Enum)               │
│ idempotencyKey (Unique?)    │
│ createdAt (DateTime)        │
│ updatedAt (DateTime)        │
└─────────────────────────────┘
         │
         │ 1:N
         ▼
┌─────────────────────────────┐
│    ApprovalEvent            │
├─────────────────────────────┤
│ id (UUID, PK)               │
│ requestId (FK)              │
│ workspaceId (String)        │
│ actorUserId (String)        │
│ action (String)             │
│ payload (JSON)              │
│ createdAt (DateTime)        │
└─────────────────────────────┘
```

### 2.3 Жизненный цикл заявки

```
                    ┌──────────┐
                    │ PENDING  │◄─────────────────┐
                    └────┬─────┘                  │
                         │                       │
          ┌──────────────┼──────────────┐        │
          │              │              │        │
          ▼              ▼              ▼        │
      ┌────────┐  ┌─────────┐  ┌────────────┐  │
      │APPROVED│  │REJECTED │  │ CANCELLED  │──┤ (не может вернуться)
      └────────┘  └─────────┘  └────────────┘  │
                                                 │
                         (финальное состояние)──┘

Правила:
  • Начальное состояние: PENDING
  • Финальные состояния: APPROVED, REJECTED, CANCELLED
  • Из финального состояния переход невозможен (immutable)
  • Только из PENDING можно перейти в финальное состояние
```

## 3. HTTP API

### 3.1 Эндпоинты

| Method | Path | Permission | Описание |
|--------|------|-----------|---------|
| GET | `/health` | - | Проверка статуса сервиса |
| GET | `/ready` | - | Проверка готовности (БД доступна) |
| POST | `/api/v1/workspaces/{ws_id}/approval-requests` | `approval:create` | Создать заявку |
| GET | `/api/v1/workspaces/{ws_id}/approval-requests` | `approval:read` | Получить список заявок |
| GET | `/api/v1/workspaces/{ws_id}/approval-requests/{req_id}` | `approval:read` | Получить деталь заявки |
| POST | `/api/v1/workspaces/{ws_id}/approval-requests/{req_id}/approve` | `approval:decide` | Одобрить |
| POST | `/api/v1/workspaces/{ws_id}/approval-requests/{req_id}/reject` | `approval:decide` | Отклонить |
| POST | `/api/v1/workspaces/{ws_id}/approval-requests/{req_id}/cancel` | `approval:cancel` | Отменить |

### 3.2 Форматы запросов/ответов

#### POST /approval-requests (Создание)

**Request:**
```json
{
  "sourceType": "publication",              // publication|scenario|edit|external
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "description": "Needs final approval",    // опционально
  "reviewerUserIds": ["usr_1", "usr_2"]
}
```

**Response (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "workspaceId": "ws_001",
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

#### GET /approval-requests (Список)

**Response (200 OK):**
```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "workspaceId": "ws_001",
    "sourceType": "publication",
    "sourceId": "pub_123",
    "title": "Draft 1",
    "status": "PENDING",
    "createdAt": "2024-07-15T10:30:00Z",
    "updatedAt": "2024-07-15T10:30:00Z"
  }
]
```

**Сортировка:** По `createdAt DESC` (новые сверху)

#### GET /approval-requests/{id} (Деталь с историей)

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "workspaceId": "ws_001",
  "sourceType": "publication",
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "description": "Needs final approval",
  "reviewerUserIds": ["usr_1", "usr_2"],
  "status": "PENDING",
  "createdAt": "2024-07-15T10:30:00Z",
  "updatedAt": "2024-07-15T10:30:00Z",
  "events": [
    {
      "id": "evt_001",
      "requestId": "550e8400-e29b-41d4-a716-446655440000",
      "workspaceId": "ws_001",
      "actorUserId": "usr_123",
      "action": "CREATE",
      "payload": {
        "title": "Instagram reel draft",
        "sourceType": "publication",
        "sourceId": "pub_123"
      },
      "createdAt": "2024-07-15T10:30:00Z"
    }
  ]
}
```

#### POST /approve (Одобрение)

**Request:**
```json
{
  "comment": "Looks good to publish"  // опционально
}
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "APPROVED",
  "updatedAt": "2024-07-15T11:45:00Z",
  "...": "другие поля..."
}
```

#### POST /reject (Отклонение)

**Request:**
```json
{
  "reason": "Brand tone is wrong"  // обязательно
}
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "REJECTED",
  "updatedAt": "2024-07-15T11:45:00Z",
  "...": "другие поля..."
}
```

#### POST /cancel (Отмена)

**Request:**
```json
{
  "reason": "Content was removed"  // опционально
}
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "CANCELLED",
  "updatedAt": "2024-07-15T11:45:00Z",
  "...": "другие поля..."
}
```

## 4. Обработка повторов (Idempotency)

### Проблема
Сетевые сбои могут привести к дублированию заявок: клиент отправляет запрос дважды, оба создают записи в БД.

### Решение

**Алгоритм:**

1. **Вычисление хеша** при создании заявки:
   ```typescript
   const sortedBody = JSON.stringify(req.body, Object.keys(req.body).sort());
   const requestHash = crypto
     .createHash('sha256')
     .update(`${workspace_id}:${sortedBody}`)
     .digest('hex');
   ```

2. **Проверка дубликата** в течение **10 секунд**:
   ```sql
   SELECT * FROM approval_requests 
   WHERE workspaceId = ? 
   AND idempotencyKey = ? 
   AND createdAt >= (now() - interval '10 seconds')
   ```

3. **Возвращение существующей заявки** (200 OK) вместо ошибки дубликата

**Пример:**

```
Запрос 1: POST /workspace/ws_1/approval-requests → 201 Created (создана)
Запрос 1 (повтор): POST /workspace/ws_1/approval-requests → 200 OK (вернута существующая)
```

### Ограничения

- ⏱️ Окно идемпотентности: **10 секунд**
- 🔒 Идемпотентность работает только для **создания** заявок
- 📍 Привязана к паре `(workspace_id, request_hash)`
- ✅ Обеспечивает at-most-once семантику для создания

## 5. Управление доступом

### 5.1 Разделение по workspace'ам

**Правило**: Данные одного workspace не должны быть доступны из другого.

**Реализация:**

```typescript
// 1. Проверка в middleware
const urlWorkspaceId = req.params.workspace_id;
if (urlWorkspaceId !== req.user.workspaceId) {
  res.status(403).json({ error: 'Forbidden' });
}

// 2. Фильтр в запросах к БД
const request = await prisma.approvalRequest.findFirst({
  where: {
    id: request_id,
    workspaceId: workspace_id  // ← дополнительная проверка
  }
});
```

**Преимущества:**
- 🔒 Двойная проверка (в middleware + в БД)
- 📊 Быстрая индексация по workspaceId
- 🛡️ Защита от SQL injection через Prisma

### 5.2 Управление разрешениями (Permissions)

**Модель ролей:**

| Permission | Действие |
|-----------|----------|
| `approval:read` | Чтение заявок |
| `approval:create` | Создание заявок |
| `approval:decide` | Одобрение/отклонение |
| `approval:cancel` | Отмена заявок |

**Проверка в middleware:**

```typescript
export const authMiddleware = (requiredPermission?: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    // 1. Извлечение данных из заголовков
    const userId = req.header("X-User-Id");
    const workspaceId = req.header("X-Workspace-Id");
    const permissionsHeader = req.header("X-Permissions");

    // 2. Валидация наличия заголовков
    if (!userId || !workspaceId || !permissionsHeader) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // 3. Парсинг разрешений
    const permissions = permissionsHeader.split(',').map(p => p.trim());

    // 4. Проверка разрешения (если требуется)
    if (requiredPermission && !permissions.includes(requiredPermission)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    req.user = { id: userId, workspaceId, permissions };
    next();
  };
};
```

## 6. События и интеграция

### 6.1 Система событий

Каждое действие генерирует событие в таблице `ApprovalEvent`:

```json
{
  "id": "evt_uuid",
  "requestId": "req_uuid",
  "workspaceId": "ws_uuid",
  "actorUserId": "usr_uuid",
  "action": "CREATE|APPROVED|REJECTED|CANCELLED",
  "payload": {
    "// зависит от действия"
  },
  "createdAt": "2024-07-15T10:30:00Z"
}
```

### 6.2 Типы событий

#### CREATE — Создание заявки

```json
{
  "action": "CREATE",
  "payload": {
    "title": "Instagram reel draft",
    "sourceType": "publication",
    "sourceId": "pub_123"
  }
}
```

#### APPROVED — Одобрение

```json
{
  "action": "APPROVED",
  "payload": "Looks good to publish"
}
```

#### REJECTED — Отклонение

```json
{
  "action": "REJECTED",
  "payload": "Brand tone is wrong"
}
```

#### CANCELLED — Отмена

```json
{
  "action": "CANCELLED",
  "payload": "Content was removed"
}
```

### 6.3 Публикация событий (будущая интеграция)

События можно публиковать в:

- **Message Queue** (RabbitMQ, Kafka)
  ```typescript
  await messageQueue.publish('approval-events', event);
  ```

- **Event Bus** (Redis PubSub)
  ```typescript
  await redis.publish('approval-events', JSON.stringify(event));
  ```

- **Webhook** (для внешних сервисов)
  ```typescript
  await webhookService.notify('approval-events', event);
  ```

## 7. Безопасность

### 7.1 Защита данных

| Угроза | Решение |
|--------|---------|
| SQL Injection | Prisma ORM (параметризованные запросы) |
| XSS | JSON responses, без HTML |
| CSRF | State-less API, stateless auth |
| Unauthorized Access | Mock-auth middleware, workspace validation |
| Data Leak | Фильтрация чувствительных данных |

### 7.2 Скрытие чувствительных данных

**В ответах, логах и событиях НЕ попадают:**
- ❌ Секреты и токены
- ❌ Email адреса
- ❌ Storage keys
- ❌ Signed URLs
- ❌ Provider URLs
- ❌ Сырые provider payloads

**Пример:** Если клиент пошлет email в payload, он будет храниться в `sourceId`, но не должен попадать в логи:

```typescript
// ❌ Неправильно
console.log('Created request:', request);  // может содержать email

// ✅ Правильно
console.log('Created request ID:', request.id);  // логируем только ID
```

### 7.3 Аутентификация

**Текущая реализация** (mock для разработки):
- Headers: `X-User-Id`, `X-Workspace-Id`, `X-Permissions`
- Без криптографической верификации
- Подходит только для локального тестирования

**Для production:**
```typescript
// JWT или OAuth2 вместо mock-headers
const token = req.header('Authorization')?.replace('Bearer ', '');
const decoded = jwt.verify(token, process.env.JWT_SECRET);
req.user = decoded;
```

## 8. Обработка ошибок

### Коды ответов

| Код | Сценарий | Пример |
|-----|----------|--------|
| 200 | Успешный запрос (GET, POST) | Получена заявка, одобрена |
| 201 | Ресурс создан | Создана новая заявка |
| 400 | Некорректный запрос | Отсутствует обязательное поле |
| 401 | Не авторизован | Отсутствуют заголовки auth |
| 403 | Нет доступа | Нет разрешения, другой workspace |
| 404 | Ресурс не найден | Заявка не существует |
| 500 | Ошибка сервера | Ошибка БД, неожиданное исключение |

### Примеры ошибок

**400 Bad Request — Missing fields:**
```json
{ "error": "Missing required fields" }
```

**401 Unauthorized:**
```json
{ "error": "Unauthorized. Missing mock auth headers" }
```

**403 Forbidden — Wrong workspace:**
```json
{ "error": "Forbidden. You do not have access to this workspace" }
```

**403 Forbidden — Missing permission:**
```json
{ "error": "Forbidden. Missing permission: approval:decide" }
```

**404 Not Found:**
```json
{ "error": "Approval request not found in this workspace" }
```

**400 Bad Request — Terminal state:**
```json
{
  "error": "Cannot change status. Request is already in terminal state: APPROVED"
}
```

## 9. Производительность

### Индексирование

```sql
-- Быстрый поиск заявок по workspace
CREATE INDEX approval_requests_workspace_id_idx 
ON approval_requests(workspace_id);

-- Уникальность ключа идемпотентности
CREATE UNIQUE INDEX approval_requests_idempotency_key_key 
ON approval_requests(idempotency_key);
```

### Оптимизация запросов

```typescript
// ✅ Правильно — находит заявку за O(1) с индексом
const request = await prisma.approvalRequest.findFirst({
  where: {
    id: request_id,
    workspaceId: workspace_id  // индекс
  }
});

// ❌ Неправильно — полное сканирование таблицы
const requests = await prisma.approvalRequest.findMany({
  where: { sourceId: source_id }  // нет индекса
});
```

### Транзакции

Для обеспечения consistency:

```typescript
const result = await prisma.$transaction(async (tx) => {
  // 1. Обновление заявки
  const updated = await tx.approvalRequest.update({...});
  
  // 2. Создание события
  await tx.approvalEvent.create({...});
  
  // Оба запроса выполняются атомарно
  return updated;
});
```

## 10. Тестирование

### Стратегия тестирования

```
Unit Tests (отдельные функции)
  └─ Валидация данных

Integration Tests (API endpoints)
  ├─ Создание заявок
  ├─ Получение списка
  ├─ Одобрение/отклонение
  ├─ Разделение по workspace
  └─ Идемпотентность

E2E Tests (полный workflow)
  └─ [можно добавить]
```

### Примеры тестов

```typescript
describe('POST /approval-requests', () => {
  it('should create request with valid data', async () => {
    const response = await request(app)
      .post('/api/v1/workspaces/ws_1/approval-requests')
      .set('X-User-Id', 'usr_1')
      .set('X-Workspace-Id', 'ws_1')
      .set('X-Permissions', 'approval:create')
      .send({
        sourceType: 'publication',
        sourceId: 'pub_123',
        title: 'Test',
        reviewerUserIds: ['usr_2']
      });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('PENDING');
  });

  it('should prevent workspace crossover', async () => {
    const response = await request(app)
      .post('/api/v1/workspaces/ws_1/approval-requests')
      .set('X-User-Id', 'usr_1')
      .set('X-Workspace-Id', 'ws_2')  // ← другой workspace
      .set('X-Permissions', 'approval:create')
      .send({...});

    expect(response.status).toBe(403);
  });
});
```

## 11. Развертывание

### Docker & Docker Compose

```yaml
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: approval_service
      POSTGRES_PASSWORD: prisma

  server:
    build: .
    ports:
      - '3000:3000'
    depends_on:
      postgres:
        condition: service_healthy
```

### Миграции при запуске

```dockerfile
CMD ["sh", "-c", "npm run db:deploy && npm run dev"]
```

## 12. Мониторинг и логирование

### Health Checks

```bash
# Статус
GET /health → {"status": "ok"}

# Готовность (БД доступна)
GET /ready → {"status": "ready"}
```

### Логирование ошибок

```typescript
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('INTERNAL ERROR:', err);
  
  res.status(500).json({
    error: 'Internal server error',
    message: 'Something went wrong'
  });
});
```

## 13. Известные ограничения и улучшения

### Текущие ограничения

- 🟡 Mock-аутентификация через заголовки (только для разработки)
- 🟡 Окно идемпотентности фиксировано (10 сек)
- 🟡 Нет поддержки soft-delete
- 🟡 События хранятся только в БД (нет интеграции с очередями)
- 🟡 Нет пагинации при получении списка заявок

### Рекомендации для production

- ✅ Интегрировать JWT/OAuth2
- ✅ Добавить пагинацию и фильтрацию (GET /requests?page=1&limit=50)
- ✅ Публиковать события в Kafka/RabbitMQ
- ✅ Добавить логирование в ELK/Datadog
- ✅ Настроить мониторинг и алерты
- ✅ Добавить rate limiting
- ✅ Использовать PostgreSQL connection pool
- ✅ Добавить кеширование (Redis)

## 14. Архитектурные решения

### Выбор технологий

| Компонент | Выбор | Причина |
|-----------|-------|--------|
| Framework | Express.js | Простота, скорость разработки |
| ORM | Prisma | Type-safe, миграции, хороший DX |
| DB | PostgreSQL | ACID, надежность, JSON support |
| Testing | Jest | Популярный, хороший DX |
| Container | Docker | Стандартизация, воспроизводимость |

### Причины архитектурных решений

1. **Микросервис** — изоляция, масштабируемость, независимый деплой
2. **REST API** — простота, стандартизация, кэшируемость
3. **Event Sourcing** (через ApprovalEvent) — audit trail, возможность replay
4. **Workspace isolation** — безопасность, multi-tenancy
5. **Idempotency** — надежность при сетевых ошибках

---

**Версия документа:** 1.0  
**Дата обновления:** 2024-07-15  
**Автор:** Kront2000
