import {test, expect} from '@playwright/test';
import {resolve, sep} from 'node:path';
import {existsSync, readFileSync} from 'node:fs';

// Exercise built pages without a server, credentials or live API calls.
test.beforeEach(async ({page}) => {
  await page.route('**/*', async route => {
    const {hostname,pathname} = new URL(route.request().url());
    if (hostname !== 'portfolio.test') return route.abort();
    const file = resolve('dist', '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(resolve('dist') + sep) || !existsSync(file)) return route.fulfill({status:404});
    return route.fulfill({path:file});
  });
});

for (const prefix of ['', '/el']) {
  for (const width of [320,390,768,1280]) {
    test(`${prefix}/ layout at ${width}`, async ({page}) => {
      await page.setViewportSize({width,height:844});
      await page.goto(prefix+'/');
      await expect(page.locator('#cookie-popup')).toBeHidden();
      await expect(page.locator('.project-card:visible')).toHaveCount(3);
      await expect(page.locator('.formula-card:visible')).toHaveCount(1);
      const metrics = await page.evaluate(()=>({
        width:document.documentElement.scrollWidth,
        height:document.body.scrollHeight,
        title:document.querySelector('.project-card h3').getBoundingClientRect().top,
        chatLoaded:!!customElements.get('site-chat'),
      }));
      console.log(prefix,width,metrics);
      expect(metrics.width).toBe(width);
      expect(metrics.chatLoaded).toBe(false);
      if (width===390) expect(metrics.height).toBeLessThan(5000);
      if (width>=390) expect(metrics.title).toBeLessThan(width>=1024?900:1200);
      for(const selector of ['a[href*="resume_"]','a[href*="linkedin.com"]','a[href*="github.com"]']) {
        await page.locator('main '+selector).first().click({trial:true,timeout:2000});
      }
      if(width<1024) await page.locator('#nav-toggle').click();
      await page.locator('#site-nav a[href$="#contact"]').click();
      await expect(page.locator('#contact')).toBeInViewport();
    });
  }
  test(prefix+'/ searches and resets',async({page})=>{
    await page.goto(prefix+'/');
    for(const [kind,query,slug] of [['projects','RAG','site-assistant'],['projects','retrieval','site-assistant'],['projects','LLM','site-assistant'],['formula','2026','2026-season'],['formula','2025','2025-season'],['formula','Max Verstappen','2025-season']]){
      await page.locator('#'+kind+'-search').fill(query);
      const result = kind === 'projects' ? '#projects-grid h3 a' : '#formula-grid a';
      await expect(page.locator(result+'[href$="/'+slug+'/"]')).toBeVisible();
    }
    await page.locator('#projects-search').fill('zzzzzz');
    await page.locator('#projects-empty button').click();
    await expect(page.locator('.project-card:visible')).toHaveCount(3);
  });
  test(prefix+'/ consent and lazy loading',async({page})=>{
    await page.goto(prefix+'/');
    await page.locator('.chat-launcher').click();
    await expect(page.locator('.chat-consent-gate')).toBeVisible();
    await page.locator('.chat-consent-gate button').click();
    await expect(page.locator('#cookie-popup')).toBeVisible();
    await page.locator('[data-cookie-dismiss]').click();
    await expect(page.locator('.chat-conversation')).toBeHidden();
    await page.goto(prefix+'/about/');
    await expect(page.locator('#cookie-popup')).toBeHidden();
    await page.locator('#cookie-notice-reopen').click();
    await expect(page.locator('#cookie-popup')).toBeVisible();
  });
  test(prefix+'/ seasons',async({page})=>{
    await page.setViewportSize({width:390,height:844});
    for(let year=2020;year<=2026;year++){
      await page.goto(prefix+'/formula/'+year+'-season/');
      const missing=await page.locator('#section-links a').evaluateAll(links=>links.filter(a=>!document.getElementById(decodeURIComponent(a.hash.slice(1)))).map(a=>a.hash));
      expect(missing).toEqual([]);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
      await expect(page.locator('.chart-data fieldset').first()).toBeVisible();
      await expect(page.locator('article nav a[rel=prev]')).toHaveCount(year===2020?0:1);
      await expect(page.locator('article nav a[rel=next]')).toHaveCount(year===2026?0:1);
    }
    const save = page.locator('.chart-actions a[download]').first();
    await expect(save.locator('svg')).toHaveCount(1);
    await save.hover();
    await page.waitForTimeout(450); // The article preview normally opens after 350 ms.
    await expect(page.locator('#article-preview')).toBeHidden();
    const [download] = await Promise.all([page.waitForEvent('download'),save.click()]);
    expect(download.suggestedFilename()).toMatch(/\.svg$/);
    await page.locator('.chart-actions button').first().click();
    await expect(page.locator('#chart-view a[download] svg')).toHaveCount(1);
    const img = page.locator('#chart-view img');
    await expect(img).toBeVisible();
    await img.evaluate(image => image.decode());
    const fits = () => page.locator('#chart-view .pan').evaluate(pan =>
      pan.scrollWidth <= pan.clientWidth && pan.scrollHeight <= pan.clientHeight);
    await expect.poll(fits).toBe(true);
    const width=(await img.boundingBox()).width;
    await page.locator('[data-in]').click();
    await expect.poll(async () => (await img.boundingBox()).width).toBeGreaterThan(width);
    await page.locator('#chart-view [data-reset]').click();
    await expect.poll(fits).toBe(true);
    await page.setViewportSize({width:844,height:390});
    await expect.poll(fits).toBe(true);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await page.goto(prefix+'/formula/compare/');
    await expect(page.locator('[data-champion]').first()).toHaveText('Antonelli');
    await page.locator('select').first().selectOption('2021');
    await expect(page.locator('[data-metric]').nth(3).locator('td').first()).toHaveText('8');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  });
}

for(const prefix of ['', '/el']) for (const width of [390,1280]) for (const theme of ['light','dark']) {
  test(`homepage fits viewport ${prefix}/ ${theme} ${width}`, async ({page})=>{
    await page.setViewportSize({width,height:width===390?844:800});
    await page.addInitScript(value=>localStorage.setItem('theme',value),theme);
    await page.goto(prefix+'/');
    await page.evaluate(()=>document.fonts.ready);
    await expect(page.locator('main')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.classList.contains('dark'))).toBe(theme==='dark');
  });
}

