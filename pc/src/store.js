'use strict';
// Configuración persistente: identificador del PC y teléfonos emparejados.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'mando.json');
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = {}; }
    if (!this.data.pcId) this.data.pcId = crypto.randomUUID();
    if (!Array.isArray(this.data.devices)) this.data.devices = [];
    if (!this.data.settings) this.data.settings = {};
    this.save();
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  get pcId() { return this.data.pcId; }
  get devices() { return this.data.devices; }
  addDevice(name, deviceId) {
    // Un teléfono que se vuelve a emparejar reemplaza su entrada anterior.
    this.data.devices = this.data.devices.filter((d) => d.deviceId !== deviceId);
    const token = crypto.randomBytes(24).toString('base64url');
    const dev = { id: crypto.randomUUID(), name, deviceId, token, paired: Date.now(), lastSeen: Date.now() };
    this.data.devices.push(dev);
    this.save();
    return dev;
  }
  byToken(token) {
    if (!token) return null;
    return this.data.devices.find((d) => d.token.length === token.length &&
      crypto.timingSafeEqual(Buffer.from(d.token), Buffer.from(token))) || null;
  }
  removeDevice(id) {
    this.data.devices = this.data.devices.filter((d) => d.id !== id);
    this.save();
  }
  touch(dev) { dev.lastSeen = Date.now(); this.save(); }
  setting(key, val) {
    if (val === undefined) return this.data.settings[key];
    this.data.settings[key] = val; this.save(); return val;
  }
}

module.exports = Store;
