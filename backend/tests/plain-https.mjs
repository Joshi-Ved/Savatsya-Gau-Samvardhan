// Test-only preload: lets the backend talk to a plain-HTTP mock push service
// by routing https.request through http.request. Never loaded outside tests.
import http from 'node:http';
import https from 'node:https';
https.request = (...args) => http.request(...args);