test('secondary widgets wait until they are near the viewport',async({page})=>{
  const requests=[];
  page.on('request',req=>{if(req.url().includes('/api/'))requests.push(req.url())});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/about/');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(requests).toEqual([]);
  await page.locator('#about-nasa-heading').scrollIntoViewIfNeeded();
  await expect.poll(()=>requests.some(url=>url.includes('/api/nasa'))).toBe(true);
});

test('article links still ask for confirmation without opening chat',async({page})=>{
  await page.goto('/formula/2026-season/');
  await page.locator('article header a[target="_blank"]').click();
  await expect(page.locator('.chat-confirm')).toBeVisible();
  await expect(page.locator('#site-chat-panel')).toBeHidden();
});

test('chat page requires consent, decline persists and settings reopen',async({page})=>{
  await page.route('**/api/chat/consent',async route=>{
    const choice=route.request().postDataJSON().choice;
    await route.fulfill({status:200,headers:{'Set-Cookie':'site_cookie_choice=chat-v2-'+choice+'; Path=/; Secure'},json:{choice}});
  });
  await page.goto('/chat/');
  await page.locator('.chat-consent-gate button').click();
  await page.locator('[data-cookie-choice=declined]').click();
  await expect(page.locator('#cookie-popup')).toBeHidden();
  await page.reload();
  await expect(page.locator('.chat-consent-gate')).toBeVisible();
  await page.locator('#cookie-notice-reopen').click();
  await page.locator('[data-cookie-choice=accepted]').click();
  await expect(page.locator('.chat-consent-gate')).toBeHidden();
  await expect(page.locator('.chat-conversation')).toBeVisible();
});

