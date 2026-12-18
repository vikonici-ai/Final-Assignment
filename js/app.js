firebase.initializeApp(window.firebaseConfig);

const auth = firebase.auth();
const db = firebase.database();
const storage = firebase.storage();

const $ = (id) => document.getElementById(id);
let publishers = {};
let albums = {};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" })[char]);
}

function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.className = `toast show${isError ? " error" : ""}`;
  setTimeout(() => el.className = "toast", 3000);
}

function openModal(modalId) { $(modalId).classList.add("open"); }
function closeModal(modalId) { $(modalId).classList.remove("open"); }

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  button.textContent = "Signing in…";
  try {
    await auth.signInWithEmailAndPassword($("email").value.trim(), $("password").value);
  } catch (error) {
    toast(error.message.replace("Firebase:", ""), true);
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
});

$("logoutBtn").addEventListener("click", () => auth.signOut());

auth.onAuthStateChanged((user) => {
  if (user) {
    $("loginView").style.display = "none";
    $("app").classList.add("authenticated");
    $("userEmail").textContent = user.email;
    $("avatar").textContent = (user.email || "A").charAt(0).toUpperCase();
    listenToDatabase();
  } else {
    $("loginView").style.display = "grid";
    $("app").classList.remove("authenticated");
  }
});

document.querySelectorAll(".nav button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav button").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".section").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    $(button.dataset.section).classList.add("active");
  });
});

document.querySelectorAll(".close-modal").forEach((button) => button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop").id)));
document.querySelectorAll(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("click", (event) => { if (event.target === backdrop) closeModal(backdrop.id); }));

function listenToDatabase() {
  db.ref("publishers").on("value", (snapshot) => {
    publishers = snapshot.val() || {};
    renderPublishers();
    renderPublisherOptions();
    $("publisherCount").textContent = Object.keys(publishers).length;
  });
  db.ref("songs").on("value", (snapshot) => {
    albums = snapshot.val() || {};
    renderAlbums();
    $("albumCount").textContent = Object.keys(albums).length;
    const values = Object.values(albums).map((album) => Number(album.bgg_rating)).filter((rating) => Number.isFinite(rating));
    $("averageRating").textContent = values.length ? (values.reduce((sum, rating) => sum + rating, 0) / values.length).toFixed(1) : "—";
  });
}

function publisherLogo(publisher) {
  return publisher.logo || "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#fff4cf"/><text x="50%" y="54%" text-anchor="middle" font-size="28" fill="#6f1d36">P</text></svg>');
}

function albumCover(album) {
  return album.image || "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#fff4cf"/><circle cx="200" cy="150" r="55" fill="#6f1d36"/><circle cx="200" cy="150" r="18" fill="#f3c969"/></svg>');
}

function renderPublishers() {
  const term = $("publisherSearch").value.toLowerCase();
  const entries = Object.entries(publishers).filter(([, publisher]) => String(publisher.name || "").toLowerCase().includes(term));
  $("publisherRows").innerHTML = entries.length ? entries.map(([id, publisher]) => `
    <tr>
      <td><div class="item-title"><img class="thumb logo" src="${escapeHtml(publisherLogo(publisher))}" alt=""><span>${escapeHtml(publisher.name)}</span></div></td>
      <td>${publisher.url ? `<a href="${escapeHtml(publisher.url)}" target="_blank" rel="noopener" class="muted">${escapeHtml(publisher.url)}</a>` : `<span class="muted">—</span>`}</td>
      <td class="hide-mobile"><span class="muted">${escapeHtml(id)}</span></td>
      <td><div class="actions"><button class="icon-btn edit-publisher" data-id="${escapeHtml(id)}" title="Edit">✎</button><button class="icon-btn delete-publisher" data-id="${escapeHtml(id)}" title="Delete">⌫</button></div></td>
    </tr>`).join("") : `<tr><td colspan="4"><div class="empty">No publishers found.</div></td></tr>`;

  document.querySelectorAll(".edit-publisher").forEach((button) => button.addEventListener("click", () => editPublisher(button.dataset.id)));
  document.querySelectorAll(".delete-publisher").forEach((button) => button.addEventListener("click", () => deletePublisher(button.dataset.id)));
}

function renderPublisherOptions() {
  const current = $("albumPublisher").value;
  $("publisherOptions").innerHTML = Object.entries(publishers)
    .map(([, publisher]) => `<option value="${escapeHtml(publisher.name)}"></option>`)
    .join("");

  if (Object.hasOwn(publishers, current)) {
    $("albumPublisher").value = publishers[current].name || "";
  } else if (current) {
    $("albumPublisher").value = current;
  }
}

function renderAlbums() {
  const term = $("albumSearch").value.toLowerCase();
  const entries = Object.entries(albums).filter(([, album]) => `${album.name} ${album.release_year}`.toLowerCase().includes(term));
  $("albumGrid").innerHTML = entries.length ? entries.map(([id, album]) => {
    const publisher = publishers[album.publisher_id];
    return `<article class="album-card">
      <img class="album-cover" src="${escapeHtml(albumCover(album))}" alt="${escapeHtml(album.name)} cover">
      <div class="album-body"><h3>${escapeHtml(album.name)}</h3><div class="album-meta">${escapeHtml(publisher?.name || "Unknown publisher")} · ${escapeHtml(album.release_year || "—")}</div>
        <div class="album-actions"><span class="rating">${escapeHtml(album.bgg_rating || "—")} rating</span><div class="actions"><button class="icon-btn edit-album" data-id="${escapeHtml(id)}" title="Edit">✎</button><button class="icon-btn delete-album" data-id="${escapeHtml(id)}" title="Delete">⌫</button></div></div>
      </div></article>`;
  }).join("") : `<div class="empty" style="grid-column:1/-1">No albums found.</div>`;

  const recent = Object.entries(albums).slice(-4).reverse();
  $("recentAlbums").innerHTML = recent.length ? recent.map(([, album]) => {
    const publisher = publishers[album.publisher_id];
    return `<article class="album-card"><img class="album-cover" src="${escapeHtml(albumCover(album))}" alt=""><div class="album-body"><h3>${escapeHtml(album.name)}</h3><div class="album-meta">${escapeHtml(publisher?.name || "Unknown publisher")}</div></div></article>`;
  }).join("") : `<div class="empty" style="grid-column:1/-1">Add your first album.</div>`;

  document.querySelectorAll(".edit-album").forEach((button) => button.addEventListener("click", () => editAlbum(button.dataset.id)));
  document.querySelectorAll(".delete-album").forEach((button) => button.addEventListener("click", () => deleteAlbum(button.dataset.id)));
}

$("publisherSearch").addEventListener("input", renderPublishers);
$("albumSearch").addEventListener("input", renderAlbums);

$("addPublisher").addEventListener("click", () => {
  $("publisherForm").reset(); $("publisherId").value = ""; $("publisherPreview").style.display = "none";
  $("publisherModalTitle").textContent = "Add publisher"; openModal("publisherModal");
});

function editPublisher(id) {
  const publisher = publishers[id];
  $("publisherId").value = id; $("publisherName").value = publisher.name || "";
  $("publisherUrl").value = publisher.url || ""; $("publisherLogo").value = publisher.logo || "";
  $("publisherPreview").src = publisherLogo(publisher); $("publisherPreview").style.display = "block";
  $("publisherModalTitle").textContent = "Edit publisher"; openModal("publisherModal");
}

async function uploadImage(file, folder) {
  if (!file) return null;
  const safeName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
  const path = `${folder}/${Date.now()}_${safeName}`;
  const fileRef = storage.ref(path);
  const snapshot = await fileRef.put(file);
  return snapshot.ref.getDownloadURL();
}

$("publisherFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $("publisherPreview").src = URL.createObjectURL(file); $("publisherPreview").style.display = "block";
});

