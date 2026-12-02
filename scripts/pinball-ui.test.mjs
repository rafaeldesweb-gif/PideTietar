import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'vite';
import { chromium } from 'playwright';
import { startTestApp } from './test-app.mjs';

test('Pinball cabe sin scroll y guarda los 5 millones desde el componente real', { timeout: 120000 }, async (t) => {
  const { url, admin, api, directory } = await startTestApp(t);
  const screenshotDirectory = process.env.PINBALL_SCREENSHOT_DIR || directory;
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript((token) => { sessionStorage.removeItem('pideya_session_page_exited'); sessionStorage.setItem('pideya_token', token); }, admin.token);
  await page.goto(`${url}/#jugar/pinball`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Jugar', exact: true }).click();
  const sizes = [[320,568],[360,740],[375,667],[390,844],[430,932],[540,720],[768,1024],[820,1180],[1024,1366],[1024,768],[1280,800],[1920,1080],[667,375],[844,390]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(100);
    await page.waitForFunction(() => {
      const root = document.querySelector('.pideya-pinball');
      const table = root.querySelector('canvas').getBoundingClientRect();
      return table.top >= root.querySelector('header').getBoundingClientRect().bottom - 1
        && table.bottom <= root.querySelector('footer').getBoundingClientRect().top + 1;
    }, null, { timeout: 3000 });
    const metrics = await page.evaluate(() => {
      const root = document.querySelector('.pideya-pinball');
      const table = root.querySelector('canvas').getBoundingClientRect();
      const header = root.querySelector('header').getBoundingClientRect();
      const footer = root.querySelector('footer').getBoundingClientRect();
      const score = root.querySelector('output').getBoundingClientRect();
      return { overflowX: root.scrollWidth-root.clientWidth, overflowY: root.scrollHeight-root.clientHeight,
        tableTop:table.top, tableBottom:table.bottom, tableHeight:table.height, tableWidth:table.width,
        headerBottom:header.bottom, footerTop:footer.top, footerBottom:footer.bottom,
        scoreCenter:score.x+score.width/2, scoreFont:parseFloat(getComputedStyle(root.querySelector('output')).fontSize) };
    });
    assert.ok(metrics.overflowX <= 1 && metrics.overflowY <= 1, `${width}x${height}: ${JSON.stringify(metrics)}`);
    assert.ok(metrics.tableTop >= metrics.headerBottom-1 && metrics.tableBottom <= metrics.footerTop+1, `${width}x${height}: mesa recortada ${JSON.stringify(metrics)}`);
    assert.ok(metrics.footerBottom <= height+1 && metrics.tableHeight > 90);
    assert.ok(Math.abs(metrics.tableWidth / metrics.tableHeight - 536/820) < 0.002);
    assert.ok(Math.abs(metrics.scoreCenter - width/2) < 1 && metrics.scoreFont >= 30);
    if ([[390,844],[1024,768],[844,390],[320,568]].some(([w,h]) => w===width && h===height)) {
      await page.screenshot({ path: path.join(screenshotDirectory, `pinball-responsive-${width}x${height}.png`) });
    }
  }
  assert.equal(await page.getByRole('button', { name: 'Volver a PideYa Play', exact: true }).count(), 1);
  await page.getByRole('button', { name: 'Volver a PideYa Play', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.pideya-pinball'));
  assert.equal(await page.evaluate(() => document.body.style.overflow), '');

  const fixture = `import React from 'react';import {createRoot} from 'react-dom/client';
    import {AppProvider,useApp} from './src/context/AppContext.tsx';import PinballGame from './src/games/PinballGame.tsx';
    import {PinballSimulation} from './src/games/PinballExternalPhysics.ts';
    import {LEVELS} from './src/games/PinballExternalLevels.ts';import './src/index.css';
    const start=PinballSimulation.prototype.startNewCampaign;
    PinballSimulation.prototype.startNewCampaign=function(){start.call(this);window.previewSim=this;};
    window.setPreviewScore=(score)=>{const sim=window.previewSim;sim.advanceToNextLevel(4);sim.totalScore=score;sim.emitHud();};
    window.win=()=>window.previewSim.addScore(1000,240,400);
    function View(){const app=useApp();window.previewApp=app;return React.createElement(PinballGame);}
    createRoot(document.getElementById('root')).render(React.createElement(AppProvider,null,React.createElement(View)));`;
  const bundle = await build({ logLevel:'error', plugins:[{name:'pinball-responsive-fixture',
    resolveId(id){if(id==='pinball-responsive-fixture.tsx')return '\0pinball-responsive-fixture.tsx';if(id.startsWith('./src/'))return path.resolve(id);},
    load(id){if(id==='\0pinball-responsive-fixture.tsx')return fixture;},
  }],build:{write:false,minify:false,rollupOptions:{input:'pinball-responsive-fixture.tsx',output:{format:'iife'}}}});
  const code=bundle.output.find(item=>item.type==='chunk').code;
  const css=bundle.output.filter(item=>item.type==='asset'&&item.fileName.endsWith('.css')).map(item=>item.source).join('\n');
  await page.route(`${url}/__pinball-responsive`, route=>route.fulfill({contentType:'text/html',body:`<style>${css}html,body,#root{margin:0;width:100%;height:100%;overflow:hidden}</style><div id="root"></div>`}));
  await page.setViewportSize({width:390,height:844});
  await page.goto(`${url}/__pinball-responsive`);await page.addScriptTag({content:code});
  await page.waitForFunction(()=>window.previewApp?.sessionChecked && window.previewApp?.currentUser);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button',{name:'Jugar',exact:true}).click();
  await page.evaluate(()=>window.setPreviewScore(4_999_000));
  await page.waitForFunction(()=>document.querySelector('output')?.textContent==='4.999.000');
  await page.evaluate(()=>{window.savedSimulation=window.previewSim;window.previewApp.showNotification('Comprobación de marcador','info');});
  await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>window.previewSim===window.savedSimulation));
  assert.equal(await page.locator('output').textContent(),'4.999.000');
  await page.screenshot({path:path.join(screenshotDirectory,'pinball-responsive-millions.png')});
  assert.ok(await page.locator('output').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  const saved=page.waitForResponse(response=>response.url().endsWith('/api/game/score')&&response.request().method()==='POST');
  await page.evaluate(()=>window.win());
  const response=await saved;assert.equal(response.status(),201);
  const payload=response.request().postDataJSON();assert.equal(payload.score,5_000_000);assert.equal(payload.level_reached,4);
  const score=await api('/game/score?game=pinball',{token:admin.token,status:200});assert.equal(score.data.bestScore,5_000_000);
  await page.waitForFunction(()=>document.querySelector('output')?.textContent==='5.000.000');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('pideya-game-pinball-best-v1')),'5000000');
  assert.deepEqual(errors,[]);
});
