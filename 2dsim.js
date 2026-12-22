const canvas = document.getElementById('simCanvas');
const ctx = canvas.getContext('2d');
const chartCanvas = document.getElementById('chartCanvas');
const chartCtx = chartCanvas.getContext('2d');
const potCanvas = document.getElementById('potCanvas');
const potCtx = potCanvas.getContext('2d');

const tempSlider = document.getElementById('tempSlider');
const tempVal = document.getElementById('tempVal');
const countSlider = document.getElementById('countSlider');
const countVal = document.getElementById('countVal');
const densityVal = document.getElementById('densityVal');
const epsSlider = document.getElementById('epsSlider');
const epsVal = document.getElementById('epsVal');
const epsRatioSlider = document.getElementById('epsRatioSlider');
const epsRatioVal = document.getElementById('epsRatioVal');
const sigSlider = document.getElementById('sigSlider');
const sigVal = document.getElementById('sigVal');
const sizeRatioSlider = document.getElementById('sizeRatioSlider');
const sizeRatioVal = document.getElementById('sizeRatioVal');
const mixRatioSlider = document.getElementById('mixRatioSlider');
const mixRatioVal = document.getElementById('mixRatioVal');
const pbcToggle = document.getElementById('pbcToggle');

const pctCrystalEl = document.getElementById('pctCrystal');
const pctBoundaryEl = document.getElementById('pctBoundary');
const pctFluidEl = document.getElementById('pctFluid');

const DT = 0.04;
const MAX_HISTORY = 300;
const GRID_LEVELS = new Array(0, 50, 100);

// Dynamic Simulation Parameters
let numParticles = parseInt(countSlider.value, 10);
let targetTemp = parseFloat(tempSlider.value);
let epsilon = parseFloat(epsSlider.value);
let epsRatio = parseFloat(epsRatioSlider.value);
let sigmaA = parseFloat(sigSlider.value);
let sizeRatio = parseFloat(sizeRatioSlider.value);
let mixRatio = parseInt(mixRatioSlider.value, 10) / 100;
let isPeriodic = false;

let particles = new Array();
let history = new Array();
let exportLog = new Array();
const RDF_WINDOW = 30;
let rdfHistory = new Array();

let frameCount = 0;

// Annealing parameters 
const annealBtn = document.getElementById('annealBtn');
const annealRateSelect = document.getElementById('annealRate');

const ANNEAL_TARGET_TEMP = 0.05;
let isAnnealing = false;

// Mouse parameters 
let activeTool = 'stir';
let isPointerDown = false;
let lastPointer = { x: 0, y: 0 };

// Variables to toggle plots 
const showTempToggle = document.getElementById('showTempToggle');
let showTempOverlay = true;
let activeBottomPlot = 'potential'; // 'potential' or 'rdf'

// -----------------------------------------------------------------------------

function getSigma(type) {
  return type === 'B' ? sigmaA * sizeRatio : sigmaA;
}

