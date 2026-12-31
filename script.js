
const intro = document.getElementById("intro");

function enter() {
  intro.classList.add("hidden");
}

document.getElementById("enterBtn").addEventListener("click", enter);
document.getElementById("skipBtn").addEventListener("click", enter);

document.getElementById("menuBtn").addEventListener("click", () => {
  document.querySelector(".topbar").classList.toggle("nav-open");
});

document.querySelectorAll("nav a").forEach(a => {
  a.addEventListener("click", () => {
    document.querySelector(".topbar").classList.remove("nav-open");
  });
});

document.getElementById("year").textContent = new Date().getFullYear();

async function loadSettings() {
  try {
    const s = await fetch("/api/settings").then(r => r.json());

    const site = s.siteName || "MR_KING_009";
    const company = s.companyName || "NATHANI EMPIRE";

    document.title = `${site} | ${company}`;

    ["brandName", "heroName", "introName", "footerName"].forEach(id => {
      document.getElementById(id).textContent = site;
    });

    ["introCompany", "heroCompany", "footerCompany"].forEach(id => {
      document.getElementById(id).textContent = company + " PRESENTS";
    });

    document.getElementById("heroCompanyName").textContent = company;
    document.getElementById("aboutCompany").innerHTML =
      company.replace(" ", " <span>");

    if (s.logoUrl) {
      document.getElementById("brandLogo").src = s.logoUrl;
      document.querySelector(".intro-logo").src = s.logoUrl;
    }

    if (s.instagram) {
      document.getElementById("instagramLink").href = s.instagram;
    }
  } catch (e) {
    console.error("Settings error", e);
  }
}

async function loadGames() {
  const grid = document.getElementById("gameGrid");

  try {
    const games = await fetch("/api/games").then(r => r.json());
    grid.innerHTML = "";

    if (!games.length) {
      grid.innerHTML = "<p class='section-note'>Games coming soon. Stay tuned!</p>";
      return;
    }

    games.forEach(game => {
      const card = document.createElement("article");
      card.className = "game-card";

      const art = document.createElement("div");
      art.className = "game-art";

      if (game.image_url) {
        art.style.backgroundImage = `linear-gradient(#0005,#000b),url("${game.image_url}")`;
        art.style.backgroundSize = "cover";
        art.style.backgroundPosition = "center";
      }

      const title = document.createElement("h3");
      title.className = "game-title";
      title.textContent = game.name;
      art.appendChild(title);

      const info = document.createElement("div");
      info.className = "game-info";

      const desc = document.createElement("p");
      desc.textContent = game.description || "Enter a new gaming world.";

      const status = document.createElement("span");
      status.className = "tag";
      status.textContent = game.status || "Coming Soon";

      const price = document.createElement("p");
      price.className = "price-line";
      price.textContent = game.price_type === "Paid"
        ? "PRICE: ₹" + game.price
        : "PRICE: FREE";

      const button = document.createElement("a");
      button.className = "gold-button download-button";
      button.textContent = game.status === "Live" ? "DOWNLOAD GAME →" : "COMING SOON";
      button.href = game.status === "Live" ? game.download_url : "#";
      button.target = "_blank";
      button.rel = "noopener";

      if (game.status !== "Live" || !game.download_url) {
        button.classList.add("disabled");
        button.addEventListener("click", e => e.preventDefault());
      }

      info.append(desc, status, price, button);
      card.append(art, info);
      grid.appendChild(card);
    });
  } catch {
    grid.innerHTML = "<p class='section-note'>Could not load games.</p>";
  }
}

async function loadUpdates() {
  const grid = document.getElementById("updateGrid");

  try {
    const updates = await fetch("/api/updates").then(r => r.json());
    grid.innerHTML = "";

    if (!updates.length) {
      grid.innerHTML = "<p class='section-note'>No updates yet.</p>";
      return;
    }

    updates.forEach((item, i) => {
      const card = document.createElement("article");
      card.className = "update-box";

      const number = document.createElement("div");
      number.className = "update-number";
      number.textContent = String(i + 1).padStart(2, "0");

      const title = document.createElement("h3");
      title.textContent = item.title;

      const text = document.createElement("p");
      text.textContent = item.content;

      const date = document.createElement("span");
      date.className = "tag";
      date.textContent = new Date(item.created_at).toLocaleDateString();

      card.append(number, title, text, date);
      grid.appendChild(card);
    });
  } catch {
    grid.innerHTML = "<p class='section-note'>Could not load updates.</p>";
  }
}

loadSettings();
loadGames();
loadUpdates();
