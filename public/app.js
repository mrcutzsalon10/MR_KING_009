
"use strict";

const $ = selector => document.querySelector(selector);

let currentUser = null;
let siteData = null;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : {
        "Content-Type": "application/json"
      }),
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

function message(selector, text, success = false) {
  const element = $(selector);
  if (!element) return;

  element.textContent = text;
  element.style.color = success ? "#8de6a2" : "#e9bd67";
}

/* INTRO ANIMATION */

function closeIntro() {
  const intro = $("#intro");
  if (!intro) return;

  intro.classList.add("intro-exit");

  setTimeout(() => {
    intro.hidden = true;
  }, 850);

  try {
    sessionStorage.setItem("mrking_intro_seen", "yes");
  } catch {}
}

function setupIntro() {
  const intro = $("#intro");
  if (!intro) return;

  let seen = false;

  try {
    seen = sessionStorage.getItem("mrking_intro_seen") === "yes";
  } catch {}

  if (seen) {
    intro.hidden = true;
    return;
  }

  $("#skipIntro")?.addEventListener("click", closeIntro);
  $("#enterSite")?.addEventListener("click", closeIntro);
}

/* MOBILE MENU */

$("#menu")?.addEventListener("click", () => {
  $("#nav")?.classList.toggle("open");
});

document.querySelectorAll("#nav a").forEach(link => {
  link.addEventListener("click", () => {
    $("#nav")?.classList.remove("open");
  });
});

/* LOGIN MODAL */

function openAuth(mode = "login") {
  const modal = $("#authModal");
  if (!modal) return;

  modal.hidden = false;
  setAuthMode(mode);
}

function closeAuth() {
  if ($("#authModal")) $("#authModal").hidden = true;
}

function setAuthMode(mode) {
  const login = mode === "login";

  $("#loginForm").hidden = !login;
  $("#registerForm").hidden = login;

  $("#loginTab").classList.toggle("active", login);
  $("#registerTab").classList.toggle("active", !login);

  $("#authHeading").innerHTML = login
    ? "GAMER <em>LOGIN</em>"
    : "GAMER <em>REGISTER</em>";
}

$("#openLogin")?.addEventListener("click", () => openAuth("login"));
$("#accountLogin")?.addEventListener("click", () => openAuth("login"));
$("#closeAuth")?.addEventListener("click", closeAuth);

$("#loginTab")?.addEventListener("click", () => setAuthMode("login"));
$("#registerTab")?.addEventListener("click", () => setAuthMode("register"));

$("#authModal")?.addEventListener("click", event => {
  if (event.target.id === "authModal") closeAuth();
});

$("#openProfile")?.addEventListener("click", () => {
  $("#account")?.scrollIntoView({ behavior: "smooth" });
});

/* LOGIN */

$("#loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  message("#loginMessage", "Logging in...");

  try {
    const result = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        identity: $("#loginIdentity").value.trim(),
        password: $("#loginPassword").value
      })
    });

    currentUser = result.user;
    closeAuth();
    updateAccount();
    await loadOrders();

    $("#loginForm").reset();
    message("#loginMessage", "");

    alert("Welcome to NATHANI EMPIRE!");

  } catch (error) {
    message("#loginMessage", error.message);
  }
});

/* REGISTRATION */

$("#registerForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  message("#registerMessage", "Creating your account...");

  try {
    const result = await api("/api/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("#registerName").value.trim(),
        email: $("#registerEmail").value.trim(),
        phone: $("#registerPhone").value.trim(),
        password: $("#registerPassword").value
      })
    });

    currentUser = result.user;
    closeAuth();
    updateAccount();
    await loadOrders();

    $("#registerForm").reset();

    alert("Your Gamer Account has been created!");

  } catch (error) {
    message("#registerMessage", error.message);
  }
});

/* ACCOUNT */

