const adminState = {
  token: localStorage.getItem("scan-order-admin-token") || "",
  restaurant: null,
  categories: [],
  products: [],
  tables: [],
  orders: [],
  activeTab: "orders",
  audioReady: false
};

const $ = selector => document.querySelector(selector);

function formatMoney(value) {
  return `¥${Number(value || 0).toFixed(2).replace(".00", "")}`;
}

function formatTime(value) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(adminState.token ? { Authorization: `Bearer ${adminState.token}` } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "请求失败");
  return data;
}

async function login(username, password) {
  const data = await api("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
  adminState.token = data.token;
  localStorage.setItem("scan-order-admin-token", data.token);
  adminState.audioReady = true;
  await loadAdmin();
}

async function loadAdmin() {
  if (!adminState.token) {
    showLogin();
    return;
  }
  try {
    const data = await api("/api/admin/bootstrap");
    Object.assign(adminState, data);
    showAdmin();
    renderAdmin();
    connectEvents();
  } catch (error) {
    adminState.token = "";
    localStorage.removeItem("scan-order-admin-token");
    showLogin();
    showToast(error.message);
  }
}

function showLogin() {
  $("#loginPanel").hidden = false;
  $("#adminMain").hidden = true;
}

function showAdmin() {
  $("#loginPanel").hidden = true;
  $("#adminMain").hidden = false;
}

function renderAdmin() {
  $("#adminRestaurantName").textContent = adminState.restaurant.name;
  $("#adminAddress").textContent = `${adminState.restaurant.address} · ${adminState.restaurant.phone}`;
  renderSummary();
  renderOrders();
  renderProducts();
  renderTables();
}

function renderSummary() {
  const pending = adminState.orders.filter(order => order.status === "pending").length;
  const cooking = adminState.orders.filter(order => order.status === "cooking").length;
  const completed = adminState.orders.filter(order => order.status === "completed").length;
  $("#pendingCount").textContent = pending;
  $("#cookingCount").textContent = cooking;
  $("#completedCount").textContent = completed;
  $("#pendingBadge").textContent = pending;
  $("#cookingBadge").textContent = cooking;
  $("#completedBadge").textContent = completed;
}

function renderOrders() {
  renderOrderColumn("pendingOrders", "pending");
  renderOrderColumn("cookingOrders", "cooking");
  renderOrderColumn("completedOrders", "completed");
}

function renderOrderColumn(elementId, status) {
  const orders = adminState.orders.filter(order => order.status === status);
  $(`#${elementId}`).innerHTML = orders.length
    ? orders.map(orderCard).join("")
    : `<p class="empty">暂无订单</p>`;
}

function orderCard(order) {
  const actions = {
    pending: `<button class="primary-button" data-order-status="${order.id}:cooking">接单制作</button>`,
    cooking: `<button class="primary-button" data-order-status="${order.id}:completed">完成出餐</button>`,
    completed: `<span class="done-label">已完成</span>`
  }[order.status];

  return `
    <article class="order-card">
      <header>
        <div>
          <strong>${order.tableName}</strong>
          <span>${order.orderNo}</span>
        </div>
        <b>${formatMoney(order.totalAmount)}</b>
      </header>
      <ul>
        ${order.details
          .map(item => `<li><span>${item.productName} · ${item.specName} · ${item.taste}</span><strong>x${item.quantity}</strong></li>`)
          .join("")}
      </ul>
      ${order.remark ? `<p class="remark">备注：${order.remark}</p>` : ""}
      <footer>
        <small>${formatTime(order.createdAt)}</small>
        ${actions}
      </footer>
    </article>
  `;
}

function renderProducts() {
  $("#productAdminList").innerHTML = adminState.categories
    .map(category => {
      const products = adminState.products.filter(product => product.categoryId === category.id);
      return `
        <section class="product-group">
          <h3>${category.name}</h3>
          ${products.map(productRow).join("")}
        </section>
      `;
    })
    .join("");
}

function productRow(product) {
  return `
    <article class="product-row" data-product-row="${product.id}">
      <img src="${product.image}" alt="${product.name}">
      <div class="product-edit-main">
        <input class="dish-name-input" value="${product.name}" data-product-name="${product.id}">
        <textarea rows="2" data-product-desc="${product.id}">${product.description}</textarea>
        <div class="spec-edit-list">
          ${product.specs
            .map(spec => `
              <label>
                <span>${spec.name}</span>
                <input type="number" step="0.01" min="0" value="${spec.price}" data-spec-price="${product.id}:${spec.id}">
              </label>
            `)
            .join("")}
        </div>
      </div>
      <div class="product-row-actions">
        <label class="switch">
          <input type="checkbox" ${product.available ? "checked" : ""} data-product-available="${product.id}">
          <span>${product.available ? "已上架" : "已下架"}</span>
        </label>
        <button class="ghost-button" data-save-product="${product.id}">保存</button>
      </div>
    </article>
  `;
}

function renderTables() {
  $("#tableGrid").innerHTML = adminState.tables
    .map(table => `
      <article class="table-card">
        <img src="${table.qrUrl}" alt="${table.name} 点餐二维码">
        <h3>${table.name}</h3>
        <p>${table.seats}人桌 · 编号 ${table.id}</p>
        <input readonly value="${table.orderUrl}" data-table-link="${table.id}">
        <div class="table-actions">
          <button class="ghost-button" data-copy-link="${table.id}">复制链接</button>
          <a class="primary-button" href="${table.orderUrl}" target="_blank">打开</a>
        </div>
      </article>
    `)
    .join("");
}

async function updateOrderStatus(orderId, status) {
  const data = await api(`/api/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
  const index = adminState.orders.findIndex(order => order.id === data.order.id);
  if (index >= 0) adminState.orders[index] = data.order;
  renderSummary();
  renderOrders();
  showToast("订单状态已更新");
}

async function saveProduct(productId) {
  const product = adminState.products.find(item => item.id === productId);
  const specs = product.specs.map(spec => ({
    ...spec,
    price: Number(document.querySelector(`[data-spec-price="${productId}:${spec.id}"]`).value)
  }));
  const payload = {
    name: document.querySelector(`[data-product-name="${productId}"]`).value,
    description: document.querySelector(`[data-product-desc="${productId}"]`).value,
    available: document.querySelector(`[data-product-available="${productId}"]`).checked,
    specs
  };
  const data = await api(`/api/products/${productId}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  const index = adminState.products.findIndex(item => item.id === productId);
  if (index >= 0) adminState.products[index] = data.product;
  renderProducts();
  showToast("菜品已保存");
}

async function addTable(name, seats) {
  const data = await api("/api/tables", {
    method: "POST",
    body: JSON.stringify({ name, seats })
  });
  adminState.tables.push(data.table);
  renderTables();
  showToast("桌台已新增，二维码已生成");
}

function switchTab(tab) {
  adminState.activeTab = tab;
  document.querySelectorAll("#adminTabs button").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });
  $("#ordersTab").hidden = tab !== "orders";
  $("#menuTab").hidden = tab !== "menu";
  $("#tablesTab").hidden = tab !== "tables";
}