test('chart comparison and navigation fit each breakpoint',async({page})=>{
  await page.goto('/el/formula/2026-season/');
  for (const width of [320,390,768,1024,1280]) {
    await page.setViewportSize({width,height:800});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    expect(await page.locator('body > header').evaluate(e=>e.offsetHeight)).toBeLessThan(85);
  }
  const graph=page.locator('.chart-data').filter({has:page.locator('fieldset')}).first();
  await graph.evaluate(e=>e.open=true);
  await graph.locator('input').nth(2).check();
  await expect(graph.locator('polyline')).toHaveCount(3);
  await expect(graph.locator('input').nth(3)).toBeDisabled();
  await expect(graph.locator('tbody tr')).toHaveCount(23);
});

for (const prefix of ['', '/el']) {
  test(prefix + '/ comparison uses guide spacing, inset arrows and season-specific teams', async ({page}) => {
    const geometry = () => page.evaluate(() => {
      const article = document.querySelector('main > article');
      const heading = article.querySelector('h1');
      return [article.offsetWidth, heading.getBoundingClientRect().left, getComputedStyle(article.querySelector('p')).lineHeight];
    });
    await page.goto(prefix+'/formula/points/');
    const guide = await geometry();
    await page.goto(prefix+'/formula/compare/');
    expect(await geometry()).toEqual(guide);
    const season = page.locator('select').first();
    await season.selectOption('2024');
    const hamilton = page.locator('[data-podiums] tr').filter({ hasText: 'Hamilton' });
    await expect(hamilton.locator('small')).toHaveText(['Mercedes','Ferrari']);
    expect(await hamilton.locator('td').evaluateAll(cells => cells.map(c=>c.style.getPropertyValue('--team')))).toEqual(['#00AFA0','#E10600']);
    await season.selectOption('2025');
    await expect(page.locator('[data-season]').last()).toHaveValue('2024');
    await season.selectOption('2023');
    for (const width of [320,390,768,1024,1280]) {
      await page.setViewportSize({width,height:800});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      // Read both rectangles in the same frame while the sticky contents menu moves.
      await expect.poll(() => page.locator('.select-wrap:visible').evaluateAll(wrappers => wrappers.every(wrapper => {
        const box = wrapper.querySelector('select').getBoundingClientRect();
        const arrow = wrapper.querySelector('svg').getBoundingClientRect();
        return box.right - arrow.right > 10 && Math.abs(box.y + box.height/2 - arrow.y - arrow.height/2) < 1;
      }))).toBe(true);
    }
  });

  test(prefix + '/ previews follow the selected season, archive and comparison', async ({page})=>{
    const preview = page.locator('#article-preview');
    await page.goto(prefix+'/formula/2025-season/');
    const compare = page.locator('article nav a[href*="/compare/"]');
    await compare.hover();
    await expect(preview.locator('img')).toHaveAttribute('src',prefix+'/formula/compare/share.png');
    await compare.click();
    await page.locator('select').first().selectOption('2021');
    const link = page.locator('a[data-review]').first();
    await link.hover();
    await expect(preview).toBeVisible();
    await expect(preview.locator('img')).toHaveAttribute('src',prefix+'/formula/2021-season/share.png');
    await link.click();
    await page.locator('article nav a[href*="champions/"]').hover();
    await expect(preview.locator('img')).toHaveAttribute('src',prefix+'/formula/champions/share.png');
  });
}