function updateAccount() {
  const loggedIn = Boolean(currentUser);

  $("#accountGuest").hidden = loggedIn;
  $("#accountPanel").hidden = !loggedIn;

  $("#openLogin").hidden = loggedIn;
  $("#openProfile").hidden = !loggedIn;

  if (loggedIn) {
    $("#gamerName").textContent = currentUser.name;
    $("#gamerEmail").textContent = currentUser.email || "Email not added";
    $("#gamerPhone").textContent = currentUser.phone || "Mobile not added";
  }
}

$("#logoutBtn")?.addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
    currentUser = null;
    updateAccount();
    $("#purchaseHistory").innerHTML = "<p>No purchases yet.</p>";
    $("#paymentInfo").innerHTML =
      "<p>Login to view your payment information.</p>";
    renderGames();
    alert("You have logged out.");
  } catch (error) {
    alert(error.message);
  }
});

/* LOAD WEBSITE DATA */

async function loadSite() {
  try {
    siteData = await api("/api/site");

    const settings = siteData.settings || {};

    const name = settings.siteName || "MR_KING_009";
    const company = settings.companyName || "NATHANI EMPIRE";

    $("#brand").textContent = name;
    $("#footerBrand").textContent = name;
    $("#co").textContent = company;
    $("#introBrand").textContent = name;

    document.title = name + " | " + company;

    $("#insta").href = settings.instagram ||
      "https://www.instagram.com/MR_NATHANI_009/";

    renderGames();
    renderUpdates();

  } catch (error) {
    console.error("Website loading error:", error);
    $("#gamesGrid").innerHTML =
      "<p>Games could not be loaded. Please try again later.</p>";
  }
}

/* GAMES */

function renderGames() {
  if (!siteData) return;

  const games = siteData.games || [];

  $("#gamesGrid").innerHTML = games.map(game => {
    const available = game.status === "AVAILABLE";
    const paid = game.type === "PAID";

    let action = "";

    if (!available) {
      action = `<button class="btn ghost" disabled>
        ${esc(game.status)}
      </button>`;
    } else if (paid && !currentUser) {
      action = `<button class="btn" data-login="true">
        LOGIN TO PURCHASE
      </button>`;
    } else if (paid) {
      action = `<button class="btn" data-buy="${Number(game.id)}">
        BUY GAME ₹${Number(game.price)}
      </button>`;
    } else {
      action = `<a class="btn" href="/api/download/${Number(game.id)}">
        DOWNLOAD GAME ↗
      </a>`;
    }

    return `
      <article class="card">
        <div class="visual">♛</div>
        <div class="info">
          <span class="status">${esc(game.status)}</span>
          <h3>${esc(game.title)}</h3>
          <p>${esc(game.genre)} — ${esc(game.description)}</p>
          <p><strong>${paid ? "₹" + Number(game.price) : "FREE"}</strong></p>
          ${action}
        </div>
      </article>
    `;
  }).join("") || "<p>No games available yet.</p>";
}

$("#gamesGrid")?.addEventListener("click", event => {
  const loginButton = event.target.closest("[data-login]");
  const buyButton = event.target.closest("[data-buy]");

  if (loginButton) {
    openAuth("login");
  }

  if (buyButton) {
    openPayment(Number(buyButton.dataset.buy));
  }
});

/* PAID GAME PAYMENT */

