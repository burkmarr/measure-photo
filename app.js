"use strict";

const photo = document.getElementById("photo");
const stage = document.getElementById("image-stage");
const imageContent = document.getElementById("image-content");
const overlay = document.getElementById("overlay");
const fileInput = document.getElementById("file-input");
const knownValue = document.getElementById("known-value");
const unit = document.getElementById("unit");
const referenceButton = document.getElementById("reference-button");
const measureButton = document.getElementById("measure-button");
const referenceStatus = document.getElementById("reference-status");
const measureStatus = document.getElementById("measure-status");
const hintText = document.getElementById("hint-text");
const instruction = document.getElementById("canvas-instruction");
const imageName = document.getElementById("image-name");
const imageLabel = document.getElementById("image-label");
const imageSize = document.getElementById("image-size");
const resultValue = document.getElementById("result-value");
const resultUnit = document.getElementById("result-unit");
const resultMessage = document.getElementById("result-message");
const dimensionHelp = document.getElementById("dimension-help");

const demoPoints = {
  reference: [{ x: 166, y: 449 }, { x: 426, y: 449 }],
  measure: [{ x: 641, y: 204 }, { x: 1071, y: 204 }]
};
let points = { reference: [], measure: [] };
let mode = null;
let keyboardPoint = null;
let currentObjectUrl = null;
let imageRequest = 0;
let viewScale = 1;
let panX = 0;
let panY = 0;
let panEnabled = false;
let activePan = null;
let suppressClick = false;

const zoomLevel = document.getElementById("zoom-level");
const panToggle = document.getElementById("pan-toggle");

function clampPan() {
  const rect = stage.getBoundingClientRect();
  panX = Math.max(rect.width * (1 - viewScale), Math.min(0, panX));
  panY = Math.max(rect.height * (1 - viewScale), Math.min(0, panY));
}

function updateView() {
  imageContent.style.transform = `translate(${panX}px, ${panY}px) scale(${viewScale})`;
  zoomLevel.textContent = `${Math.round(viewScale * 100)}%`;
  document.getElementById("zoom-out").disabled = viewScale <= 1;
  document.getElementById("zoom-in").disabled = viewScale >= 5;
  stage.classList.toggle("pan-enabled", panEnabled);
  stage.classList.toggle("panning", activePan !== null);
}

function resetView() {
  viewScale = 1;
  panX = 0;
  panY = 0;
  updateView();
}

function zoomAt(nextScale, x, y) {
  const next = Math.max(1, Math.min(5, nextScale));
  if (next === viewScale) return;
  const imageX = (x - panX) / viewScale;
  const imageY = (y - panY) / viewScale;
  viewScale = next;
  panX = x - imageX * viewScale;
  panY = y - imageY * viewScale;
  clampPan();
  updateView();
}

function zoomFromControl(factor) {
  const rect = stage.getBoundingClientRect();
  zoomAt(viewScale * factor, rect.width / 2, rect.height / 2);
}

function distance(pair) {
  return Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
}

