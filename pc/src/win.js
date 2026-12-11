'use strict';
// Todo lo que toca Windows directamente, vía koffi (sin procesos extra):
// mouse, teclado, texto Unicode, volumen maestro (Core Audio), pantalla y energía.

const koffi = require('koffi');
const { execFile } = require('child_process');

const user32 = koffi.load('user32.dll');
const ole32 = koffi.load('ole32.dll');
const powrprof = koffi.load('powrprof.dll');

// ---------- SendInput ----------
const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
  dx: 'int32', dy: 'int32', mouseData: 'uint32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr',
});
const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
  wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr',
});
const INPUT_U = koffi.union('INPUT_U', { mi: MOUSEINPUT, ki: KEYBDINPUT });
const INPUT = koffi.struct('INPUT', { type: 'uint32', u: INPUT_U });
const SendInput = user32.func('uint32 __stdcall SendInput(uint32 cInputs, INPUT *pInputs, int cbSize)');
const PostMessageW = user32.func('int __stdcall PostMessageW(intptr hWnd, uint32 Msg, uintptr wParam, intptr lParam)');
const SetSuspendState = powrprof.func('uint8 __stdcall SetSuspendState(uint8 hibernate, uint8 force, uint8 wakeupEventsDisabled)');
const INPUT_SIZE = koffi.sizeof(INPUT);

const MOUSE = 0, KEYBOARD = 1;
const MF = { MOVE: 0x1, LDOWN: 0x2, LUP: 0x4, RDOWN: 0x8, RUP: 0x10, MDOWN: 0x20, MUP: 0x40, WHEEL: 0x800, HWHEEL: 0x1000 };
const KF = { EXTENDED: 0x1, KEYUP: 0x2, UNICODE: 0x4 };

function send(inputs) {
  if (!inputs.length) return 0;
  return SendInput(inputs.length, inputs, INPUT_SIZE);
}
const mi = (dwFlags, extra = {}) => ({ type: MOUSE, u: { mi: { dx: 0, dy: 0, mouseData: 0, dwFlags, time: 0, dwExtraInfo: 0, ...extra } } });
const ki = (wVk, wScan, dwFlags) => ({ type: KEYBOARD, u: { ki: { wVk, wScan, dwFlags, time: 0, dwExtraInfo: 0 } } });

function mouseMove(dx, dy) {
  dx = Math.round(dx); dy = Math.round(dy);
  if (!dx && !dy) return;
  send([mi(MF.MOVE, { dx, dy })]);
}

const BUTTONS = { left: [MF.LDOWN, MF.LUP], right: [MF.RDOWN, MF.RUP], middle: [MF.MDOWN, MF.MUP] };
function mouseClick(button = 'left', double = false) {
  const [d, u] = BUTTONS[button] || BUTTONS.left;
  const seq = [mi(d), mi(u)];
  send(double ? seq.concat([mi(d), mi(u)]) : seq);
}
function mouseButton(button = 'left', down = true) {
  const [d, u] = BUTTONS[button] || BUTTONS.left;
  send([mi(down ? d : u)]);
}
function mouseScroll(dy = 0, dx = 0) {
  const out = [];
  // dy positivo = rueda hacia abajo (contenido sube). Windows usa positivo = hacia arriba.
  if (dy) out.push(mi(MF.WHEEL, { mouseData: (-Math.round(dy)) >>> 0 }));
  if (dx) out.push(mi(MF.HWHEEL, { mouseData: (Math.round(dx)) >>> 0 }));
  send(out);
}

// Teclas virtuales con nombre. ext = tecla extendida.
const KEYS = {
  enter: [0x0d], esc: [0x1b], backspace: [0x08], tab: [0x09], space: [0x20],
  left: [0x25, 1], up: [0x26, 1], right: [0x27, 1], down: [0x28, 1],
  home: [0x24, 1], end: [0x23, 1], pageup: [0x21, 1], pagedown: [0x22, 1], delete: [0x2e, 1],
  f: [0x46], k: [0x4b], j: [0x4a], l: [0x4c], m: [0x4d], c: [0x43], n: [0x4e], t: [0x54],
  f5: [0x74], f11: [0x7a],
  playpause: [0xb3, 1], next: [0xb0, 1], prev: [0xb1, 1], stop: [0xb2, 1],
  volup: [0xaf, 1], voldown: [0xae, 1], mute: [0xad, 1],
  browserback: [0xa6, 1], browserforward: [0xa7, 1], win: [0x5b, 1],
  ctrl: [0x11], shift: [0x10], alt: [0x12],
};

