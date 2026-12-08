class ShaUtils {
  static hmacSha512 = CryptoJS.HmacSHA512;
  static hmacSha256 = CryptoJS.HmacSHA256;
  static sha256 = CryptoJS.SHA256;
}

function getRTP() {
  const urlParams = new URLSearchParams(window.location.search);
  const rtpParam = urlParams.get('rtp');
  return rtpParam ? parseInt(rtpParam, 10) : 97;
}

const N_BITS = 52;

// drillNumber = drill.ordinal + 1
const DRILLS = [
  { number: 1, name: 'Diamond', icon: 'diamond', color: '#5B9BFF' },
  { number: 2, name: 'Coin', icon: 'coin', color: '#F5C842' },
  { number: 3, name: 'Triangle', icon: 'triangle', color: '#B77CF2' },
];

class DrillRoundSettler {
  static N_BITS = N_BITS;

  static HASH_SLICE_END = N_BITS / 4;

  static DIVIDER = 2 ** N_BITS;

  static MAX_X = 0.999999999;

  static computeDetails(hash, rtp) {
    if (hash.length < this.HASH_SLICE_END) {
      throw new Error(`Drill round hash must be at least ${this.HASH_SLICE_END} hex characters long, got: ${hash.length}`);
    }

    const hexSlice = this.sliceHexString(hash, 0, this.HASH_SLICE_END);
    const value = parseInt(hexSlice, 16);
    const ratio = value / this.DIVIDER;
    const roundedRatio = parseFloat(ratio.toPrecision(9));
    const x = Math.min(roundedRatio, this.MAX_X);
    const rawMultiplier = rtp / (1 - x);
    const flooredMultiplier = Math.floor(rawMultiplier);
    const multiplier = Math.max(1.0, flooredMultiplier / 100);

    return { hexSlice, value, ratio, roundedRatio, x, rawMultiplier, flooredMultiplier, multiplier };
  }

  static computeResult(hash, rtp) {
    return this.computeDetails(hash, rtp).multiplier;
  }

  static sliceHexString(hexString, start, end) {
    return hexString.slice(start, end);
  }

  static getRoundHash(serverSeed, nonce, clientSeed, drillNumber) {
    return ShaUtils.hmacSha256(`${clientSeed}:${nonce}:${drillNumber}`, serverSeed).toString();
  }

  static getData(serverSeed, nonce, clientSeed) {
    const rtp = getRTP();

    return {
      sha256: ShaUtils.sha256(serverSeed).toString(),
      drills: DRILLS.map((drill) => {
        const sha256Hmac = this.getRoundHash(serverSeed, nonce, clientSeed, drill.number);
        return { ...drill, sha256Hmac, ...this.computeDetails(sha256Hmac, rtp) };
      }),
    };
  }
}

let appState = {
  serverSeed: '',
  nonce: '',
  clientSeed: '',
  selectedDrill: 1,
  sha256: '',
  drills: null,
};

// ---------- Visualization ----------

// Ground layers: equal height on screen, log-interpolated inside each layer.
const DEPTH_MARKS = [1, 2, 5, 10, 100, 1000, 10000];

function multiplierToDepth(multiplier) {
  const layers = DEPTH_MARKS.length - 1;
  if (multiplier <= DEPTH_MARKS[0]) return 0;
  if (multiplier >= DEPTH_MARKS[layers]) return 1;

  for (let i = 0; i < layers; i++) {
    const from = DEPTH_MARKS[i];
    const to = DEPTH_MARKS[i + 1];
    if (multiplier < to) {
      const inLayer = Math.log(multiplier / from) / Math.log(to / from);
      return (i + inLayer) / layers;
    }
  }
  return 1;
}