function svgElement(name, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function renderOverlay() {
  const width = photo.naturalWidth;
  const height = photo.naturalHeight;
  if (!width || !height) return;
  overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
  overlay.replaceChildren();
  const size = Math.max(width, height) / 1200;

  for (const [kind, color] of [["reference", "#e7ae65"], ["measure", "#6e9c78"]]) {
    const pair = points[kind];
    if (pair.length === 2) {
      overlay.append(svgElement("line", {
        x1: pair[0].x, y1: pair[0].y, x2: pair[1].x, y2: pair[1].y,
        stroke: "#fff", "stroke-width": 7 * size, "stroke-linecap": "round", opacity: ".9"
      }));
      overlay.append(svgElement("line", {
        x1: pair[0].x, y1: pair[0].y, x2: pair[1].x, y2: pair[1].y,
        stroke: color, "stroke-width": 4 * size, "stroke-linecap": "round"
      }));
    }
    for (const point of pair) {
      overlay.append(svgElement("circle", {
        cx: point.x, cy: point.y, r: 9 * size, fill: color,
        stroke: "#fff", "stroke-width": 4 * size
      }));
    }
  }
  if (mode && keyboardPoint && document.activeElement === stage) {
    const { x, y } = keyboardPoint;
    const cross = svgElement("path", {
      d: `M ${x - 14 * size} ${y} h ${28 * size} M ${x} ${y - 14 * size} v ${28 * size}`,
      stroke: "#fff", "stroke-width": 3 * size
    });
    overlay.append(cross);
  }
}

function render() {
  const known = Number(knownValue.value);
  const validKnown = knownValue.value.trim() !== "" && Number.isFinite(known) && known > 0;
  const invalidEntered = knownValue.value.trim() !== "" && !validKnown;
  const hasMeasurements = points.reference.length === 2 && points.measure.length === 2 && validKnown;
  const measurement = hasMeasurements ? distance(points.measure) / distance(points.reference) * known : null;
  const ready = measurement !== null && Number.isFinite(measurement);
  referenceStatus.textContent = `${points.reference.length} OF 2 POINTS`;
  measureStatus.textContent = `${points.measure.length} OF 2 POINTS`;
  referenceButton.classList.toggle("active", mode === "reference");
  measureButton.classList.toggle("active", mode === "measure");
  referenceButton.setAttribute("aria-pressed", String(mode === "reference"));
  measureButton.setAttribute("aria-pressed", String(mode === "measure"));
  dimensionHelp.textContent = invalidEntered ? "Please enter a length greater than zero." : "Enter a positive length in your preferred unit.";
  dimensionHelp.classList.toggle("error", invalidEntered);
  knownValue.setAttribute("aria-invalid", String(invalidEntered));
  resultUnit.textContent = unit.value;
  resultValue.textContent = ready
    ? new Intl.NumberFormat(undefined, measurement >= 1e9 ? { notation: "scientific", maximumFractionDigits: 3 }
      : measurement < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 2 }).format(measurement)
    : "—";
  resultMessage.textContent = ready ? "Based on your reference length"
    : hasMeasurements ? "Result is too large to calculate. Check your reference length."
      : "Complete both steps to see your result";
  if (mode) {
    const label = mode === "reference" ? "reference" : "measurement";
    const next = points[mode].length === 0 ? "first" : "second";
    hintText.textContent = `Click the ${next} ${label} point`;
    instruction.textContent = `Place ${label} point ${points[mode].length + 1} of 2`;
  } else {
    hintText.textContent = "Select a step to place your points";
    instruction.textContent = ready ? "Your measurement is ready" : "Select a step to get started";
  }
  renderOverlay();
}

function startMode(nextMode) {
  mode = nextMode;
  points[nextMode] = [];
  keyboardPoint = { x: photo.naturalWidth / 2, y: photo.naturalHeight / 2 };
  render();
}

function placePoint(point) {
  if (!mode) {
    instruction.textContent = "Select a step before placing points";
    return;
  }
  const pair = points[mode];
  if (pair.length === 1 && Math.hypot(point.x - pair[0].x, point.y - pair[0].y) < 0.001) {
    instruction.textContent = "Choose a different second point";
    hintText.textContent = "The two points must be different";
    return;
  }
  pair.push(point);
  if (pair.length === 2) mode = mode === "reference" && points.measure.length < 2 ? "measure" : null;
  render();
}

function setImageDetails() {
  imageSize.textContent = `${photo.naturalWidth} × ${photo.naturalHeight} PX`;
  stage.style.maxWidth = `${photo.naturalWidth / photo.naturalHeight * 650}px`;
  stage.style.aspectRatio = `${photo.naturalWidth} / ${photo.naturalHeight}`;
  render();
}

photo.addEventListener("load", setImageDetails);
photo.addEventListener("error", () => {
  instruction.textContent = "Could not display this image. Please try another.";
});
if (photo.complete && photo.naturalWidth) setImageDetails();

document.getElementById("upload-button").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    instruction.textContent = "Please select an image file.";
    return;
  }
  const request = ++imageRequest;
  const url = URL.createObjectURL(file);
  const candidate = new Image();
  candidate.onload = () => {
    if (request !== imageRequest) {
      URL.revokeObjectURL(url);
      return;
    }
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = url;
    photo.src = url;
    photo.alt = `Uploaded photo: ${file.name}`;
    imageName.textContent = file.name;
    imageLabel.textContent = "YOUR PHOTO";
    points = { reference: [], measure: [] };
    knownValue.value = "";
    mode = "reference";
    keyboardPoint = null;
    resetView();
    render();
  };
  candidate.onerror = () => {
    URL.revokeObjectURL(url);
    if (request === imageRequest) instruction.textContent = "Could not read this image. Please try another.";
  };
  candidate.src = url;
});

