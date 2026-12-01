'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { APP_URL, PARTITION, inside, outside, locationRequest, microphoneRequest, microphoneCheck } = require('../policy.cjs');
const contents = { getURL: () => APP_URL, isDestroyed: () => false };
test('canonical planner and sign-in stay internal; hostile URLs cannot acquire the desktop context', () => {
  assert.equal(PARTITION, 'persist:phrasepath-lwl-v1');
  assert.equal(inside(APP_URL), true);
  assert.equal(inside('https://lwl-backend-mhgo.onrender.com/login?redirect=%2Fphrasepath'), true);
  for (const url of ['http://lwl-backend-mhgo.onrender.com/phrasepath', 'https://lwl-backend-mhgo.onrender.com.evil.test/', 'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'not a URL']) assert.equal(inside(url), false, url);
  assert.equal(outside('https://app.lwliann.com/'), 'https://app.lwliann.com/');
  for (const url of ['https://name:password@example.com/', 'file:///C:/Windows/win.ini', 'http://example.com/', 'ms-settings:privacy-location', APP_URL]) assert.equal(outside(url), null, url);
});
test('microphone access is audio-only and restricted to the canonical planner main frame', () => {
  const details={isMainFrame:true,requestingUrl:APP_URL,mediaTypes:['audio']};
  assert.equal(microphoneRequest(contents,'media',details),true);
  assert.equal(microphoneCheck(contents,'media',{...details,mediaType:'audio'}),true);
  for(const mediaTypes of [[],['video'],['audio','video']])assert.equal(microphoneRequest(contents,'media',{...details,mediaTypes}),false);
  for(const mediaType of ['video','unknown',undefined])assert.equal(microphoneCheck(contents,'media',{...details,mediaType}),false);
  for(const change of [{isMainFrame:false},{requestingUrl:'https://evil.example/'}])assert.equal(microphoneRequest(contents,'media',{...details,...change}),false);
  assert.equal(microphoneRequest({...contents,getURL:()=>APP_URL.replace('/phrasepath','/login')},'media',details),false);
  for(const permission of ['display-capture','geolocation','usb'])assert.equal(microphoneRequest(contents,permission,details),false);
});
test('location prompts require a live trusted top-level requester and never authorize other devices', () => {
  const details = { isMainFrame: true, requestingUrl: APP_URL };
  assert.equal(locationRequest(contents, 'geolocation', details), true);
  assert.equal(locationRequest(contents, 'geolocation-approximate', details), true);
  for (const permission of ['media', 'display-capture', 'usb', 'clipboard-read', 'notifications']) assert.equal(locationRequest(contents, permission, details), false);
  assert.equal(locationRequest(contents, 'geolocation', { ...details, isMainFrame: false }), false);
  assert.equal(locationRequest(contents, 'geolocation', { ...details, requestingUrl: 'https://example.com/' }), false);
  assert.equal(locationRequest(null, 'geolocation', details), false);
  assert.equal(locationRequest({ ...contents, isDestroyed: () => true }, 'geolocation', details), false);
});
