// =============================
// CONFIG
// =============================
const FILE_REGIONS = "data/provinsi-dki-jakarta.geojson";
const FILE_FASKES  = "data/faskes_jakarta.geojson";

// Palette warna (akan dipilih otomatis per wilayah)
const PALETTE = [
  "#00C6FF", "#6A11CB", "#FF4D6D", "#00F5A0", "#FFD166",
  "#4D96FF", "#FF7A00", "#9D4EDD", "#3DDC97", "#F72585",
];

// =============================
// MAP + BASEMAPS
// =============================
const map = L.map("map", { zoomControl: true }).setView([-6.2, 106.85], 11);

const baseOSM = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 20,
  attribution: "© OpenStreetMap contributors",
});

const baseLight = L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
  maxZoom: 20,
  attribution: "© CARTO",
});

const baseSat = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  { maxZoom: 20, attribution: "© Esri" }
);

baseOSM.addTo(map);

// Attribution custom
map.attributionControl.setPrefix("");
map.attributionControl.addAttribution("WebGIS oleh Bagaskara Putera Marendra – NIM: 24611047");
map.attributionControl.addAttribution("Data: © OpenStreetMap contributors");

// Scale
L.control.scale({ imperial: false }).addTo(map);

// North arrow (simple)
const north = L.control({ position: "topright" });
north.onAdd = function () {
  const div = L.DomUtil.create("div");
  div.style.background = "rgba(255,255,255,.10)";
  div.style.border = "1px solid rgba(255,255,255,.14)";
  div.style.backdropFilter = "blur(12px)";
  div.style.borderRadius = "12px";
  div.style.padding = "8px";
  div.style.boxShadow = "0 10px 40px rgba(0,0,0,.35)";
  div.innerHTML = `<img src="img/north.png" alt="North" style="width:40px;height:40px;display:block;">`;
  return div;
};
north.addTo(map);

// Basemap switch UI
const basemapButtons = document.querySelectorAll(".switch-btn");
function setBasemap(which){
  // remove all
  [baseOSM, baseLight, baseSat].forEach(l => { if(map.hasLayer(l)) map.removeLayer(l); });
  if(which === "osm") baseOSM.addTo(map);
  if(which === "light") baseLight.addTo(map);
  if(which === "sat") baseSat.addTo(map);

  basemapButtons.forEach(b => b.classList.toggle("active", b.dataset.base === which));
}
basemapButtons.forEach(btn => btn.addEventListener("click", () => setBasemap(btn.dataset.base)));

// =============================
// ICONS
// =============================
const hospitalIcon = L.icon({
  iconUrl: "img/hospital.png",
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  popupAnchor: [0, -24],
});

const clinicIcon = L.icon({
  iconUrl: "img/clinic.png",
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  popupAnchor: [0, -24],
});

// =============================
// STATE
// =============================
let regionsGeojson = null;
let faskesGeojson  = null;

let regionsLayer = null;
let pointsLayer  = null;

let selectedFeature = null;
let selectedLayer = null;

// UI elements
const chipRegion   = document.getElementById("chip-region");
const statTotal    = document.getElementById("stat-total");
const statRS       = document.getElementById("stat-rs");
const statKlinik   = document.getElementById("stat-klinik");
const topList      = document.getElementById("top-list");

const btnReset = document.getElementById("btn-reset");
const btnClear = document.getElementById("btn-clear");

// =============================
// HELPERS
// =============================
function getRegionName(props){
  // coba beberapa field umum
  return props.nama || props.name || props.NAMOBJ || props.wadmkk || "Wilayah";
}

// hash string -> index palette
function hashToIndex(str, mod){
  let h = 0;
  for(let i=0;i<str.length;i++){
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h) % mod;
}

function regionStyle(feature){
  const name = getRegionName(feature.properties || {});
  const idx = hashToIndex(name, PALETTE.length);
  const color = PALETTE[idx];

  return {
    color: "rgba(255,255,255,.65)",
    weight: 2,
    fillColor: color,
    fillOpacity: 0.28,
    className: "region-path",
  };
}

function regionHoverStyle(feature){
  const name = getRegionName(feature.properties || {});
  const idx = hashToIndex(name, PALETTE.length);
  const color = PALETTE[idx];

  return {
    color: "rgba(255,255,255,.95)",
    weight: 3,
    fillColor: color,
    fillOpacity: 0.42,
    className: "region-path",
  };
}

function regionSelectedStyle(feature){
  const name = getRegionName(feature.properties || {});
  const idx = hashToIndex(name, PALETTE.length);
  const color = PALETTE[idx];

  return {
    color: "rgba(255,255,255,.98)",
    weight: 4,
    fillColor: color,
    fillOpacity: 0.58,
    className: "region-path",
  };
}

// Point in Polygon (ray casting), supports Polygon & MultiPolygon
function pointInPolygon(lng, lat, polygonCoords){
  // polygonCoords: array of linear rings [ [lng,lat], ... ]
  // only use outer ring [0]
  const ring = polygonCoords[0];
  let inside = false;
  for(let i=0, j=ring.length-1; i<ring.length; j=i++){
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];

    const intersect = ((yi > lat) !== (yj > lat))
      && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
    if(intersect) inside = !inside;
  }
  return inside;
}

function pointInFeature(pointFeature, regionFeature){
  const [lng, lat] = pointFeature.geometry.coordinates;
  const geom = regionFeature.geometry;

  if(!geom) return false;

  if(geom.type === "Polygon"){
    return pointInPolygon(lng, lat, geom.coordinates);
  }
  if(geom.type === "MultiPolygon"){
    return geom.coordinates.some(poly => pointInPolygon(lng, lat, poly));
  }
  return false;
}

