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
      const launcher = page.locator('.chat-launcher');
      await expect(launcher).toHaveCSS('position','fixed');
      const box = await launcher.boundingBox();
      expect(box.y + box.height).toBeCloseTo(844 - (width <= 600 ? 16 : 24));
      await expect(page.locator('.evaluation-link h3')).not.toContainText('→');
      expect(metrics.chatLoaded).toBe(false);
      if (width===390) expect(metrics.height).toBeLessThan(5000);
      if (width>=390) expect(metrics.title).toBeLessThan(750);
      for(const selector of ['a[href*="resume_"]','a[href*="linkedin.com"]','a[href*="github.com"]']) {
        await page.locator('main '+selector).first().click({trial:true,timeout:2000});
      }
      if(width<1024) await page.locator('#nav-toggle').click();
      await page.locator('#site-nav a[href$="#contact"]').click();
      await expect(page.locator('#contact')).toBeInViewport();
    });
  }
  test(prefix+'/ shared search covers projects, guides and seasons',async({page})=>{
    await page.goto(prefix+'/');
    await expect(page.locator('#projects-search,#formula-search')).toHaveCount(0);
    await expect(page.locator('#projects-grid a[href$="/evaluation/"] h3')).toBeVisible();
    await expect(page.locator('#projects-grid a[href*="/formula/"]')).toHaveCount(0);
    await expect(page.locator('.papers a')).toHaveCount(3);
    for(const [kind,query,slug] of [['projects','evaluation','evaluation'],['projects','RAG','site-assistant'],['formula','2025','2025-season'],['formula','Senna','champions'],['formula','undercut','racecraft']]){
      await page.goto(prefix+'/'+kind+'/');
      await page.locator('[data-search-category="'+kind+'"]').click();
      await page.locator('#site-search input').fill(query);
      await expect(page.locator('#site-results a[href*="/'+slug+'/"]').first()).toBeVisible();
    }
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

for (const prefix of ['', '/el']) {
  test(prefix+'/about section order, accents and chat placement', async ({page})=>{
    await page.setViewportSize({width:1280,height:800});
    await page.goto(prefix+'/about/');
    const labels = page.locator("main p[class*='tracking-[0.2em]']");
    await expect(labels).toHaveCount(4);
    expect(await labels.evaluateAll(nodes => nodes.map(n=>n.nextElementSibling.id))).toEqual([
      '', 'about-nasa-heading', 'about-race-heading', 'about-interests-heading',
    ]);
    for (const dark of [true,false]) {
      await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
      const colors=await labels.evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color));
      expect(new Set(colors).size).toBe(1);
    }
    const chat=page.locator('.chat-launcher');
    const box=await chat.boundingBox();
    expect(box.x+box.width).toBeCloseTo(1256);
    expect(box.y+box.height).toBeCloseTo(776);
    await chat.click();
    await expect(page.locator('.chat-consent-gate')).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    await page.reload();
    expect((await chat.boundingBox()).y).toBeLessThan(60);
  });
}

