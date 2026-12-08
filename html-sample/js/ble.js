// Cliente ELM327 via Web Bluetooth (BLE). Expõe send(cmd) compatível com OBD.Poller.
(function (root) {
  const SERVICES = [
    0xfff0, 0xffe0, 0x18f0, 0xfe00, 0xffb0, 0xffc0, 0xffd0, 0xffa0,
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '0000fff0-0000-1000-8000-00805f9b34fb',
  ];
  const enc = new TextEncoder(), dec = new TextDecoder();

  class BleElm {
    constructor(log = () => {}) { this.log = log; this.buffer = ''; this.waiter = null; this.busy = false; }

    async connect(onDisconnect) {
      if (!navigator.bluetooth) throw new Error('Sem Web Bluetooth. Use Chrome (Android/PC) ou Bluefy no iPhone.');
      this.device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
      this.device.addEventListener('gattserverdisconnected', () => onDisconnect && onDisconnect());
      const server = await this.device.gatt.connect();
      for (const svc of await server.getPrimaryServices()) {
        for (const c of await svc.getCharacteristics()) {
          const p = c.properties;
          if (!this.notifyChar && (p.notify || p.indicate)) this.notifyChar = c;
          if (!this.writeChar && (p.write || p.writeWithoutResponse) && !p.notify) this.writeChar = c;
        }
        if (this.writeChar && this.notifyChar) break;
      }
      if (!this.writeChar && this.notifyChar && (this.notifyChar.properties.write || this.notifyChar.properties.writeWithoutResponse)) this.writeChar = this.notifyChar;
      if (!this.writeChar || !this.notifyChar) throw new Error('Não achei as características de leitura/escrita.');
      await this.notifyChar.startNotifications();
      this.notifyChar.addEventListener('characteristicvaluechanged', ev => this._onData(ev));

      await this.send('ATZ', 4000);
      for (const c of ['ATE0', 'ATL0', 'ATH0', 'ATS1', 'ATSP0']) await this.send(c);
      const r = await this.send('0100', 15000);        // força detecção do protocolo
      if (/UNABLE|ERROR|NO DATA|STOPPED/i.test(r)) throw new Error('Carro não respondeu. Gire a chave para ON.');
      return (await this.send('ATDP')) || 'OK';
    }

    disconnect() { if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); }

    _onData(ev) {
      this.buffer += dec.decode(ev.target.value);
      if (this.buffer.includes('>') && this.waiter) {
        const txt = this.buffer.replace('>', ''); this.buffer = '';
        const w = this.waiter; this.waiter = null; w(txt);
      }
    }

    async send(cmd, timeout = 6000) {
      while (this.busy) await new Promise(r => setTimeout(r, 15));
      this.busy = true;
      try {
        this.buffer = '';
        const p = new Promise((resolve, reject) => {
          this.waiter = resolve;
          setTimeout(() => { if (this.waiter) { this.waiter = null; reject(new Error('Timeout em ' + cmd)); } }, timeout);
        });
        const data = enc.encode(cmd + '\r');
        for (let i = 0; i < data.length; i += 20) {
          const chunk = data.slice(i, i + 20);
          if (this.writeChar.properties.writeWithoutResponse) await this.writeChar.writeValueWithoutResponse(chunk);
          else await this.writeChar.writeValue(chunk);
        }
        const res = (await p).replace(/\r/g, '\n').split('\n').map(s => s.trim()).filter(Boolean)
          .filter(s => s.toUpperCase() !== cmd.toUpperCase()).join('\n');
        this.log(cmd + ' → ' + res.replace(/\n/g, ' | '));
        return res;
      } finally { this.busy = false; }
    }
  }
  root.BleElm = BleElm;
})(window);
