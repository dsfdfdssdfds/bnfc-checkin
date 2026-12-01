/* BNFC realtime: MQTT over WebSocket（即時推送）+ ntfy 後備 */
(function () {
  'use strict';
  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  var room = 'default';
  var onMsg = null, onStatus = null;
  var client = null, bi = 0, connected = false, started = false;

  function topic() { return 'bnfc/rt/' + room; }
  function status() { try { if (onStatus) onStatus(connected); } catch (e) {} }

  function connect() {
    if (!window.mqtt) { setTimeout(connect, 1000); return; }
    if (client) { try { client.end(true); } catch (e) {} client = null; }
    var url = BROKERS[Math.abs(bi) % BROKERS.length];
    var c;
    try {
      c = window.mqtt.connect(url, {
        clientId: 'bnfc' + Math.random().toString(16).slice(2, 10),
        clean: true,
        reconnectPeriod: 0,
        connectTimeout: 7000,
        keepalive: 30
      });
    } catch (e) { bi++; setTimeout(connect, 1500); return; }
    client = c;
    var ok = false;
    c.on('connect', function () {
      ok = true; connected = true; status();
      c.subscribe(topic(), { qos: 1 });
    });
    c.on('message', function (t, payload, packet) {
      if (!onMsg) return;
      try { onMsg(payload.toString(), { retained: !!(packet && packet.retain) }); } catch (e) {}
    });
    c.on('error', function () {});
    c.on('close', function () {
      connected = false; status();
      try { c.end(true); } catch (e) {}
      if (client === c) client = null;
      if (!ok) bi++;
      setTimeout(connect, 1200);
    });
  }

  window.RT = {
    init: function (opt) {
      room = (opt && opt.room) || 'default';
      onMsg = opt && opt.onMessage;
      onStatus = opt && opt.onStatus;
      if (!started) { started = true; connect(); }
    },
    send: function (payload, retain) {
      payload.id = payload.id || ('m' + Date.now().toString(36) + Math.random().toString(16).slice(2, 6));
      payload.time = Math.floor(Date.now() / 1000);
      var body = JSON.stringify(payload);
      var sent = false;
      if (client && client.connected) {
        try { client.publish(topic(), body, { qos: 1, retain: !!retain }); sent = true; } catch (e) {}
      }
      /* ntfy 後備：同一個 id，顯示屏會去重 */
      try {
        fetch('https://ntfy.sh/' + room, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
      } catch (e) {}
      return sent;
    },
    isConnected: function () { return connected; },
    room: function () { return room; }
  };
})();
