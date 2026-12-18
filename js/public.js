firebase.initializeApp(window.firebaseConfig);

const db = firebase.database();
const $ = (id) => document.getElementById(id);

let publishers = {};
let albums = {};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);
}

function albumCover(album) {
  return album.image || "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#fff4cf"/><circle cx="200" cy="200" r="80" fill="#6f1d36"/><circle cx="200" cy="200" r="25" fill="#f3c969"/></svg>');
}

function ratingValue(album) {
  if (album?.bgg_rating === null || album?.bgg_rating === undefined || String(album.bgg_rating).trim() === "") return null;
  const rating = Number(album.bgg_rating);
  return Number.isFinite(rating) ? rating : null;
}

function installCoverFallbacks(root) {
  root.querySelectorAll("img[data-fallback]").forEach((image) => {
    image.addEventListener("error", () => {
      if (image.dataset.fallbackApplied) return;
      image.dataset.fallbackApplied = "true";
      image.src = image.dataset.fallback;
    }, { once: true });
  });
}

function renderPublisherFilter() {
  const select = $("publisherFilter");
  const selected = select.value || "all";
  const options = Object.entries(publishers)
    .filter(([, publisher]) => publisher && typeof publisher === "object" && publisher.name)
    .sort(([, first], [, second]) => String(first.name).localeCompare(String(second.name)));

  select.innerHTML = `<option value="all">All publishers</option>` + options.map(([id, publisher]) =>
    `<option value="${escapeHtml(id)}">${escapeHtml(publisher.name)}</option>`
  ).join("");
  select.value = options.some(([id]) => id === selected) ? selected : "all";
}

function renderCollection() {
  const term = $("publicSearch").value.toLowerCase();
  const publisherId = $("publisherFilter").value;
  const sortBy = $("publicSort").value;
  const allEntries = Object.entries(albums).filter(([, album]) => album && typeof album === "object");
  const entries = allEntries.filter(([id, album]) => {
    const publisher = publishers[album.publisher_id];
    const publisherName = String(publisher?.name || "Unknown publisher");
    const matchesSearch = `${album.name ?? ""} ${album.release_year ?? ""} ${publisherName}`.toLowerCase().includes(term);
    const matchesPublisher = publisherId === "all" || album.publisher_id === publisherId;
    return matchesSearch && matchesPublisher;
  });

  if (sortBy === "newest") {
    entries.sort(([, first], [, second]) => (Number(second.release_year) || 0) - (Number(first.release_year) || 0));
  } else if (sortBy === "rating") {
    entries.sort(([, first], [, second]) => {
      const firstRating = ratingValue(first);
      const secondRating = ratingValue(second);
      if (firstRating === null) return secondRating === null ? 0 : 1;
      if (secondRating === null) return -1;
      return secondRating - firstRating;
    });
  } else if (sortBy === "title") {
    entries.sort(([, first], [, second]) => String(first.name || "Untitled album").localeCompare(String(second.name || "Untitled album")));
  }

  const isFiltered = Boolean(term) || publisherId !== "all";
  $("albumCount").textContent = isFiltered
    ? `Showing ${entries.length} of ${allEntries.length} albums`
    : `Showing ${entries.length} albums`;

  $("publicAlbums").innerHTML = entries.length ? entries.map(([id, album]) => {
    const publisher = publishers[album.publisher_id];
    const title = String(album.name || "Untitled album");
    const cover = albumCover(album);
    const rating = ratingValue(album);
    return `<button class="public-card" type="button" data-album-id="${escapeHtml(id)}" aria-label="View ${escapeHtml(title)}">
      <span class="public-card-image"><img src="${escapeHtml(cover)}" data-fallback="${escapeHtml(albumCover({}))}" alt="${escapeHtml(title)} cover">${rating !== null ? `<span class="rating-badge">★ ${escapeHtml(rating)}</span>` : ""}</span>
      <div class="public-card-body">
        <h2>${escapeHtml(title)}</h2>
        <div class="public-card-meta">${escapeHtml(publisher?.name || "Unknown publisher")}${album.release_year ? ` · ${escapeHtml(album.release_year)}` : ""}</div>
      </div>
    </button>`;
  }).join("") : `<div class="empty-public">No albums found.</div>`;

  installCoverFallbacks($("publicAlbums"));
}

$("publicAlbums").addEventListener("click", (event) => {
  const card = event.target.closest("[data-album-id]");
  if (!card) return;
  window.location.hash = `album/${encodeURIComponent(card.dataset.albumId)}`;
});

function renderDetail(albumId) {
  const album = albums[albumId];
  if (!album) {
    $("albumDetail").innerHTML = `<div class="empty-public">Album not found.</div>`;
    return;
  }

  const publisher = publishers[album.publisher_id];
  const title = String(album.name || "Untitled album");
  const cover = albumCover(album);
  const rating = ratingValue(album);
  const songLink = album.url ? `<a class="detail-link" href="${escapeHtml(album.url)}" target="_blank" rel="noopener">Listen to album</a>` : "";
  const reviewLink = album.bgg_url ? `<a class="detail-link secondary" href="${escapeHtml(album.bgg_url)}" target="_blank" rel="noopener">View rating / review</a>` : "";
  const facts = [
    album.release_year !== null && album.release_year !== undefined && String(album.release_year).trim() !== "" ? `<span class="detail-fact">Released ${escapeHtml(album.release_year)}</span>` : "",
    rating !== null ? `<span class="detail-fact">Rating ${escapeHtml(rating)}</span>` : ""
  ].filter(Boolean).join("");
  const description = String(album.description || "").trim();
  const lyricsText = String(album.lyrics || "").trim();
  const lyrics = lyricsText ? `<div class="lyrics"><h2>Lyrics</h2><div class="lyrics-text">${escapeHtml(lyricsText)}</div></div>` : "";
  const links = songLink || reviewLink ? `<div class="detail-links">${songLink}${reviewLink}</div>` : "";
  const compactClass = !description && !lyricsText ? " compact-detail" : "";

  $("albumDetail").innerHTML = `<div class="album-detail-card${compactClass}">
    <img class="detail-cover" src="${escapeHtml(cover)}" data-fallback="${escapeHtml(albumCover({}))}" alt="${escapeHtml(title)} cover">
    <div class="detail-content">
      <div class="detail-publisher">${escapeHtml(publisher?.name || "Unknown publisher")}</div>
      <h1>${escapeHtml(title)}</h1>
      ${facts ? `<div class="detail-facts">${facts}</div>` : ""}
      ${description ? `<p class="detail-description">${escapeHtml(description)}</p>` : ""}
      ${links}
      ${lyrics}
    </div>
  </div>`;
  installCoverFallbacks($("albumDetail"));
}

function updateRoute() {
  const match = window.location.hash.match(/^#album\/([^/]+)$/);
  if (match) {
    $("collectionView").hidden = true;
    $("detailView").hidden = false;
    renderDetail(decodeURIComponent(match[1]));
  } else {
    $("collectionView").hidden = false;
    $("detailView").hidden = true;
  }
}

$("publicSearch").addEventListener("input", renderCollection);
$("publicSort").addEventListener("change", renderCollection);
$("publisherFilter").addEventListener("change", renderCollection);
$("backButton").addEventListener("click", () => {
  window.location.hash = "";
});
window.addEventListener("hashchange", updateRoute);

db.ref("publishers").on("value", (snapshot) => {
  publishers = snapshot.val() || {};
  renderPublisherFilter();
  renderCollection();
  updateRoute();
});

db.ref("songs").on("value", (snapshot) => {
  albums = snapshot.val() || {};
  renderCollection();
  updateRoute();
});