test('teammates retain the season chart colours and line styles when selections change',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/formula/2026-season/');
  const graph=page.locator('.chart-data').filter({has:page.locator('fieldset')}).first();
  const lines=()=>graph.locator('polyline').evaluateAll(items=>items.map(line=>[line.getAttribute('stroke'),line.getAttribute('stroke-dasharray')]));
  await graph.getByLabel('Russell').check();
  expect(await lines()).toEqual([['#00AFA0','none'],['#2456C7','none'],['#00AFA0','7 4']]);
  await graph.getByLabel('Antonelli').uncheck();
  expect(await lines()).toEqual([['#2456C7','none'],['#00AFA0','7 4']]);
});

test('Greek article contents follow the visible heading',async({page})=>{
  await page.goto('/el/formula/2025-season/');
  const section = page.locator('#section-links a').nth(2);
  await section.click();
  await expect(section).toHaveAttribute('aria-current','location');
});

test('home project links share previews and external confirmation', async ({page})=>{
  await page.goto('/');
  const card = page.locator('.project-card').first();
  const project = card.locator('[data-preview=button][href$="/site-assistant/"]');
  await project.hover();
  await expect(page.locator('#article-preview img')).toHaveAttribute('src','/projects/site-assistant/share.png');
  await card.locator('a[href^="https://github.com"]').click();
  await expect(page.locator('.chat-confirm')).toBeVisible();
  await expect(page.locator('.chat-confirm-url')).toContainText('github.com/mpalaourg/');
  await expect(page.locator('#site-chat-panel')).toBeHidden();
});

for (const lang of ['en', 'el']) {
  const base = lang === 'en' ? '/' : '/el/';
  const index = '/search/'+lang+'.json';
  test('search destinations exist in '+lang, () => {
    const items = JSON.parse(readFileSync('dist'+index, 'utf8'));
    for (const {href} of items) {
      const [path,id] = href.split('#');
      const file = 'dist'+path+(path.endsWith('/')?'index.html':'');
      expect(existsSync(file),href).toBe(true);
      if (id) expect(readFileSync(file,'utf8').includes('id="'+id+'"'),href).toBe(true);
    }
  });

  test('search filters, shortcuts and navigation in '+lang, async ({page}) => {
    let requests = 0;
    page.on('request', req => { if (req.url().endsWith(index)) requests++; });
    await page.goto(base);
    const trigger = page.locator('#open-search');
    const dialog = page.locator('#site-search');
    const input = dialog.locator('input');
    const links = dialog.locator('#site-results a');
    expect(requests).toBe(0);
    await trigger.click();
    await expect(input).toBeFocused();
    await expect(links).toHaveCount(6);
    await expect(dialog.locator('[data-kind] svg')).toHaveCount(6);
    for(const type of ['projects','publications','formula','files','pages']) {
      const filter = dialog.locator('[data-kind="'+type+'"]');
      await filter.click();
      await expect(filter).toHaveAttribute('aria-pressed','true');
      const path = await filter.locator('path').getAttribute('d');
      expect(await dialog.locator('#site-results > *').evaluateAll((rows,d)=>rows.length>0 && rows.every(row=>row.querySelector('path').getAttribute('d')===d),path)).toBe(true);
    }
    await input.fill(lang==='en'?'resume':'βιογραφικο');
    await expect(links).toHaveCount(0);
    await dialog.locator('#site-results button').click();
    await expect(links.first()).toHaveAttribute('href',lang==='en'?'/media/files/resume_en.pdf':'/el/media/files/resume_gr.pdf');
    await dialog.locator('.clear').click();
    await expect(links).toHaveCount(6);
    await input.fill('F1 2025');
    await expect(links.first()).toHaveAttribute('href',base+'formula/2025-season/');
    await input.press('Escape');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(input).toHaveValue('');
    expect(requests).toBe(1);
    await input.fill('Verstappen 2021');
    await input.press('ArrowDown');
    await expect(links.first()).toBeFocused();
    await expect(links.first()).toHaveAttribute('href',base+'formula/2021-season/');
    await page.keyboard.press('ArrowDown');
    await expect(links.nth(1)).toBeFocused();
    await expect(links.nth(1)).toHaveAttribute('href',base+'formula/champions/#season-2021');
    await page.keyboard.press('Enter');
    await expect(page.locator('#season-2021')).toBeInViewport();
  });
}