function formatMultiplier(multiplier) {
  return `${multiplier.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
}

function iconSvg(icon, color, size) {
  switch (icon) {
    case 'diamond':
      return `<svg width="${size}" height="${size}" viewBox="0 0 20 20"><rect x="4" y="4" width="12" height="12" rx="1.5" transform="rotate(45 10 10)" fill="${color}"/></svg>`;
    case 'coin':
      return `<svg width="${size}" height="${size}" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="${color}"/><circle cx="10" cy="10" r="5" fill="none" stroke="#D9A520" stroke-width="1.5"/></svg>`;
    default:
      return `<svg width="${size}" height="${size}" viewBox="0 0 20 20"><polygon points="10,2 18,17 2,17" fill="${color}"/></svg>`;
  }
}

function drillSvg(drill, active) {
  const band = active ? drill.color : '#555';
  return `
    <svg class="drill-svg" width="56" height="84" viewBox="0 0 56 84">
      <rect x="22" y="0" width="12" height="10" rx="3" fill="#CFCFCF"/>
      <path d="M8 34 Q8 10 28 10 Q48 10 48 34 Z" fill="#BDBDBD"/>
      <circle cx="28" cy="24" r="8" fill="#2A2A2A"/>
      <g transform="translate(21 17)">${iconSvg(drill.icon, drill.color, 14)}</g>
      <rect x="4" y="32" width="48" height="8" rx="4" fill="${band}"/>
      <polygon points="8,40 48,40 28,84" fill="#C8C8C8"/>
      <polygon points="28,40 48,40 28,84" fill="#A8A8A8"/>
      <path d="M11 47 L45 51 M15 57 L41 61 M19 67 L37 70 M23 76 L33 78" stroke="#8A8A8A" stroke-width="3"/>
    </svg>
  `;
}

function createDrillColumn(drill, active) {
  const depth = multiplierToDepth(drill.multiplier);
  const marks = DEPTH_MARKS.slice(1).map((mark, i) => {
    const top = ((i + 1) / (DEPTH_MARKS.length - 1)) * 100;
    return `
      <div class="depth-mark" style="top: ${top}%">
        <span>${mark}x</span>
      </div>
    `;
  }).join('');

  return `
    <div class="drill-column${active ? ' active' : ''}" data-drill="${drill.number}">
      <div class="drill-header">
        ${iconSvg(drill.icon, drill.color, 20)}
        <span>${formatMultiplier(drill.multiplier)}</span>
      </div>
      <div class="drill-shaft">
        <div class="sky"></div>
        <div class="ground">
          ${marks}
          <div class="bore" style="height: calc(${depth * 100}%)"></div>
          <div class="drill-position" style="top: ${depth * 100}%">
            ${drillSvg(drill, active)}
          </div>
        </div>
      </div>
      <div class="drill-caption">Drill #${drill.number}</div>
    </div>
  `;
}

// ---------- State ----------

function updateResults() {
  if (!appState.serverSeed || !appState.clientSeed) {
    appState.sha256 = '';
    appState.drills = null;
    renderResults();
    return;
  }

  try {
    const data = DrillRoundSettler.getData(appState.serverSeed, appState.nonce, appState.clientSeed);

    appState.sha256 = data.sha256;
    appState.drills = data.drills;
  } catch (error) {
    console.error('Error calculating results:', error);
    appState.sha256 = '';
    appState.drills = null;
  }

  renderResults();
}

function renderResults() {
  document.getElementById('sha256-input').value = appState.sha256;

  renderHmacFields();
  renderVisualization();
}

function renderHmacFields() {
  const container = document.getElementById('hmac-fields');

  container.innerHTML = DRILLS.map((drill) => {
    const data = appState.drills?.find((d) => d.number === drill.number);
    return `
      <div class="field">
        <div class="label">sha256Hmac(clientSeed:nonce:${drill.number}, serverSeed) — Drill #${drill.number}</div>
        <input type="text" class="input" value="${data ? data.sha256Hmac : ''}" disabled />
      </div>
    `;
  }).join('');
}

function renderVisualization() {
  const resultsContainer = document.getElementById('results-container');

  if (!appState.drills) {
    resultsContainer.innerHTML = '';
    return;
  }

  const rtp = getRTP();
  const d = appState.drills.find((drill) => drill.number === appState.selectedDrill);
  const clamped = d.roundedRatio > DrillRoundSettler.MAX_X;
  const minApplied = d.flooredMultiplier / 100 < 1;

  resultsContainer.innerHTML = `
    <div class="results">
      <div class="drills">
        ${appState.drills.map((drill) => createDrillColumn(drill, drill.number === appState.selectedDrill)).join('')}
      </div>

      <div class="paleText">Click on a drill to see how its multiplier is calculated</div>

      <div>
        <span class="text">Drill #${d.number} multiplier: </span>
        <span class="subtitle">${formatMultiplier(d.multiplier)}</span>
      </div>

      <div class="divider"></div>

      <div class="details">
        <div class="step">
          <h4>Step 1: Calculate the round hash of Drill #${d.number} (drillNumber = drill ordinal + 1):</h4>
          <div class="text">sha256Hmac(clientSeed:nonce:drillNumber, serverSeed)</div>
          <div class="horizontal-scroll">
            <span class="text">sha256Hmac(</span><strong>${escapeHtml(`${appState.clientSeed}:${appState.nonce}:${d.number}`)}</strong><span class="text">, serverSeed) =</span>
          </div>
          <div class="horizontal-scroll subtitle">${d.sha256Hmac}</div>
        </div>

        <div class="step">
          <h4>Step 2: Take the first 13 symbols (52 bits) of the hash and convert them to a decimal number:</h4>
          <div class="horizontal-scroll">
            <strong>${d.hexSlice}</strong><span class="paleText">${d.sha256Hmac.substring(DrillRoundSettler.HASH_SLICE_END)}</span>
          </div>
          <div class="text">0x${d.hexSlice} = <strong>${d.value}</strong></div>
        </div>

        <div class="step">
          <h4>Step 3: Divide it by 2^52 to get a number from 0 to 1 and round it to 9 significant digits:</h4>
          <div class="text">${d.value} / ${DrillRoundSettler.DIVIDER} = ${d.ratio}</div>
          <div class="text">round to 9 significant digits → <strong>${d.roundedRatio}</strong></div>
        </div>

        <div class="step">
          <h4>Step 4: Limit the value to ${DrillRoundSettler.MAX_X}:</h4>
          <div class="text">x = min(${d.roundedRatio}, ${DrillRoundSettler.MAX_X}) = <strong>${d.x}</strong></div>
          ${clamped ? '<div class="paleText">The limit was applied</div>' : ''}
        </div>

        <div class="step">
          <h4>Step 5: Calculate the raw multiplier by formula:</h4>
          <div class="text">RTP / (1 - x)</div>
          <div class="text">${rtp} / (1 - ${d.x}) = <strong>${d.rawMultiplier}</strong></div>
        </div>

        <div class="step">
          <h4>Step 6: Round it down to 2 decimal places (the result can't be less than 1.00x):</h4>
          <div class="text">max(1.00, floor(${d.rawMultiplier}) / 100)</div>
          <div class="text">max(1.00, ${d.flooredMultiplier} / 100) = <strong>${formatMultiplier(d.multiplier)}</strong></div>
          ${minApplied ? '<div class="paleText">The minimum of 1.00x was applied</div>' : ''}
        </div>
      </div>
    </div>
  `;

  resultsContainer.querySelectorAll('.drill-column').forEach((column) => {
    column.addEventListener('click', () => {
      appState.selectedDrill = Number(column.dataset.drill);
      renderVisualization();
    });
  });
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

// ---------- Handlers ----------

function handleServerSeedChange(event) {
  appState.serverSeed = event.target.value;
  updateResults();
}

function handleNonceChange(event) {
  appState.nonce = event.target.value;
  updateResults();
}

function handleClientSeedChange(event) {
  appState.clientSeed = event.target.value;
  updateResults();
}

function initApp() {
  const serverSeedInput = document.getElementById('server-seed-input');
  const nonceInput = document.getElementById('nonce-input');
  const clientSeedInput = document.getElementById('client-seed-input');

  serverSeedInput.addEventListener('input', handleServerSeedChange);
  nonceInput.addEventListener('input', handleNonceChange);
  clientSeedInput.addEventListener('input', handleClientSeedChange);

  renderResults();
}

document.addEventListener('DOMContentLoaded', initApp);
