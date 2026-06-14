const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const STORE_PATH = path.join(__dirname, "data", "store.json");
const ADMIN_TOKEN = "demo-admin-token";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon"
};

const clients = new Set();

function readStore() {
  return JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
}

function writeStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2) + "\n");
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function sendText(res, status, text, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store"
  });
  res.end(text);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("Invalid JSON body"));
      }
    });
  });
}

function isAdmin(req) {
  return req.headers.authorization === `Bearer ${ADMIN_TOKEN}`;
}

function requireAdmin(req, res) {
  if (isAdmin(req)) {
    return true;
  }
  sendJson(res, 401, { message: "请先登录商家后台" });
  return false;
}

function getBaseUrl(req) {
  if (process.env.BASE_URL) {
    return process.env.BASE_URL.replace(/\/$/, "");
  }
  const protocol = req.headers["x-forwarded-proto"] || "http";
  return `${protocol}://${req.headers.host}`;
}

function makeTableUrl(req, tableId) {
  return `${getBaseUrl(req)}/?tableId=${encodeURIComponent(tableId)}`;
}

function withTableUrls(req, tables) {
  return tables.map(table => ({
    ...table,
    orderUrl: makeTableUrl(req, table.id),
    qrUrl: `/api/qrcode?tableId=${encodeURIComponent(table.id)}`
  }));
}

function nowIso() {
  return new Date().toISOString();
}

function orderNo() {
  const date = new Date();
  const pad = value => String(value).padStart(2, "0");
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join("");
  return `NO${stamp}${Math.floor(Math.random() * 900 + 100)}`;
}

function money(value) {
  return Math.round(Number(value) * 100) / 100;
}

function summarizeOrders(orders) {
  return {
    pending: orders.filter(order => order.status === "pending").length,
    cooking: orders.filter(order => order.status === "cooking").length,
    completed: orders.filter(order => order.status === "completed").length
  };
}

function broadcast(type, payload) {
  const data = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(data);
  }
}

function publicStore(store) {
  return {
    restaurant: store.restaurant,
    categories: store.categories,
    products: store.products
  };
}

function handleBootstrap(req, res, url) {
  const store = readStore();
  const tableId = url.searchParams.get("tableId") || store.tables[0]?.id;
  const table = store.tables.find(item => item.id === tableId) || store.tables[0];
  sendJson(res, 200, {
    ...publicStore(store),
    table,
    tables: withTableUrls(req, store.tables)
  });
}

function handleAdminBootstrap(req, res) {
  if (!requireAdmin(req, res)) return;
  const store = readStore();
  sendJson(res, 200, {
    ...publicStore(store),
    tables: withTableUrls(req, store.tables),
    orders: store.orders,
    summary: summarizeOrders(store.orders)
  });
}

