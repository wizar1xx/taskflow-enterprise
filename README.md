# TaskFlow Enterprise — Full-Stack Task & Security Workspace

🚀 **Live Demo:** [https://taskflow-enterprise-qoy8.onrender.com](https://taskflow-enterprise-qoy8.onrender.com)

Современное полнофункциональное веб-приложение (PWA) для управления задачами, аналитики продуктивности и демонстрации практик безопасности веб-приложений.

## Ключевые особенности и безопасность

* **Аутентификация и защита сессий:**
  * Хэширование паролей с помощью `bcryptjs` (12 раундов соли) и валидация сложности.
  * Авторизация на базе **JWT** с поддержкой **Token Versioning** (мгновенный отзыв всех активных сессий на других устройствах).
  * Защита от брутфорса (**Rate Limiting** на эндпоинты входа и регистрации).
  * Безопасные HTTP-заголовки (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
  * **Журнал аудита (Security Audit Log):** фиксация входов, смены пароля, импорта и генерации ключей с IP и User-Agent.
  * **Personal API Key (`X-API-Key`):** генерация токена для интеграции с внешними сервисами.
  * **Zero-Knowledge шифрование задач:** клиентское шифрование приватных задач перед отправкой на сервер.
  * **PIN-блокировка экрана** и симулятор **2FA TOTP** в Центре безопасности.

* **Функционал и UX:**
  * **3 режима отображения:** Список (с закреплением задач и подзадачами), Канбан-доска и Аналитика (28-дневная тепловая карта GitHub-style + SVG-радар сфер).
  * **Встроенный CLI-терминал (`>_`)** и **Command Palette (`Ctrl + K`)**.
  * **PWA & Mobile-First:** адаптация под смартфоны, нижняя панель навигации, свайпы по задачам и установка на главный экран.
  * **Помодоро-таймер**, голосовой ввод задач (Web Speech API), импорт/экспорт в JSON и геймификация (XP и уровни).

## Стек технологий

* **Backend:** Node.js, Express, встроенный модуль `node:sqlite`, `jsonwebtoken`, `bcryptjs`
* **Frontend:** Vanilla JS (ES6+), HTML5 Canvas (Matrix Rain & Constellation), Web Audio API, CSS3 (Glassmorphism, 3D Tilt)

## Локальный запуск

```bash
cd backend
npm install
# Создайте файл .env с переменными PORT=5000 и JWT_SECRET=your_secret_key
node src/server.js
```
