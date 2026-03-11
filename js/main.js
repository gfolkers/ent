document.addEventListener("DOMContentLoaded", () => {
  // =========================
  // Configuration générale
  // =========================
  const DEFAULT_CENTER = [43.555, 1.18];
  const DEFAULT_ZOOM = 11;
  const MIN_ZOOM = 11;
  const MAX_ZOOM = 18;
  const MAP_BOUNDS = [[43.0, 0.0], [44.7, 4.09]];
  const LEFT_PANEL_RATIO = 0.3;

  const JAWG_ACCESS_TOKEN = "cWZonTyQBtrCu3JI8qafzk00Q8zsdkuVzhDV77fiGAkaf5vLxTLU2RPfY4e8y0zd";
  const OPENROUTESERVICE_API_KEY = "5b3ce3597851110001cf62480d7a09a33ca74a83bfbda743ee0bb38e";

  const MAP_TILE_ATTRIBUTION = "&copy; Jawg";
  const TOULOUSE_LINE_API = "https://data.toulouse-metropole.fr/api/explore/v2.1/catalog/datasets/ligne/records?where=ligne='";
  const TOULOUSE_LINE_API_SUFFIX = "'&limit=1&apikey=7b4c714a716a620461a98b466060980164c9fd95a0ac797635e80748";
  const TOULOUSE_STOPS_API = "https://data.toulouse-metropole.fr/api/records/1.0/download/?format=json&dataset=arrets-itineraire&timezone=Europe%2FBerlin&lang=fr&refine.ligne=";
  const NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org/search?q=";
  const NOMINATIM_VIEWBOX = "0.95,43.2,2,43.9";
  const ORS_ISOCHRONES_URL = "https://api.openrouteservice.org/v2/isochrones/";

  // =========================
  // État applicatif
  // =========================
  let catchmentCenter = null;
  let selectedTransportMode = "foot-walking";
  let activeDrawMode = null;
  let currentDrawHandler = null;
  let uploadedGeoJson = null;
  let uploadedGeoJsonLayer = null;
  let uploadedBufferLayer = null;
  let uploadedBufferCountMarker = null;
  let searchResultMarker = null;
  let selectedPolygonLayer = null;
  let transitLineBufferLayer = null;

  const geocodeCache = {};
  let latestAddressResults = [];

  // =========================
  // Carte et fonds de plan
  // =========================
  const map = L.map("map").setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  map.zoomControl.remove();
  map.setMaxBounds(MAP_BOUNDS);

  const baseLayers = {
    light: L.tileLayer(
      "https://{s}.tile.jawg.io/jawg-terrain/{z}/{x}/{y}{r}.png?access-token={accessToken}",
      {
        attribution: MAP_TILE_ATTRIBUTION,
        maxZoom: MAX_ZOOM,
        minZoom: MIN_ZOOM,
        accessToken: JAWG_ACCESS_TOKEN,
      }
    ),
    dark: L.tileLayer(
      "https://{s}.tile.jawg.io/jawg-dark/{z}/{x}/{y}{r}.png?access-token={accessToken}",
      {
        attribution: MAP_TILE_ATTRIBUTION,
        maxZoom: MAX_ZOOM,
        minZoom: MIN_ZOOM,
        accessToken: JAWG_ACCESS_TOKEN,
      }
    ),
  };

  baseLayers.light.addTo(map);

  // =========================
  // Couches métier
  // =========================
  const transitLineGroup = new L.LayerGroup().addTo(map);
  const isochroneLayerGroup = new L.LayerGroup().addTo(map);
  const userSelectionLayerGroup = new L.FeatureGroup().addTo(map);
  const clusteredCompaniesLayer = L.markerClusterGroup();

  // heatmap
  let heatmapData = [];
  const heatmapLayer = L.heatLayer(heatmapData, { radius: 25 });

  // masque PTU
  const ptuMaskLayer = L.geoJSON(maskPtu, {
    style: () => ({
      color: "#000000",
      fillColor: "#000000",
      weight: 1,
      fillOpacity: 0.1,
    }),
  }).addTo(map);

  function updatePtuMaskStyle(fillColor, fillOpacity) {
    ptuMaskLayer.setStyle({ fillColor, fillOpacity });
  }

  // =========================
  // Références DOM
  // =========================
  const reloadButton = document.getElementById("refresh");
  const darkModeCheckbox = document.getElementById("mode-slider");
  const zoomInButton = document.getElementById("zoomIn");
  const zoomOutButton = document.getElementById("zoomOut");
  const baseLayerOpacitySlider = document.getElementById("baseLayerOpacitySlider");

  const busLineForm = document.getElementById("busLineForm");
  const lineNumberInput = document.getElementById("lineNumberInput");
  const linesListTable = document.getElementById("linesList");

  const chalandiseButton = document.getElementById("chalandiseButton");
  const accessibilityCheckboxes = document.querySelectorAll("#accessibilityControls input[type='checkbox']");
  const clearZonesButton = document.getElementById("clearZones");
  const transportModeInputs = document.querySelectorAll("#transportControls input[type='radio']");

  const geojsonFileInput = document.getElementById("geojsonFileInput");
  const geojsonFileContainer = document.getElementById("geojsonFileContainer");
  const removeGeojsonButton = document.getElementById("removeGeojson");
  const bufferCheckbox = document.getElementById("bufferCheckbox");
  const bufferSlider = document.getElementById("bufferSlider");
  const bufferLabel = document.getElementById("buffer-label");
  const exportBufferButton = document.getElementById("exportBuffer");

  const polygonTooltip = document.getElementById("polygonTooltip");
  const rectangleTooltip = document.getElementById("rectangleTooltip");
  const drawPolygonButton = document.getElementById("drawPolygonButton");
  const drawRectangleButton = document.getElementById("drawRectangleButton");
  const cancelDrawButton = document.getElementById("cancelDrawButton");

  const searchContainer = document.getElementById("autocomplete-container");
  const searchInput = document.getElementById("search-input");
  const autocompleteList = document.getElementById("autocomplete-list");

  const entreprisesCheckbox = document.getElementById("entrepriseCheckbox");
  const plus100EmployesCheckbox = document.getElementById("plus100EmployesCheckbox");
  const from50to99EmployesCheckbox = document.getElementById("50to99EmployesCheckbox");
  const heatmapCheckbox = document.getElementById("heatmapCheckbox");
  const radiusSlider = document.getElementById("radiusSlider");
  const opacityMultiplierSlider = document.getElementById("opacityMultiplierSlider");

  // =========================
  // Utilitaires
  // =========================
  function toHex(value) {
    const hex = value.toString(16);
    return hex.length === 1 ? `0${hex}` : hex;
  }

  function rgbToHex(r, g, b) {
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function fitFeatureWithLeftPanelOffset(featureGeoJson) {
    const mapWidth = map.getContainer().clientWidth;
    const leftPadding = LEFT_PANEL_RATIO * mapWidth;
    const bounds = L.geoJSON(featureGeoJson).getBounds();

    map.fitBounds(bounds, {
      paddingTopLeft: [leftPadding, 0],
      paddingBottomRight: [0, 0],
    });
  }

  function fitBoundsWithLeftPanelOffset(bounds) {
    const mapWidth = map.getContainer().clientWidth;
    const leftPadding = Math.round(mapWidth * LEFT_PANEL_RATIO);

    map.fitBounds(bounds, {
      paddingTopLeft: [leftPadding, 0],
      paddingBottomRight: [0, 0],
    });
  }

  function debounce(fn, delayMs) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delayMs);
    };
  }

  function normalizeAddressLabel(result) {
    const road = result.address?.road || "";
    const houseNumber = result.address?.house_number || "";
    const city = result.address?.city || result.address?.town || result.address?.village || "";
    return `${road} ${houseNumber}, ${city}`.replace(/(^,)|(,$)/g, "").trim();
  }

  function clearAutocompleteResults() {
    autocompleteList.innerHTML = "";
  }

  function hideAutocomplete() {
    autocompleteList.style.display = "none";
  }

  function showAutocomplete() {
    autocompleteList.style.display = "block";
  }

  function createAutocompleteHeader(label) {
    const header = document.createElement("div");
    header.className = "autocomplete-header";
    header.innerHTML = label;
    return header;
  }

  function createAutocompleteItem({ label, type, onClick }) {
    const item = document.createElement("div");
    item.className = "autocomplete-item";
    item.textContent = label;
    item.dataset.type = type;
    item.dataset.value = label;
    item.addEventListener("click", onClick);
    return item;
  }

  function showMessageModal(message, isError = false, onConfirm = null) {
    const overlay = document.createElement("div");
    overlay.style.position = "fixed";
    overlay.style.top = "0";
    overlay.style.left = "0";
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.backgroundColor = "rgba(0, 0, 0, 0.5)";
    overlay.style.zIndex = "1000";

    const modal = document.createElement("div");
    modal.style.position = "absolute";
    modal.style.top = "50%";
    modal.style.left = "50%";
    modal.style.transform = "translate(-50%, -50%)";
    modal.style.backgroundColor = "#ffffff";
    modal.style.padding = "20px";
    modal.style.borderRadius = "10px";
    modal.style.boxShadow = "0 4px 6px rgba(0, 0, 0, 0.1)";
    modal.style.maxWidth = "400px";
    modal.style.width = "calc(100% - 40px)";

    const text = document.createElement("p");
    text.textContent = message;
    text.style.textAlign = "center";
    text.style.fontSize = "16px";
    text.style.color = isError ? "red" : "#000000";

    const confirmButton = document.createElement("button");
    confirmButton.innerText = "OK";
    confirmButton.style.backgroundColor = "#007bff";
    confirmButton.style.color = "#ffffff";
    confirmButton.style.border = "none";
    confirmButton.style.padding = "10px 20px";
    confirmButton.style.borderRadius = "5px";
    confirmButton.style.cursor = "pointer";
    confirmButton.style.fontSize = "15px";

    confirmButton.addEventListener("mouseover", () => {
      confirmButton.style.backgroundColor = "#0056b3";
    });

    confirmButton.addEventListener("mouseout", () => {
      confirmButton.style.backgroundColor = "#007bff";
    });

    confirmButton.addEventListener("click", () => {
      document.body.removeChild(overlay);
      if (onConfirm) onConfirm();
    });

    modal.appendChild(text);
    modal.appendChild(confirmButton);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }

  function exportObjectsToCsv(rows, filename) {
    if (!rows.length) return;

    const bom = "\ufeff";
    const header = Object.keys(rows[0]).join(";");
    const lines = rows
      .map((row) => Object.values(row).map((value) => `="${value}"`).join(";"))
      .join("\n");

    const csv = `${bom}${header}\n${lines}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function getCompaniesInsidePolygonFeature(polygonFeature) {
    const companiesInsidePolygon = [];

    companyPointLayer.eachLayer((companyMarker) => {
      const latlng = companyMarker.getLatLng();
      const point = turf.point([latlng.lng, latlng.lat]);

      if (turf.booleanPointInPolygon(point, polygonFeature)) {
        companiesInsidePolygon.push(companyMarker.feature.properties);
      }
    });

    return companiesInsidePolygon;
  }

  function extractPolygonFeatureFromBufferResult(bufferResult) {
    if (!bufferResult) return null;

    if (bufferResult.type === "Feature" && bufferResult.geometry) {
      return bufferResult;
    }

    if (bufferResult.type === "FeatureCollection" && Array.isArray(bufferResult.features) && bufferResult.features.length > 0) {
      return bufferResult.features[0];
    }

    return null;
  }

  function displayTransitLineBuffer(bufferFeature) {
    if (transitLineBufferLayer) {
      map.removeLayer(transitLineBufferLayer);
      transitLineBufferLayer = null;
    }

    transitLineBufferLayer = L.geoJSON(bufferFeature, {
      style: {
        color: "#FF0000",
        fillColor: "#FF0000",
        fillOpacity: 0.2,
        weight: 2,
      },
    }).addTo(map);
  }

  function removeMarkerChildrenFromLayer(layerGroup) {
    layerGroup.eachLayer((layer) => {
      if (layer instanceof L.Marker) {
        layer.remove();
      }
    });
  }

  function deduplicateStopsByHastusCode(stops) {
    const uniqueStops = [];
    const seenCodes = new Set();

    stops.forEach((stop) => {
      if (!seenCodes.has(stop.id_hastus)) {
        seenCodes.add(stop.id_hastus);
        uniqueStops.push(stop);
      }
    });

    return uniqueStops;
  }

  // =========================
  // Contrôles généraux
  // =========================
  reloadButton.addEventListener("click", () => {
    console.log("Bouton cliqué !");
    location.reload();
  });

  darkModeCheckbox.addEventListener("change", (event) => {
    if (event.target.checked) {
      map.removeLayer(baseLayers.light);
      map.addLayer(baseLayers.dark);
      updatePtuMaskStyle("black", 0.2);
    } else {
      map.removeLayer(baseLayers.dark);
      map.addLayer(baseLayers.light);
      updatePtuMaskStyle("#000000", 0.1);
    }
  });

  zoomInButton.addEventListener("click", () => map.zoomIn());
  zoomOutButton.addEventListener("click", () => map.zoomOut());

  baseLayerOpacitySlider.addEventListener("input", function () {
    const opacity = parseFloat(this.value);
    Object.values(baseLayers).forEach((layer) => layer.setOpacity(opacity));
  });

  // =========================
  // Icônes / styles métier
  // =========================
  const stopMarkerIcon = L.divIcon({
    html: '<div class="custom-icon"></div>',
    className: "",
  });

  function getTransportMaterialIcon(mode) {
    switch (mode.toLowerCase()) {
      case "bus":
      case "scolaire":
        return "directions_bus";
      case "metro":
        return "subway";
      case "tram":
        return "tram";
      case "navette":
        return "airport_shuttle";
      case "telepherique":
        return "tram";
      default:
        return "directions_bus";
    }
  }

  // =========================
  // Recherche de ligne Tisséo
  // =========================
  busLineForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const lineNumber = lineNumberInput.value.trim();
    if (!lineNumber) return;

    await searchAndDisplayTransitLine(lineNumber);
    lineNumberInput.value = "";
  });

  async function searchAndDisplayTransitLine(lineNumber) {
    const url = `${TOULOUSE_LINE_API}${lineNumber}${TOULOUSE_LINE_API_SUFFIX}`;

    try {
      const response = await fetch(url);
      const data = await response.json();
      console.log("Réponse API :", data);

      if (!data.results || data.results.length === 0) {
        alert("Numéro de ligne introuvable.");
        return;
      }

      const lineRecord = data.results[0];
      console.log("Enregistrement trouvé :", lineRecord);

      const geometryFeature = lineRecord.geo_shape;
      if (!geometryFeature?.geometry || geometryFeature.geometry.type !== "MultiLineString" || !geometryFeature.geometry.coordinates) {
        alert("La géométrie de la ligne est invalide ou introuvable.");
        return;
      }

      console.log("Valeurs brutes de couleur :", lineRecord.r, lineRecord.v, lineRecord.b);
      const red = parseInt(lineRecord.r, 10);
      const green = parseInt(lineRecord.v, 10);
      const blue = parseInt(lineRecord.b, 10);

      if (Number.isNaN(red) || Number.isNaN(green) || Number.isNaN(blue)) {
        console.warn("Les valeurs de couleur sont absentes ou invalides :", { red, green, blue });
        alert("Impossible de déterminer la couleur de la ligne.");
        return;
      }

      const lineColor = rgbToHex(red, green, blue);
      console.log("Couleur générée : " + lineColor);

      const mode = lineRecord.mode.toLowerCase();
      const baseStrokeStyle = {
        color: "#000000",
        weight: 5,
        opacity: 0.6,
        lineJoin: "round",
      };
      const coloredStrokeStyle = {
        color: lineColor,
        weight: 3,
        opacity: 0.9,
        lineJoin: "round",
      };

      if (["metro", "tram", "telepherique"].includes(mode)) {
        baseStrokeStyle.weight = 9;
        coloredStrokeStyle.weight = 7;
      }

      if (mode === "navette") {
        baseStrokeStyle.weight = 6;
        coloredStrokeStyle.weight = 4;
      }

      const blackOutline = L.geoJSON(geometryFeature.geometry, { style: baseStrokeStyle });
      const linePopupButtonClass = `export-line-buffer-${lineRecord.id_ligne}`;
      const coloredLine = L.geoJSON(geometryFeature.geometry, { style: coloredStrokeStyle }).bindPopup(`
        <strong>Nom de la ligne :</strong> ${lineRecord.nom_ligne}<br>
        <strong>ID ligne :</strong> ${lineRecord.id_ligne}<br>
        <strong>Mode :</strong> ${lineRecord.mode}<br><br>
        <button type="button" class="${linePopupButtonClass}">Exporter entreprises (buffer 300 m)</button>
      `);

      coloredLine.on("popupopen", (event) => {
        const popupElement = event.popup.getElement();
        const exportButton = popupElement?.querySelector(`.${linePopupButtonClass}`);
        if (!exportButton) return;

        exportButton.addEventListener("click", () => {
          console.info("[EXPORT_LIGNE] Début export buffer 300 m", {
            lineNumber,
            lineId: lineRecord.id_ligne,
            geometryType: geometryFeature.geometry?.type,
          });

          let lineBufferResult;
          try {
            lineBufferResult = turf.buffer(geometryFeature.geometry, 0.3, { units: "kilometers" });
          } catch (error) {
            console.error("[EXPORT_LIGNE] Erreur turf.buffer", error);
            showMessageModal("Erreur : impossible de générer la zone tampon de 300 mètres autour de cette ligne. Regardez la console (F12) et partagez les logs.", true);
            return;
          }

          const lineBufferFeature = extractPolygonFeatureFromBufferResult(lineBufferResult);
          if (!lineBufferFeature || !lineBufferFeature.geometry) {
            console.error("[EXPORT_LIGNE] Buffer invalide", lineBufferResult);
            showMessageModal("Erreur : buffer invalide. Regardez la console (F12) et partagez les logs.", true);
            return;
          }

          console.info("[EXPORT_LIGNE] Buffer généré", {
            bufferType: lineBufferResult.type,
            geometryType: lineBufferFeature.geometry.type,
          });

          displayTransitLineBuffer(lineBufferFeature);

          let companiesInsideBuffer = [];
          try {
            companiesInsideBuffer = getCompaniesInsidePolygonFeature(lineBufferFeature);
          } catch (error) {
            console.error("[EXPORT_LIGNE] Erreur lors du filtrage des entreprises", error);
            showMessageModal("Erreur pendant le filtrage des entreprises. Regardez la console (F12) et partagez les logs.", true);
            return;
          }

          console.info("[EXPORT_LIGNE] Filtrage terminé", {
            lineNumber,
            companyCount: companiesInsideBuffer.length,
          });

          if (companiesInsideBuffer.length > 0) {
            showMessageModal(
              `Cette zone tampon de 300 m contient ${companiesInsideBuffer.length} entreprise(s). Un fichier .csv contenant cette liste sera disponible dans vos fichiers de téléchargement après la fermeture de cette fenêtre.`,
              false,
              () => exportObjectsToCsv(companiesInsideBuffer, `entreprises_ligne_${lineNumber}_buffer300m.csv`)
            );
          } else {
            showMessageModal("Aucune entreprise trouvée dans cette zone tampon de 300 mètres.", true);
          }
        });
      });

      const combinedLineLayer = L.layerGroup([blackOutline, coloredLine]).addTo(transitLineGroup);

      fitFeatureWithLeftPanelOffset(geometryFeature);
      appendTransitLineRow({
        lineNumber,
        lineLayer: combinedLineLayer,
        lineColor,
        mode: lineRecord.mode,
        lineName: lineRecord.nom_ligne,
      });
    } catch (error) {
      console.error("Erreur lors de la récupération des lignes de bus :", error);
    }
  }

  async function fetchStopsForLine(lineNumber, targetLayerGroup) {
    const url = `${TOULOUSE_STOPS_API}${lineNumber}`;

    try {
      const response = await fetch(url);
      const records = await response.json();

      if (!Array.isArray(records) || !records.length) return;

      const stopRecords = records.map((record) => record.fields);
      const uniqueStops = deduplicateStopsByHastusCode(stopRecords);
      addStopsToLineLayer(uniqueStops, targetLayerGroup);
    } catch (error) {
      console.error("Erreur lors de la récupération des arrêts :", error);
    }
  }

  function addStopsToLineLayer(stops, targetLayerGroup) {
    stops.forEach((stop) => {
      if (!stop.geo_point_2d || stop.geo_point_2d.length !== 2) return;

      const marker = L.marker([stop.geo_point_2d[0], stop.geo_point_2d[1]], {
        icon: stopMarkerIcon,
      }).addTo(targetLayerGroup);

      marker.getElement().addEventListener("mouseenter", () => {
        marker.getElement().querySelector(".custom-icon")?.classList.add("active");
      });

      marker.getElement().addEventListener("mouseleave", () => {
        marker.getElement().querySelector(".custom-icon")?.classList.remove("active");
      });

      marker.bindPopup(
        `<strong>${stop.nom_arret}</strong><br>code hastus : ${stop.id_hastus}`
      );
    });
  }

  function createTransitTableHeader() {
    const row = document.createElement("tr");
    row.className = "table-header";

    const columns = [
      { type: "icon", content: "visibility" },
      { type: "text", content: "Ligne" },
      { type: "text", content: "Destination" },
      { type: "text", content: "Arrêts" },
      { type: "icon", content: "delete" },
    ];

    columns.forEach((column) => {
      const th = document.createElement("th");
      if (column.type === "icon") {
        const icon = document.createElement("i");
        icon.className = "material-icons";
        icon.textContent = column.content;
        icon.style.fontSize = "14px";
        icon.style.verticalAlign = "middle";
        th.appendChild(icon);
      } else {
        th.textContent = column.content;
      }
      row.appendChild(th);
    });

    return row;
  }

  function appendTransitLineRow({ lineNumber, lineLayer, lineColor, mode, lineName }) {
    const existingHeader = linesListTable.querySelector(".table-header");
    if (!existingHeader) {
      linesListTable.appendChild(createTransitTableHeader());
    }

    const row = document.createElement("tr");
    row.className = "line-item";

    const visibilityCheckbox = document.createElement("input");
    visibilityCheckbox.type = "checkbox";
    visibilityCheckbox.checked = true;
    visibilityCheckbox.style.margin = "0";
    visibilityCheckbox.style.transform = "scale(1.5)";
    visibilityCheckbox.style.fontSize = "18px";
    visibilityCheckbox.style.backgroundColor = "transparent";
    visibilityCheckbox.style.border = "none";
    visibilityCheckbox.style.verticalAlign = "middle";

    const modeIcon = document.createElement("i");
    modeIcon.className = "material-icons";
    modeIcon.textContent = getTransportMaterialIcon(mode);
    modeIcon.style.verticalAlign = "middle";
    modeIcon.style.fontSize = "1.45em";
    modeIcon.style.marginRight = "4px";

    const lineLabel = document.createElement("span");
    lineLabel.textContent = ` ${lineNumber} `;
    lineLabel.style.color = "#ffffff";
    lineLabel.style.backgroundColor = lineColor;
    lineLabel.style.fontWeight = "bold";
    lineLabel.style.fontSize = "16px";
    lineLabel.style.padding = "3px 8px";
    lineLabel.style.borderRadius = "3px";
    lineLabel.style.display = "inline-block";
    lineLabel.style.verticalAlign = "middle";

    const stopsRadioIcon = document.createElement("input");
    stopsRadioIcon.type = "radio";
    stopsRadioIcon.checked = true;
    stopsRadioIcon.disabled = true;
    stopsRadioIcon.style.margin = "0";
    stopsRadioIcon.style.padding = "0";

    const stopsCheckbox = document.createElement("input");
    stopsCheckbox.type = "checkbox";
    stopsCheckbox.checked = false;
    stopsCheckbox.style.margin = "5px";
    stopsCheckbox.style.padding = "10px";
    stopsCheckbox.style.transform = "scale(1.5)";
    stopsCheckbox.style.fontSize = "18px";
    stopsCheckbox.style.backgroundColor = "transparent";
    stopsCheckbox.style.border = "none";
    stopsCheckbox.style.verticalAlign = "middle";

    const destinationLabel = document.createElement("span");
    destinationLabel.textContent = `${lineName}`;
    destinationLabel.style.fontSize = "12px";
    destinationLabel.style.verticalAlign = "middle";

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "×";

    visibilityCheckbox.addEventListener("change", () => {
      if (visibilityCheckbox.checked) {
        transitLineGroup.addLayer(lineLayer);
        lineLabel.style.opacity = "1";
        modeIcon.style.opacity = "1";
        destinationLabel.style.opacity = "1";
        stopsCheckbox.disabled = false;
      } else {
        transitLineGroup.removeLayer(lineLayer);
        lineLabel.style.opacity = "0.3";
        modeIcon.style.opacity = "0.3";
        destinationLabel.style.opacity = "0.3";
        stopsCheckbox.disabled = true;
      }
    });

    stopsCheckbox.addEventListener("change", async () => {
      if (stopsCheckbox.checked) {
        await fetchStopsForLine(lineNumber, lineLayer);
      } else {
        removeMarkerChildrenFromLayer(lineLayer);
      }
    });

    deleteButton.addEventListener("click", () => {
      transitLineGroup.removeLayer(lineLayer);
      removeMarkerChildrenFromLayer(lineLayer);

      if (transitLineBufferLayer) {
        map.removeLayer(transitLineBufferLayer);
        transitLineBufferLayer = null;
      }

      linesListTable.removeChild(row);
      if (linesListTable.children.length === 1) {
        const header = linesListTable.querySelector(".table-header");
        if (header) linesListTable.removeChild(header);
      }
    });

    const tdVisible = document.createElement("td");
    tdVisible.appendChild(visibilityCheckbox);

    const tdLine = document.createElement("td");
    tdLine.appendChild(modeIcon);
    tdLine.appendChild(lineLabel);

    const tdDestination = document.createElement("td");
    tdDestination.appendChild(destinationLabel);

    const tdStops = document.createElement("td");
    tdStops.appendChild(stopsRadioIcon);
    tdStops.appendChild(stopsCheckbox);

    const tdDelete = document.createElement("td");
    tdDelete.appendChild(deleteButton);

    row.appendChild(tdVisible);
    row.appendChild(tdLine);
    row.appendChild(tdDestination);
    row.appendChild(tdStops);
    row.appendChild(tdDelete);

    linesListTable.appendChild(row);
  }

  // =========================
  // Zones de chalandise / isochrones
  // =========================
  const catchmentStylesBySeconds = {
    300: { color: "green", fillColor: "green", fillOpacity: 0.2 },
    600: { color: "yellow", fillColor: "yellow", fillOpacity: 0.2 },
    900: { color: "orange", fillColor: "orange", fillOpacity: 0.2 },
    1200: { color: "red", fillColor: "red", fillOpacity: 0.2 },
  };

  chalandiseButton.addEventListener("click", () => {
    catchmentCenterSelectionEnabled = true;
    alert("Cliquez sur la carte pour définir le centre de la zone de chalandise.");
  });

  let catchmentCenterSelectionEnabled = false;

  map.on("click", async (event) => {
    if (!catchmentCenterSelectionEnabled) return;

    catchmentCenter = [event.latlng.lng, event.latlng.lat];
    L.marker(event.latlng)
      .addTo(map)
      .bindPopup("Centre de la zone de chalandise")
      .openPopup();

    catchmentCenterSelectionEnabled = false;
    alert("Point de chalandise défini. Vous pouvez maintenant sélectionner les zones.");
  });

  transportModeInputs.forEach((input) => {
    input.addEventListener("change", (event) => {
      const nextMode = event.target.value;
      if (!nextMode) return;

      selectedTransportMode = nextMode;
      isochroneLayerGroup.clearLayers();
      accessibilityCheckboxes.forEach((checkbox) => {
        checkbox.checked = false;
      });
      console.log(`Mode de transport changé en : ${selectedTransportMode}`);
    });
  });

  async function fetchIsochrone(centerLngLat, durationSeconds, transportMode) {
    const url = `${ORS_ISOCHRONES_URL}${transportMode}?api_key=${OPENROUTESERVICE_API_KEY}`;
    const payload = JSON.stringify({
      locations: [centerLngLat],
      range: [durationSeconds],
      range_type: "time",
      smoothing: 0.3,
    });

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });

    if (!response.ok) {
      console.error("Erreur lors de la requête ORS:", response.statusText);
      return null;
    }

    return response.json();
  }

  function addIsochroneGeoJson(geojson, style) {
    const layer = L.geoJSON(geojson, { style });
    isochroneLayerGroup.addLayer(layer);
  }

  accessibilityCheckboxes.forEach((checkbox) => {
    checkbox.addEventListener("change", async (event) => {
      const input = event.target;
      const durationSeconds = parseInt(input.value, 10);
      const style = catchmentStylesBySeconds[input.value];

      if (input.checked && catchmentCenter) {
        const geojson = await fetchIsochrone(catchmentCenter, durationSeconds, selectedTransportMode);
        if (geojson) {
          addIsochroneGeoJson(geojson, style);
          console.log(`Zone de chalandise pour ${durationSeconds / 60} minutes ajoutée (${selectedTransportMode}).`);
        } else {
          console.error("Impossible de récupérer les isochrones.");
        }
        return;
      }

      if (!input.checked) {
        isochroneLayerGroup.eachLayer((layer) => {
          if (layer.feature?.properties?.value === durationSeconds) {
            isochroneLayerGroup.removeLayer(layer);
            console.log(`${durationSeconds / 60} minutes supprimée.`);
          }
        });
      }
    });
  });

  clearZonesButton.addEventListener("click", () => {
    isochroneLayerGroup.clearLayers();
    accessibilityCheckboxes.forEach((checkbox) => {
      checkbox.checked = false;
    });
    console.log("Toutes les zones de chalandise ont été supprimées.");
  });

  // =========================
  // Import GeoJSON + buffer Turf
  // =========================
  geojsonFileInput.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      try {
        uploadedGeoJson = JSON.parse(readerEvent.target.result);
        if (!uploadedGeoJson) return;

        if (uploadedGeoJsonLayer) {
          map.removeLayer(uploadedGeoJsonLayer);
        }

        const importStyle = {
          color: "blue",
          weight: 4,
          dashArray: "5, 10",
        };

        uploadedGeoJsonLayer = L.geoJSON(uploadedGeoJson, { style: importStyle }).addTo(map);
        fitBoundsWithLeftPanelOffset(uploadedGeoJsonLayer.getBounds());

        geojsonFileContainer.style.display = "block";
        removeGeojsonButton.style.display = "inline-block";
        bufferCheckbox.disabled = false;
        bufferSlider.disabled = false;
      } catch (error) {
        alert("Erreur : le fichier GeoJSON est invalide.");
      }
    };

    reader.readAsText(file);
  });

  function clearUploadedGeoJsonAndBuffer() {
    if (uploadedGeoJsonLayer) {
      map.removeLayer(uploadedGeoJsonLayer);
      uploadedGeoJsonLayer = null;
    }

    if (uploadedBufferLayer) {
      map.removeLayer(uploadedBufferLayer);
      uploadedBufferLayer = null;
    }

    if (uploadedBufferCountMarker) {
      map.removeLayer(uploadedBufferCountMarker);
      uploadedBufferCountMarker = null;
    }

    if (bufferCheckbox.checked) {
      bufferCheckbox.checked = false;
    }

    geojsonFileInput.value = "";
    geojsonFileContainer.style.display = "none";
    bufferCheckbox.disabled = true;
    bufferSlider.disabled = true;
    removeGeojsonButton.style.display = "none";
  }

  removeGeojsonButton.addEventListener("click", clearUploadedGeoJsonAndBuffer);

  function buildBufferFromUploadedGeoJson(bufferMeters) {
    if (!uploadedGeoJsonLayer || !uploadedGeoJson) return;

    if (uploadedBufferLayer) {
      map.removeLayer(uploadedBufferLayer);
    }

    const bufferGeoJson = turf.buffer(uploadedGeoJson, bufferMeters / 1000, { units: "kilometers" });
    uploadedBufferLayer = L.geoJSON(bufferGeoJson, {
      style: {
        color: "red",
        fillColor: "red",
        fillOpacity: 0.2,
      },
    }).addTo(map);
  }

  function showBufferCompanyCount(count, latlng) {
    if (uploadedBufferCountMarker) {
      map.removeLayer(uploadedBufferCountMarker);
    }

    const icon = L.divIcon({
      className: "text-label",
      html: `
        <div style="text-align:center;display:flex;align-items:center;justify-content:center;">
          <div style="font-weight:bold;font-size:30px;margin-right:8px;">${count}</div>
          <i class="material-icons" style="font-size:18px;color:blue;">work</i>
        </div>
      `,
    });

    uploadedBufferCountMarker = L.marker(latlng, { icon }).addTo(map);
  }

  function updateBufferWithCompanyCount(bufferMeters) {
    if (!uploadedGeoJson) return;

    if (uploadedBufferLayer) {
      map.removeLayer(uploadedBufferLayer);
    }

    const bufferGeoJson = turf.buffer(uploadedGeoJson, bufferMeters / 1000, { units: "kilometers" });
    if (!bufferGeoJson?.features || bufferGeoJson.features.length === 0) {
      console.error("Erreur : la zone tampon n'a pas pu être générée.");
      return;
    }

    uploadedBufferLayer = L.geoJSON(bufferGeoJson, {
      style: {
        color: "red",
        fillColor: "red",
        fillOpacity: 0.2,
      },
    }).addTo(map);

    const centerLatLng = uploadedBufferLayer.getBounds().getCenter();
    const companyPropertiesInsideBuffer = [];

    companyPointLayer.eachLayer((companyMarker) => {
      const latlng = companyMarker.getLatLng();
      const point = turf.point([latlng.lng, latlng.lat]);

      try {
        const isInside = turf.booleanPointInPolygon(point, bufferGeoJson.features[0]);
        if (isInside) {
          companyPropertiesInsideBuffer.push(companyMarker.feature.properties);
        }
      } catch (error) {
        console.error("Erreur lors de la vérification des entreprises :", error);
      }
    });

    showBufferCompanyCount(companyPropertiesInsideBuffer.length, centerLatLng);
  }

  bufferSlider.addEventListener("input", function () {
    bufferLabel.textContent = this.value;
    updateBufferWithCompanyCount(this.value);
  });

  bufferCheckbox.addEventListener("change", function () {
    if (this.checked) {
      bufferSlider.disabled = false;
      updateBufferWithCompanyCount(bufferSlider.value);
      exportBufferButton.disabled = false;
    } else {
      bufferSlider.disabled = true;

      if (uploadedBufferLayer) {
        map.removeLayer(uploadedBufferLayer);
        uploadedBufferLayer = null;
      }

      if (uploadedBufferCountMarker) {
        map.removeLayer(uploadedBufferCountMarker);
        uploadedBufferCountMarker = null;
      }

      exportBufferButton.disabled = true;
    }
  });

  exportBufferButton.addEventListener("click", () => {
    if (!uploadedBufferLayer) {
      alert("Veuillez activer une zone tampon avant d'exporter.");
      return;
    }

    const bufferGeoJson = uploadedBufferLayer.toGeoJSON();
    console.log("GeoJSON du buffer :", bufferGeoJson);

    if (!bufferGeoJson?.features || bufferGeoJson.features.length === 0) {
      alert("Erreur : le GeoJSON du buffer est vide ou invalide.");
      return;
    }

    const companiesInsideBuffer = [];

    companyPointLayer.eachLayer((companyMarker) => {
      const latlng = companyMarker.getLatLng();
      const point = turf.point([latlng.lng, latlng.lat]);
      const isInside = turf.booleanPointInPolygon(point, bufferGeoJson.features[0]);
      if (isInside) {
        companiesInsideBuffer.push(companyMarker.feature.properties);
      }
    });

    if (companiesInsideBuffer.length > 0) {
      showMessageModal(
        `Cette zone tampon contient ${companiesInsideBuffer.length} entreprise(s). Un fichier .csv contenant cette liste sera disponible dans vos fichiers de téléchargement après la fermeture de cette fenêtre.`,
        false,
        () => exportObjectsToCsv(companiesInsideBuffer, "entreprises_buffer.csv")
      );
    } else {
      showMessageModal("Aucune entreprise trouvée dans cette zone tampon.", true);
    }
  });

  // =========================
  // Dessin polygone / rectangle
  // =========================
  const drawControl = new L.Control.Draw({
    position: "topright",
    draw: {
      polygon: {
        title: "Dessiner un polygone pour englober les entreprises ciblées",
        tooltip: "Cliquez pour commencer à dessiner un polygone",
      },
      rectangle: true,
      marker: false,
      circle: false,
      circlemarker: false,
      polyline: false,
    },
    edit: false,
  });

  let lastUserDrawnLayer = null;

  function setDrawButtonsDisabled(isDisabled) {
    drawPolygonButton.disabled = isDisabled;
    drawRectangleButton.disabled = isDisabled;
  }

  function updateSelectedDrawButton(button) {
    drawPolygonButton.classList.remove("selected");
    drawRectangleButton.classList.remove("selected");
    if (button) {
      button.classList.add("selected");
    }
  }

  function refreshCancelDrawButtonState() {
    cancelDrawButton.disabled = !currentDrawHandler;
  }

  drawPolygonButton.addEventListener("click", () => {
    if (activeDrawMode !== null) return;

    const polygonDrawer = new L.Draw.Polygon(map, drawControl.options.draw.polygon);
    polygonDrawer.enable();
    currentDrawHandler = polygonDrawer;
    activeDrawMode = "polygon";

    polygonTooltip.innerHTML = `
      <i class="material-icons" style="opacity:0.5;font-size:2.5em;vertical-align:middle;margin-right:5px;">help</i>
      Cliquez sur la carte et commencez à dessiner un polygone pour sélectionner les entreprises.
    `;
    rectangleTooltip.textContent = "";
    setDrawButtonsDisabled(true);
    updateSelectedDrawButton(drawPolygonButton);
    refreshCancelDrawButtonState();
  });

  drawRectangleButton.addEventListener("click", () => {
    if (activeDrawMode !== null) return;

    const rectangleDrawer = new L.Draw.Rectangle(map, drawControl.options.draw.rectangle);
    rectangleDrawer.enable();
    currentDrawHandler = rectangleDrawer;
    activeDrawMode = "rectangle";

    rectangleTooltip.innerHTML = `
      <i class="material-icons" style="opacity:0.5;font-size:2.5em;vertical-align:middle;margin-right:5px;">help</i>
      Cliquez sur la carte et faites glisser pour dessiner un rectangle pour sélectionner les entreprises.
    `;
    polygonTooltip.textContent = "";
    setDrawButtonsDisabled(true);
    updateSelectedDrawButton(drawRectangleButton);
    refreshCancelDrawButtonState();
  });

  cancelDrawButton.addEventListener("click", () => {
    if (!currentDrawHandler) return;

    currentDrawHandler.disable();
    currentDrawHandler = null;
    activeDrawMode = null;
    polygonTooltip.textContent = "";
    rectangleTooltip.textContent = "";
    setDrawButtonsDisabled(false);
    updateSelectedDrawButton(null);
    refreshCancelDrawButtonState();
  });

  map.on("draw:drawstart", () => {
    refreshCancelDrawButtonState();
    cancelDrawButton.disabled = false;
  });

  map.on("draw:drawvertex", () => {
    if (activeDrawMode === "polygon") {
      polygonTooltip.innerHTML = `
        <i class="material-icons" style="opacity:0.5;font-size:2.5em;vertical-align:middle;margin-right:5px;">help</i>
        Cliquez pour ajouter un nouveau sommet et continuer à dessiner le polygone. Pour valider, cliquez sur le premier point pour fermer le polygone.
      `;
    }
  });

  map.on("draw:drawstop", () => {
    currentDrawHandler = null;
    refreshCancelDrawButtonState();
    polygonTooltip.textContent = "";
    rectangleTooltip.textContent = "";
    activeDrawMode = null;
    setDrawButtonsDisabled(false);
    updateSelectedDrawButton(null);
    cancelDrawButton.disabled = true;
  });

  map.on(L.Draw.Event.CREATED, (event) => {
    const layer = event.layer;
    userSelectionLayerGroup.addLayer(layer);
    lastUserDrawnLayer = layer;

    const bounds = layer.getBounds();
    const companiesInsideSelection = [];

    companyPointLayer.eachLayer((companyMarker) => {
      const latlng = companyMarker.getLatLng();
      if (bounds.contains(latlng)) {
        companiesInsideSelection.push(companyMarker.feature.properties);
      }
    });

    handleSelectionResult(companiesInsideSelection);
  });

  function handleSelectionResult(companiesInsideSelection) {
    const count = companiesInsideSelection.length;
    if (!lastUserDrawnLayer) return;

    const center = lastUserDrawnLayer.getBounds().getCenter();
    const countIcon = L.divIcon({
      className: "text-label",
      html: `Cette zone contient ${count} entreprise(s).`,
    });

    const countMarker = L.marker(center, { icon: countIcon }).addTo(map);

    let blinkCount = 0;
    const blinkInterval = setInterval(() => {
      lastUserDrawnLayer.setStyle({ opacity: blinkCount % 2 });
      blinkCount += 1;
      if (blinkCount > 10) {
        clearInterval(blinkInterval);
      }
    }, 100);

    setTimeout(() => {
      if (count === 0) {
        showMessageModal("Aucune entreprise trouvée dans cette zone.", true);
        userSelectionLayerGroup.removeLayer(lastUserDrawnLayer);
        map.removeLayer(countMarker);
      } else {
        showMessageModal(
          `Cette zone contient ${count} entreprise(s). Un fichier .csv contenant cette liste sera disponible dans vos fichiers de téléchargement après la fermeture de cette fenêtre.`,
          false,
          () => {
            exportObjectsToCsv(companiesInsideSelection, "entreprises_select_rapide.csv");
            clearInterval(blinkInterval);
            userSelectionLayerGroup.removeLayer(lastUserDrawnLayer);
            map.removeLayer(countMarker);
          }
        );
      }
    }, 1000);
  }

  // =========================
  // Watermark
  // =========================
  L.Control.Watermark = L.Control.extend({
    onAdd() {
      const image = L.DomUtil.create("img");
      image.src = "img/logo.png";
      image.style.width = "175px";
      return image;
    },
    onRemove() {},
  });

  L.control.watermark = function (options) {
    return new L.Control.Watermark(options);
  };

  L.control.watermark({ position: "bottomright" }).addTo(map);

  // =========================
  // Heatmap
  // =========================
  function rebuildHeatmap(opacityMultiplier) {
    const newHeatmapData = [];

    entrepriseLayer.features.forEach((feature) => {
      if (feature?.geometry?.coordinates) {
        const weight = (feature.properties.emp_score / 12000) * opacityMultiplier || 1;
        const latitude = feature.geometry.coordinates[1];
        const longitude = feature.geometry.coordinates[0];
        newHeatmapData.push([latitude, longitude, weight]);
      } else {
        console.warn("Le feature est invalide ou incomplet : ", feature);
      }
    });

    heatmapLayer.setLatLngs(newHeatmapData).redraw();
  }

  radiusSlider.addEventListener("input", function () {
    heatmapLayer.setOptions({ radius: parseInt(this.value, 10) });
  });

  opacityMultiplierSlider.addEventListener("input", function () {
    rebuildHeatmap(parseInt(this.value, 10));
  });

  rebuildHeatmap(20);

  // =========================
  // Recherche adresse / entreprise
  // =========================
  async function setupAutocompleteSearch(mapInstance, companyGeoJson) {
    function ensureCompaniesVisibleForSearchResult() {
      if (!entreprisesCheckbox.checked) {
        entreprisesCheckbox.checked = true;
        entreprisesCheckbox.dispatchEvent(new Event("change"));
      }
      if (!mapInstance.hasLayer(clusteredCompaniesLayer)) {
        mapInstance.addLayer(clusteredCompaniesLayer);
      }
    }

    function openCompanyPopupThroughCluster(companyMarker) {
      ensureCompaniesVisibleForSearchResult();
      clusteredCompaniesLayer.zoomToShowLayer(companyMarker, () => {
        const markerLatLng = companyMarker.getLatLng();
        mapInstance.setView(markerLatLng, Math.max(mapInstance.getZoom(), 16));
        setTimeout(() => {
          companyMarker.openPopup();
        }, 250);
      });
    }
    const maxResults = 10;
    const companyMarkerByName = {};
  let companyClusterSourceLayer = null;

    searchInput.setAttribute("autocomplete", "no-result");

    async function fetchAddresses(query, limit) {
      const countryCode = "fr";
      const cacheKey = `${query}_${limit}`;
      if (geocodeCache[cacheKey]) {
        return geocodeCache[cacheKey];
      }

      const url = `${NOMINATIM_BASE_URL}${encodeURIComponent(query)}&format=json&addressdetails=1&limit=${limit}&countrycodes=${countryCode}&viewbox=${NOMINATIM_VIEWBOX}&bounded=1`;
      console.log("Appel API Nominatim:", url);

      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Erreur lors de la requête Nominatim : ${response.status}`);
        }
        const results = await response.json();
        geocodeCache[cacheKey] = results;
        return results;
      } catch (error) {
        console.error("Erreur avec la requête Nominatim :", error);
        return [];
      }
    }

    async function handleAddressSelection(addressResult) {
      const latitude = parseFloat(addressResult.lat);
      const longitude = parseFloat(addressResult.lon);

      if (searchResultMarker) {
        mapInstance.removeLayer(searchResultMarker);
      }

      searchResultMarker = L.marker([latitude, longitude]).addTo(mapInstance);

      const leftPanelOffsetRatio = -0.5;
      const mapWidth = mapInstance.getContainer().clientWidth;
      const offsetX = leftPanelOffsetRatio * mapWidth;
      const projectedPoint = mapInstance.project([latitude, longitude], 14);
      const shiftedPoint = L.point(projectedPoint.x + offsetX, projectedPoint.y);
      const shiftedLatLng = mapInstance.unproject(shiftedPoint, 14);

      mapInstance.setView(shiftedLatLng, 14);
    }

    async function handleSearchSelection(selectedValue, type) {
      if (!selectedValue) return;

      console.log("Valeur sélectionnée:", selectedValue, "Type:", type);

      if (type === "entreprise") {
        console.log("Traitement comme entreprise");
        const matchedFeature = companyGeoJson.features.find(
          (feature) =>
            feature.properties.denominationunitelegale &&
            feature.properties.denominationunitelegale.toLowerCase() === selectedValue.toLowerCase()
        );

        if (!matchedFeature) return;

        console.log("Entreprise sélectionnée:", matchedFeature);
        ensureCompaniesVisibleForSearchResult();

        const [longitude, latitude] = matchedFeature.geometry.coordinates;
        if (searchResultMarker) {
          mapInstance.removeLayer(searchResultMarker);
          searchResultMarker = null;
        }

        const companyMarker = companyMarkerByName[selectedValue.toLowerCase()];
        if (companyMarker) {
          console.log("Marqueur trouvé, ouverture de la popup");
          openCompanyPopupThroughCluster(companyMarker);
        } else {
          console.warn("Marqueur pour l'entreprise non trouvé:", selectedValue);
          mapInstance.setView([latitude, longitude], 16);
        }
        return;
      }

      if (type === "address") {
        console.log("Traitement comme adresse");
        const cachedResult = latestAddressResults.find(
          (result) => normalizeAddressLabel(result) === selectedValue
        );

        if (cachedResult) {
          await handleAddressSelection(cachedResult);
        } else {
          const refreshedResults = await fetchAddresses(selectedValue, 1);
          if (refreshedResults.length > 0) {
            await handleAddressSelection(refreshedResults[0]);
          }
        }
        return;
      }

      console.log("Type non identifié:", selectedValue);
    }

    searchInput.addEventListener(
      "input",
      debounce(async () => {
        const query = searchInput.value.trim().toLowerCase();
        clearAutocompleteResults();

        if (query.length < 3) {
          hideAutocomplete();
          return;
        }

        console.log("Recherche pour:", query);
        showAutocomplete();

        const companyMatches = companyGeoJson.features
          .filter((feature) => {
            const companyName = feature.properties.denominationunitelegale;
            return companyName && companyName.toLowerCase().includes(query);
          })
          .slice(0, maxResults);

        if (companyMatches.length > 0) {
          autocompleteList.appendChild(createAutocompleteHeader("Entreprises"));
          companyMatches.forEach((feature) => {
            const companyName = feature.properties.denominationunitelegale;
            const item = createAutocompleteItem({
              label: companyName,
              type: "entreprise",
              onClick: () => {
                searchInput.value = companyName;
                handleSearchSelection(companyName, "entreprise");
                hideAutocomplete();
              },
            });
            autocompleteList.appendChild(item);
          });
        }

        try {
          console.log("Envoi requête Nominatim pour:", query);
          let addressResults = await fetchAddresses(query, maxResults);
          const uniqueByLabel = new Map();

          addressResults.forEach((result) => {
            uniqueByLabel.set(normalizeAddressLabel(result), result);
          });

          addressResults = Array.from(uniqueByLabel.values());
          latestAddressResults = addressResults;

          if (addressResults.length > 0) {
            autocompleteList.appendChild(createAutocompleteHeader("Adresses"));
            addressResults.forEach((result) => {
              const label = normalizeAddressLabel(result);
              const item = createAutocompleteItem({
                label,
                type: "address",
                onClick: () => {
                  searchInput.value = label;
                  handleSearchSelection(label, "address");
                  hideAutocomplete();
                },
              });
              autocompleteList.appendChild(item);
            });
          }
        } catch (error) {
          console.error("Erreur lors de la recherche d'adresses:", error);
        }

        if (autocompleteList.children.length === 0) {
          const empty = document.createElement("div");
          empty.className = "autocomplete-no-result";
          empty.textContent = "Aucun résultat trouvé";
          autocompleteList.appendChild(empty);
        }
      }, 400)
    );

    searchInput.addEventListener("keydown", (event) => {
      const items = autocompleteList.querySelectorAll(".autocomplete-item");
      if (!items.length) return;

      const currentIndex = Array.from(items).findIndex((item) => item.classList.contains("active"));

      if (event.key === "ArrowDown") {
        event.preventDefault();
        let nextIndex = currentIndex + 1;
        if (nextIndex >= items.length) nextIndex = 0;
        items.forEach((item) => item.classList.remove("active"));
        items[nextIndex].classList.add("active");
        items[nextIndex].scrollIntoView({ block: "nearest" });
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        let nextIndex = currentIndex - 1;
        if (nextIndex < 0) nextIndex = items.length - 1;
        items.forEach((item) => item.classList.remove("active"));
        items[nextIndex].classList.add("active");
        items[nextIndex].scrollIntoView({ block: "nearest" });
        return;
      }

      if (event.key === "Enter") {
        const activeItem = autocompleteList.querySelector(".autocomplete-item.active");
        if (activeItem) {
          event.preventDefault();
          searchInput.value = activeItem.dataset.value;
          handleSearchSelection(activeItem.dataset.value, activeItem.dataset.type);
          hideAutocomplete();
        } else if (autocompleteList.style.display === "block" && items.length > 0) {
          event.preventDefault();
          searchInput.value = items[0].dataset.value;
          handleSearchSelection(items[0].dataset.value, items[0].dataset.type);
          hideAutocomplete();
        }
        return;
      }

      if (event.key === "Escape") {
        hideAutocomplete();
      }
    });

    document.addEventListener("click", (event) => {
      if (!searchContainer.contains(event.target)) {
        hideAutocomplete();
      }
    });

    return companyMarkerByName;
  }

  // =========================
  // Entreprises : popups, clusters, filtres, heatmap
  // =========================
  const companyMarkerByName = {};

  const companyPointLayer = L.geoJSON(entrepriseLayer, {
    // Couche source utilisée pour alimenter le cluster et certains traitements ponctuels.
    onEachFeature: (feature, layer) => {
      const properties = feature.properties;
      let popupHtml = '<div class="popup-entreprise">';
      popupHtml += `<div class="popup-title"><strong>${properties.denominationunitelegale}</strong></div>`;

      const [longitude, latitude] = feature.geometry.coordinates;
      const googleMapsUrl = `https://www.google.fr/maps/@${latitude},${longitude},19.5z?entry=ttu`;
      popupHtml += `<div><a href="${googleMapsUrl}" target="_blank"><i class="material-icons" style="font-size:14px;vertical-align:middle;margin-right:4px;">visibility</i>Google Maps</a></div>`;

      const siret = properties.Siret;
      if (siret) {
        const companyPageUrl = `https://annuaire-entreprises.data.gouv.fr/etablissement/${siret}`;
        popupHtml += `<div><a href="${companyPageUrl}" target="_blank"><i class="material-icons" style="font-size:14px;vertical-align:middle;margin-right:4px;">visibility</i>Fiche entreprise Data Gouv</a></div>`;
      }

      if (properties.denominationunitelegale && properties.adresse) {
        const queryName = encodeURIComponent(properties.denominationunitelegale);
        const queryAddress = encodeURIComponent(properties.adresse);
        const pagesJaunesUrl = `https://www.pagesjaunes.fr/annuaire/chercherlespros?quoiqui=${queryName}&ou=${queryAddress}&univers=pagesjaunes&idOu=`;
        popupHtml += `<div><a href="${pagesJaunesUrl}" target="_blank"><i class="material-icons" style="font-size:14px;vertical-align:middle;margin-right:4px;">visibility</i>Page Jaune</a></div><hr />`;
      } else {
        popupHtml += "<hr />";
      }

      for (const [key, value] of Object.entries(properties)) {
        if (key !== "denominationunitelegale" && key !== "emp_score") {
          popupHtml += `<div class="popup-row"><b style="color:#0056b3;">${key}:</b> ${value !== null ? value : ""}</div>`;
        }
      }
      popupHtml += "</div>";

      const popup = L.popup({
        closeOnClick: true,
        autoClose: true,
        maxWidth: 300,
        className: "",
      }).setContent(popupHtml);

      layer.bindPopup(popup);

      const companyName = feature.properties.denominationunitelegale;
      if (companyName) {
        companyMarkerByName[companyName.toLowerCase()] = layer;
      }

      clusteredCompaniesLayer.addLayer(layer);
    },
    pointToLayer: (feature, latlng) => {
      const employeeScore = feature.properties.emp_score;
      const markerStyle = {
        color: "white",
        weight: 1,
        fillOpacity: 1,
        radius: 6,
      };

      if (employeeScore >= 100) {
        markerStyle.fillColor = "red";
        markerStyle.radius = 7;
      } else {
        markerStyle.fillColor = "#FF9E00";
        markerStyle.radius = 4;
      }

      return L.circleMarker(latlng, markerStyle);
    },
  });

  map.addLayer(clusteredCompaniesLayer);

  entreprisesCheckbox.addEventListener("change", function () {
    if (this.checked) {
      map.addLayer(clusteredCompaniesLayer);
      plus100EmployesCheckbox.checked = false;
      from50to99EmployesCheckbox.checked = false;

      companyPointLayer.eachLayer((marker) => {
        map.removeLayer(marker);
      });
    } else {
      map.removeLayer(clusteredCompaniesLayer);
    }
  });

  heatmapCheckbox.addEventListener("change", function () {
    if (this.checked) {
      heatmapLayer.addTo(map);
    } else {
      map.removeLayer(heatmapLayer);
    }
  });

  plus100EmployesCheckbox.addEventListener("change", function () {
    companyPointLayer.eachLayer((marker) => {
      const employeeScore = marker.feature.properties.emp_score;
      if (employeeScore >= 100) {
        if (this.checked) {
          entreprisesCheckbox.checked = false;
          map.removeLayer(clusteredCompaniesLayer);
          map.addLayer(marker);
        } else {
          map.removeLayer(marker);
        }
      }
    });
  });

  from50to99EmployesCheckbox.addEventListener("change", function () {
    companyPointLayer.eachLayer((marker) => {
      const employeeScore = marker.feature.properties.emp_score;
      if (employeeScore < 100) {
        if (this.checked) {
          entreprisesCheckbox.checked = false;
          map.removeLayer(clusteredCompaniesLayer);
          map.addLayer(marker);
        } else {
          map.removeLayer(marker);
        }
      }
    });
  });

  setupAutocompleteSearch(map, entrepriseLayer);

  // =========================
  // Styles injectés depuis le code d'origine
  // =========================
  linesListTable.style.width = "100%";
  linesListTable.style.tableLayout = "fixed";

  const injectedStyle = document.createElement("style");
  injectedStyle.innerHTML = `
    .line-item {
      border-bottom: 1px solid #ddd;
      border-collapse: collapse;
      background: transparent;
    }
    .line-item td {
      padding: 5px;
      border: none;
      background: transparent;
    }
    .line-item td:nth-child(1) { width: 2%; text-align: center; }
    .line-item td:nth-child(2) { width: 30%; text-align: left; }
    .line-item td:nth-child(3) { width: 48%; text-align: left; }
    .line-item td:nth-child(4) { width: 15%; text-align: left; }
    .line-item td:nth-child(5) { width: 5%; }
    th {
      background: #f2f2f2;
      padding: 5px;
      border: none;
    }
    .table-header th {
      background: #f2f2f2;
      padding: 8px;
      color: #535353;
      text-align: left;
      font-weight: bold;
      border-bottom: 2px solid #ddd;
    }
    .table-header th:nth-child(1) { width: 5%; text-align: center; }
    .table-header th:nth-child(2) { width: 25%; }
    .table-header th:nth-child(3) { width: 35%; }
    .table-header th:nth-child(4) { width: 16%; }
    .table-header th:nth-child(5) { width: 5%; }
    #linesList {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }
    @media (max-width: 768px) {
      .line-item td:nth-child(1),
      .line-item td:nth-child(2),
      .line-item td:nth-child(3),
      .line-item td:nth-child(4),
      .line-item td:nth-child(5),
      .table-header th {
        width: 25% !important;
      }
    }
    @media (max-width: 480px) {
      .line-item td:nth-child(1),
      .line-item td:nth-child(2),
      .line-item td:nth-child(3),
      .line-item td:nth-child(4),
      .line-item td:nth-child(5),
      .table-header th {
        width: 100% !important;
        display: block;
      }
    }
  `;
  document.head.appendChild(injectedStyle);
});