$("publisherForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = event.submitter; submitButton.disabled = true;
  try {
    let logo = $("publisherLogo").value.trim();
    const file = $("publisherFile").files[0];
    if (file) logo = await uploadImage(file, "publishers");
    const id = $("publisherId").value;
    const data = { name: $("publisherName").value.trim(), logo, url: $("publisherUrl").value.trim() };
    if (id) await db.ref(`publishers/${id}`).update(data);
    else await db.ref("publishers").push(data);
    closeModal("publisherModal"); toast(id ? "Publisher updated" : "Publisher added");
  } catch (error) { toast(error.message, true); }
  finally { submitButton.disabled = false; }
});

async function deletePublisher(id) {
  if (!confirm("Delete this publisher? Albums linked to it will remain.")) return;
  try { await db.ref(`publishers/${id}`).remove(); toast("Publisher deleted"); }
  catch (error) { toast(error.message, true); }
}

$("addAlbum").addEventListener("click", () => {
  $("albumForm").reset(); $("albumId").value = ""; $("albumPreview").style.display = "none";
  renderPublisherOptions(); $("albumModalTitle").textContent = "Add album"; openModal("albumModal");
});

function editAlbum(id) {
  const album = albums[id];
  $("albumId").value = id; $("albumName").value = album.name || "";
  $("albumYear").value = album.release_year || ""; $("albumRating").value = album.bgg_rating || "";
  $("albumUrl").value = album.url || ""; $("albumBggUrl").value = album.bgg_url || "";
  $("albumImage").value = album.image || "";
  $("albumDescription").value = album.description || "";
  $("albumLyrics").value = album.lyrics || "";
  renderPublisherOptions(); $("albumPublisher").value = publishers[album.publisher_id]?.name || "";
  $("albumPreview").src = albumCover(album); $("albumPreview").style.display = "block";
  $("albumModalTitle").textContent = "Edit album"; openModal("albumModal");
}

$("albumFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $("albumPreview").src = URL.createObjectURL(file); $("albumPreview").style.display = "block";
});

$("albumForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = event.submitter; submitButton.disabled = true;
  try {
    let image = $("albumImage").value.trim();
    const file = $("albumFile").files[0];
    if (file) image = await uploadImage(file, "albums");
    const id = $("albumId").value;
    const publisherName = $("albumPublisher").value.trim();
    const publisherEntry = Object.entries(publishers).find(([, publisher]) =>
      String(publisher.name || "").toLowerCase() === publisherName.toLowerCase()
    );
    const publisher_id = publisherEntry?.[0] || "";
    const data = {
      name: $("albumName").value.trim(),
      release_year: Number($("albumYear").value),
      image,
      url: $("albumUrl").value.trim(),
      bgg_rating: Number($("albumRating").value) || 0,
      bgg_url: $("albumBggUrl").value.trim(),
      description: $("albumDescription").value.trim(),
      lyrics: $("albumLyrics").value.trim(),
      publisher_id
    };
    if (id) await db.ref(`songs/${id}`).update(data);
    else await db.ref("songs").push(data);
    closeModal("albumModal"); toast(id ? "Album updated" : "Album added");
  } catch (error) { toast(error.message, true); }
  finally { submitButton.disabled = false; }
});

async function deleteAlbum(id) {
  if (!confirm("Delete this album?")) return;
  try { await db.ref(`songs/${id}`).remove(); toast("Album deleted"); }
  catch (error) { toast(error.message, true); }
}