async function handleCreateOrder(req, res) {
  const payload = await parseBody(req);
  const store = readStore();
  const table = store.tables.find(item => item.id === payload.tableId);
  if (!table) {
    sendJson(res, 400, { message: "桌台不存在，请重新扫码" });
    return;
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    sendJson(res, 400, { message: "购物车为空" });
    return;
  }

  const details = [];
  for (const item of payload.items) {
    const product = store.products.find(dish => dish.id === item.productId);
    if (!product || !product.available) {
      sendJson(res, 400, { message: `菜品已下架：${item.productName || item.productId}` });
      return;
    }
    const spec = product.specs.find(option => option.id === item.specId) || product.specs[0];
    const quantity = Math.max(1, Number(item.quantity || 1));
    const linePrice = money(spec.price * quantity);
    details.push({
      productId: product.id,
      productName: product.name,
      categoryId: product.categoryId,
      image: product.image,
      specId: spec.id,
      specName: spec.name,
      taste: String(item.taste || "默认口味"),
      quantity,
      unitPrice: spec.price,
      linePrice
    });
  }

  const order = {
    id: `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    orderNo: orderNo(),
    restaurantId: store.restaurant.id,
    tableId: table.id,
    tableName: table.name,
    status: "pending",
    remark: String(payload.remark || "").trim(),
    totalAmount: money(details.reduce((sum, item) => sum + item.linePrice, 0)),
    details,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    timeline: [
      {
        status: "pending",
        label: "已提交，等待商家接单",
        at: nowIso()
      }
    ]
  };

  store.orders.unshift(order);
  writeStore(store);
  broadcast("orders", { action: "created", order, summary: summarizeOrders(store.orders) });
  sendJson(res, 201, { order });
}

async function handleUpdateOrder(req, res, orderId) {
  if (!requireAdmin(req, res)) return;
  const payload = await parseBody(req);
  const store = readStore();
  const order = store.orders.find(item => item.id === orderId);
  if (!order) {
    sendJson(res, 404, { message: "订单不存在" });
    return;
  }

  const statusMap = {
    pending: "待接单",
    cooking: "制作中",
    completed: "已完成"
  };
  const nextStatus = payload.status;
  if (!statusMap[nextStatus]) {
    sendJson(res, 400, { message: "订单状态不正确" });
    return;
  }
  order.status = nextStatus;
  order.updatedAt = nowIso();
  order.timeline.push({
    status: nextStatus,
    label: statusMap[nextStatus],
    at: nowIso()
  });
  writeStore(store);
  broadcast("orders", { action: "updated", order, summary: summarizeOrders(store.orders) });
  sendJson(res, 200, { order });
}

function handleOrderList(req, res, url) {
  const store = readStore();
  let orders = store.orders;
  const tableId = url.searchParams.get("tableId");
  const ids = url.searchParams.get("ids");
  if (tableId) {
    orders = orders.filter(order => order.tableId === tableId);
  }
  if (ids) {
    const idSet = new Set(ids.split(",").filter(Boolean));
    orders = orders.filter(order => idSet.has(order.id));
  }
  if (!tableId && !ids && !isAdmin(req)) {
    sendJson(res, 401, { message: "请先登录商家后台" });
    return;
  }
  sendJson(res, 200, { orders, summary: summarizeOrders(store.orders) });
}

async function handleProductUpdate(req, res, productId) {
  if (!requireAdmin(req, res)) return;
  const payload = await parseBody(req);
  const store = readStore();
  const product = store.products.find(item => item.id === productId);
  if (!product) {
    sendJson(res, 404, { message: "菜品不存在" });
    return;
  }

  if (typeof payload.available === "boolean") product.available = payload.available;
  if (typeof payload.name === "string") product.name = payload.name.trim() || product.name;
  if (typeof payload.description === "string") product.description = payload.description.trim();
  if (typeof payload.categoryId === "string" && store.categories.some(item => item.id === payload.categoryId)) {
    product.categoryId = payload.categoryId;
  }
  if (Array.isArray(payload.specs)) {
    product.specs = payload.specs
      .filter(spec => spec.name && Number(spec.price) >= 0)
      .map((spec, index) => ({
        id: spec.id || `${product.id}_spec_${index + 1}`,
        name: String(spec.name).trim(),
        price: money(spec.price)
      }));
  }
  writeStore(store);
  broadcast("menu", { action: "product-updated", product });
  sendJson(res, 200, { product });
}

async function handleTableCreate(req, res) {
  if (!requireAdmin(req, res)) return;
  const payload = await parseBody(req);
  const store = readStore();
  const nextNumber = store.tables.length + 1;
  const id = String(payload.id || `T${String(nextNumber).padStart(2, "0")}`).toUpperCase();
  if (store.tables.some(table => table.id === id)) {
    sendJson(res, 400, { message: "桌台编号已存在" });
    return;
  }
  const table = {
    id,
    name: String(payload.name || `${nextNumber}号桌`).trim(),
    seats: Number(payload.seats || 4),
    enabled: true
  };
  store.tables.push(table);
  writeStore(store);
  broadcast("tables", { action: "created", table });
  sendJson(res, 201, { table: { ...table, orderUrl: makeTableUrl(req, table.id), qrUrl: `/api/qrcode?tableId=${table.id}` } });
}

function handleLogin(req, res) {
  parseBody(req)
    .then(payload => {
      if (payload.username === "admin" && (payload.password === "123456" || payload.password === "demo")) {
        sendJson(res, 200, {
          token: ADMIN_TOKEN,
          user: { username: "admin", name: "演示店长" }
        });
        return;
      }
      sendJson(res, 401, { message: "账号或密码错误，演示账号 admin / 123456" });
    })
    .catch(error => sendJson(res, 400, { message: error.message }));
}

function handleEvents(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive"
  });
  res.write(`event: hello\ndata: ${JSON.stringify({ at: nowIso() })}\n\n`);
  clients.add(res);
  req.on("close", () => clients.delete(res));
}

function serveStatic(req, res, pathname) {
  const normalizedPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, normalizedPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  fs.readFile(filePath, (error, file) => {
    if (error) {
      sendText(res, 404, "Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(file);
  });
}

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (req.method === "GET" && pathname === "/api/health") {
      sendJson(res, 200, { ok: true, at: nowIso() });
      return;
    }
    if (req.method === "GET" && pathname === "/api/bootstrap") {
      handleBootstrap(req, res, url);
      return;
    }
    if (req.method === "GET" && pathname === "/api/admin/bootstrap") {
      handleAdminBootstrap(req, res);
      return;
    }
    if (req.method === "POST" && pathname === "/api/admin/login") {
      handleLogin(req, res);
      return;
    }
    if (req.method === "GET" && pathname === "/api/orders") {
      handleOrderList(req, res, url);
      return;
    }
    if (req.method === "POST" && pathname === "/api/orders") {
      await handleCreateOrder(req, res);
      return;
    }
    const orderStatusMatch = pathname.match(/^\/api\/orders\/([^/]+)\/status$/);
    if (req.method === "PATCH" && orderStatusMatch) {
      await handleUpdateOrder(req, res, orderStatusMatch[1]);
      return;
    }
    const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
    if (req.method === "PATCH" && productMatch) {
      await handleProductUpdate(req, res, productMatch[1]);
      return;
    }
    if (req.method === "POST" && pathname === "/api/tables") {
      await handleTableCreate(req, res);
      return;
    }
    if (req.method === "GET" && pathname === "/api/qrcode") {
      const tableId = url.searchParams.get("tableId");
      const directUrl = url.searchParams.get("url");
      const target = directUrl || makeTableUrl(req, tableId || "T01");
      sendText(res, 200, createQrSvg(target), "image/svg+xml; charset=utf-8");
      return;
    }
    if (req.method === "GET" && pathname === "/events") {
      handleEvents(req, res);
      return;
    }
    if (req.method === "GET" && pathname === "/admin") {
      serveStatic(req, res, "/admin.html");
      return;
    }
    if (req.method === "GET") {
      serveStatic(req, res, pathname);
      return;
    }
    sendJson(res, 405, { message: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, { message: error.message });
  }
}

http.createServer(route).listen(PORT, HOST, () => {
  console.log(`Scan order prototype running at http://${HOST}:${PORT}`);
  console.log(`Customer demo: http://${HOST}:${PORT}/?tableId=T01`);
  console.log(`Merchant admin: http://${HOST}:${PORT}/admin`);
});