function assignSpecies() {
  const numB = Math.round(particles.length * mixRatio);
  const indices = Array.from({ length: particles.length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let i = 0; i < indices.length; i++) {
    particles[indices[i]].type = i < numB ? 'B' : 'A';
  }
}

function updateReadouts() {
  const boxArea = canvas.width * canvas.height;
  let particleArea = 0;

  if (particles.length > 0) {
    for (let p of particles) {
      const r = getSigma(p.type) * 0.5;
      particleArea += Math.PI * r * r;
    }
  } else {
    const numB = Math.round(numParticles * mixRatio);
    const numA = numParticles - numB;
    const rA = sigmaA * 0.5;
    const rB = sigmaA * sizeRatio * 0.5;
    particleArea = numA * Math.PI * rA * rA + numB * Math.PI * rB * rB;
  }

  const packingFraction = particleArea / boxArea;

  countVal.textContent = numParticles;
  densityVal.textContent = packingFraction.toFixed(2);
  epsVal.textContent = epsilon.toFixed(2);
  epsRatioVal.textContent = epsRatio.toFixed(2);
  sigVal.textContent = sigmaA.toFixed(0);
  sizeRatioVal.textContent = sizeRatio.toFixed(2);
  mixRatioVal.textContent = Math.round(mixRatio * 100);
}

function init() {
  particles = new Array();
  history = new Array();
  exportLog = new Array();
  rdfHistory = new Array();

  const maxSigma = Math.max(sigmaA, sigmaA * sizeRatio);
  const radius = maxSigma * 0.5;
  const aspectRatio = canvas.width / canvas.height;
  const cols = Math.ceil(Math.sqrt(numParticles * aspectRatio));
  const rows = Math.ceil(numParticles / cols);

  const margin = radius * 1.5;
  const usableW = canvas.width - margin * 2;
  const usableH = canvas.height - margin * 2;

  const spacingX = cols > 1 ? usableW / (cols - 1) : 0;
  const spacingY = rows > 1 ? usableH / (rows - 1) : 0;

  for (let i = 0; i < numParticles; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const jitterX = (Math.random() - 0.5) * Math.min(4, spacingX * 0.2);
    const jitterY = (Math.random() - 0.5) * Math.min(4, spacingY * 0.2);

    particles.push({
      x: margin + col * spacingX + jitterX,
      y: margin + row * spacingY + jitterY,
      vx: (Math.random() - 0.5) * 2,
      vy: (Math.random() - 0.5) * 2,
      fx: 0,
      fy: 0,
      neighbours: 0,
      type: 'A', 
      pinned: false 
    });
  }

  assignSpecies();
  updateReadouts();
}

function computeForces() {
  for (let p of particles) {
    p.fx = 0;
    p.fy = 0;
    p.neighbours = 0;
  }

  for (let i = 0; i < particles.length; i++) {
    const p1 = particles[i];
    const sig1 = getSigma(p1.type);

    for (let j = i + 1; j < particles.length; j++) {
      const p2 = particles[j];
      const sig2 = getSigma(p2.type);

      const sigPair = 0.5 * (sig1 + sig2);
      const epsPair = p1.type === p2.type ? epsilon : epsilon * epsRatio;
      const cutoff = sigPair * 2.5;
      const cutoff2 = cutoff * cutoff;

      let dx = p2.x - p1.x;
      let dy = p2.y - p1.y;

      if (isPeriodic) {
        if (dx > canvas.width * 0.5) dx -= canvas.width;
        else if (dx < -canvas.width * 0.5) dx += canvas.width;

        if (dy > canvas.height * 0.5) dy -= canvas.height;
        else if (dy < -canvas.height * 0.5) dy += canvas.height;
      }

      let r2 = dx * dx + dy * dy;

      if (r2 < cutoff2 && r2 > 0.1) {
        let r = Math.sqrt(r2);

        if (r < sigPair * 1.25) {
          p1.neighbours++;
          p2.neighbours++;
        }

        let sr6 = Math.pow(sigPair / r, 6);
        let force = (24 * epsPair / r) * (2 * sr6 * sr6 - sr6);
        force = Math.max(-50, Math.min(50, force));

        let fx = force * (dx / r);
        let fy = force * (dy / r);

        p1.fx -= fx;
        p1.fy -= fy;
        p2.fx += fx;
        p2.fy += fy;
      }
    }
  }
}

function update() {
  if (isAnnealing) {
    const rate = parseFloat(annealRateSelect.value);
    if (targetTemp > ANNEAL_TARGET_TEMP) {
      targetTemp = Math.max(ANNEAL_TARGET_TEMP, targetTemp - rate);
      tempSlider.value = targetTemp;
      tempVal.textContent = targetTemp.toFixed(2);
    } else {
      stopAnnealing();
    }
  }
  
  computeForces();

  let currentKE = 0;
  let mobileCount = 0; 

  for (let p of particles) {
    if (p.pinned) {
      p.vx = 0;
      p.vy = 0;
      continue;
    }
    p.vx += p.fx * DT;
    p.vy += p.fy * DT;
    currentKE += 0.5 * (p.vx * p.vx + p.vy * p.vy);
    mobileCount++; 
  }
  // let currentTemp = particles.length > 0 ? currentKE / particles.length : 0;
  let currentTemp = mobileCount > 0 ? currentKE / mobileCount : 0;

  let scale = currentTemp > 0 ? Math.sqrt(targetTemp / currentTemp) : 1;
  scale = 1 + (scale - 1) * 0.1;

  for (let p of particles) {
    if (p.pinned) continue; 
    
    const radius = getSigma(p.type) * 0.5;

    p.vx *= scale;
    p.vy *= scale;

    p.x += p.vx * DT;
    p.y += p.vy * DT;

    if (isPeriodic) {
      p.x = ((p.x % canvas.width) + canvas.width) % canvas.width;
      p.y = ((p.y % canvas.height) + canvas.height) % canvas.height;
    } else {
      if (p.x < radius) { p.x = radius; p.vx *= -0.8; }
      if (p.x > canvas.width - radius) { p.x = canvas.width - radius; p.vx *= -0.8; }
      if (p.y < radius) { p.y = radius; p.vy *= -0.8; }
      if (p.y > canvas.height - radius) { p.y = canvas.height - radius; p.vy *= -0.8; }
    }
  }

  frameCount++;
  rdfHistory.push(computeInstantRDF());
  if (rdfHistory.length > RDF_WINDOW) {
    rdfHistory.shift();
  }

  if (frameCount % 4 === 0 && particles.length > 0) {
    let crystal = 0;
    let boundary = 0;
    let fluid = 0;

    for (let p of particles) {
      if (p.neighbours >= 6) crystal++;
      else if (p.neighbours >= 4) boundary++;
      else fluid++;
    }

    const total = particles.length;
    const cPct = (crystal / total) * 100;
    const bPct = (boundary / total) * 100;
    const fPct = (fluid / total) * 100;

    pctCrystalEl.textContent = cPct.toFixed(0) + '%';
    pctBoundaryEl.textContent = bPct.toFixed(0) + '%';
    pctFluidEl.textContent = fPct.toFixed(0) + '%';

    history.push({ crystal: cPct, boundary: bPct, fluid: fPct, temp: targetTemp });
    if (history.length > MAX_HISTORY) {
      history.shift();
    }
    
    exportLog.push({
      step: frameCount,
      time: (frameCount * DT).toFixed(2),
      targetT: targetTemp.toFixed(3),
      measuredT: currentTemp.toFixed(3),
      crystal: cPct.toFixed(2),
      boundary: bPct.toFixed(2),
      fluid: fPct.toFixed(2)
    });
  }
}

function drawParticleAt(x, y, radius, colour, isTypeB, isPinned) {
  const drawR = Math.max(2, radius - 1);
  ctx.beginPath();
  ctx.arc(x, y, drawR, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();

  if (isTypeB) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.2, drawR * 0.52), 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  if (isPinned) {
    ctx.beginPath();
    ctx.arc(x, y, drawR + 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawSim() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let p of particles) {
    const radius = getSigma(p.type) * 0.5;
    const isTypeB = p.type === 'B';

    let colour = '#ff5252';
    if (p.neighbours >= 6) colour = '#00e5ff';
    else if (p.neighbours >= 4) colour = '#4caf50';

    drawParticleAt(p.x, p.y, radius, colour, isTypeB, p.pinned);

    if (isPeriodic) {
      if (p.x < radius * 2) drawParticleAt(p.x + canvas.width, p.y, radius, colour, isTypeB, p.pinned);
      if (p.x > canvas.width - radius * 2) drawParticleAt(p.x - canvas.width, p.y, radius, colour, isTypeB, p.pinned);
      if (p.y < radius * 2) drawParticleAt(p.x, p.y + canvas.height, radius, colour, isTypeB, p.pinned);
      if (p.y > canvas.height - radius * 2) drawParticleAt(p.x, p.y - canvas.height, radius, colour, isTypeB, p.pinned);
    }
  }
}

function drawChart() {
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  const padLeft = 36;
  const padRight = showTempOverlay ? 32 : 10;
  const padTop = 12;
  const padBottom = 16;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  chartCtx.clearRect(0, 0, w, h);

  chartCtx.strokeStyle = '#2d2d2d';
  chartCtx.fillStyle = '#777';
  chartCtx.font = '10px system-ui, sans-serif';
  chartCtx.textAlign = 'right';
  chartCtx.lineWidth = 1;

  for (let i = 0; i < GRID_LEVELS.length; i++) {
    const pct = GRID_LEVELS.at(i);
    const y = padTop + plotH - (pct / 100) * plotH;
    chartCtx.beginPath();
    chartCtx.moveTo(padLeft, y);
    chartCtx.lineTo(w - padRight, y);
    chartCtx.stroke();
    chartCtx.fillText(pct + '%', padLeft - 6, y + 3);

    if (showTempOverlay) {
      const tLabel = ((pct / 100) * 3.0).toFixed(1);
      chartCtx.textAlign = 'left';
      chartCtx.fillStyle = '#999';
      chartCtx.fillText(tLabel, w - padRight + 5, y + 3);
      chartCtx.textAlign = 'right';
      chartCtx.fillStyle = '#777';
    }
  }

  if (history.length < 2) return;

  const drawSeries = (key, colour, maxVal, dashed) => {
    chartCtx.save();
    if (dashed) chartCtx.setLineDash([4, 3]);
    chartCtx.beginPath();
    chartCtx.strokeStyle = colour;
    chartCtx.lineWidth = dashed ? 1.5 : 2;

    for (let i = 0; i < history.length; i++) {
      const point = history.at(i);
      const val = point[key] ?? 0;
      const x = padLeft + (i / (MAX_HISTORY - 1)) * plotW;
      const y = padTop + plotH - (val / maxVal) * plotH;
      if (i === 0) chartCtx.moveTo(x, y);
      else chartCtx.lineTo(x, y);
    }
    chartCtx.stroke();
    chartCtx.restore();
  };

  drawSeries('fluid', '#ff5252', 100, false);
  drawSeries('boundary', '#4caf50', 100, false);
  drawSeries('crystal', '#00e5ff', 100, false);

  if (showTempOverlay) {
    drawSeries('temp', 'rgba(255, 255, 255, 0.8)', 3.0, true);
  }
}

function drawPotential() {
  const w = potCanvas.width;
  const h = potCanvas.height;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 24;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  // Fixed physical axes so changes in sigma and epsilon are visually obvious
  const rMin = 8;
  const rMax = 55;
  const vMin = -3.2;
  const vMax = 3.2;

  const toX = (r) => padLeft + ((r - rMin) / (rMax - rMin)) * plotW;
  const toY = (v) => padTop + ((vMax - v) / (vMax - vMin)) * plotH;

  potCtx.clearRect(0, 0, w, h);

  // Zero energy baseline (V = 0)
  const yZero = toY(0);
  potCtx.strokeStyle = '#3a3a3a';
  potCtx.lineWidth = 1;
  potCtx.beginPath();
  potCtx.moveTo(padLeft, yZero);
  potCtx.lineTo(w - padRight, yZero);
  potCtx.stroke();

  // Y-axis ticks (-3, -1.5, 0, 1.5, 3)
  potCtx.fillStyle = '#777';
  potCtx.font = '10px system-ui, sans-serif';
  potCtx.textAlign = 'right';
  [-3, -1.5, 0, 1.5, 3].forEach((val) => {
    const y = toY(val);
    potCtx.fillText(val.toFixed(1), padLeft - 6, y + 3);
  });

  // X-axis ticks (10, 20, 30, 40, 50 px)
  potCtx.textAlign = 'center';
  [10, 20, 30, 40, 50].forEach((rVal) => {
    const x = toX(rVal);
    potCtx.beginPath();
    potCtx.moveTo(x, h - padBottom);
    potCtx.lineTo(x, h - padBottom + 4);
    potCtx.stroke();
    potCtx.fillText(rVal + 'px', x, h - 8);
  });

  // Title
  potCtx.fillStyle = '#ccc';
  potCtx.textAlign = 'left';
  potCtx.font = 'bold 11px system-ui, sans-serif';
  potCtx.fillText('Lennard-Jones Potential V(r)', padLeft, 14);

  // Thermal energy indicator line (-T compared to well depth, plus +T kinetic line)
  const yThermal = toY(Math.min(vMax, targetTemp));
  potCtx.save();
  potCtx.setLineDash([3, 3]);
  potCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  potCtx.beginPath();
  potCtx.moveTo(padLeft, yThermal);
  potCtx.lineTo(w - padRight, yThermal);
  potCtx.stroke();
  potCtx.restore();

  potCtx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  potCtx.textAlign = 'right';
  potCtx.font = '10px system-ui, sans-serif';
  potCtx.fillText('kT = ' + targetTemp.toFixed(2), w - padRight - 2, yThermal - 4);

  // Helper to plot a single V(r) curve
  const plotLJ = (sig, eps, colour, dashed) => {
    potCtx.save();
    if (dashed) potCtx.setLineDash([5, 4]);
    potCtx.strokeStyle = colour;
    potCtx.lineWidth = 2;
    potCtx.beginPath();

    let started = false;
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const r = rMin + (i / steps) * (rMax - rMin);
      const sr6 = Math.pow(sig / r, 6);
      const v = 4 * eps * (sr6 * sr6 - sr6);

      if (v <= vMax * 1.15) {
        const clampedV = Math.max(vMin, Math.min(vMax, v));
        const x = toX(r);
        const y = toY(clampedV);
        if (!started) {
          potCtx.moveTo(x, y);
          started = true;
        } else {
          potCtx.lineTo(x, y);
        }
      }
    }
    potCtx.stroke();
    potCtx.restore();

    // Mark equilibrium well minimum (r_min = 2^(1/6) * sigma, V = -eps)
    const rEq = Math.pow(2, 1 / 6) * sig;
    if (rEq >= rMin && rEq <= rMax && eps <= Math.abs(vMin)) {
      potCtx.beginPath();
      potCtx.arc(toX(rEq), toY(-eps), 3.2, 0, Math.PI * 2);
      potCtx.fillStyle = colour;
      potCtx.fill();
    }
  };

  // Plot V_AA(r)
  plotLJ(sigmaA, epsilon, '#00e5ff', false);

  // Plot V_AB(r) when binary mixture is active
  const hasTypeB = mixRatio > 0;
  if (hasTypeB) {
    const sigAB = 0.5 * (sigmaA + sigmaA * sizeRatio);
    const epsAB = epsilon * epsRatio;
    plotLJ(sigAB, epsAB, '#ffb74d', true);
  }

  // Compact inline legend in bottom-right of plot
  potCtx.font = '10px system-ui, sans-serif';
  potCtx.textAlign = 'right';
  potCtx.fillStyle = '#00e5ff';
  potCtx.fillText('— V_AA(r)', w - padRight - 4, h - padBottom - (hasTypeB ? 18 : 6));
  if (hasTypeB) {
    potCtx.fillStyle = '#ffb74d';
    potCtx.fillText('-- V_AB(r)', w - padRight - 4, h - padBottom - 6);
  }
}

function computeInstantRDF() {
  const maxR_sig = 4.5;
  const numBins = 60;
  const binWidth = (maxR_sig * sigmaA) / numBins;
  const bins = new Array(numBins).fill(0);
  const n = particles.length;

  if (n > 1) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = particles[j].x - particles[i].x;
        let dy = particles[j].y - particles[i].y;

        if (isPeriodic) {
          if (dx > canvas.width * 0.5) dx -= canvas.width;
          else if (dx < -canvas.width * 0.5) dx += canvas.width;
          if (dy > canvas.height * 0.5) dy -= canvas.height;
          else if (dy < -canvas.height * 0.5) dy += canvas.height;
        }

        const r = Math.hypot(dx, dy);
        const bin = Math.floor(r / binWidth);
        if (bin < numBins) {
          bins[bin] += 2;
        }
      }
    }
  }

  const boxArea = canvas.width * canvas.height;
  const numberDensity = n > 0 ? n / boxArea : 1;

  return bins.map((count, b) => {
    const rInner = b * binWidth;
    const rOuter = (b + 1) * binWidth;
    const rCenter = 0.5 * (rInner + rOuter);
    const shellArea = Math.PI * (rOuter * rOuter - rInner * rInner);
    const idealCount = n * numberDensity * shellArea;
    return {
      rPx: rCenter,
      rSig: rCenter / sigmaA,
      g: idealCount > 0 ? count / idealCount : 0
    };
  });
}

