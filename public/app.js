const customerState = {
  restaurant: null,
  table: null,
  categories: [],
  products: [],
  activeCategoryId: null,
  cart: [],
  selectedProduct: null,
  selectedSpecId: null,
  selectedTastes: [],
  selectedQty: 1,
  orderIds: []
};

const params = new URLSearchParams(window.location.search);
const tableId = params.get("tableId") || "T01";
const cartKey = `scan-order-cart-${tableId}`;
const ordersKey = `scan-order-orders-${tableId}`;

const $ = selector => document.querySelector(selector);

function formatMoney(value) {
  return `¥${Number(value || 0).toFixed(2).replace(".00", "")}`;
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

function saveCart() {
  localStorage.setItem(cartKey, JSON.stringify(customerState.cart));
}

function loadCart() {
  try {
    customerState.cart = JSON.parse(localStorage.getItem(cartKey) || "[]");
  } catch {
    customerState.cart = [];
  }
}

function saveOrderId(orderId) {
  const ids = new Set(customerState.orderIds);
  ids.add(orderId);
  customerState.orderIds = Array.from(ids);
  localStorage.setItem(ordersKey, JSON.stringify(customerState.orderIds));
}

function loadOrderIds() {
  try {
    customerState.orderIds = JSON.parse(localStorage.getItem(ordersKey) || "[]");
  } catch {
    customerState.orderIds = [];
  }
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

async function initCustomer() {
  loadCart();
  loadOrderIds();
  const data = await api(`/api/bootstrap?tableId=${encodeURIComponent(tableId)}`);
  Object.assign(customerState, data);
  customerState.activeCategoryId = data.categories[0]?.id || null;
  renderCustomer();
  refreshOrders();
  connectEvents();
}

function renderCustomer() {
  $("#restaurantName").textContent = customerState.restaurant.name;
  $("#restaurantNotice").textContent = customerState.restaurant.notice;
  $("#tableName").textContent = customerState.table?.name || tableId;
  renderCategories();
  renderDishes();
  renderCart();
}

function renderCategories() {
  $("#categoryRail").innerHTML = customerState.categories
    .map(category => {
      const count = customerState.products.filter(product => product.categoryId === category.id && product.available).length;
      return `
        <button class="${category.id === customerState.activeCategoryId ? "active" : ""}" data-category="${category.id}">
          <strong>${category.name}</strong>
          <span>${count}款</span>
        </button>
      `;
    })
    .join("");
}

function renderDishes() {
  const products = customerState.products.filter(product => product.categoryId === customerState.activeCategoryId);
  $("#dishList").innerHTML = products
    .map(product => {
      const minPrice = Math.min(...product.specs.map(spec => spec.price));
      return `
        <article class="dish-card ${product.available ? "" : "sold-out"}">
          <img src="${product.image}" alt="${product.name}">
          <div class="dish-info">
            <div>
              <h2>${product.name}</h2>
              <p>${product.description}</p>
            </div>
            <div class="dish-bottom">
              <strong>${formatMoney(minPrice)}起</strong>
              <button class="add-button" data-product="${product.id}" ${product.available ? "" : "disabled"}>
                ${product.available ? "选规格" : "已下架"}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function cartTotal() {
  return customerState.cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

function cartCount() {
  return customerState.cart.reduce((sum, item) => sum + item.quantity, 0);
}

function renderCart() {
  const count = cartCount();
  const total = cartTotal();
  $("#cartCount").textContent = count;
  $("#cartTotal").textContent = formatMoney(total);
  $("#drawerTotal").textContent = formatMoney(total);
  $("#submitOrderBtn").disabled = count === 0;

  $("#cartItems").innerHTML = customerState.cart.length
    ? customerState.cart
        .map(item => `
          <article class="cart-item">
            <img src="${item.image}" alt="${item.productName}">
            <div>
              <h3>${item.productName}</h3>
              <p>${item.specName} / ${item.taste}</p>
              <strong>${formatMoney(item.unitPrice)}</strong>
            </div>
            <div class="stepper small">
              <button data-cart-dec="${item.key}">-</button>
              <strong>${item.quantity}</strong>
              <button data-cart-inc="${item.key}">+</button>
            </div>
          </article>
        `)
        .join("")
    : `<p class="empty">购物车还是空的，先选几道菜吧。</p>`;
}

function openOption(productId) {
  const product = customerState.products.find(item => item.id === productId);
  if (!product || !product.available) return;
  customerState.selectedProduct = product;
  customerState.selectedSpecId = product.specs[0].id;
  customerState.selectedTastes = product.tastes.slice(0, 1);
  customerState.selectedQty = 1;

  $("#optionImage").src = product.image;
  $("#optionImage").alt = product.name;
  $("#optionName").textContent = product.name;
  $("#optionDesc").textContent = product.description;
  $("#optionQty").textContent = customerState.selectedQty;
  renderOptionChoices();
  $("#optionModal").hidden = false;
}

function renderOptionChoices() {
  const product = customerState.selectedProduct;
  $("#specOptions").innerHTML = product.specs
    .map(spec => `
      <button class="chip ${spec.id === customerState.selectedSpecId ? "active" : ""}" data-spec="${spec.id}">
        ${spec.name} ${formatMoney(spec.price)}
      </button>
    `)
    .join("");
  $("#tasteOptions").innerHTML = product.tastes
    .map(taste => `
      <button class="chip ${customerState.selectedTastes.includes(taste) ? "active" : ""}" data-taste="${taste}">
        ${taste}
      </button>
    `)
    .join("");
}

function addSelectedToCart() {
  const product = customerState.selectedProduct;
  const spec = product.specs.find(item => item.id === customerState.selectedSpecId) || product.specs[0];
  const taste = customerState.selectedTastes.length ? customerState.selectedTastes.join("、") : "默认口味";
  const key = `${product.id}-${spec.id}-${taste}`;
  const existing = customerState.cart.find(item => item.key === key);
  if (existing) {
    existing.quantity += customerState.selectedQty;
  } else {
    customerState.cart.push({
      key,
      productId: product.id,
      productName: product.name,
      image: product.image,
      specId: spec.id,
      specName: spec.name,
      taste,
      unitPrice: spec.price,
      quantity: customerState.selectedQty
    });
  }
  saveCart();
  renderCart();
  $("#optionModal").hidden = true;
  showToast("已加入购物车");
}

function changeCartQty(key, delta) {
  const item = customerState.cart.find(entry => entry.key === key);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) {
    customerState.cart = customerState.cart.filter(entry => entry.key !== key);
  }
  saveCart();
  renderCart();
}

function toggleCart(open) {
  $("#cartDrawer").hidden = !open;
  $("#drawerMask").hidden = !open;
}

async function submitOrder() {
  if (!customerState.cart.length) {
    showToast("请先选择菜品");
    return;
  }
  const payload = {
    tableId: customerState.table.id,
    remark: $("#orderRemark").value,
    items: customerState.cart.map(item => ({
      productId: item.productId,
      specId: item.specId,
      taste: item.taste,
      quantity: item.quantity
    }))
  };
  $("#drawerSubmitBtn").disabled = true;
  $("#submitOrderBtn").disabled = true;
  try {
    const data = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    saveOrderId(data.order.id);
    customerState.cart = [];
    saveCart();
    $("#orderRemark").value = "";
    toggleCart(false);
    renderCart();
    renderLatestOrder(data.order);
    showToast("订单已提交，请等待商家接单");
  } catch (error) {
    showToast(error.message);
  } finally {
    $("#drawerSubmitBtn").disabled = false;
    $("#submitOrderBtn").disabled = customerState.cart.length === 0;
  }
}

function statusText(status) {
  return {
    pending: "待接单",
    cooking: "制作中",
    completed: "已完成"
  }[status] || status;
}

function renderLatestOrder(order) {
  if (!order) return;
  $("#latestOrderCard").hidden = false;
  $("#latestOrderNo").textContent = `${order.orderNo} · ${formatMoney(order.totalAmount)}`;
  $("#latestOrderStatus").textContent = `${order.tableName}，当前状态：${statusText(order.status)}`;
}

async function refreshOrders() {
  if (!customerState.orderIds.length) return;
  try {
    const data = await api(`/api/orders?tableId=${encodeURIComponent(tableId)}&ids=${customerState.orderIds.join(",")}`);
    renderLatestOrder(data.orders[0]);
  } catch {
    return;
  }
}

function connectEvents() {
  if (!window.EventSource) return;
  const source = new EventSource("/events");
  source.addEventListener("orders", () => refreshOrders());
  source.addEventListener("menu", async () => {
    const data = await api(`/api/bootstrap?tableId=${encodeURIComponent(tableId)}`);
    Object.assign(customerState, data);
    renderCustomer();
  });
}

document.addEventListener("click", event => {
  const categoryButton = event.target.closest("[data-category]");
  if (categoryButton) {
    customerState.activeCategoryId = categoryButton.dataset.category;
    renderCategories();
    renderDishes();
  }

  const addButton = event.target.closest("[data-product]");
  if (addButton) openOption(addButton.dataset.product);

  const specButton = event.target.closest("[data-spec]");
  if (specButton) {
    customerState.selectedSpecId = specButton.dataset.spec;
    renderOptionChoices();
  }

  const tasteButton = event.target.closest("[data-taste]");
  if (tasteButton) {
    const taste = tasteButton.dataset.taste;
    if (customerState.selectedTastes.includes(taste)) {
      customerState.selectedTastes = customerState.selectedTastes.filter(item => item !== taste);
    } else {
      customerState.selectedTastes.push(taste);
    }
    renderOptionChoices();
  }

  const inc = event.target.closest("[data-cart-inc]");
  if (inc) changeCartQty(inc.dataset.cartInc, 1);

  const dec = event.target.closest("[data-cart-dec]");
  if (dec) changeCartQty(dec.dataset.cartDec, -1);
});

$("#openCartBtn").addEventListener("click", () => toggleCart(true));
$("#closeCartBtn").addEventListener("click", () => toggleCart(false));
$("#drawerMask").addEventListener("click", () => toggleCart(false));
$("#submitOrderBtn").addEventListener("click", () => toggleCart(true));
$("#drawerSubmitBtn").addEventListener("click", submitOrder);
$("#refreshOrdersBtn").addEventListener("click", refreshOrders);
$("#closeOptionBtn").addEventListener("click", () => {
  $("#optionModal").hidden = true;
});
$("#decreaseQty").addEventListener("click", () => {
  customerState.selectedQty = Math.max(1, customerState.selectedQty - 1);
  $("#optionQty").textContent = customerState.selectedQty;
});
$("#increaseQty").addEventListener("click", () => {
  customerState.selectedQty += 1;
  $("#optionQty").textContent = customerState.selectedQty;
});
$("#addToCartBtn").addEventListener("click", addSelectedToCart);

initCustomer().catch(error => {
  showToast(error.message);
});