function playNewOrderSound() {
  if (!adminState.audioReady) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.35);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.36);
}

function connectEvents() {
  if (adminState.eventSource || !window.EventSource) return;
  adminState.eventSource = new EventSource("/events");
  adminState.eventSource.addEventListener("orders", async event => {
    const message = JSON.parse(event.data);
    const existingIndex = adminState.orders.findIndex(order => order.id === message.order.id);
    if (existingIndex >= 0) {
      adminState.orders[existingIndex] = message.order;
    } else {
      adminState.orders.unshift(message.order);
      playNewOrderSound();
      showToast(`收到新订单：${message.order.tableName}`);
    }
    renderSummary();
    renderOrders();
  });
  adminState.eventSource.addEventListener("menu", async () => {
    const data = await api("/api/admin/bootstrap");
    Object.assign(adminState, data);
    renderAdmin();
  });
}

$("#loginForm").addEventListener("submit", event => {
  event.preventDefault();
  login($("#username").value.trim(), $("#password").value).catch(error => showToast(error.message));
});

$("#logoutBtn").addEventListener("click", () => {
  adminState.token = "";
  localStorage.removeItem("scan-order-admin-token");
  if (adminState.eventSource) {
    adminState.eventSource.close();
    adminState.eventSource = null;
  }
  showLogin();
});

$("#adminTabs").addEventListener("click", event => {
  const button = event.target.closest("[data-tab]");
  if (button) switchTab(button.dataset.tab);
});

$("#refreshMenuBtn").addEventListener("click", loadAdmin);

$("#addTableForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("#newTableName").value.trim();
  const seats = Number($("#newTableSeats").value || 4);
  if (!name) {
    showToast("请输入桌台名称");
    return;
  }
  addTable(name, seats).then(() => {
    $("#newTableName").value = "";
    $("#newTableSeats").value = "4";
  }).catch(error => showToast(error.message));
});

document.addEventListener("click", event => {
  const statusButton = event.target.closest("[data-order-status]");
  if (statusButton) {
    const [orderId, status] = statusButton.dataset.orderStatus.split(":");
    updateOrderStatus(orderId, status).catch(error => showToast(error.message));
  }

  const saveButton = event.target.closest("[data-save-product]");
  if (saveButton) {
    saveProduct(saveButton.dataset.saveProduct).catch(error => showToast(error.message));
  }

  const copyButton = event.target.closest("[data-copy-link]");
  if (copyButton) {
    const input = document.querySelector(`[data-table-link="${copyButton.dataset.copyLink}"]`);
    input.select();
    navigator.clipboard?.writeText(input.value).then(
      () => showToast("链接已复制"),
      () => showToast("已选中链接，可手动复制")
    );
  }
});

loadAdmin();