function keyTap(name, mods = []) {
  const k = KEYS[name];
  if (!k) return false;
  const down = [], up = [];
  for (const m of mods) {
    const mk = KEYS[m];
    if (!mk) continue;
    down.push(ki(mk[0], 0, mk[1] ? KF.EXTENDED : 0));
    up.unshift(ki(mk[0], 0, (mk[1] ? KF.EXTENDED : 0) | KF.KEYUP));
  }
  const ext = k[1] ? KF.EXTENDED : 0;
  send([...down, ki(k[0], 0, ext), ki(k[0], 0, ext | KF.KEYUP), ...up]);
  return true;
}

function typeText(text) {
  const out = [];
  for (const ch of String(text)) {
    if (ch === '\n') { out.push(ki(0x0d, 0, 0), ki(0x0d, 0, KF.KEYUP)); continue; }
    for (let i = 0; i < ch.length; i++) {
      const code = ch.charCodeAt(i);
      out.push(ki(0, code, KF.UNICODE), ki(0, code, KF.UNICODE | KF.KEYUP));
    }
  }
  // En bloques para no saturar la cola de entrada.
  for (let i = 0; i < out.length; i += 64) send(out.slice(i, i + 64));
}

// ---------- Volumen maestro (Core Audio, COM a mano) ----------
const GUID = koffi.struct('GUID', { Data1: 'uint32', Data2: 'uint16', Data3: 'uint16', Data4: koffi.array('uint8', 8) });
function guid(str) {
  const h = str.replace(/[{}-]/g, '');
  const d4 = [];
  for (let i = 0; i < 8; i++) d4.push(parseInt(h.substr(16 + i * 2, 2), 16));
  return { Data1: parseInt(h.substr(0, 8), 16), Data2: parseInt(h.substr(8, 4), 16), Data3: parseInt(h.substr(12, 4), 16), Data4: d4 };
}
const CLSID_MMDeviceEnumerator = guid('BCDE0395-E52F-467C-8E3D-C4579291692E');
const IID_IMMDeviceEnumerator = guid('A95664D2-9614-4F35-A746-DE8DB63617E6');
const IID_IAudioEndpointVolume = guid('5CDF2C82-841E-4546-9722-0CF74078229A');

const CoInitializeEx = ole32.func('int32 __stdcall CoInitializeEx(void *reserved, uint32 coinit)');
const CoCreateInstance = ole32.func('int32 __stdcall CoCreateInstance(GUID *rclsid, void *outer, uint32 ctx, GUID *riid, _Out_ void **ppv)');

const P_Release = koffi.proto('uint32 __stdcall P_Release(void *self)');
const P_GetDefaultAudioEndpoint = koffi.proto('int32 __stdcall P_GetDefaultAudioEndpoint(void *self, int flow, int role, _Out_ void **dev)');
const P_Activate = koffi.proto('int32 __stdcall P_Activate(void *self, GUID *iid, uint32 ctx, void *params, _Out_ void **out)');
const P_SetScalar = koffi.proto('int32 __stdcall P_SetScalar(void *self, float level, void *ctx)');
const P_GetScalar = koffi.proto('int32 __stdcall P_GetScalar(void *self, _Out_ float *level)');
const P_SetMute = koffi.proto('int32 __stdcall P_SetMute(void *self, int mute, void *ctx)');
const P_GetMute = koffi.proto('int32 __stdcall P_GetMute(void *self, _Out_ int *mute)');

function vcall(obj, index, proto, ...args) {
  const vtbl = koffi.decode(obj, 'void *');
  const fnPtr = koffi.decode(vtbl, index * 8, 'void *');
  return koffi.call(fnPtr, proto, obj, ...args);
}

let comReady = false;
function withEndpoint(cb) {
  if (!comReady) { CoInitializeEx(null, 0x2); comReady = true; }
  const pEnum = [null];
  let hr = CoCreateInstance(CLSID_MMDeviceEnumerator, null, 0x17, IID_IMMDeviceEnumerator, pEnum);
  if (hr < 0 || !pEnum[0]) throw new Error('CoCreateInstance 0x' + (hr >>> 0).toString(16));
  const pDev = [null], pVol = [null];
  try {
    hr = vcall(pEnum[0], 4, P_GetDefaultAudioEndpoint, 0, 1, pDev);
    if (hr < 0 || !pDev[0]) throw new Error('Sin salida de audio');
    hr = vcall(pDev[0], 3, P_Activate, IID_IAudioEndpointVolume, 0x17, null, pVol);
    if (hr < 0 || !pVol[0]) throw new Error('Activate 0x' + (hr >>> 0).toString(16));
    return cb(pVol[0]);
  } finally {
    if (pVol[0]) vcall(pVol[0], 2, P_Release);
    if (pDev[0]) vcall(pDev[0], 2, P_Release);
    vcall(pEnum[0], 2, P_Release);
  }
}

