/**
 * Web Bluetooth API Controller Pairing & Telemetry Parser.
 *
 * Supports pairing BLE gamepads, custom ESP32/Arduino BLE skate controllers
 * (Nordic UART Service / HM-10 / custom notify characteristics), reading BLE Battery Service,
 * and seamlessly bridging OS-paired Bluetooth controllers (Xbox, DualSense, Switch Pro, 8BitDo)
 * that expose their real-time axes/buttons through the W3C Gamepad API.
 */

export const BLE_UUIDS = {
  BATTERY_SERVICE: 0x180f,
  BATTERY_LEVEL: 0x2a19,
  DEVICE_INFO: 0x180a,
  HID_SERVICE: 0x1812,
  NUS_SERVICE: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  NUS_TX_CHAR: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  HM10_SERVICE: 0xffe0,
  HM10_CHAR: 0xffe1,
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Pure parser for incoming BLE controller notifications.
 * Supports:
 * 1) JSON payloads: {"x": 0.4, "y": 1, "jump": 1, "kick": 0, "heel": 0, "shuv": 0, "grab": 0, "grind": 0}
 * 2) CSV or ASCII token commands: "0.5,1.0,1,0,0,0" or "OLLIE", "KICKFLIP", "LEFT", "RIGHT", "BOOST"
 * 3) Compact binary frames (>=3 bytes): [steerUint8(0..255), throttleUint8(0..255), buttonBitmask]
 */
export function parseBlePayload(dataView) {
  if (!dataView || dataView.byteLength === 0) return null;

  const bytes = new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);

  // Check if payload looks like printable ASCII/UTF-8 text
  let printableCount = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
      printableCount++;
    }
  }

  const isText = bytes.length >= 2 && printableCount === bytes.length;

  if (isText) {
    const text = new TextDecoder().decode(bytes).trim();
    if (!text) return null;

    // 1. JSON format
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const obj = JSON.parse(text);
        return {
          steer: clamp(Number(obj.x ?? obj.steer ?? 0) || 0, -1, 1),
          throttle: clamp(Number(obj.y ?? obj.throttle ?? 0) || 0, -1, 1),
          jump: Boolean(obj.jump || obj.ollie || obj.a),
          kickflip: Boolean(obj.kick || obj.kickflip || obj.xBtn),
          heelflip: Boolean(obj.heel || obj.heelflip || obj.yBtn),
          shuvit: Boolean(obj.shuv || obj.shuvit || obj.b),
          grab: Boolean(obj.grab || obj.rb),
          grind: Boolean(obj.grind || obj.lb),
          crouch: Boolean(obj.crouch || obj.boost),
          manual: Boolean(obj.manual),
          rawText: text,
        };
      } catch {
        // Fall through to CSV/token parser
      }
    }

    // 2. CSV numeric format: steer,throttle,jump,kick,heel,shuv[,grab,grind]
    if (text.includes(',')) {
      const parts = text.split(',').map((p) => Number(p.trim()));
      if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        return {
          steer: clamp(parts[0], -1, 1),
          throttle: clamp(parts[1], -1, 1),
          jump: Boolean(parts[2]),
          kickflip: Boolean(parts[3]),
          heelflip: Boolean(parts[4]),
          shuvit: Boolean(parts[5]),
          grab: Boolean(parts[6]),
          grind: Boolean(parts[7]),
          crouch: Boolean(parts[8]),
          manual: Boolean(parts[9]),
          rawText: text,
        };
      }
    }

    // 3. Single ASCII keyword command
    const upper = text.toUpperCase();
    const state = {
      steer: 0,
      throttle: 0,
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      grab: false,
      grind: false,
      crouch: false,
      manual: false,
      rawText: text,
    };
    if (upper.includes('LEFT') || upper === 'L') state.steer = -1;
    if (upper.includes('RIGHT') || upper === 'R') state.steer = 1;
    if (upper.includes('UP') || upper.includes('PUSH') || upper === 'F') state.throttle = 1;
    if (upper.includes('DOWN') || upper.includes('BRAKE') || upper === 'B') state.throttle = -1;
    if (upper.includes('OLLIE') || upper.includes('JUMP')) state.jump = true;
    if (upper.includes('KICK')) state.kickflip = true;
    if (upper.includes('HEEL')) state.heelflip = true;
    if (upper.includes('SHUV')) state.shuvit = true;
    if (upper.includes('GRAB')) state.grab = true;
    if (upper.includes('GRIND')) state.grind = true;
    if (upper.includes('BOOST') || upper.includes('CROUCH')) state.crouch = true;
    if (upper.includes('MANUAL')) state.manual = true;
    return state;
  }

  // 4. Compact Binary Joystick Frame: [steer (0..255), throttle (0..255), buttonMask, ...]
  if (bytes.length >= 3) {
    const rawSteer = (bytes[0] - 128) / 127;
    const rawThrottle = (bytes[1] - 128) / 127;
    const mask = bytes[2];
    const hex = Array.from(bytes.slice(0, 8))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    return {
      steer: Math.abs(rawSteer) < 0.06 ? 0 : clamp(rawSteer, -1, 1),
      throttle: Math.abs(rawThrottle) < 0.06 ? 0 : clamp(rawThrottle, -1, 1),
      jump: Boolean(mask & 0x01),
      kickflip: Boolean(mask & 0x02),
      heelflip: Boolean(mask & 0x04),
      shuvit: Boolean(mask & 0x08),
      grab: Boolean(mask & 0x10),
      grind: Boolean(mask & 0x20),
      crouch: Boolean(mask & 0x40),
      manual: Boolean(mask & 0x80),
      rawText: `HEX ${hex}`,
    };
  }

  return null;
}