function getAveragedRDF() {
  if (rdfHistory.length === 0) return computeInstantRDF();

  const numBins = rdfHistory[0].length;
  const samples = rdfHistory.length;
  const averaged = [];

  for (let b = 0; b < numBins; b++) {
    let sumG = 0;
    for (let s = 0; s < samples; s++) {
      sumG += rdfHistory[s][b].g;
    }
    averaged.push({
      rPx: rdfHistory[samples - 1][b].rPx,
      rSig: rdfHistory[samples - 1][b].rSig,
      g: sumG / samples
    });
  }
  return averaged;
}

function drawRDF() {
  const w = potCanvas.width;
  const h = potCanvas.height;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 24;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const maxR_sig = 4.5;
  const gMax = 5.0;
  const rdfData = getAveragedRDF();

  const toX = (rSig) => padLeft + (rSig / maxR_sig) * plotW;
  const toY = (g) => padTop + plotH - (Math.min(gMax, g) / gMax) * plotH;

  potCtx.clearRect(0, 0, w, h);

  // Ideal gas g(r) = 1 reference line
  const yOne = toY(1.0);
  potCtx.save();
  potCtx.setLineDash([4, 3]);
  potCtx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  potCtx.beginPath();
  potCtx.moveTo(padLeft, yOne);
  potCtx.lineTo(w - padRight, yOne);
  potCtx.stroke();
  potCtx.restore();

  // Axes & ticks
  potCtx.strokeStyle = '#3a3a3a';
  potCtx.fillStyle = '#777';
  potCtx.font = '10px system-ui, sans-serif';
  potCtx.textAlign = 'right';
  [0, 1, 2, 3, 4, 5].forEach((gTick) => {
    const y = toY(gTick);
    potCtx.fillText(gTick.toFixed(0), padLeft - 6, y + 3);
  });

  potCtx.textAlign = 'center';
  [1, 2, 3, 4].forEach((rTick) => {
    const x = toX(rTick);
    potCtx.beginPath();
    potCtx.moveTo(x, h - padBottom);
    potCtx.lineTo(x, h - padBottom + 4);
    potCtx.stroke();
    potCtx.fillText(rTick + 'σ', x, h - 8);
  });

  // Title
  potCtx.fillStyle = '#ccc';
  potCtx.textAlign = 'left';
  potCtx.font = 'bold 11px system-ui, sans-serif';
  potCtx.fillText('Radial Distribution Function g(r / σ)', padLeft, 14);

  // Plot g(r) curve
  if (particles.length > 1) {
    potCtx.beginPath();
    potCtx.strokeStyle = '#00e5ff';
    potCtx.lineWidth = 2;

    for (let i = 0; i < rdfData.length; i++) {
      const x = toX(rdfData[i].rSig);
      const y = toY(rdfData[i].g);
      if (i === 0) potCtx.moveTo(x, y);
      else potCtx.lineTo(x, y);
    }
    potCtx.stroke();
  }
}

