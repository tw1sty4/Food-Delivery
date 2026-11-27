let cart = [];
let total = 0;

// Добавление еды в корзину
window.orderItem = function(name, price) {
    const emptyText = document.querySelector('.empty-text');
    if (emptyText) emptyText.remove();

    cart.push({ name, price });
    total += price;
    const cartList = document.getElementById('cart-items');
    const li = document.createElement('li');
    li.textContent = `${name} — ${price} ₽`;
    cartList.appendChild(li);
    document.getElementById('total-amount').textContent = total;
};

// ==========================================
// ФУНКЦИИ ДЛЯ РАБОТЫ С БАЗОЙ РЕСТОРАНОВ
// ==========================================

// 1. [READ ALL] Загрузить и отрисовать все рестораны из SQLite
async function loadRestaurants() {
    const grid = document.getElementById('restaurants-grid');
    if (!grid) return;

    const res = await fetch('/api/restaurants');
    const restaurants = await res.json();

    grid.innerHTML = '';

    restaurants.forEach((rest, index) => {
        const imgSrc = index % 2 === 0 ? '/pizza.jpg' : '/burger.jpg';
        const dishName = index % 2 === 0 ? 'Пепперони' : 'Бургер';
        const dishPrice = index % 2 === 0 ? 450 : 320;

        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
            <img src="${imgSrc}" alt="${rest.name}" class="restaurant-img">
            <h3>${rest.name} ⭐ ${rest.rating}</h3>
            <p>${rest.description || 'Вкусная еда с быстрой доставкой'}</p>
            <p style="font-size: 13px; color: #777;">📍 ${rest.address}</p>
            
            <button class="menu-btn" onclick="orderItem('${dishName} (${rest.name})', ${dishPrice})">
                Добавить ${dishName} (${dishPrice}₽)
            </button>

            <div style="display: flex; gap: 5px; margin-top: 10px;">
                <button type="button" onclick="viewRestaurant(${rest.id})" title="Поиск по ID" style="flex:1; padding: 6px; cursor:pointer; border-radius: 6px; border: 1px solid #ccc;">ℹ️ ID</button>
                <button type="button" onclick="viewRestaurantMenus(${rest.id})" title="Связанные меню (JOIN)" style="flex:1; padding: 6px; cursor:pointer; border-radius: 6px; border: 1px solid #ccc;">📋 Меню</button>
                <button type="button" onclick="editRestaurant(${rest.id}, '${rest.address.replace(/'/g, "\\'")}', ${rest.rating})" title="Изменить" style="flex:1; padding: 6px; cursor:pointer; border-radius: 6px; border: 1px solid #ccc;">✏️</button>
                <button type="button" onclick="deleteRestaurant(${rest.id})" title="Удалить" style="flex:1; padding: 6px; cursor:pointer; border-radius: 6px; border: 1px solid #dc3545; color: #dc3545; background: none;">🗑️</button>
            </div>
        `;
        grid.appendChild(card);
    });
}

// 2. [READ ONE] Поиск одного ресторана по ID
window.viewRestaurant = async function(id) {
    const res = await fetch(`/api/restaurants/${id}`);
    const data = await res.json();
    if (res.ok) {
        alert(`Карточка ресторана (ID: ${data.id})\nНазвание: ${data.name}\nОписание: ${data.description}\nАдрес: ${data.address}\nРейтинг: ${data.rating}`);
    } else {
        alert(data.message);
    }
};

// [ЧАСТЬ 2 - JOIN] Получить ресторан вместе со всеми его меню (связь 1-ко-многим)
window.viewRestaurantMenus = async function(id) {
    const res = await fetch(`/api/restaurants/${id}/menus`);
    const rows = await res.json();
    if (rows.length === 0) return alert('Данные не найдены');

    const restName = rows[0].restaurant_name;
    const menusList = rows
        .filter(r => r.menu_name)
        .map((r, i) => `${i + 1}. ${r.menu_name}`)
        .join('\n');

    alert(`Ресторан: ${restName}\nРазделы меню из связанной таблицы:\n${menusList || 'Пока нет добавленных меню'}`);
};

// 3. [UPDATE] Обновить адрес и рейтинг ресторана по ID
window.editRestaurant = async function(id, oldAddress, oldRating) {
    const newAddress = prompt('Введите новый адрес ресторана:', oldAddress);
    if (newAddress === null) return;

    const newRating = prompt('Введите новый рейтинг (от 0 до 5):', oldRating);
    if (newRating === null) return;

    const res = await fetch(`/api/restaurants/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: newAddress.trim(), rating: newRating })
    });

    if (res.ok) {
        loadRestaurants();
    }
};