export class BluetoothControllerManager {
  constructor() {
    this.device = null;
    this.server = null;
    this.connected = false;
    this.connecting = false;
    this.deviceName = '';
    this.deviceId = '';
    this.batteryLevel = null;
    this.activeCharacteristics = [];
    this.lastPacketSummary = '';
    this.lastPacketTime = 0;
    this.statusMessage = 'Ready to pair a Bluetooth controller';
    this.bridgeHint = '';

    this.liveState = {
      steer: 0,
      throttle: 0,
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      grab: false,
      grind: false,
      crouch: false,
      manual: false,
    };

    this.listeners = new Set();
    this._onDisconnectedBound = this._handleDisconnected.bind(this);
  }

  get isWebBluetoothSupported() {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn(this);
  }

  /**
   * Opens the browser's native Web Bluetooth device chooser and pairs/connects GATT services.
   */
  async pairDevice({ filterControllersOnly = false } = {}) {
    if (!this.isWebBluetoothSupported) {
      this.statusMessage =
        'Web Bluetooth is unavailable in this browser. Use Chrome, Edge, or Quest Browser — or pair your controller via system Bluetooth for automatic Gamepad API support.';
      this._emit();
      return { ok: false, reason: 'unsupported' };
    }

    this.connecting = true;
    this.bridgeHint = '';
    this.statusMessage = 'Scanning for nearby Bluetooth controllers…';
    this._emit();

    try {
      const optionalServices = [
        BLE_UUIDS.BATTERY_SERVICE,
        BLE_UUIDS.DEVICE_INFO,
        BLE_UUIDS.NUS_SERVICE,
        BLE_UUIDS.HM10_SERVICE,
      ];

      const requestOptions = filterControllersOnly
        ? {
            filters: [
              { services: [BLE_UUIDS.NUS_SERVICE] },
              { services: [BLE_UUIDS.HM10_SERVICE] },
              { services: [BLE_UUIDS.BATTERY_SERVICE] },
              { namePrefix: 'Xbox' },
              { namePrefix: 'DualSense' },
              { namePrefix: 'Wireless Controller' },
              { namePrefix: 'Pro Controller' },
              { namePrefix: '8BitDo' },
              { namePrefix: 'Skate' },
            ],
            optionalServices,
          }
        : {
            acceptAllDevices: true,
            optionalServices,
          };

      const device = await navigator.bluetooth.requestDevice(requestOptions);

      // Disconnect any previous device cleanly
      if (this.device && this.device !== device) {
        this.disconnect(false);
      }

      this.device = device;
      this.deviceName = device.name || 'Bluetooth Controller';
      this.deviceId = device.id;
      device.addEventListener('gattserverdisconnected', this._onDisconnectedBound);

      this.statusMessage = `Connecting to ${this.deviceName}…`;
      this._emit();

      if (device.gatt) {
        this.server = await device.gatt.connect();
        this.connected = true;
        await this._discoverServices();
      } else {
        this.connected = true;
      }

      if (this.activeCharacteristics.length > 0) {
        this.statusMessage = `Paired & streaming from ${this.deviceName}`;
      } else {
        this.statusMessage = `Paired with ${this.deviceName}`;
        this.bridgeHint =
          'Standard Bluetooth gamepads (Xbox, DualSense, Switch, 8BitDo) stream sticks & buttons automatically via the Gamepad API — press any button on your controller to activate!';
      }

      this.connecting = false;
      this._emit();
      return { ok: true, deviceName: this.deviceName };
    } catch (err) {
      this.connecting = false;
      if (err && err.name === 'NotFoundError') {
        this.statusMessage = 'Bluetooth pairing cancelled.';
      } else if (err && err.name === 'SecurityError') {
        this.statusMessage = 'Web Bluetooth requires HTTPS or localhost.';
      } else {
        this.statusMessage = `Bluetooth connection failed: ${err?.message || 'Unknown error'}`;
      }
      this._emit();
      return { ok: false, error: err };
    }
  }

