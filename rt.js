/* BNFC realtime: 同時連三個 MQTT broker，任何一部機都能互通
 * （避免控制台與大螢幕各自連到不同 broker，訊息互不相通） */
(function () {
  'use strict';
  var BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];
  var room = 'default';
  var onMsg = null, onStatus = null;
  var clients = [];
  var connectedCount = 0;
  var started = false;
  var recent = {};
  var retryTimers = [];

  function topic() { return 'bnfc/rt/' + room; }
  function status() { try { if (onStatus) onStatus(connectedCount > 0); } catch (e) {} }

  function deliver(payload) {
    var now = Date.now();
    var t = recent[payload];
    if (t && now - t < 4000) return;
    recent[payload] = now;
    if (onMsg) { try { onMsg(payload, { retained: false }); } catch (e) {} }
  }

  function connectOne(url, idx) {
    if (!window.mqtt) { setTimeout(function () { connectOne(url, idx); }, 1000); return; }
    var c;
    try {
      c = window.mqtt.connect(url, {
        clientId: 'bnfc' + Math.random().toString(16).slice(2, 10) + idx,
        clean: true,
        reconnectPeriod: 0,
        connectTimeout: 8000,
        keepalive: 30
      });
    } catch (e) { return; }
    clients[idx] = c;

    c.on('connect', function () {
      c.subscribe(topic(), { qos: 1 });
      if (!c.__counted) { c.__counted = true; connectedCount++; status(); }
    });
    c.on('message', function (t, payload) { deliver(payload.toString()); });
    c.on('error', function () {});
    c.on('close', function () {
      if (c.__counted) { c.__counted = false; connectedCount = Math.max(0, connectedCount - 1); status(); }
      try { c.end(true); } catch (e) {}
      clearTimeout(retryTimers[idx]);
      retryTimers[idx] = setTimeout(function () { connectOne(url, idx); }, 3000);
    });
  }

  window.RT = {
    init: function (opt) {
      room = (opt && opt.room) || 'default';
      onMsg = opt && opt.onMessage;
      onStatus = opt && opt.onStatus;
      if (started) return;
      started = true;
      BROKERS.forEach(function (u, i) { connectOne(u, i); });
    },
    send: function (payload, retain) {
      var body = typeof payload === 'string' ? payload : JSON.stringify(payload);
      for (var i = 0; i < clients.length; i++) {
        var c = clients[i];
        if (!c) continue;
        try { c.publish(topic(), body, { qos: retain ? 1 : 0, retain: !!retain }); } catch (e) {}
      }
    },
    status: function () { return connectedCount > 0; }
  };
})();