// 4. [DELETE] Удалить ресторан по ID
window.deleteRestaurant = async function(id) {
    if (!confirm(`Точно удалить ресторан с ID = ${id}?`)) return;

    const res = await fetch(`/api/restaurants/${id}`, {
        method: 'DELETE'
    });

    if (res.ok) {
        loadRestaurants();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const authPage = document.getElementById('auth-page');
    const appContent = document.getElementById('app-content');
    const themeToggleBtn = document.getElementById('theme-toggle');
    const userDisplayName = document.getElementById('user-display-name');
    const errorText = document.getElementById('auth-error');

    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const authSubmitBtn = document.getElementById('auth-submit-btn');

    let currentMode = 'login'; 

    tabLogin.addEventListener('click', () => {
        currentMode = 'login';
        tabLogin.classList.add('active');
        tabRegister.classList.remove('active');
        authSubmitBtn.textContent = 'Войти в аккаунт';
        errorText.textContent = '';
    });

    tabRegister.addEventListener('click', () => {
        currentMode = 'register';
        tabRegister.classList.add('active');
        tabLogin.classList.remove('active');
        authSubmitBtn.textContent = 'Зарегистрироваться';
        errorText.textContent = '';
    });

    function applyTheme(theme) {
        if (theme === 'dark') {
            document.body.classList.add('dark-theme');
        } else {
            document.body.classList.remove('dark-theme');
        }
    }

    fetch('/api/get-theme')
        .then(res => res.json())
        .then(data => applyTheme(data.theme));

    function runMainApplication(username) {
        authPage.classList.add('hidden');
        appContent.classList.remove('hidden');
        themeToggleBtn.classList.remove('hidden');
        userDisplayName.textContent = username;

        // Загружаем рестораны из SQLite при входе
        loadRestaurants();

        fetch('/api/get-theme')
            .then(res => res.json())
            .then(data => applyTheme(data.theme));
    }

    // 5. [CREATE] Отправка формы добавления нового ресторана
    document.getElementById('add-restaurant-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('rest-name').value;
        const description = document.getElementById('rest-desc').value;
        const address = document.getElementById('rest-address').value;
        const rating = document.getElementById('rest-rating').value;

        const res = await fetch('/api/restaurants', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description, address, rating })
        });

        if (res.ok) {
            e.target.reset();
            loadRestaurants();
        }
    });

    authSubmitBtn.addEventListener('click', () => {
        const username = document.getElementById('auth-username').value.trim();
        const password = document.getElementById('auth-password').value.trim();

        if (!username || !password) {
            errorText.textContent = 'Пожалуйста, заполните все поля!';
            return;
        }

        const url = currentMode === 'login' ? '/api/login' : '/api/register';

        fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success' || data.username) {
                runMainApplication(data.username || username);
            } else {
                errorText.textContent = data.message || 'Ошибка авторизации';
            }
        })
        .catch(() => {
            errorText.textContent = 'Ошибка соединения с Node.js сервером.';
        });
    });

    themeToggleBtn.addEventListener('click', () => {
        document.body.classList.toggle('dark-theme');
        const currentTheme = document.body.classList.contains('dark-theme') ? 'dark' : 'light';

        fetch('/api/save-theme', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ theme: currentTheme })
        });
    });

    document.getElementById('order-form').addEventListener('submit', (e) => {
        e.preventDefault();
        if (cart.length === 0) {
            alert('Добавьте хотя бы одно блюдо в корзину!');
            return;
        }
        alert('Заказ успешно отправлен курьеру!');
        cart = [];
        total = 0;
        document.getElementById('cart-items').innerHTML = '<li class="empty-text">Корзина пуста.</li>';
        document.getElementById('total-amount').textContent = '0';
    });
});
