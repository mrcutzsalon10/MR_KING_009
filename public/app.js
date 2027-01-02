
const API = async (url, options = {}) => {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || data.error || "Something went wrong");
  }

  return data;
};

const $ = (selector) => document.querySelector(selector);

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

const showMessage = (selector, message) => {
  const element = $(selector);
  if (element) element.textContent = message;
};

let siteData = {};
let currentUser = null;

function setupIntro() {
  const intro = $("#intro");
  if (!intro) return;

  const close = () => {
    intro.classList.add("introExit");
    setTimeout(() => {
      intro.hidden = true;
    }, 700);
  };

  $("#enterSite")?.addEventListener("click", close);
  $("#skipIntro")?.addEventListener("click", close);

  // Automatically close the intro after 7 seconds.
  setTimeout(close, 7000);
}

function setupMenu() {
  const menu = $("#menu");
  const nav = $("#nav");

  menu?.addEventListener("click", () => {
    nav?.classList.toggle("active");
  });

  nav?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("active");
    });
  });
}

function setupAuth() {
  const modal = $("#authModal");

  $("#openLogin")?.addEventListener("click", () => {
    modal.hidden = false;
  });

  $("#closeAuth")?.addEventListener("click", () => {
    modal.hidden = true;
  });

  $("#loginTab")?.addEventListener("click", () => {
    $("#loginForm").hidden = false;
    $("#registerForm").hidden = true;
  });

  $("#registerTab")?.addEventListener("click", () => {
    $("#loginForm").hidden = true;
    $("#registerForm").hidden = false;
  });

  $("#loginForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const identity = $("#loginIdentity").value.trim();
      const password = $("#loginPassword").value;

      const result = await API("/api/login", {
        method: "POST",
        body: JSON.stringify({ identity, password })
      });

      currentUser = result.user;
      modal.hidden = true;
      updateAccount();
      loadOrders();

      showMessage("#loginMessage", "Login successful!");
    } catch (error) {
      showMessage("#loginMessage", error.message);
    }
  });

  $("#registerForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const user = {
        name: $("#registerName").value.trim(),
        email: $("#registerEmail").value.trim(),
        phone: $("#registerPhone").value.trim(),
        password: $("#registerPassword").value
      };

      const result = await API("/api/register", {
        method: "POST",
        body: JSON.stringify(user)
      });

      currentUser = result.user;
      modal.hidden = true;
      updateAccount();
      loadOrders();
    } catch (error) {
      showMessage("#registerMessage", error.message);
    }
  });
}

function updateAccount() {
  const guest = $("#accountGuest");
  const panel = $("#accountPanel");

  if (!currentUser) {
    if (guest) guest.hidden = false;
    if (panel) panel.hidden = true;
    return;
  }

  if (guest) guest.hidden = true;
  if (panel) panel.hidden = false;

  $("#openProfile")?.removeAttribute("hidden");

  if ($("#gamerName")) $("#gamerName").textContent = currentUser.name || "";
  if ($("#gamerEmail")) $("#gamerEmail").textContent = currentUser.email || "";
  if ($("#gamerPhone")) $("#gamerPhone").textContent = currentUser.phone || "";
}

async function checkLogin() {
  try {
    const result = await API("/api/me");
    currentUser = result.user || null;
  } catch {
    currentUser = null;
  }

  updateAccount();

  if (currentUser) loadOrders();
}

async function logout() {
  try {
    await API("/api/logout", { method: "POST" });
    currentUser = null;
    updateAccount();
    loadGames();
  } catch (error) {
    alert(error.message);
  }
}

function setupLogout() {
  $("#logoutBtn")?.addEventListener("click", logout);
}

async function loadSite() {
  try {
    siteData = await API("/api/site");

    const settings = siteData.settings || {};

    document.title = `${settings.siteName || "MR_KING_009"} | NATHANI EMPIRE`;

    if ($("#brand")) $("#brand").textContent = settings.siteName || "MR_KING_009";
    if ($("#co")) $("#co").textContent = settings.companyName || "NATHANI EMPIRE";
    if ($("#footerBrand")) $("#footerBrand").textContent = settings.siteName || "MR_KING_009";

    if ($("#insta")) {
      $("#insta").href =
        settings.instagram || "https://www.instagram.com/MR_NATHANI_009/";
    }

    if ($("#paymentInfo")) {
      $("#paymentInfo").textContent =
        "Select a paid game to view payment instructions.";
    }

    renderUpdates(siteData.updates || []);
    loadGames();
  } catch (error) {
    console.error("Site loading error:", error);
  }
}