test('article search fits beside the menus and chat',async ({page})=>{
  for (const width of [320,390,768,1024,1280]) {
    await page.setViewportSize({width,height:740});
    await page.goto('/el/formula/2026-season/');
    await page.evaluate(()=>document.fonts.ready);
    expect((await page.locator('body > header').boundingBox()).height).toBeLessThan(65);
    await page.locator('#open-search').click();
    const modal = page.locator('#site-search');
    await expect(modal.locator('#site-results a')).toHaveCount(6);
    expect(await modal.evaluate(dialog=>[dialog,...dialog.querySelectorAll('button,#site-results')].every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true);
    await page.mouse.click(2,2);
    await expect(modal).toBeHidden();
  }
});

test('podium rows and chart controls stay aligned',async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('theme','dark'));
  await page.goto('/formula/2026-season/');
  const figure = page.locator('figure:has(img[src$="podium_finishes.svg"])');
  await expect(figure.locator('.chart-actions button svg')).toHaveCount(1);
  for(const width of [320,900]) {
    await page.setViewportSize({width,height:760});
    await figure.locator('details').evaluate(d=>d.open=true);
    const table = figure.locator('table');
    expect(await table.evaluate(t=>[...t.rows].every(row=>{
      const [name,total] = row.cells;
      return total.offsetWidth < 70 &&
        getComputedStyle(name).backgroundColor === getComputedStyle(row).backgroundColor;
    }))).toBe(true);
    await expect.poll(() => figure.locator('.chart-actions > *').evaluateAll(nodes=>{
      const [expand,save] = nodes.map(n=>n.getBoundingClientRect());
      return expand.y === save.y && expand.height === save.height;
    })).toBe(true);
  }
});

for (const prefix of ['', '/el']) {
  test(prefix+'/ homepage season search stays compact until expanded', async ({page})=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto(prefix+'/');
    const search = page.locator('#formula-search');
    const rows = page.locator('.formula-card:visible');
    const toggle = page.locator('#formula-results button');
    await search.fill('2');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toHaveAttribute('href',prefix+'/formula/2026-season/');
    await expect(rows.first().locator('.season-photo span')).toHaveCSS('color','rgb(255, 255, 255)');
    await expect(rows.first().locator('p')).toBeHidden();
    expect((await page.locator('#formula-grid').boundingBox()).height).toBeLessThan(360);
    await toggle.click();
    await expect(rows).toHaveCount(7);
    await toggle.click();
    await expect(rows).toHaveCount(3);
    await toggle.click();
    await search.fill('2025');
    await expect(toggle).toBeHidden();
    await expect(rows).toHaveCount(1);
    await search.fill('');
    await expect(rows.locator('p')).toBeVisible();
    await page.locator('.formula-tag[data-tag="max-verstappen"]').click();
    await expect(rows).toHaveCount(3);
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await search.fill('zzzzzz');
    await page.locator('#formula-empty button').click();
    await expect(rows).toHaveCount(1);
    await expect(page.locator('#formula-results')).toBeHidden();
  });
}