function loop() {
  update();
  drawSim();
  drawChart();
  if (activeBottomPlot === 'potential') drawPotential();
  else drawRDF();
  requestAnimationFrame(loop);
}

// Event Listeners
showTempToggle.addEventListener('change', (e) => {
  showTempOverlay = e.target.checked;
});

const plotTabs = document.querySelectorAll('.plot-tab');
plotTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeBottomPlot = tab.dataset.plot;
    plotTabs.forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
  });
});

tempSlider.addEventListener('input', (e) => {
  stopAnnealing();
  targetTemp = parseFloat(e.target.value);
  tempVal.textContent = targetTemp.toFixed(2);
});

countSlider.addEventListener('input', (e) => {
  numParticles = parseInt(e.target.value, 10);
  init();
});

epsSlider.addEventListener('input', (e) => {
  document.querySelector('.plot-tab[data-plot="potential"]').click();
  epsilon = parseFloat(e.target.value);
  updateReadouts();
});

epsRatioSlider.addEventListener('input', (e) => {
  document.querySelector('.plot-tab[data-plot="potential"]').click();
  epsRatio = parseFloat(e.target.value);
  updateReadouts();
});

sigSlider.addEventListener('input', (e) => {
  document.querySelector('.plot-tab[data-plot="potential"]').click();
  sigmaA = parseFloat(e.target.value);
  rdfHistory = new Array();
  updateReadouts();
});

