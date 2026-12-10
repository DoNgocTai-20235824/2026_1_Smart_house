/* =====================================================
   app.js — SmartFarm Logic
   HTML/CSS/JS Client <-> Node.js Server (REST API + Socket.IO)
   ===================================================== */

const DEVICE_ID = 'esp32-farm-01';
const MAX_CHART_POINTS = 30; // Giới hạn số điểm giữ trên biểu đồ (mục 3.3.5)

const state = {
    mode: 'auto',
    fan: false,
    pump: false,
    sensors: { temp: 0, humi: 0, soil: 0 },
    settings: { temp_threshold: 33, soil_threshold: 40 },
    isConnected: false,
    currentRange: '24h'
};

let chart = null;
let socket = null;
let lastSensorTime = null;

// -------------------------------------------------------
// ESP32 HEARTBEAT — Kiểm tra kết nối dựa trên timestamp
// -------------------------------------------------------

function checkEsp32Status() {
    const TIMEOUT_MS = 60_000;
    const statusEl = document.getElementById('esp-status');
    const dotEl = document.getElementById('status-dot');

    if (lastSensorTime === null || (Date.now() - lastSensorTime) > TIMEOUT_MS) {
        statusEl.textContent = "ESP32: Offline";
        statusEl.className = "sensor-badge warn";
        if (dotEl) dotEl.className = "status-dot offline";
        if (state.isConnected) {
            state.isConnected = false;
            addLog("⚠️ ESP32 disconnected (no data for 60s).");
        }
    } else {
        statusEl.textContent = "ESP32: Online";
        statusEl.className = "sensor-badge ok";
        if (dotEl) dotEl.className = "status-dot online";
        if (!state.isConnected) {
            state.isConnected = true;
            addLog("✅ ESP32 connected via MQTT/REST.");
        }
    }
}

setInterval(checkEsp32Status, 10_000);

// -------------------------------------------------------
// REST API & SOCKET.IO CONNECTION
// -------------------------------------------------------

async function loadInitialState() {
    try {
        const res = await fetch(`/api/devices/${DEVICE_ID}/config`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const cfg = await res.json();

        state.mode = cfg.mode || 'auto';
        state.fan = Boolean(cfg.fan);
        state.pump = Boolean(cfg.pump);
        state.settings = {
            temp_threshold: Number(cfg.temp_threshold) || 33,
            soil_threshold: Number(cfg.soil_threshold) || 40
        };

        if (cfg.lastSeen) {
            lastSensorTime = new Date(cfg.lastSeen).getTime();
            checkEsp32Status();
        }

        document.getElementById('set-temp').value = state.settings.temp_threshold;
        document.getElementById('set-soil').value = state.settings.soil_threshold;
        updateControlUI();
        addLog("Loaded device configuration from Server.");
    } catch (err) {
        addLog(`Failed to load config: ${err.message}`);
    }
}

async function loadHistory(range = '24h') {
    state.currentRange = range;
    try {
        const now = new Date();
        const ms = range === '7d' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
        const from = new Date(now.getTime() - ms).toISOString();
        const interval = range === '7d' ? '1h' : '5m';

        const url = `/api/telemetry?deviceId=${DEVICE_ID}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(now.toISOString())}&interval=${interval}&limit=30`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const points = json.data || [];

        if (!chart) return;
        chart.data.labels = [];
        chart.data.datasets.forEach(d => { d.data = []; });

        points.forEach(p => {
            const label = new Date(p.timestamp).toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit'
            });
            chart.data.labels.push(label);
            chart.data.datasets[0].data.push(p.temp);
            chart.data.datasets[1].data.push(p.humi);
            chart.data.datasets[2].data.push(p.soil);
        });
        chart.update('none');
    } catch (err) {
        addLog(`History fetch error: ${err.message}`);
    }
}

