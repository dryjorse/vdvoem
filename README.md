# Вдвоём

Приложение для пар: счётчик дней вместе, статусы с анимированными персонажами, чат, а дальше совместный просмотр, звонки, виджеты и игры.

## Стек

| Часть | Технологии |
|---|---|
| Мобильное приложение (`apps/mobile`) | React Native 0.88 + Expo SDK 58 (новая архитектура), TypeScript, expo-router, Reanimated 4, react-native-svg, TanStack Query, Zustand, Socket.IO |
| Сервер (`apps/server`) | NestJS 12, PostgreSQL (Drizzle ORM), Socket.IO (+ Redis-адаптер для нескольких инстансов), JWT |
| Общий код (`packages/shared`) | Типы API и событий WebSocket, zod-схемы, расчёт дней |
| Звонки (следующий этап) | LiveKit (уже есть в `docker-compose.yml`) |

## Что уже работает

- Регистрация и вход: email + пароль, «Продолжить с Google» и «Продолжить с Apple» (ключи: [docs/social-login.md](docs/social-login.md)), токен в SecureStore.
- Связка пары: 6-значный код без похожих символов, ссылка `vdvoem.app/j/<код>`, мгновенное уведомление пригласившему, праздничный экран «Вы соединились».
- Главная: анимированный счётчик дней, прогресс до следующей сотни, статус партнёра, вопрос дня.
- Статусы: 8 настроений с анимированными персонажами из дизайна + свой текст; обновляются у партнёра в реальном времени.
- Чат: история с подгрузкой, оптимистичная отправка с повтором, защита от дублей, «печатает…», «в сети», отметки прочтения.
- Разделы «Смотреть» и «Игры» пока показывают превью того, что появится.

## Запуск

Нужны Node 22+, pnpm 10, Docker.

```bash
pnpm install
pnpm db:up                       # Postgres, Redis, LiveKit
cp apps/server/.env.example apps/server/.env
pnpm db:migrate
pnpm dev:server                  # http://localhost:3000
pnpm dev:mobile                  # Expo; телефон в той же Wi-Fi сети
```

Приложение само найдёт сервер по IP компьютера, на котором запущен Metro. Другой адрес можно задать через `EXPO_PUBLIC_API_URL`.

Так как дальше будут нативные модули (виджеты, PiP, CallKit), запускать лучше через dev build: `npx expo run:ios` / `npx expo run:android` или `eas build --profile development`.

## Тесты

```bash
pnpm test                                   # юнит-тесты
cd apps/server && pnpm test:e2e             # сквозной сценарий: регистрация → пара → статус → чат по WebSocket
pnpm typecheck
```

## Дальше по плану

1. Push-уведомления (Expo Notifications) о сообщениях и статусах.
2. Виджеты: WidgetKit (iOS) и Jetpack Glance (Android) со статусом партнёра и счётчиком дней.
3. Совместный просмотр: комнаты, синхронизация плеера, интро со шторкой, PiP.
4. Аудио- и видеозвонки через LiveKit + CallKit / ConnectionService.
5. Игры для двоих, вход по номеру телефона.
6. Персонажи на Rive (компонент `Mood` уже изолирован под замену).