function formatCount(n){
  if(n === null || n === undefined) return "-";
  return String(n);
}

function setPanel(regionName, total, rs, klinik, listItems){
  chipRegion.textContent = regionName || "Belum dipilih";
  statTotal.textContent  = formatCount(total);
  statRS.textContent     = formatCount(rs);
  statKlinik.textContent = formatCount(klinik);

  if(!listItems || listItems.length === 0){
    topList.innerHTML = `<div class="muted">Tidak ada data ditampilkan.</div>`;
    return;
  }

  topList.innerHTML = listItems.slice(0,10).map(item => `
    <div class="item">
      <div class="t">${escapeHtml(item.nama)}</div>
      <div class="s">${escapeHtml(item.alamat || "Alamat tidak tersedia")}</div>
    </div>
  `).join("");
}

function escapeHtml(str){
  return String(str ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

// build markers from features
function buildPointsLayer(features){
  return L.geoJSON(
    { type: "FeatureCollection", features },
    {
      pointToLayer: (feature, latlng) => {
        const kategori = (feature.properties?.kategori || "").toLowerCase();
        const icon = kategori.includes("rumah sakit") ? hospitalIcon : clinicIcon;
        return L.marker(latlng, { icon });
      },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        const nama = p.nama || "(Tanpa Nama)";
        const alamat = p.alamat || "Alamat tidak tersedia";
        const kategori = p.kategori || "Fasilitas Kesehatan";

        layer.bindPopup(`
          <div style="min-width:240px">
            <div style="font-weight:900; font-size:14px; margin-bottom:4px">${escapeHtml(nama)}</div>
            <div style="opacity:.85; margin-bottom:6px">${escapeHtml(kategori)}</div>
            <div style="opacity:.85">${escapeHtml(alamat)}</div>
          </div>
        `);
      }
    }
  );
}

function resetSelection(){
  selectedFeature = null;
  if(selectedLayer && regionsLayer){
    // reset style all
    regionsLayer.eachLayer(l => l.setStyle(regionStyle(l.feature)));
    selectedLayer = null;
  }
  // reset points layer show all
  if(pointsLayer){
    map.removeLayer(pointsLayer);
    pointsLayer = buildPointsLayer(faskesGeojson.features).addTo(map);
  }
  setPanel("Belum dipilih", null, null, null, []);
}

function fitToDKI(){
  if(regionsLayer){
    map.fitBounds(regionsLayer.getBounds(), { padding: [20,20] });
  }
}

// =============================
// LOAD DATA
// =============================
Promise.all([
  fetch(FILE_REGIONS).then(r => r.json()),
  fetch(FILE_FASKES).then(r => r.json()),
]).then(([regions, faskes]) => {
  regionsGeojson = regions;
  faskesGeojson  = faskes;

  // Regions layer (kota administratif)
  regionsLayer = L.geoJSON(regionsGeojson, {
    style: regionStyle,
    onEachFeature: (feature, layer) => {
      const nm = getRegionName(feature.properties || {});
      layer.bindTooltip(nm, { sticky: true, direction: "top", opacity: 0.9 });

      layer.on("mouseover", () => {
        if(selectedLayer && layer._leaflet_id === selectedLayer._leaflet_id) return;
        layer.setStyle(regionHoverStyle(feature));
      });

      layer.on("mouseout", () => {
        if(selectedLayer && layer._leaflet_id === selectedLayer._leaflet_id) return;
        layer.setStyle(regionStyle(feature));
      });

      layer.on("click", () => {
        // reset previous selected style
        if(selectedLayer){
          selectedLayer.setStyle(regionStyle(selectedLayer.feature));
        }

        selectedFeature = feature;
        selectedLayer = layer;
        layer.setStyle(regionSelectedStyle(feature));
        map.fitBounds(layer.getBounds(), { padding: [20,20] });

        // filter points inside selected region
        const inside = faskesGeojson.features.filter(pt => pointInFeature(pt, feature));

        // rebuild points layer
        if(pointsLayer) map.removeLayer(pointsLayer);
        pointsLayer = buildPointsLayer(inside).addTo(map);

        // stats
        let rs = 0, klinik = 0;
        const listItems = inside.map(f => ({
          nama: f.properties?.nama || "(Tanpa Nama)",
          alamat: f.properties?.alamat || "Alamat tidak tersedia",
          kategori: f.properties?.kategori || ""
        }));

        inside.forEach(f => {
          const k = (f.properties?.kategori || "").toLowerCase();
          if(k.includes("rumah sakit")) rs++;
          else klinik++;
        });

        setPanel(getRegionName(feature.properties || {}), inside.length, rs, klinik, listItems);
      });
    }
  }).addTo(map);

  // Initial points (show all)
  pointsLayer = buildPointsLayer(faskesGeojson.features).addTo(map);

  // Fit to DKI
  fitToDKI();

  // initial panel
  setPanel("Belum dipilih", null, null, null, []);
}).catch(err => {
  console.error(err);
  setPanel("Error", 0, 0, 0, [{ nama: "Gagal load GeoJSON", alamat: "Cek path file di folder data/." }]);
});

// Buttons
btnReset.addEventListener("click", () => fitToDKI());
btnClear.addEventListener("click", () => resetSelection());

// Optional: keyboard shortcut
window.addEventListener("keydown", (e) => {
  if(e.key === "Escape") resetSelection();
});