function openPayment(gameId) {
  if (!currentUser) {
    openAuth("login");
    return;
  }

  const game = (siteData?.games || []).find(g => g.id === gameId);

  if (!game || game.type !== "PAID" || game.status !== "AVAILABLE") {
    alert("This game is not available for purchase.");
    return;
  }

  const qr = siteData.settings.paymentQr || "";
  const note = siteData.settings.paymentNote || "";

  if (!qr) {
    alert("Payment QR is not configured yet. Please check again later.");
    return;
  }

  $("#paymentInfo").innerHTML = `
    <div class="payment-item">
      <h3>${esc(game.title)}</h3>
      <p>Game Price: <strong>₹${Number(game.price)}</strong></p>
      <p>${esc(note)}</p>

      <img src="${esc(qr)}"
        alt="Official payment QR"
        style="display:block;max-width:230px;width:100%;margin:20px auto;background:white;padding:10px">

      <p>After payment, enter your UTR / reference number below.</p>

      <form id="paymentForm">
        <input id="paymentUtr"
          type="text"
          minlength="6"
          maxlength="40"
          placeholder="Enter UTR / Reference Number"
          required>

        <button class="btn" type="submit">
          SUBMIT PAYMENT DETAILS
        </button>

        <p id="paymentMessage" class="form-message"></p>
      </form>
    </div>
  `;

  $("#payment").scrollIntoView({ behavior: "smooth" });

  $("#paymentForm").addEventListener("submit", async event => {
    event.preventDefault();

    const utr = $("#paymentUtr").value.trim();

    message("#paymentMessage", "Submitting payment details...");

    try {
      await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          gameId,
          utr
        })
      });

      $("#paymentInfo").innerHTML = `
        <div class="payment-item">
          <h3>PAYMENT SUBMITTED</h3>
          <p>Your payment reference has been submitted successfully.</p>
          <p>Status: <strong style="color:#e9bd67">PENDING VERIFICATION</strong></p>
          <p>Admin will check your actual payment and update the order.</p>
        </div>
      `;

      await loadOrders();

    } catch (error) {
      message("#paymentMessage", error.message);
    }
  });
}

/* PURCHASE HISTORY */

async function loadOrders() {
  if (!currentUser) return;

  try {
    const result = await api("/api/my-orders");
    const orders = result.orders || [];

    if (!orders.length) {
      $("#purchaseHistory").innerHTML = "<p>No purchases yet.</p>";
      return;
    }

    $("#purchaseHistory").innerHTML = orders.map(order => {
      const statusColor =
        order.status === "APPROVED" ? "#8de6a2" :
        order.status === "REJECTED" ? "#ff7777" : "#e9bd67";

      return `
        <div class="purchase-item">
          <h3>${esc(order.gameTitle)}</h3>
          <p>Amount: ₹${Number(order.amount)}</p>
          <p>UTR: ${esc(order.utr)}</p>
          <p>Order ID: ${esc(order.id)}</p>
          <p>Date: ${esc(new Date(order.createdAt).toLocaleString())}</p>
          <p>Status:
            <strong style="color:${statusColor}">
              ${esc(order.status)}
            </strong>
          </p>
          ${
            order.status === "APPROVED"
              ? `<a class="btn" href="/api/download/${Number(order.gameId)}">
                   DOWNLOAD GAME ↗
                 </a>`
              : order.status === "REJECTED"
                ? "<p>Payment was rejected. Contact Admin for assistance.</p>"
                : "<p>Waiting for Admin payment verification.</p>"
          }
        </div>
      `;
    }).join("");

  } catch (error) {
    $("#purchaseHistory").innerHTML =
      `<p>${esc(error.message)}</p>`;
  }
}

/* UPDATES */

function renderUpdates() {
  const updates = siteData?.updates || [];

  $("#updatesList").innerHTML = updates.map(update => `
    <article class="update">
      <time>${esc(update.date)}</time>
      <div>
        <h3>${esc(update.title)}</h3>
        <p>${esc(update.body)}</p>
      </div>
    </article>
  `).join("") || "<p>No updates yet.</p>";
}

/* CHECK EXISTING LOGIN */

async function checkLogin() {
  try {
    const result = await api("/api/me");
    currentUser = result.user;
    updateAccount();
    await loadOrders();
  } catch {
    currentUser = null;
    updateAccount();
  }
}

/* START WEBSITE */

async function startWebsite() {
  setupIntro();
  await loadSite();
  await checkLogin();
}

startWebsite();
