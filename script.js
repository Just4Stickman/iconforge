const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const fileName = document.getElementById("fileName");
const fileType = document.getElementById("fileType");
const previewImage = document.getElementById("previewImage");
const previewPlaceholder = document.getElementById("previewPlaceholder");
const convertButton = document.getElementById("convertButton");
const resetButton = document.getElementById("resetButton");
const statusText = document.getElementById("status");
const sizeGrid = document.getElementById("sizeGrid");
const exportPreviewGrid = document.getElementById("exportPreviewGrid");

const acceptedMimeTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/bmp",
  "image/gif",
  "image/svg+xml"
]);

let activeFile = null;
let previewUrl = "";
let sourceImage = null;

initializeSizePills();

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", async (event) => {
  const file = event.target.files && event.target.files[0];
  if (file) {
    await loadFile(file);
  }
});

["dragenter", "dragover"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragover");
  });
});

dropzone.addEventListener("drop", async (event) => {
  const files = event.dataTransfer && event.dataTransfer.files;
  const file = files && files[0];
  if (file) {
    await loadFile(file);
  }
});

convertButton.addEventListener("click", async () => {
  if (!sourceImage) {
    return;
  }

  const selectedSizes = getSelectedSizes();
  if (!selectedSizes.length) {
    setStatus("Select at least one icon size.", true);
    return;
  }

  convertButton.disabled = true;
  setStatus("Building ICO file...");

  try {
    const icoBlob = await buildIco(selectedSizes, sourceImage);
    const outputName = toDownloadName(activeFile ? activeFile.name : "icon") + ".ico";
    downloadBlob(icoBlob, outputName);
    setStatus("ICO file downloaded successfully.");
  } catch (error) {
    console.error(error);
    setStatus("Conversion failed. Try another image.", true);
  } finally {
    convertButton.disabled = false;
  }
});

resetButton.addEventListener("click", resetState);

async function loadFile(file) {
  if (!isSupportedFile(file)) {
    setStatus("Unsupported file type. Use PNG, JPG, WebP, BMP, GIF, or SVG.", true);
    return;
  }

  cleanupPreview();
  activeFile = file;

  try {
    previewUrl = URL.createObjectURL(file);
    sourceImage = await loadImage(previewUrl);
  } catch (error) {
    console.error(error);
    cleanupPreview();
    setStatus("This image could not be loaded by the browser.", true);
    return;
  }

  previewImage.src = previewUrl;
  previewImage.hidden = false;
  previewPlaceholder.hidden = true;
  fileName.textContent = file.name;
  fileType.textContent = file.type || detectTypeFromName(file.name);
  fileName.classList.remove("muted");
  fileType.classList.remove("muted");
  convertButton.disabled = false;
  renderExportPreviews();
  setStatus("Ready to convert.");
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image load failed"));
    image.src = src;
  });
}

function isSupportedFile(file) {
  if (acceptedMimeTypes.has(file.type)) {
    return true;
  }

  return /\.(png|jpe?g|webp|bmp|gif|svg)$/i.test(file.name);
}

function detectTypeFromName(name) {
  const match = name.match(/\.([a-z0-9]+)$/i);
  return match ? match[1].toUpperCase() : "Unknown";
}

function initializeSizePills() {
  const checkboxes = sizeGrid.querySelectorAll("input[type='checkbox']");
  checkboxes.forEach((input) => {
    syncSizePillState(input);
    input.addEventListener("change", () => {
      syncSizePillState(input);
      renderExportPreviews();
    });
  });
}

function syncSizePillState(input) {
  const pill = input.parentElement;
  if (!pill) {
    return;
  }

  pill.classList.toggle("is-selected", input.checked);
}

function getSelectedSizes() {
  return Array.from(sizeGrid.querySelectorAll("input[type='checkbox']:checked"))
    .map((input) => Number.parseInt(input.value, 10))
    .filter((value) => Number.isInteger(value))
    .sort((a, b) => a - b);
}

