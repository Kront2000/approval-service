# approval-service — Сервис согласования контента

Бэкенд-сервис для управления процессом согласования контента (публикаций, сценариев, материалов) перед его публикацией. Проект реализован на стеке **Node.js + Express + TypeScript + Prisma ORM + PostgreSQL**.

---

## Быстрый запуск (Docker Compose)
Самый простой способ запустить сервис и базу данных локально — использовать Docker.
1. **Запуск сервиса и базы данных:**
   ```
   docker-compose up --build
   ```
Это автоматически поднимет контейнер с PostgreSQL, применит миграции базы данных (npm run db:deploy) и запустит сервер на порту 3000.
Проверка работоспособности:
- Health check: GET http://localhost:3000/health
- Readiness check: GET http://localhost:3000/ready

## Запуск тестов
Для тестов используется выделенная база данных db_test на порту 5433 (настраивается через .env.test).
Убедитесь, что тестовый контейнер БД запущен (входит в состав docker-compose up).
Запустите тесты локально:
```
npm run test
```

## Аутентификация и авторизация
Для локального тестирования и выполнения требований задания реализована легковесная Auth-заглушка на основе HTTP-заголовков. Каждый запрос к защищенным API ```(/api/v1/...)``` должен содержать три обязательных заголовка:
- ```X-Workspace-Id``` — идентификатор рабочего пространства (обеспечивает изоляцию данных).
- ```X-User-Id``` — идентификатор текущего пользователя.
- ```X-User-Actions``` — список разрешенных действий через запятую.
- ```X-Permissions``` - Доступные действия: ```approval:read```,```approval:create```,```approval:decide```,```approval:cancel```
Если заголовки отсутствуют или у пользователя нет требуемого действия для эндпоинта, сервис вернет 401 Unauthorized или 403 Forbidden.

| Метод | Эндпоинт | Требуемое действие | Описание |
|-------|--------|----------|--------|
| GET | /health | Нет | Проверка жизнеспособности приложения |
| GET | /ready | Нет | Проверка готовности к приему трафика |
| POST | /api/v1/workspaces/{workspace_id}/approval-requests | approval:create | Создать новую заявку на согласование |
| GET | /api/v1/workspaces/{workspace_id}/approval-requests | approval:read | Получить список заявок воркспейса |
| GET | /api/v1/workspaces/{workspace_id}/approval-requests/{request_id} | approval:read | Получить детальную информацию по одной заявке |
| POST | /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/approve | approval:decide | Утвердить заявку |
| POST | /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/reject | approval:decide | Отклонить заявку |
| POST | /api/v1/workspaces/{workspace_id}/approval-requests/{request_id}/cancel | approval:cancel | Отменить заявку |

Пример тела запроса при создании заявки (POST):
```
{
  "sourceType": "publication",
  "sourceId": "pub_123",
  "title": "Instagram reel draft",
  "description": "Needs final approval",
  "reviewerUserIds": ["usr_1", "usr_2"]
}
```
  