document.getElementById("demo-button").addEventListener("click", () => {
  imageRequest++;
  photo.src = "demo.svg";
  photo.alt = "Sample overhead illustration of a notebook, card, and pencil";
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = null;
  imageName.textContent = "Sample workspace";
  imageLabel.textContent = "DEMO IMAGE";
  knownValue.value = "8.56";
  unit.value = "cm";
  points = structuredClone(demoPoints);
  mode = null;
  keyboardPoint = null;
  resetView();
  render();
});

document.getElementById("reset-button").addEventListener("click", () => {
  points = { reference: [], measure: [] };
  mode = "reference";
  keyboardPoint = null;
  render();
});
referenceButton.addEventListener("click", () => startMode("reference"));
measureButton.addEventListener("click", () => startMode("measure"));
knownValue.addEventListener("input", render);
unit.addEventListener("change", render);

stage.addEventListener("click", event => {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  const rect = stage.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  placePoint({
    x: Math.max(0, Math.min(photo.naturalWidth, (x - panX) / viewScale / rect.width * photo.naturalWidth)),
    y: Math.max(0, Math.min(photo.naturalHeight, (y - panY) / viewScale / rect.height * photo.naturalHeight))
  });
});
stage.addEventListener("wheel", event => {
  event.preventDefault();
  const rect = stage.getBoundingClientRect();
  zoomAt(viewScale * (event.deltaY < 0 ? 1.2 : 1 / 1.2), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });
stage.addEventListener("pointerdown", event => {
  if (!panEnabled || event.button !== 0) return;
  activePan = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, panX, panY, moved: false };
  stage.setPointerCapture(event.pointerId);
  updateView();
});
stage.addEventListener("pointermove", event => {
  if (!activePan || activePan.pointerId !== event.pointerId) return;
  const deltaX = event.clientX - activePan.startX;
  const deltaY = event.clientY - activePan.startY;
  activePan.moved ||= Math.hypot(deltaX, deltaY) > 3;
  panX = activePan.panX + deltaX;
  panY = activePan.panY + deltaY;
  clampPan();
  updateView();
});
function finishPan(event) {
  if (!activePan || activePan.pointerId !== event.pointerId) return;
  suppressClick = activePan.moved;
  activePan = null;
  updateView();
}
stage.addEventListener("pointerup", finishPan);
stage.addEventListener("pointercancel", finishPan);
panToggle.addEventListener("click", () => {
  panEnabled = !panEnabled;
  panToggle.setAttribute("aria-pressed", String(panEnabled));
  panToggle.textContent = panEnabled ? "Pan on" : "Pan";
  updateView();
});
document.getElementById("zoom-out").addEventListener("click", () => zoomFromControl(1 / 1.25));
document.getElementById("zoom-in").addEventListener("click", () => zoomFromControl(1.25));
document.getElementById("fit-view").addEventListener("click", resetView);
window.addEventListener("resize", () => {
  clampPan();
  updateView();
});
stage.addEventListener("keydown", event => {
  if (!mode) return;
  if (!keyboardPoint) keyboardPoint = { x: photo.naturalWidth / 2, y: photo.naturalHeight / 2 };
  const step = Math.max(photo.naturalWidth, photo.naturalHeight) / (event.shiftKey ? 1000 : 100);
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[event.key]) {
    event.preventDefault();
    keyboardPoint.x = Math.max(0, Math.min(photo.naturalWidth, keyboardPoint.x + moves[event.key][0]));
    keyboardPoint.y = Math.max(0, Math.min(photo.naturalHeight, keyboardPoint.y + moves[event.key][1]));
    renderOverlay();
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    placePoint({ ...keyboardPoint });
  }
});
stage.addEventListener("focus", renderOverlay);
stage.addEventListener("blur", renderOverlay);

points = structuredClone(demoPoints);
updateView();
render();