sizeRatioSlider.addEventListener('input', (e) => {
  document.querySelector('.plot-tab[data-plot="potential"]').click();
  sizeRatio = parseFloat(e.target.value);
  updateReadouts();
});

mixRatioSlider.addEventListener('input', (e) => {
  mixRatio = parseInt(e.target.value, 10) / 100;
  assignSpecies();
  updateReadouts();
});

pbcToggle.addEventListener('change', (e) => {
  isPeriodic = e.target.checked;
  canvas.classList.toggle('periodic', isPeriodic);
  rdfHistory = new Array();
});

document.getElementById('quenchBtn').addEventListener('click', () => {
  stopAnnealing();
  targetTemp = 0.05;
  tempSlider.value = targetTemp;
  tempVal.textContent = targetTemp.toFixed(2);
});

document.getElementById('heatBtn').addEventListener('click', () => {
  stopAnnealing();
  targetTemp = 2.5;
  tempSlider.value = targetTemp;
  tempVal.textContent = targetTemp.toFixed(2);
});

document.getElementById('clearChartBtn').addEventListener('click', () => {
  history = new Array();
  exportLog = new Array();
});

document.getElementById('exportCsvBtn').addEventListener('click', () => {
  if (exportLog.length === 0) return;

  const rdfSnapshot = getAveragedRDF();
  const totalRows = Math.max(exportLog.length, rdfSnapshot.length);

  const headers = [
    'Step',
    'Time',
    'Target_T',
    'Measured_T',
    'Bulk_Crystal_Pct',
    'Grain_Boundary_Pct',
    'Fluid_Pct',
    '',
    'r_px',
    'r_over_sigma',
    'g_r'
  ];

  const rows = [];
  for (let i = 0; i < totalRows; i++) {
    const tRow = exportLog[i]
      ? [
          exportLog[i].step,
          exportLog[i].time,
          exportLog[i].targetT,
          exportLog[i].measuredT,
          exportLog[i].crystal,
          exportLog[i].boundary,
          exportLog[i].fluid
        ]
      : ['', '', '', '', '', '', ''];

    const rRow = rdfSnapshot[i]
      ? [
          rdfSnapshot[i].rPx.toFixed(2),
          rdfSnapshot[i].rSig.toFixed(4),
          rdfSnapshot[i].g.toFixed(4)
        ]
      : ['', '', ''];

    rows.push([...tRow, '', ...rRow].join(','));
  }

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `2dsim_N${numParticles}_T${targetTemp.toFixed(2)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

// document.getElementById('resetBtn').addEventListener('click', init);
document.getElementById('resetBtn').addEventListener('click', () => {
  stopAnnealing();
  init();
});

const PRESETS = {
  crystal: {
    temp: 0.25,
    count: 260,
    eps: 1.30,
    epsRatio: 1.00,
    sigmaA: 16,
    sizeRatio: 1.30,
    mixRatio: 0,
    pbc: true
  },
  doped: {
    temp: 0.20,
    count: 280,
    eps: 1.30,
    epsRatio: 1.00,
    sigmaA: 16,
    sizeRatio: 1.15,
    mixRatio: 10,
    pbc: true
  },
  demix: {
    temp: 0.35,
    count: 300,
    eps: 1.40,
    epsRatio: 0.30,
    sigmaA: 16,
    sizeRatio: 1.00,
    mixRatio: 30,
    pbc: true
  },
  alloy: {
    temp: 0.30,
    count: 300,
    eps: 1.20,
    epsRatio: 1.80,
    sigmaA: 16,
    sizeRatio: 0.85,
    mixRatio: 30,
    pbc: true
  },
  glass: {
    temp: 0.05,
    count: 360,
    eps: 1.40,
    epsRatio: 1.00,
    sigmaA: 15,
    sizeRatio: 1.40,
    mixRatio: 35,
    pbc: true
  }
};

const presetButtons = document.querySelectorAll('.preset-btn');

function clearActivePreset() {
  presetButtons.forEach((btn) => btn.classList.remove('active'));
}

function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;

  stopAnnealing();

  targetTemp = p.temp;
  numParticles = p.count;
  epsilon = p.eps;
  epsRatio = p.epsRatio;
  sigmaA = p.sigmaA;
  sizeRatio = p.sizeRatio;
  mixRatio = p.mixRatio / 100;
  isPeriodic = p.pbc;

  // Sync UI sliders & checkbox
  tempSlider.value = targetTemp;
  tempVal.textContent = targetTemp.toFixed(2);
  countSlider.value = numParticles;
  epsSlider.value = epsilon;
  epsRatioSlider.value = epsRatio;
  sigSlider.value = sigmaA;
  sizeRatioSlider.value = sizeRatio;
  mixRatioSlider.value = p.mixRatio;
  pbcToggle.checked = isPeriodic;
  canvas.classList.toggle('periodic', isPeriodic);

  clearActivePreset();
  const activeBtn = document.querySelector(`.preset-btn[data-preset="${name}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  init();
}

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
});