function initSocket() {
    if (typeof io === 'undefined') {
        addLog("⚠️ Socket.IO client not loaded.");
        return;
    }

    socket = io({ query: { deviceId: DEVICE_ID } });
    const offlineBanner = document.getElementById('offlineBanner');

    socket.on('connect', () => {
        if (offlineBanner) offlineBanner.style.display = 'none';
        addLog("Connected to Server via WebSocket.");
    });

    socket.on('disconnect', () => {
        if (offlineBanner) offlineBanner.style.display = 'block';
        addLog("⚠️ Lost connection to Server.");
    });

    socket.on('telemetry', (data) => {
        if (!data) return;
        state.sensors = {
            temp: Number(data.temp) || 0,
            humi: Number(data.humi) || 0,
            soil: Number(data.soil) || 0
        };
        if (typeof data.fan === 'boolean') state.fan = data.fan;
        if (typeof data.pump === 'boolean') state.pump = data.pump;
        if (data.mode) state.mode = data.mode;

        lastSensorTime = Date.now();
        updateSensorUI();
        updateControlUI();
        updateChart(state.sensors);
        checkEsp32Status();

        document.getElementById('last-update').textContent =
            `Last update: ${new Date().toLocaleTimeString('en-US')}`;
    });

    socket.on('control', (data) => {
        if (!data) return;
        if (data.mode) state.mode = data.mode;
        if (typeof data.fan === 'boolean') state.fan = data.fan;
        if (typeof data.pump === 'boolean') state.pump = data.pump;
        updateControlUI();
    });

    socket.on('settings', (data) => {
        if (!data) return;
        state.settings = {
            temp_threshold: Number(data.temp_threshold) || state.settings.temp_threshold,
            soil_threshold: Number(data.soil_threshold) || state.settings.soil_threshold
        };
        document.getElementById('set-temp').value = state.settings.temp_threshold;
        document.getElementById('set-soil').value = state.settings.soil_threshold;
        updateSensorUI();
    });
}

// -------------------------------------------------------
// UI UPDATERS
// -------------------------------------------------------

function updateSensorUI() {
    const { temp, humi, soil } = state.sensors;
    const { temp_threshold, soil_threshold } = state.settings;

    document.getElementById('val-temp').textContent = temp.toFixed(1);
    document.getElementById('prog-temp').style.width = Math.min(100, (temp / 50) * 100) + '%';
    const tempBadge = document.getElementById('badge-temp');
    if (temp > temp_threshold) {
        tempBadge.textContent = "Hot";
        tempBadge.className = "chip warn";
    } else {
        tempBadge.textContent = "Optimal";
        tempBadge.className = "chip ok";
    }

    document.getElementById('val-humi').textContent = humi.toFixed(1);
    document.getElementById('prog-humi').style.width = Math.min(100, humi) + '%';
    document.getElementById('badge-humi').textContent = (humi > 85 || humi < 30) ? "Warning" : "Optimal";
    document.getElementById('badge-humi').className = (humi > 85 || humi < 30) ? "chip warn" : "chip ok";

    document.getElementById('val-soil').textContent = soil;
    document.getElementById('prog-soil').style.width = Math.min(100, soil) + '%';
    const soilBadge = document.getElementById('badge-soil');
    if (soil < soil_threshold) {
        soilBadge.textContent = "Dry";
        soilBadge.className = "chip warn";
    } else {
        soilBadge.textContent = "Optimal";
        soilBadge.className = "chip ok";
    }
}

function updateControlUI() {
    const isAuto = state.mode === 'auto';
    const autoBtn = document.getElementById('mode-auto');
    const manualBtn = document.getElementById('mode-manual');

    autoBtn.classList.toggle('active', isAuto);
    manualBtn.classList.toggle('active', !isAuto);
    autoBtn.setAttribute('aria-pressed', isAuto ? 'true' : 'false');
    manualBtn.setAttribute('aria-pressed', !isAuto ? 'true' : 'false');

    const fanToggle = document.getElementById('toggle-fan');
    const pumpToggle = document.getElementById('toggle-pump');

    fanToggle.checked = state.fan;
    pumpToggle.checked = state.pump;

    fanToggle.disabled = isAuto;
    pumpToggle.disabled = isAuto;

    document.getElementById('card-fan').classList.toggle('active', state.fan);
    document.getElementById('card-pump').classList.toggle('active', state.pump);

    document.getElementById('status-fan').textContent = state.fan ? "Running" : "Off";
    document.getElementById('status-pump').textContent = state.pump ? "Running" : "Off";
}