  async _discoverServices() {
    this.activeCharacteristics = [];
    this.batteryLevel = null;
    if (!this.server) return;

    // 1. Battery Level Service (0x180f)
    try {
      const battService = await this.server.getPrimaryService(BLE_UUIDS.BATTERY_SERVICE);
      const battChar = await battService.getCharacteristic(BLE_UUIDS.BATTERY_LEVEL);
      const val = await battChar.readValue();
      this.batteryLevel = val.getUint8(0);
      if (battChar.properties.notify) {
        await battChar.startNotifications();
        battChar.addEventListener('characteristicvaluechanged', (e) => {
          this.batteryLevel = e.target.value.getUint8(0);
          this._emit();
        });
      }
    } catch {
      // Device does not expose standard Battery Service
    }

    // 2. Subscribe to Nordic UART or HM-10 serial stream if present (DIY BLE skate controllers!)
    const streamTargets = [
      { service: BLE_UUIDS.NUS_SERVICE, char: BLE_UUIDS.NUS_TX_CHAR },
      { service: BLE_UUIDS.HM10_SERVICE, char: BLE_UUIDS.HM10_CHAR },
    ];

    for (const target of streamTargets) {
      try {
        const svc = await this.server.getPrimaryService(target.service);
        const ch = await svc.getCharacteristic(target.char);
        if (ch.properties.notify || ch.properties.indicate) {
          await ch.startNotifications();
          ch.addEventListener('characteristicvaluechanged', (e) => {
            this._handleBleNotification(e.target.value);
          });
          this.activeCharacteristics.push(ch);
        }
      } catch {
        // Service not present on this device
      }
    }
  }

  _handleBleNotification(dataView) {
    const parsed = parseBlePayload(dataView);
    if (!parsed) return;

    this.liveState.steer = parsed.steer;
    this.liveState.throttle = parsed.throttle;
    this.liveState.jump = parsed.jump;
    this.liveState.kickflip = parsed.kickflip;
    this.liveState.heelflip = parsed.heelflip;
    this.liveState.shuvit = parsed.shuvit;
    this.liveState.grab = parsed.grab;
    this.liveState.grind = parsed.grind;
    this.liveState.crouch = parsed.crouch;
    this.liveState.manual = parsed.manual;
    this.lastPacketSummary = parsed.rawText;
    this.lastPacketTime = Date.now();
  }

  _handleDisconnected() {
    this.connected = false;
    this.activeCharacteristics = [];
    this.statusMessage = `${this.deviceName || 'Bluetooth device'} disconnected.`;
    this._resetLiveState();
    this._emit();
  }

  disconnect(emit = true) {
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this._onDisconnectedBound);
      if (this.device.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    }
    this.device = null;
    this.server = null;
    this.connected = false;
    this.batteryLevel = null;
    this.activeCharacteristics = [];
    this.bridgeHint = '';
    this.statusMessage = 'Bluetooth device disconnected.';
    this._resetLiveState();
    if (emit) this._emit();
  }

  _resetLiveState() {
    for (const k of Object.keys(this.liveState)) {
      this.liveState[k] = typeof this.liveState[k] === 'boolean' ? false : 0;
    }
  }

  getLiveInput() {
    // Auto-decay stale single-shot ASCII bursts after 220ms if no fresh packet arrived
    if (this.lastPacketTime > 0 && Date.now() - this.lastPacketTime > 260) {
      this._resetLiveState();
      this.lastPacketTime = 0;
    }
    return this.liveState;
  }
}