function stopAnnealing() {
  isAnnealing = false;
  annealBtn.classList.remove('active');
  annealBtn.textContent = 'Anneal';
}

annealBtn.addEventListener('click', () => {
  if (isAnnealing) {
    stopAnnealing();
    return;
  }
  // If already cold, warm up slightly to T = 1.50 first so a full cooling ramp can run
  if (targetTemp <= ANNEAL_TARGET_TEMP + 0.05) {
    targetTemp = 1.50;
    tempSlider.value = targetTemp;
    tempVal.textContent = targetTemp.toFixed(2);
  }
  isAnnealing = true;
  annealBtn.classList.add('active');
  annealBtn.textContent = 'Annealing...';
});

function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  };
}

function findNearestParticle(x, y, maxDist) {
  let closest = null;
  let bestDist = maxDist;
  for (let p of particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      closest = p;
    }
  }
  return closest;
}

function stirAt(x, y, vxImpulse, vyImpulse) {
  const stirRadius = sigmaA * 3.0;
  for (let p of particles) {
    if (p.pinned) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.hypot(dx, dy);
    if (d < stirRadius) {
      const falloff = 1 - d / stirRadius;
      p.vx += vxImpulse * falloff * 0.35;
      p.vy += vyImpulse * falloff * 0.35;
    }
  }
}