// -------------------------------------------------------
// ACTIONS (UI -> Server REST API -> MQTT Broker -> ESP32)
// -------------------------------------------------------

async function setMode(mode) {
    state.mode = mode;
    updateControlUI();
    try {
        await fetch(`/api/devices/${DEVICE_ID}/control`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode, fan: state.fan, pump: state.pump })
        });
        addLog(`System mode changed to: ${mode.toUpperCase()}`);
    } catch (err) {
        addLog(`Mode update failed: ${err.message}`);
    }
}

async function toggleDevice(device, value) {
    if (state.mode === 'auto') return;
    state[device] = value;
    updateControlUI();
    try {
        await fetch(`/api/devices/${DEVICE_ID}/control`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: state.mode, fan: state.fan, pump: state.pump })
        });
        addLog(`${device === 'fan' ? 'Fan' : 'Pump'} set to ${value ? 'ON' : 'OFF'}`);
    } catch (err) {
        addLog(`Control update failed: ${err.message}`);
    }
}

async function updateSettings() {
    const temp = parseInt(document.getElementById('set-temp').value, 10);
    const soil = parseInt(document.getElementById('set-soil').value, 10);
    try {
        await fetch(`/api/devices/${DEVICE_ID}/settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ temp_threshold: temp, soil_threshold: soil })
        });
        state.settings = { temp_threshold: temp, soil_threshold: soil };
        addLog(`Settings updated: Temp ${temp}°C, Soil ${soil}%`);
    } catch (err) {
        addLog(`Settings update failed: ${err.message}`);
    }
}

// -------------------------------------------------------
// HELPERS & CHART
// -------------------------------------------------------

function addLog(msg) {
    const time = new Date().toLocaleTimeString('en-US');
    const logList = document.getElementById('log-list');
    const item = document.createElement('div');
    item.className = 'log-item';
    item.innerHTML = `<span class="log-time">${time}</span> <span>${msg}</span>`;

    logList.prepend(item);
    if (logList.children.length > 20) logList.lastChild.remove();
}

function initChart() {
    const ctx = document.getElementById('historyChart').getContext('2d');
    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Temperature (°C)',
                    data: [], borderColor: '#f2a602',
                    backgroundColor: 'rgba(242, 166, 2, 0.1)',
                    tension: 0.38, fill: true, pointRadius: 0,
                    borderWidth: 2
                },
                {
                    label: 'Humidity (%)',
                    data: [], borderColor: '#2472e8',
                    backgroundColor: 'rgba(36, 114, 232, 0.1)',
                    tension: 0.38, fill: true, pointRadius: 0,
                    borderWidth: 2
                },
                {
                    label: 'Soil Moisture (%)',
                    data: [], borderColor: '#0d9488',
                    backgroundColor: 'rgba(13, 148, 136, 0.1)',
                    tension: 0.38, fill: true, pointRadius: 0,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: {
                    grid: { color: 'rgba(105, 130, 141, 0.12)' },
                    ticks: { maxTicksLimit: 8 }
                },
                y: {
                    min: 0, max: 100,
                    grid: { color: 'rgba(105, 130, 141, 0.12)' }
                }
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { usePointStyle: true, pointStyleWidth: 8, padding: 16 }
                },
                tooltip: {
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    borderColor: 'rgba(0, 0, 0, 0.08)',
                    borderWidth: 1,
                    padding: 12,
                    titleColor: '#111827',
                    bodyColor: '#374151',
                    cornerRadius: 8
                }
            }
        }
    });
}

function updateChart(data) {
    if (!chart) return;
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    chart.data.labels.push(time);
    chart.data.datasets[0].data.push(data.temp);
    chart.data.datasets[1].data.push(data.humi);
    chart.data.datasets[2].data.push(data.soil);

    if (chart.data.labels.length > MAX_CHART_POINTS) {
        chart.data.labels.shift();
        chart.data.datasets.forEach(d => d.data.shift());
    }
    chart.update('none');
}

document.addEventListener('DOMContentLoaded', () => {
    initChart();
    addLog("Dashboard initialized.");
    loadInitialState();
    loadHistory('24h');
    initSocket();
});