function createQrSvg(text) {
  const qr = makeQrMatrix(text);
  const border = 4;
  const size = qr.length + border * 2;
  const rects = [];
  for (let y = 0; y < qr.length; y += 1) {
    for (let x = 0; x < qr.length; x += 1) {
      if (qr[y][x]) {
        rects.push(`<rect x="${x + border}" y="${y + border}" width="1" height="1"/>`);
      }
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    `<g fill="#111827">${rects.join("")}</g>`,
    `</svg>`
  ].join("");
}

function makeQrMatrix(text) {
  const version = 4;
  const size = version * 4 + 17;
  const dataCodewords = 80;
  const ecCodewords = 20;
  const bytes = Array.from(Buffer.from(text, "utf8"));
  if (bytes.length > dataCodewords - 3) {
    throw new Error("桌码链接过长，请配置更短的 BASE_URL");
  }

  const data = encodeQrBytes(bytes, dataCodewords);
  const ecc = reedSolomonCompute(data, ecCodewords);
  const codewords = data.concat(ecc);
  const modules = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const set = (x, y, dark, reserve = true) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = Boolean(dark);
    if (reserve) reserved[y][x] = true;
  };

  const drawFinder = (x, y) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const inPattern = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const dark = inPattern && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        set(xx, yy, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let i = 0; i < size; i += 1) {
    if (!reserved[6][i]) set(i, 6, i % 2 === 0);
    if (!reserved[i][6]) set(6, i, i % 2 === 0);
  }

  drawAlignment(26, 26, set);

  for (let i = 0; i <= 8; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
  }
  for (let i = 0; i < 7; i += 1) {
    reserved[size - 1 - i][8] = true;
  }
  set(8, size - 8, true);

  const bits = [];
  for (const codeword of codewords) {
    for (let i = 7; i >= 0; i -= 1) {
      bits.push((codeword >>> i) & 1);
    }
  }

  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let vert = 0; vert < size; vert += 1) {
      const y = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        if (reserved[y][x]) continue;
        let dark = bitIndex < bits.length ? bits[bitIndex] === 1 : false;
        bitIndex += 1;
        if ((x + y) % 2 === 0) dark = !dark;
        set(x, y, dark, false);
      }
    }
    upward = !upward;
  }

  drawFormatBits(modules, reserved, 1, 0);
  return modules;
}