for (const prefix of ['', '/el']) {
  test(prefix+'/ compact project results and resource buttons', async ({page})=>{
    await page.setViewportSize({width:320,height:844});
    await page.goto(prefix+'/');
    await page.evaluate(()=>document.fonts.ready);
    const search = page.locator('#projects-search');
    const cards = page.locator('.project-card:visible');
    const toggle = page.locator('#projects-results button');
    expect(await cards.evaluateAll(items=>items.every(card=>{
      const links = [...card.querySelectorAll('.project-actions a')];
      return new Set(links.map(a=>a.offsetTop)).size <= 2 && links.every(a=>a.offsetHeight>=40);
    }))).toBe(true);
    const earlier = page.locator('#projects-grid .earlier-label');
    await expect(earlier).toBeHidden();
    await search.fill('a');
    await expect(earlier).toBeHidden();
    await expect(cards).toHaveCount(3);
    await expect(cards.locator('.project-icon:visible')).toHaveCount(3);
    await expect(cards.locator('.project-actions:visible')).toHaveCount(0);
    await expect(toggle).toContainText('5');
    await toggle.click();
    await expect(cards).toHaveCount(8);
    await expect(earlier).toBeVisible();
    await expect(earlier).toHaveText(prefix ? 'Παλαιότερα έργα' : 'Earlier work');
    await toggle.click();
    await expect(cards).toHaveCount(3);
    await toggle.click();
    await page.locator('.project-tag[data-tag=MATLAB]').click();
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await page.locator('.project-tag[data-tag=MATLAB]').click();
    await expect(cards).toHaveCount(3);
    await search.fill('');
    await expect(cards.locator('.project-actions:visible')).toHaveCount(3);
    await expect(page.locator('#projects-results')).toBeHidden();
    if (!prefix) {
      await search.fill('de');
      await expect(earlier).toBeVisible();
      await expect(page.locator('#projects-grid .earlier-label ~ .project-card:visible')).toHaveCount(2);
    }
    await search.fill('jpeg');
    await expect(earlier).toBeHidden();
    await expect(cards).toHaveCount(1);
    await cards.first().click({position:{x:12,y:24}});
    await expect(page).toHaveURL(prefix+'/projects/jpeg/');
  });
}

test('internal links and hover previews show the site logo edge to edge', async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('theme','dark'));
  await page.goto('/');
  const compare = page.locator('nav a[href="/formula/compare/"]').first();
  await compare.hover();
  const host = page.locator('#article-preview span');
  await expect(host).toBeVisible();
  for (const element of [compare,host]) {
    const icon = await element.evaluate(node=>{
      const style = getComputedStyle(node,'::before');
      return [style.backgroundImage,style.backgroundSize,style.backgroundColor];
    });
    expect(icon).toEqual(['url("https://portfolio.test/favicon.png")','100% auto','rgba(0, 0, 0, 0)']);
  }
  await page.locator('.project-card a[href^="https://github.com"]').first().hover();
  await expect(host).toHaveText('github.com');
  await expect(page.locator('#article-preview')).not.toHaveAttribute('data-site-icon');
});