function getVolume() {
  try {
    return withEndpoint((v) => {
      const lvl = [0], mute = [0];
      vcall(v, 9, P_GetScalar, lvl);
      vcall(v, 15, P_GetMute, mute);
      return { level: Math.round(lvl[0] * 100), muted: !!mute[0] };
    });
  } catch (e) {
    return null;
  }
}
function setVolume(level) {
  const l = Math.max(0, Math.min(100, Number(level) || 0)) / 100;
  try {
    withEndpoint((v) => {
      vcall(v, 7, P_SetScalar, l, null);
      if (l > 0) vcall(v, 14, P_SetMute, 0, null);
    });
  } catch { keyTap(l > 0.5 ? 'volup' : 'voldown'); }
  return getVolume();
}
function setMute(muted) {
  try { withEndpoint((v) => vcall(v, 14, P_SetMute, muted ? 1 : 0, null)); } catch { keyTap('mute'); }
  return getVolume();
}

// ---------- Salidas de audio (listar y cambiar la predeterminada) ----------
const PROPERTYKEY = koffi.struct('PROPERTYKEY', { fmtid: GUID, pid: 'uint32' });
const PROPVARIANT = koffi.struct('PROPVARIANT', { vt: 'uint16', r1: 'uint16', r2: 'uint16', r3: 'uint16', p: 'void *', p2: 'void *' });
const PKEY_Device_FriendlyName = { fmtid: guid('A45C254E-DF1C-4EFD-8020-67D146A850E0'), pid: 14 };
const CLSID_PolicyConfig = guid('870AF99C-171D-4F9E-AF0D-E63DF40C2BC9');
const IID_IPolicyConfig = guid('F8679F50-850A-41CF-9C72-430F290290C8');
const CoTaskMemFree = ole32.func('void __stdcall CoTaskMemFree(void *pv)');
const PropVariantClear = ole32.func('int32 __stdcall PropVariantClear(void *pv)');

const P_EnumEndpoints = koffi.proto('int32 __stdcall P_EnumEndpoints(void *self, int flow, uint32 mask, _Out_ void **coll)');
const P_GetCount = koffi.proto('int32 __stdcall P_GetCount(void *self, _Out_ uint32 *n)');
const P_Item = koffi.proto('int32 __stdcall P_Item(void *self, uint32 i, _Out_ void **dev)');
const P_GetId = koffi.proto('int32 __stdcall P_GetId(void *self, _Out_ void **id)');
const P_OpenStore = koffi.proto('int32 __stdcall P_OpenStore(void *self, uint32 access, _Out_ void **store)');
const P_GetValue = koffi.proto('int32 __stdcall P_GetValue(void *self, PROPERTYKEY *key, void *pv)');
const P_SetDefault = koffi.proto('int32 __stdcall P_SetDefault(void *self, str16 id, int role)');

function wstr(ptr) { return ptr ? koffi.decode(ptr, 'char16_t', -1) : ''; }

function deviceId(dev) {
  const out = [null];
  if (vcall(dev, 5, P_GetId, out) < 0 || !out[0]) return '';
  const s = wstr(out[0]);
  CoTaskMemFree(out[0]);
  return s;
}
function deviceName(dev) {
  const st = [null];
  if (vcall(dev, 4, P_OpenStore, 0, st) < 0 || !st[0]) return '';
  const pv = koffi.alloc(PROPVARIANT, 1);
  try {
    koffi.encode(pv, PROPVARIANT, { vt: 0, r1: 0, r2: 0, r3: 0, p: null, p2: null });
    if (vcall(st[0], 5, P_GetValue, PKEY_Device_FriendlyName, pv) < 0) return '';
    const v = koffi.decode(pv, PROPVARIANT);
    const name = v.vt === 31 ? wstr(v.p) : '';
    PropVariantClear(pv);
    return name;
  } finally { koffi.free(pv); vcall(st[0], 2, P_Release); }
}

