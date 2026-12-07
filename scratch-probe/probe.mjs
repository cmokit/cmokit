import { chromium } from 'playwright';
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return `${buf.readUInt16BE(i + 7)}x${buf.readUInt16BE(i + 5)}`;
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return '?';
}
const html = '<html><body style="margin:0;background:red;font:16px sans-serif"><p>Hello</p></body></html>';
async function trial(label, launch, ctxOpts, override) {
  const browser = await chromium.launch(launch);
  const context = await browser.newContext(ctxOpts);
  const page = await context.newPage();
  await page.setContent(html);
  const cdp = await context.newCDPSession(page);
  if (override) await cdp.send('Emulation.setDeviceMetricsOverride', override);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => { frames.push(f); await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1080, maxHeight: 1920 });
  for (let k = 0; k < 10; k++) { await page.evaluate((k) => document.body.style.background = k % 2 ? 'red' : 'blue', k); await page.waitForTimeout(100); }
  await cdp.send('Page.stopScreencast');
  const sizes = [...new Set(frames.map((f) => jpegSize(Buffer.from(f.data, 'base64'))))];
  const inner = await page.evaluate(() => `${innerWidth}x${innerHeight}@${devicePixelRatio}`);
  const t0 = Date.now(); let shot; for (let k = 0; k < 10; k++) shot = await page.screenshot({ type: 'jpeg', quality: 90 });
  const per = (Date.now() - t0) / 10;
  console.log(`${label}: screencast frames ${frames.length} sizes ${sizes.join(',')} | page ${inner} | screenshot ${jpegSize(shot)} ${per}ms`);
  await browser.close();
}
const phone = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
await trial('A shell dsf3', {}, phone);
await trial('B newheadless dsf3', { channel: 'chromium' }, phone);
await trial('C shell scale3', {}, { viewport: { width: 1080, height: 1920 } }, { width: 360, height: 640, deviceScaleFactor: 1, mobile: true, scale: 3 });
await trial('D newheadless scale3', { channel: 'chromium' }, { viewport: { width: 1080, height: 1920 } }, { width: 360, height: 640, deviceScaleFactor: 1, mobile: true, scale: 3 });
await trial('E newheadless dsf3 override', { channel: 'chromium' }, phone, { width: 360, height: 640, deviceScaleFactor: 3, mobile: true });
