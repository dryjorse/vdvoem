# Вход через Google и Apple

Приложение получает у системы id-токен провайдера и отправляет его на `POST /auth/oauth`.
Сервер проверяет подпись токена по публичным ключам Google/Apple, издателя, срок и
получателя (наш client ID), затем:

1. ищет пользователя по id у провайдера (таблица `auth_identities`);
2. если не нашёл, ищет по email, **только если провайдер подтвердил email**, и привязывает вход к этому аккаунту (вход по паролю продолжает работать);
3. иначе создаёт нового пользователя без пароля. Если такой человек попробует войти по паролю, он увидит «Этот аккаунт создан через Google или Apple».

Без ключей ничего не падает: кнопка Google скрыта, пока в сборке нет Web client ID,
а сервер без `GOOGLE_CLIENT_IDS` отвечает «Вход через Google пока не настроен на сервере».
Кнопка Apple показывается только на iPhone.

## Google

В [Google Cloud Console](https://console.cloud.google.com/):

1. Создайте проект (или выберите существующий).
2. **Google Auth Platform → Branding / OAuth consent screen**: тип External, название «Вдвоём», email поддержки. Затем **Audience → Publish app** (для email и профиля проверка Google не нужна; в режиме Testing войти смогут только добавленные тестовые пользователи).
3. **Clients → Create client → Web application**. Redirect URI не нужны. Скопируйте Client ID (`…apps.googleusercontent.com`). Это главный ключ.
4. **Clients → Create client → Android**: package name `app.vdvoem`, SHA-1 сертификата подписи. Для APK из GitHub Actions это
   `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` (он же печатается в описании каждого релиза). Когда появится свой ключ подписи или Google Play, добавьте ещё один Android client с новым SHA-1. Этот client ID никуда прописывать не надо, Google проверяет его сам.
5. Для iPhone (когда будет сборка iOS): **Create client → iOS**, bundle ID `app.vdvoem`. Скопируйте его Client ID.

Куда прописать:

| Где | Переменная | Значение |
| --- | --- | --- |
| Render → vdvoem-api → Environment | `GOOGLE_CLIENT_IDS` | Web client ID (можно через запятую добавить iOS client ID) |
| GitHub → репозиторий → Settings → Secrets and variables → Actions → **Variables** | `GOOGLE_WEB_CLIENT_ID` | Web client ID (попадёт в APK как `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`) |
| Сборка iOS (EAS env или `.env`) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Web и iOS client ID; из iOS ID `app.config.ts` сам делает URL-схему |

После этого пересоберите APK (push в `main` или запуск workflow вручную).

Если кнопка есть, но после выбора аккаунта пишет «Вход через Google сейчас недоступен», почти всегда SHA-1 или package name в Android client не совпадают со сборкой.

## Apple

Sign in with Apple обязателен в App Store, если в приложении есть вход через Google.

1. Нужен платный аккаунт [Apple Developer](https://developer.apple.com/account).
2. **Certificates, Identifiers & Profiles → Identifiers → App ID `app.vdvoem` → Capabilities → Sign In with Apple**. При сборке через EAS это включается автоматически (в `app.config.ts` уже стоит `usesAppleSignIn: true`).
3. Серверу ключи Apple не нужны: он проверяет токен по открытым ключам Apple и сверяет получателя с bundle ID. `APPLE_CLIENT_IDS` на Render задавать только если bundle ID другой (по умолчанию `app.vdvoem`).

Apple отдаёт имя только при первом входе, поэтому приложение передаёт его серверу сразу. Email может быть скрытым адресом `@privaterelay.appleid.com`, это нормально.