function withEnumerator(cb) {
  if (!comReady) { CoInitializeEx(null, 0x2); comReady = true; }
  const pEnum = [null];
  const hr = CoCreateInstance(CLSID_MMDeviceEnumerator, null, 0x17, IID_IMMDeviceEnumerator, pEnum);
  if (hr < 0 || !pEnum[0]) throw new Error('CoCreateInstance');
  try { return cb(pEnum[0]); } finally { vcall(pEnum[0], 2, P_Release); }
}

function listOutputs() {
  try {
    return withEnumerator((en) => {
      let defId = '';
      const pd = [null];
      if (vcall(en, 4, P_GetDefaultAudioEndpoint, 0, 1, pd) >= 0 && pd[0]) { defId = deviceId(pd[0]); vcall(pd[0], 2, P_Release); }
      const pc = [null];
      if (vcall(en, 3, P_EnumEndpoints, 0, 1, pc) < 0 || !pc[0]) return [];
      const out = [];
      try {
        const n = [0];
        vcall(pc[0], 3, P_GetCount, n);
        for (let i = 0; i < n[0]; i++) {
          const d = [null];
          if (vcall(pc[0], 4, P_Item, i, d) < 0 || !d[0]) continue;
          const id = deviceId(d[0]);
          out.push({ id, name: deviceName(d[0]) || 'Salida de audio', current: id === defId });
          vcall(d[0], 2, P_Release);
        }
      } finally { vcall(pc[0], 2, P_Release); }
      return out;
    });
  } catch { return []; }
}

function setOutput(id) {
  if (!comReady) { CoInitializeEx(null, 0x2); comReady = true; }
  const pp = [null];
  const hr = CoCreateInstance(CLSID_PolicyConfig, null, 0x17, IID_IPolicyConfig, pp);
  if (hr < 0 || !pp[0]) return false;
  try {
    for (const role of [0, 1, 2]) vcall(pp[0], 13, P_SetDefault, String(id), role);
    return true;
  } finally { vcall(pp[0], 2, P_Release); }
}

// ---------- Pantalla y energía ----------
function monitorOff() {
  PostMessageW(0xffff, 0x0112, 0xf170, 2); // HWND_BROADCAST, WM_SYSCOMMAND, SC_MONITORPOWER, apagar
}
function wakeScreen() { mouseMove(1, 0); mouseMove(-1, 0); }
function sleep() { SetSuspendState(0, 0, 0); }
function shutdown() { execFile('shutdown', ['/s', '/t', '0'], { windowsHide: true }); }

// ---------- Ventana al frente ----------
// Qué programa tiene de verdad el foco de Windows (p. ej. "brave.exe"): una tecla simulada va ahí.
const kernel32 = koffi.load('kernel32.dll');
const GetForegroundWindow = user32.func('intptr __stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr hWnd, _Out_ uint32 *pid)');
const OpenProcess = kernel32.func('intptr __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)');
const QueryFullProcessImageNameW = kernel32.func('int __stdcall QueryFullProcessImageNameW(intptr h, uint32 flags, _Out_ uint16 *buf, _Inout_ uint32 *size)');
const CloseHandle = kernel32.func('int __stdcall CloseHandle(intptr h)');
function foregroundExe() {
  try {
    const hwnd = GetForegroundWindow();
    if (!hwnd) return '';
    const pid = [0];
    GetWindowThreadProcessId(hwnd, pid);
    if (!pid[0]) return '';
    const h = OpenProcess(0x1000, 0, pid[0]); // PROCESS_QUERY_LIMITED_INFORMATION
    if (!h) return '';
    try {
      const buf = new Uint16Array(1024);
      const size = [1024];
      if (!QueryFullProcessImageNameW(h, 0, buf, size)) return '';
      const path = String.fromCharCode(...buf.subarray(0, size[0]));
      return path.split('\\').pop().toLowerCase();
    } finally { CloseHandle(h); }
  } catch { return ''; }
}
const NAVEGADORES_EXE = ['brave.exe', 'chrome.exe', 'msedge.exe', 'opera.exe', 'vivaldi.exe', 'chromium.exe'];
const navegadorAlFrente = () => NAVEGADORES_EXE.includes(foregroundExe());

module.exports = {
  mouseMove, mouseClick, mouseButton, mouseScroll, keyTap, typeText, KEYS,
  getVolume, setVolume, setMute, monitorOff, wakeScreen, sleep, shutdown,
  listOutputs, setOutput, foregroundExe, navegadorAlFrente,
};