async function buildIco(sizes, image) {
  const pngBuffers = await Promise.all(
    sizes.map(async (size) => {
      const canvas = renderIconCanvas(size, image);

      const blob = await canvasToBlob(canvas, "image/png");
      const arrayBuffer = await blob.arrayBuffer();
      return new Uint8Array(arrayBuffer);
    })
  );

  return new Blob([encodeIco(pngBuffers, sizes)], { type: "image/x-icon" });
}

function canvasToBlob(canvas, mimeType) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }

      reject(new Error("Canvas export failed"));
    }, mimeType);
  });
}

function renderIconCanvas(size, image) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas not available");
  }

  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const scale = Math.max(size / image.width, size / image.height);
  const drawWidth = Math.max(1, Math.round(image.width * scale));
  const drawHeight = Math.max(1, Math.round(image.height * scale));
  const offsetX = Math.floor((size - drawWidth) / 2);
  const offsetY = Math.floor((size - drawHeight) / 2);

  context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  return canvas;
}

function encodeIco(images, sizes) {
  const headerSize = 6;
  const directoryEntrySize = 16;
  const directoryBytes = directoryEntrySize * images.length;
  const imageBytes = images.reduce((sum, image) => sum + image.length, 0);
  const output = new Uint8Array(headerSize + directoryBytes + imageBytes);
  const view = new DataView(output.buffer);

  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, images.length, true);

  let imageOffset = headerSize + directoryBytes;

  images.forEach((image, index) => {
    const size = sizes[index];
    const entryOffset = headerSize + index * directoryEntrySize;
    const iconSizeByte = size >= 256 ? 0 : size;

    output[entryOffset] = iconSizeByte;
    output[entryOffset + 1] = iconSizeByte;
    output[entryOffset + 2] = 0;
    output[entryOffset + 3] = 0;

    view.setUint16(entryOffset + 4, 1, true);
    view.setUint16(entryOffset + 6, 32, true);
    view.setUint32(entryOffset + 8, image.length, true);
    view.setUint32(entryOffset + 12, imageOffset, true);

    output.set(image, imageOffset);
    imageOffset += image.length;
  });

  return output;
}

function downloadBlob(blob, fileNameValue) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileNameValue;
  link.click();
  URL.revokeObjectURL(url);
}

function toDownloadName(name) {
  return name.replace(/\.[^.]+$/, "").trim().replace(/[^a-z0-9-_]+/gi, "-") || "icon";
}

function setStatus(message, isError) {
  statusText.textContent = message;
  statusText.style.color = isError ? "var(--danger)" : "";
}

function renderExportPreviews() {
  exportPreviewGrid.innerHTML = "";

  if (!sourceImage) {
    exportPreviewGrid.innerHTML = '<div class="export-preview-empty">No export preview yet</div>';
    return;
  }

  const selectedSizes = getSelectedSizes();
  if (!selectedSizes.length) {
    exportPreviewGrid.innerHTML = '<div class="export-preview-empty">Select at least one size</div>';
    return;
  }

  selectedSizes.forEach((size) => {
    const item = document.createElement("div");
    item.className = "export-preview-item";

    const label = document.createElement("span");
    label.className = "export-preview-label";
    label.textContent = size + " x " + size + " px";

    const wrap = document.createElement("div");
    wrap.className = "export-preview-canvas-wrap";

    const canvas = renderIconCanvas(size, sourceImage);
    canvas.className = "export-preview-canvas";

    wrap.appendChild(canvas);
    item.appendChild(label);
    item.appendChild(wrap);
    exportPreviewGrid.appendChild(item);
  });
}

function cleanupPreview() {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = "";
  }
}

function resetState() {
  cleanupPreview();
  activeFile = null;
  sourceImage = null;
  fileInput.value = "";
  previewImage.hidden = true;
  previewImage.removeAttribute("src");
  previewPlaceholder.hidden = false;
  fileName.textContent = "No file selected";
  fileType.textContent = "Waiting for input";
  fileName.classList.add("muted");
  fileType.classList.add("muted");
  convertButton.disabled = true;
  renderExportPreviews();
  setStatus("Upload an image to begin.");
}
