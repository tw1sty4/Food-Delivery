import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sqlite3 from 'sqlite3';

const PORT = 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_FILE = path.join(__dirname, 'database.db');
const JSON_FILE = path.join(__dirname, 'users.json');
const TEMPLATES_DIR = path.join(__dirname, 'templates');

// Инициализация базы данных SQLite
const db = new sqlite3.Database(DB_FILE, (err) => {
    if (err) {
        console.error('Ошибка инициализации БД:', err.message);
    } else {
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            theme TEXT DEFAULT 'light'
        )`);

        // 1. Главная сущность: Рестораны
        db.run(`CREATE TABLE IF NOT EXISTS restaurants (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT,
            address TEXT NOT NULL,
            rating REAL DEFAULT 0.0
        )`, () => {
            db.get("SELECT COUNT(*) as count FROM restaurants", (err, row) => {
                if (!err && row && row.count === 0) {
                    db.run(`INSERT INTO restaurants (name, description, address, rating) VALUES 
                        ('Пиццерия "Аль-Капоне"', 'Итальянская пицца на тонком тесте', 'ул. Пушкина, д. 10', 4.8),
                        ('Бургерная "Крафт"', 'Сочные бургеры на гриле', 'пр. Мира, д. 42', 4.6)`);
                }
            });
        });

        // 2. Связанная сущность (1-ко-многим): Меню ресторанов
        db.run(`CREATE TABLE IF NOT EXISTS menus (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            restaurant_id INTEGER NOT NULL,
            menu_name TEXT NOT NULL,
            FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
        )`, () => {
            db.get("SELECT COUNT(*) as count FROM menus", (err, row) => {
                if (!err && row && row.count === 0) {
                    db.run(`INSERT INTO menus (restaurant_id, menu_name) VALUES 
                        (1, 'Классические пиццы'),
                        (1, 'Авторские пиццы и закуски'),
                        (2, 'Фирменные бургеры'),
                        (2, 'Картофель и соусы')`);
                }
            });
        });
    }
});

const getRequestBody = (req) => {
    return new Promise((resolve) => {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => { 
            try { resolve(JSON.parse(body)); } catch (e) { resolve({}); } 
        });
    });
};

const getCookieUser = (req) => {
    const cookies = req.headers.cookie || '';
    const match = cookies.match(/username=([^;]+)/);
    if (!match) return null;
    try { return decodeURIComponent(match); } catch (e) { return null; }
};

const serveStaticFile = (res, filePath, contentType) => {
    if (!fs.existsSync(filePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('404: Файл не найден');
    }
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
};
const requestHandler = async (req, res) => {
    // Статические файлы
    if (req.url === '/' || req.url === '/index.html') {
        return serveStaticFile(res, path.join(TEMPLATES_DIR, 'index.html'), 'text/html; charset=utf-8');
    }
    if (req.url === '/style.css') {
        return serveStaticFile(res, path.join(TEMPLATES_DIR, 'style.css'), 'text/css');
    }
    if (req.url === '/script.js') {
        return serveStaticFile(res, path.join(TEMPLATES_DIR, 'script.js'), 'application/javascript; charset=utf-8');
    }
    if (req.url === '/pizza.jpg') {
        return serveStaticFile(res, path.join(TEMPLATES_DIR, 'pizza.jpg'), 'image/jpeg');
    }
    if (req.url === '/burger.jpg') {
        return serveStaticFile(res, path.join(TEMPLATES_DIR, 'burger.jpg'), 'image/jpeg');
    }

    // Регистрация
    if (req.url === '/api/register' && req.method === 'POST') {
        const { username, password } = await getRequestBody(req);
        if (!username || !password || !username.trim() || !password.trim()) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Заполните все поля!' }));
        }

        const cleanUsername = username.trim();
        let users = [];
        if (fs.existsSync(JSON_FILE)) {
            try { users = JSON.parse(fs.readFileSync(JSON_FILE, 'utf-8')); } catch(e) { users = []; }
        }

        if (users.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase())) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Логин уже занят!' }));
        }

        users.push({ username: cleanUsername, password });
        fs.writeFileSync(JSON_FILE, JSON.stringify(users, null, 4), 'utf-8');
        db.run("INSERT OR IGNORE INTO users (username, theme) VALUES (?, 'light')", [cleanUsername.toLowerCase()]);

        res.writeHead(200, { 
            'Content-Type': 'application/json; charset=utf-8', 
            'Set-Cookie': `username=${encodeURIComponent(cleanUsername)}; Path=/; HttpOnly; SameSite=Strict` 
        });
        return res.end(JSON.stringify({ status: 'success', username: cleanUsername }));
    }

    // Авторизация
    if (req.url === '/api/login' && req.method === 'POST') {
        const { username, password } = await getRequestBody(req);
        if (!username || !password) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Введите логин и пароль!' }));
        }

        let users = [];
        if (fs.existsSync(JSON_FILE)) {
            try { users = JSON.parse(fs.readFileSync(JSON_FILE, 'utf-8')); } catch(e) { users = []; }
        }

        const userFound = users.find(u => 
            u.username.toLowerCase() === username.trim().toLowerCase() && u.password === password
        );

        if (userFound) {
            res.writeHead(200, { 
                'Content-Type': 'application/json; charset=utf-8', 
                'Set-Cookie': `username=${encodeURIComponent(userFound.username)}; Path=/; HttpOnly; SameSite=Strict` 
            });
            return res.end(JSON.stringify({ status: 'success', username: userFound.username }));
        }

        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ status: 'error', message: 'Неверный логин или пароль!' }));
    }

    // Работа с темой
    if (req.url === '/api/get-theme' && req.method === 'GET') {
        const currentUser = getCookieUser(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        if (!currentUser) return res.end(JSON.stringify({ theme: 'light' }));

        db.get("SELECT theme FROM users WHERE username = ?", [currentUser.toLowerCase()], (err, row) => {
            res.end(JSON.stringify({ theme: (err || !row) ? 'light' : row.theme }));
        });
        return;
    }

    if (req.url === '/api/save-theme' && req.method === 'POST') {
        const currentUser = getCookieUser(req);
        if (!currentUser) { 
            res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' }); 
            return res.end(JSON.stringify({ status: 'error', message: 'Не авторизован' })); 
        }

        const { theme } = await getRequestBody(req);
        const targetTheme = theme === 'dark' ? 'dark' : 'light';

        db.run("UPDATE users SET theme = ? WHERE username = ?", [targetTheme, currentUser.toLowerCase()], () => {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ status: 'success', theme: targetTheme }));
        });
        return;
    }
    // ==========================================
    // ЧАСТЬ 1: CRUD-ОПЕРАЦИИ ДЛЯ РЕСТОРАНОВ
    // ==========================================

    // 1. [READ ALL] Список всех ресторанов
    if (req.url === '/api/restaurants' && req.method === 'GET') {
        const sql = `SELECT id, name, description, address, rating FROM restaurants ORDER BY rating DESC`;
        db.all(sql, [], (err, rows) => {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ status: 'error', message: err.message }));
            }
            console.log('[SQL READ ALL] Загружен список ресторанов:', rows.length);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(rows));
        });
        return;
    }

    // 2. [CREATE] Добавление нового ресторана
    if (req.url === '/api/restaurants' && req.method === 'POST') {
        const { name, description, address, rating } = await getRequestBody(req);
        if (!name || !address) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Укажите название и адрес!' }));
        }

        const sql = `INSERT INTO restaurants (name, description, address, rating) VALUES (?, ?, ?, ?)`;
        db.run(sql, [name.trim(), description || '', address.trim(), parseFloat(rating) || 5.0], function(err) {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ status: 'error', message: err.message }));
            }
            console.log(`[SQL CREATE] Добавлен ресторан ID=${this.lastID}: ${name}`);
            res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ status: 'success', id: this.lastID }));
        });
        return;
    }

    // Операции по конкретному ID: /api/restaurants/123
    if (req.url.startsWith('/api/restaurants/')) {
        const parts = req.url.split('/');
        const id = Number(parts[3]);

        // [ЧАСТЬ 2 - JOIN] Получить ресторан вместе со всеми его меню: /api/restaurants/123/menus
        if (parts[4] === 'menus' && req.method === 'GET' && !isNaN(id)) {
            const sql = `
                SELECT r.id AS restaurant_id, r.name AS restaurant_name, r.address, m.id AS menu_id, m.menu_name
                FROM restaurants r
                LEFT JOIN menus m ON r.id = m.restaurant_id
                WHERE r.id = ?
            `;
            db.all(sql, [id], (err, rows) => {
                if (err) {
                    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                    return res.end(JSON.stringify({ status: 'error', message: err.message }));
                }
                console.log(`[SQL JOIN] Получены меню для ресторана ID=${id}:`, rows);
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify(rows));
            });
            return;
        }

        // Остальные операции по /api/restaurants/123
        if (parts.length === 4 && !isNaN(id)) {
            // 3. [READ ONE] Поиск одного ресторана по ID
            if (req.method === 'GET') {
                const sql = `SELECT * FROM restaurants WHERE id = ?`;
                db.get(sql, [id], (err, row) => {
                    if (err || !row) {
                        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
                        return res.end(JSON.stringify({ status: 'error', message: 'Ресторан не найден' }));
                    }
                    console.log(`[SQL READ ONE] Открыт ресторан ID=${id}:`, row.name);
                    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                    res.end(JSON.stringify(row));
                });
                return;
            }

            // 4. [UPDATE] Обновление адреса и рейтинга по ID
            if (req.method === 'PUT') {
                const { address, rating } = await getRequestBody(req);
                const sql = `UPDATE restaurants SET address = ?, rating = ? WHERE id = ?`;
                db.run(sql, [address, parseFloat(rating), id], function(err) {
                    if (err) {
                        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                        return res.end(JSON.stringify({ status: 'error', message: err.message }));
                    }
                    console.log(`[SQL UPDATE] Обновлён ресторан ID=${id}, изменено строк: ${this.changes}`);
                    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                    res.end(JSON.stringify({ status: 'success', changes: this.changes }));
                });
                return;
            }

            // 5. [DELETE] Удаление ресторана по ID
            if (req.method === 'DELETE') {
                const sql = `DELETE FROM restaurants WHERE id = ?`;
                db.run(sql, [id], function(err) {
                    if (err) {
                        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                        return res.end(JSON.stringify({ status: 'error', message: err.message }));
                    }
                    console.log(`[SQL DELETE] Удалён ресторан ID=${id}, удалено строк: ${this.changes}`);
                    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                    res.end(JSON.stringify({ status: 'success', changes: this.changes }));
                });
                return;
            }
        }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404: Маршрут не найден');
};

const server = http.createServer(requestHandler);
server.listen(PORT, () => {
    console.log(`Node.js бэкенд запущен на http://localhost:${PORT}`);
});