function encodeQrBytes(bytes, capacity) {
  const bits = [];
  const append = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) {
      bits.push((value >>> i) & 1);
    }
  };
  append(0b0100, 4);
  append(bytes.length, 8);
  for (const byte of bytes) append(byte, 8);
  const capacityBits = capacity * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  append(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0; codewords.length < capacity; pad += 1) {
    codewords.push(pad % 2 === 0 ? 0xec : 0x11);
  }
  return codewords;
}

function drawAlignment(cx, cy, set) {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, dist === 2 || dist === 0);
    }
  }
}

function drawFormatBits(modules, reserved, ecLevelBits, mask) {
  const size = modules.length;
  const bits = getFormatBits(ecLevelBits, mask);
  const getBit = i => ((bits >>> i) & 1) !== 0;
  const set = (x, y, dark) => {
    modules[y][x] = dark;
    reserved[y][x] = true;
  };

  for (let i = 0; i <= 5; i += 1) set(8, i, getBit(i));
  set(8, 7, getBit(6));
  set(8, 8, getBit(7));
  set(7, 8, getBit(8));
  for (let i = 9; i < 15; i += 1) set(14 - i, 8, getBit(i));
  for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, getBit(i));
  for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, getBit(i));
}

function getFormatBits(ecLevelBits, mask) {
  const data = (ecLevelBits << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ (((rem >>> 9) & 1) ? 0x537 : 0);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function gfMul(x, y) {
  let result = 0;
  while (y > 0) {
    if (y & 1) result ^= x;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
    y >>>= 1;
  }
  return result & 0xff;
}

function gfPow(x, power) {
  let result = 1;
  for (let i = 0; i < power; i += 1) {
    result = gfMul(result, x);
  }
  return result;
}

function polyMultiply(left, right) {
  const result = Array(left.length + right.length - 1).fill(0);
  for (let i = 0; i < left.length; i += 1) {
    for (let j = 0; j < right.length; j += 1) {
      result[i + j] ^= gfMul(left[i], right[j]);
    }
  }
  return result;
}

function reedSolomonGenerator(degree) {
  let result = [1];
  for (let i = 0; i < degree; i += 1) {
    result = polyMultiply(result, [1, gfPow(2, i)]);
  }
  return result;
}

function reedSolomonCompute(data, degree) {
  const generator = reedSolomonGenerator(degree);
  const result = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < degree; i += 1) {
      result[i] ^= gfMul(generator[i + 1], factor);
    }
  }
  return result;
}