function renderGames(games = []) {
  const grid = $("#gamesGrid");
  if (!grid) return;

  if (!games.length) {
    grid.innerHTML = "<p>No games available right now.</p>";
    return;
  }

  grid.innerHTML = games.map((game) => {
    const available = game.status === "AVAILABLE";
    const paid = game.type === "PAID";

    return `
      <article class="game-card">
        <div class="game-card-content">
          <h3>${escapeHTML(game.title)}</h3>
          <p>${escapeHTML(game.description || "Enter your empire.")}</p>
          <p>${paid ? "₹" + escapeHTML(game.price) : "FREE"}</p>
          <p>${available ? "AVAILABLE" : "COMING SOON"}</p>
          ${
            available
              ? `<button class="game-action"
                  data-id="${escapeHTML(game.id)}"
                  data-paid="${paid}">
                  ${paid ? "BUY GAME" : "DOWNLOAD"}
                </button>`
              : ""
          }
        </div>
      </article>
    `;
  }).join("");

  grid.querySelectorAll(".game-action").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.id;

      if (button.dataset.paid === "true") {
        showPayment(id);
      } else {
        downloadGame(id);
      }
    });
  });
}

function loadGames() {
  renderGames(siteData.games || []);
}

function downloadGame(id) {
  if (!currentUser) {
    alert("Please login first.");
    $("#authModal").hidden = false;
    return;
  }

  window.location.href = `/api/download/${encodeURIComponent(id)}`;
}

function showPayment(id) {
  if (!currentUser) {
    alert("Please login first.");
    $("#authModal").hidden = false;
    return;
  }

  const game = (siteData.games || []).find(
    (item) => String(item.id) === String(id)
  );

  if (!game) return;

  const paymentBox = $("#paymentInfo");
  if (!paymentBox) return;

  const qr = siteData.settings?.paymentQr || "";

  paymentBox.innerHTML = `
    <h3>Purchase ${escapeHTML(game.title)}</h3>
    <p>Amount: ₹${escapeHTML(game.price)}</p>
    ${
      qr
        ? `<img src="${escapeHTML(qr)}" alt="Payment QR"
             style="max-width:220px;width:100%">`
        : "<p>Payment QR is not available yet. Contact admin.</p>"
    }
    <p>Pay the amount and enter your UTR / transaction reference below.</p>
    <form id="paymentForm">
      <input id="paymentUTR" required
        placeholder="Enter UTR / Transaction ID">
      <button type="submit">SUBMIT PAYMENT</button>
    </form>
    <p id="paymentMessage"></p>
  `;

  $("#paymentForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const utr = $("#paymentUTR").value.trim();

    try {
      await API("/api/orders", {
        method: "POST",
        body: JSON.stringify({ gameId: id, utr })
      });

      showMessage("#paymentMessage", "Payment details submitted. Await admin approval.");
      loadOrders();
    } catch (error) {
      showMessage("#paymentMessage", error.message);
    }
  });

  paymentBox.scrollIntoView({ behavior: "smooth" });
}

async function loadOrders() {
  if (!currentUser) return;

  try {
    const result = await API("/api/my-orders");
    const orders = result.orders || [];
    const history = $("#purchaseHistory");

    if (!history) return;

    if (!orders.length) {
      history.innerHTML = "<p>No purchase history yet.</p>";
      return;
    }

    history.innerHTML = orders.map((order) => `
      <div class="order-item">
        <h4>${escapeHTML(order.gameTitle || "Game")}</h4>
        <p>Order ID: ${escapeHTML(order.id)}</p>
        <p>UTR: ${escapeHTML(order.utr)}</p>
        <p>Status: <strong>${escapeHTML(order.status)}</strong></p>
        ${
          order.status === "APPROVED"
            ? `<button class="order-download"
                data-id="${escapeHTML(order.gameId)}">DOWNLOAD GAME</button>`
            : ""
        }
      </div>
    `).join("");

    history.querySelectorAll(".order-download").forEach((button) => {
      button.addEventListener("click", () => downloadGame(button.dataset.id));
    });
  } catch (error) {
    console.error("Order history error:", error);
  }
}

function renderUpdates(updates = []) {
  const list = $("#updatesList");
  if (!list) return;

  if (!updates.length) {
    list.innerHTML = "<p>No updates yet.</p>";
    return;
  }

  list.innerHTML = updates.map((update) => `
    <article class="update-card">
      <h3>${escapeHTML(update.title)}</h3>
      <p>${escapeHTML(update.description || "")}</p>
      <small>${escapeHTML(update.date || "")}</small>
    </article>
  `).join("");
}

async function startWebsite() {
  setupIntro();
  setupMenu();
  setupAuth();
  setupLogout();

  await loadSite();
  await checkLogin();
}

document.addEventListener("DOMContentLoaded", startWebsite);