test('secondary widgets wait until they are near the viewport',async({page})=>{
  const requests=[];
  page.on('request',req=>{if(req.url().includes('/api/'))requests.push(req.url())});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/about/');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(requests).toEqual([]);
  await expect(page.locator('#about-nasa-heading')).toBeVisible();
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
  const project = card.locator('h3 a[href$="/site-assistant/"]');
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
  test(prefix+' experience scrolls with the page on mobile and supports direct links', async ({page})=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto(prefix+'/');
    const timeline = page.locator('#timeline-container');
    expect(await timeline.evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
    await page.locator('#open-search').click();
    await page.locator('#site-search input').fill('CERTH');
    await page.locator('#site-results a[href$="#certh"]').click();
    await expect(page.locator('#certh[open] h3')).toBeInViewport();
    await page.setViewportSize({width:1280,height:800});
    await expect(timeline).toHaveCSS('overflow-y','auto');
    await page.locator('#timeline-toggle').click();
    await expect(timeline.locator('details[open]')).toHaveCount(5);
    await expect(timeline.locator('#kaizen')).toContainText(prefix?'500.000':'500,000');
    await expect(timeline.locator('#kaizen')).toContainText(prefix?'3,5 εκατομμύρια':'3.5 million');
    for (const role of await timeline.locator('.role-list').all()) {
      expect(await role.evaluate(e=>e.parentElement.getBoundingClientRect().right-e.getBoundingClientRect().right)).toBeLessThan(2);
    }
    expect(await timeline.evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
    await page.locator('#timeline-toggle').click();
    await expect(timeline.locator('details[open]')).toHaveCount(0);
    for (const id of ['kaizen', 'ey']) {
      const company = timeline.locator('#' + id);
      const roles = company.locator('h3');
      await expect(company.locator('summary .roles')).toHaveText(await roles.first().textContent());
      await company.locator('summary').click();
      await expect(roles.nth(1)).toBeVisible();
      await company.locator('summary').click();
    }
    await expect(timeline.locator('#military summary')).toHaveCSS('border-top-style','dotted');
    await expect(timeline.locator('#military svg,#auth svg')).toHaveCount(2);
  });
  test(prefix+' Formula launcher stays in header and clear of results',async({page})=>{
    for(const width of [320,390,601,768,1024,1280,1440]){
      await page.setViewportSize({width,height:768});
      await page.goto(prefix+'/formula/compare/');
      const box = await page.locator('.chat-launcher').boundingBox();
      expect(box.y+box.height).toBeLessThanOrEqual(60);
      await page.locator('.chat-launcher').click({trial:true});
      await page.locator('#open-search').click({trial:true});
      expect(await page.locator('body > header').evaluate(e=>e.offsetHeight)).toBeLessThan(65);
    }
  });
  test(prefix+' Publications shows paper previews, scoped search and citation fallbacks',async({page})=>{
    await page.route('**/api/citations?*',route=>{
      const doi = new URL(route.request().url()).searchParams.get('doi');
      if(doi.includes('ISM52913')) return route.abort();
      return route.fulfill({json:{citationCount:12,stale:doi.startsWith('10.1145')}});
    });
    await page.goto(prefix+'/publications/');
    const papers=page.locator('main article');
    await expect(papers).toHaveCount(3);
    const citations=papers.locator('[data-citation-count]');
    await expect(citations.first()).toHaveText(prefix?'12 αναφορές':'12 citations');
    await expect(citations.nth(1)).toContainText(prefix?'αποθηκευμένη μέτρηση':'saved count');
    await expect(citations.last()).toHaveText(prefix?'Δείτε αναφορές':'View citations');
    await expect(papers.last().locator('[data-citation-wrapper]')).toHaveAttribute('href',/^https:\/\/scholar\.google\.com\//);
    await papers.first().locator('h2 a').hover();
    await expect(page.locator('#article-preview img')).toHaveAttribute('src','/publications/ism2022/share.png');
    await page.setViewportSize({width:320,height:780});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    await page.locator('[data-search-category="publications"]').click();
    await expect(page.locator('#site-search [data-kind="publications"]')).toHaveAttribute('aria-pressed','true');
    await page.locator('#site-search input').fill('Concentrated Attention');
    await expect(page.locator('#site-results a[href$="/publications/icmr2022/"]').first()).toBeVisible();
  });
  test(prefix+' project downloads use file icons without hover cards',async({page})=>{
    for(const path of ['/','/projects/']){
      await page.goto(prefix+path);
      await expect(page.locator('#projects-grid [data-preview=button][href$="/site-assistant/"], #projects-grid [data-preview=button][href$="/from-workflows-to-agents/"]')).toHaveCount(0);
      const files=page.locator('main [role=group] a:is([href$=".zip"],[href$=".pptx"],[href$=".pdf"])');
      expect(await files.count()).toBeGreaterThanOrEqual(2);
      for(const file of await files.all()){
        await expect(file.locator('svg')).toHaveCount(1);
        await expect(file).not.toHaveAttribute('data-site-icon');
        await expect(file).not.toHaveAttribute('data-preview');
      }
      await files.first().hover();
      await page.waitForTimeout(450);
      await expect(page.locator('#article-preview')).toBeHidden();
    }
  });
  test(prefix+' Projects separates the evaluation, lists the thesis first in earlier work and previews JPEG',async({page})=>{
    const base = prefix+'/projects/';
    await page.goto(base);
    const earlier = page.locator('main section h3 a');
    await expect(earlier.first()).toHaveAttribute('href',base+'thesis/');
    const evaluation = page.locator('main article > a[href="'+base+'site-assistant/evaluation/"]');
    await expect(evaluation.locator('h2')).toBeVisible();
    await expect(evaluation).toContainText('39/40');
    await page.locator('main [data-search-category="projects"]').click();
    await expect(page.locator('#site-search [data-kind="projects"]')).toHaveAttribute('aria-pressed','true');
    await page.keyboard.press('Escape');
    const jpeg = page.locator('main h3 a[href="'+base+'jpeg/"]');
    await jpeg.evaluate(link=>link.scrollIntoView({block:'center'}));
    await jpeg.hover();
    await expect(page.locator('#article-preview p')).toContainText('DCT');
    const image = page.locator('#article-preview img');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src','/projects/JPEG/share.png');
    await expect.poll(()=>image.evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
  });
  test(prefix+' Formula landing shows the offseason schedule, all seasons, guides and filtered archive',async({page})=>{
    await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
    await page.goto(prefix+'/formula/');
    const tabs = page.locator('#formula-tabs [role=tab]');
    await expect(tabs).toHaveCount(4);
    await expect(page.locator('#f1-session-tabs button').first()).toBeVisible();
    await expect(page.locator('#f1-circuit-img')).toBeVisible();
    await tabs.nth(1).click();
    await expect(page.locator('#race')).toBeHidden();
    expect(await page.locator('#seasons .formula-post:visible').evaluateAll(posts=>posts.map(p=>p.dataset.year)))
      .toEqual(['2026','2025','2024','2023','2022','2021','2020']);
    await tabs.nth(1).press('ArrowRight');
    await expect(page.locator('#guides .guide-promo:visible')).toHaveCount(5);
    await expect(page.locator('#champions .guide-promo')).toBeVisible();
    await tabs.nth(3).click();
    const articles = page.locator('#articles .formula-post:visible');
    await expect(articles).toHaveCount(12);
    await page.goBack();
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected','true');
    await page.reload();
    await expect(page.locator('#guides')).toBeVisible();
    await tabs.nth(3).click();
    await page.locator('#articles summary').click();
    await page.locator('#articles [data-value="guides"]').click();
    await expect(articles).toHaveCount(5);
    await page.reload();
    await expect(articles).toHaveCount(5);
    await page.locator('#articles [data-clear]').click();
    await expect(articles).toHaveCount(12);
    await page.goto(prefix+'/formula/#champions');
    await expect(page.locator('#champions .guide-promo')).toBeVisible();
  });
}

for (const prefix of ['', '/el']) {
  test(prefix+' thesis keeps one PDF download and cookie choices work independently',async({page})=>{
    await page.setViewportSize({width:320,height:640});
    await page.goto(prefix+'/projects/thesis/');
    const pdf = page.locator('main a[href$="/thesis.pdf"]');
    await expect(pdf).toHaveCount(1);
    await expect(pdf.locator('svg')).toHaveCount(1);
    let fail = true;
    await page.route('**/api/chat/consent',async route=>{
      const choice=route.request().postDataJSON().choice;
      if(fail) return route.fulfill({status:503});
      return route.fulfill({headers:{'Set-Cookie':'site_cookie_choice=chat-v2-'+choice+'; Path=/; Secure'},json:{choice}});
    });
    const settings = page.locator('#cookie-notice-reopen');
    const popup = page.locator('#cookie-popup');
    const metrics = popup.locator('#metrics-choice');
    const choose = async option => {
      await popup.locator('[data-cookie-choice="'+option+'"]').click();
      await expect(popup).toBeHidden();
    };
    await settings.click();
    expect(await popup.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await popup.locator('[data-cookie-choice="all"]').click();
    await expect(popup.locator('[role=status]')).not.toBeEmpty();
    await expect(metrics).not.toBeChecked();
    fail=false;
    await choose('all');
    await page.reload();
    await settings.click();
    await expect(metrics).toBeChecked();
    await metrics.uncheck();
    await popup.locator('[data-cookie-dismiss]').click();
    expect(await page.evaluate(()=>document.cookie)).toContain('site_cookie_choice=chat-v2-accepted');
    await settings.click();
    await expect(metrics).not.toBeChecked();
    await choose('all');
    await settings.click();
    await choose('accepted');
    await settings.click();
    await expect(metrics).not.toBeChecked();
    await choose('all');
    await settings.click();
    await choose('declined');
    await settings.click();
    await expect(metrics).not.toBeChecked();
    expect(await page.evaluate(()=>document.cookie)).toContain('site_cookie_choice=chat-v2-declined');
  });
}

test('metrics opt-in is separate and excludes search text',async({page})=>{
  const events=[];
  await page.route('**/api/metrics',async r=>{
    const req=r.request();
    events.push([req.headers()['x-event'],req.headers()['x-detail'],req.postData(),req.headers().referer,req.headers().origin]);
    await r.fulfill({status:204});
  });
  await page.goto('/formula/compare/');
  await page.locator('[data-swap]').click();
  expect(events).toHaveLength(0);
  await page.locator('#cookie-notice-reopen').click();
  await expect(page.locator('#cookie-popup')).toContainText('14 days');
  await expect(page.locator('#metrics-choice')).not.toBeChecked();
  await page.check('#metrics-choice');
  await page.locator('[data-cookie-dismiss]').click();
  await page.locator('[data-swap]').click();
  await page.locator('#open-search').click();
  await page.locator('#site-search input').fill('never send my private query');
  await expect.poll(()=>events.length).toBe(2);
  expect(events).toEqual([['comparison_interaction','swap',null,undefined,'https://portfolio.test'],['search_no_results','all',null,undefined,'https://portfolio.test']]);
  await page.keyboard.press('Escape');
  await page.locator('#cookie-notice-reopen').click();
  await expect(page.locator('#metrics-choice')).toBeChecked();
  await page.uncheck('#metrics-choice');
  await page.locator('[data-cookie-dismiss]').click();
  await page.locator('[data-swap]').click();
  expect(events).toHaveLength(2);
});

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