for(const base of ['/','/el/']){
  test(base+' championship archive search groups by decade',async({page})=>{
    await page.goto(base);
    await page.locator('#open-search').click();
    const modal=page.locator('#site-search');
    const archive=modal.locator('a[href*="/formula/champions/"]');
    await modal.locator('[data-kind=formula]').click();
    const groups=modal.locator('.archive-result');
    await expect(groups).toHaveCount(8);
    await expect(archive).toHaveCount(16);
    await modal.locator('input').fill('Red Bull');
    await expect(groups).toHaveCount(2);
    await expect(archive).toHaveCount(4);
    await expect(archive.nth(0)).toHaveAttribute('href',base+'formula/champions/');
    await expect(archive.nth(0)).toContainText('2021–2024');
    await expect(archive.nth(1)).toHaveAttribute('href',base+'formula/champions/constructors/2020/');
    await expect(archive.nth(1)).toContainText('2022–2023');
    await expect(archive.nth(2)).toContainText('2010–2013');
    await expect(archive.nth(3)).toContainText('2010–2013');
    await archive.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(archive.nth(1)).toBeFocused();
    await modal.locator('input').fill('Fangio');
    await expect(archive).toHaveCount(1);
    await expect(archive).toHaveAttribute('href',base+'formula/champions/drivers/1950/');
    await modal.locator('[data-kind=all]').click();
    await modal.locator('input').fill('Hamilton');
    await expect(archive).toHaveCount(3);
    await modal.locator('input').fill('Ferrari 2007');
    await expect(groups).toHaveCount(1);
    await expect(archive).toHaveCount(2);
    await expect(archive.first()).toHaveAttribute('href',base+'formula/champions/drivers/2000/#season-2007');
    await expect(archive.last()).toHaveAttribute('href',base+'formula/champions/constructors/2000/#season-2007');
    await modal.locator('input').fill((base==='/'?'drivers':'οδηγοί')+' Ferrari 2007');
    await expect(archive).toHaveAttribute('href',base+'formula/champions/drivers/2000/#season-2007');
    await modal.locator('input').fill('Fangio 1950');
    await expect(archive).toHaveCount(0);
    await modal.locator('input').fill('McLaren 2024');
    await expect(archive).toHaveAttribute('href',base+'formula/champions/constructors/2020/#season-2024');
    await archive.click();
    await expect(page.locator('#season-2024')).toBeInViewport();
  });
  test(base+' shareable interactive comparison',async({page,context})=>{
    await context.grantPermissions(['clipboard-write','clipboard-read']);
    await page.goto(base+'formula/compare/?a=2021&b=2025');
    await expect(page.locator('[data-plot] polyline')).toHaveCount(2);
    await expect(page.locator('[data-readout]')).toContainText('Abu Dhabi');
    const cursor=page.locator('[data-cursor]');
    const plot=page.locator('[data-plot]');
    await cursor.fill('0');
    await expect(plot.locator('circle[visibility=visible]')).toHaveCount(0);
    await cursor.fill('54');
    await expect(page.locator('[data-readout] strong')).toHaveText(['2021 · R11 Hungary','2025 · R12 Great Britain']);
    expect(await plot.evaluate(svg=>{
      const guide=svg.querySelector('line[stroke-dasharray]');
      return [...svg.querySelectorAll('circle')].every((dot,i)=>{
        const x=dot.cx.baseVal.value, y=dot.cy.baseVal.value;
        const points=[...svg.querySelectorAll('polyline')[i].points];
        return x===guide.x1.baseVal.value && points.some((p,k)=>k>0 && points[k-1].x<=x &&
          x<=p.x && points[k-1].y===y && p.y===y);
      });
    })).toBe(true);
    await page.locator('[data-close-fight] summary').click();
    await expect(page.locator('[data-fight]')).toContainText('15 / 22');
    await page.locator('[data-axis=round]').click();
    await page.locator('[data-cursor]').fill('21');
    await expect(page.locator('[data-readout]')).toContainText('Saudi Arabia');
    await page.locator('[data-view=drivers]').click();
    await page.locator('[data-person]').first().selectOption('Hamilton');
    await page.locator('[data-person]').last().selectOption('Verstappen');
    for (const key of ['wins','points','top10','dnfs','fastest','podiums']){
      await page.locator('[data-stat='+key+']').click();
      await expect(page.locator('[data-podiums] tr').first()).toBeVisible();
    }
    await page.locator('[data-rate=race]').click();
    await expect(page.locator('[data-podiums] tr').first()).toContainText('%');
    await page.locator('[data-copy]').click();
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(page.url());
    await page.reload();
    await expect(page.locator('[data-person]').first()).toHaveValue('Hamilton');
    await page.locator('#site-nav a[hreflang]').click();
    await expect(page.locator('[data-person]').last()).toHaveValue('Verstappen');
    await expect(page.locator('[data-rate=race]')).toHaveAttribute('aria-pressed','true');
    await page.locator('[data-swap]').click();
    await expect(page.locator('[data-person]').first()).toHaveValue('Verstappen');
    await page.locator('[data-view=constructors]').click();
    await page.locator('[data-season]').first().selectOption('2024');
    await page.locator('[data-person]').first().selectOption('Ferrari');
    await expect(page.locator('[data-splits]')).toContainText('Bearman · 6');
    await expect(page.locator('[data-ranks]')).toContainText('McLaren');
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:800});
      for(const mode of ['overview','drivers','constructors']) {
        await page.locator('[data-view='+mode+']').click();
        await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      }
    }
  });
}