canvas.addEventListener('pointerdown', (e) => {
  const pos = getCanvasCoords(e);
  isPointerDown = true;
  lastPointer = pos;

  if (activeTool === 'pin') {
    const hit = findNearestParticle(pos.x, pos.y, sigmaA * 1.1);
    if (hit) {
      hit.pinned = !hit.pinned;
      hit.vx = 0;
      hit.vy = 0;
    }
  } else if (activeTool === 'delete') {
    const hit = findNearestParticle(pos.x, pos.y, sigmaA * 1.1);
    if (hit) {
      particles = particles.filter((p) => p !== hit);
      numParticles = particles.length;
      countSlider.value = numParticles;
      updateReadouts();
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!isPointerDown || activeTool !== 'stir') return;
  const pos = getCanvasCoords(e);
  const vxImpulse = (pos.x - lastPointer.x) / DT;
  const vyImpulse = (pos.y - lastPointer.y) / DT;
  stirAt(pos.x, pos.y, vxImpulse, vyImpulse);
  lastPointer = pos;
});

window.addEventListener('pointerup', () => {
  isPointerDown = false;
});

const toolButtons = document.querySelectorAll('.tool-btn');
toolButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTool = btn.dataset.tool;
    toolButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    canvas.classList.remove('tool-pin', 'tool-delete');
    if (activeTool === 'pin') canvas.classList.add('tool-pin');
    if (activeTool === 'delete') canvas.classList.add('tool-delete');
  });
});

document.getElementById('unpinAllBtn').addEventListener('click', () => {
  for (let p of particles) {
    p.pinned = false;
  }
});

// Clear the active preset highlight whenever a user manually adjusts a slider
[tempSlider, countSlider, epsSlider, epsRatioSlider, sigSlider, sizeRatioSlider, mixRatioSlider].forEach((el) => {
  el.addEventListener('input', clearActivePreset);
});

init();
loop();

