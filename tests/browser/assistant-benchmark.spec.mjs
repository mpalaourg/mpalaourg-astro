import {test,expect} from '@playwright/test';
import {resolve,sep} from 'node:path';
import {existsSync} from 'node:fs';

for(const lang of ['en','el'])for(const width of [320,390,1280])for(const dark of [true,false]){
  test(`assistant benchmark ${lang} ${width} dark=${dark}`,async({page,context})=>{
    const chat=[];
    await page.route('**/*',route=>{
      const {hostname,pathname}=new URL(route.request().url());
      if(pathname.startsWith('/api/chat'))chat.push(pathname);
      const file=resolve('dist','.'+pathname+(pathname.endsWith('/')?'index.html':''));
      if(hostname!=='portfolio.test'||!file.startsWith(resolve('dist')+sep)||!existsSync(file))return route.abort();
      return route.fulfill({path:file});
    });
    await page.setViewportSize({width,height:850});
    await page.goto((lang==='el'?'/el':'')+'/projects/site-assistant/');
    const article=(lang==='el'?'/el':'')+'/projects/site-assistant/evaluation/';
    await expect(page.locator('[data-chat-benchmark]')).toHaveCount(0);
    await expect(page.locator('a[href="'+article+'"]').first()).toBeVisible();
    const spacing=()=>page.locator('main > article').evaluate(el=>{
      const article=getComputedStyle(el);
      const paragraph=getComputedStyle(el.querySelector('.prose > p'));
      return [el.clientWidth,article.paddingInline,article.paddingBlock,paragraph.fontSize,
        paragraph.lineHeight,paragraph.marginBlock,paragraph.textAlign];
    });
    const projectSpacing=await spacing();
    await page.goto(article);
    expect(await spacing()).toEqual(projectSpacing);
    await expect(page.locator('#section-links a')).toHaveCount(4);
    await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
    const section=page.locator('[data-chat-benchmark]');
    const trace=page.locator('[data-trace]');
    const requests=trace.locator('[data-case]');
    await expect(requests).toHaveCount(3);
    await expect(page.locator('[data-reproduction]')).toHaveCount(0);
    const active=trace.locator('[data-case]:visible');
    const output=active.locator('[data-output]:visible');
    await expect(active).toHaveAttribute('data-case',lang+'44');
    await expect(output).toHaveAttribute('data-output','extract');
    await expect(output).toContainText('Raspberry Pi Zero');
    await expect(section.locator('[data-count] .number')).toHaveText(['39 / 40','10 / 10']);
    await expect(section.locator('[data-count] .filled')).toHaveCount(49);
    for(const [i,key] of ['referenceMatches','recall','falseAnswers','falseAbstentions'].entries()){
      await section.locator('.chooser button').nth(i).press('Enter');
      const metric=section.locator('[data-metric]:visible');
      await expect(metric).toHaveAttribute('data-metric',key);
      await expect(metric.locator('.bar')).toHaveCount(8);
      expect(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    }
    await expect(section.locator('.paired')).toContainText(lang==='el'?/κέρδισε 4 .*έχασε 2 .*κέρδισε 3 και έχασε 1/:/gained 4 .*lost 2 .*gained 3 and lost 1/);
    const choices=trace.locator('.choices button');
    for(const [i,id] of ['44','34','chat'].entries()){
      await choices.nth(i).press('Enter');
      await expect(active).toHaveAttribute('data-case',id==='chat'?id:lang+id);
      const steps=active.locator('[data-step]');
      await expect(steps).toHaveCount(id==='chat'?19:7);
      if(id==='chat'){
        await expect(output).toContainText('what is george building');
        await expect(output).toContainText('21.88 s');
        await output.locator('[data-jump="pipeline"]').click();
        await expect(output).toHaveAttribute('data-output','pipeline');
        await output.locator('[data-jump="retrieve"]').click();
        await expect(output).toHaveAttribute('data-output','retrieve');
        await active.locator('.fold').nth(1).click();
        await expect(active.locator('[data-step="answer"]')).toBeHidden();
        await expect(active.locator('[data-step="title"]')).toBeVisible();
        await active.locator('.fold').nth(1).click();
        await active.locator('input').fill('Pinecone');
        await expect(active.locator('[data-step]:visible')).toHaveCount(1);
        await active.locator('input').fill('');
        await active.locator('.bars').click();
        await expect(active.locator('.bars')).toHaveAttribute('aria-pressed','true');
      }
      for(const key of (id==='chat'?['pinecone','decision3','answer']:['bm25','lsa','fusion','rerank','extract'])){
        const stage=active.locator('[data-step="'+key+'"]');
        await stage.press('Space');
        await expect(stage).toBeFocused();
        await expect(stage).toHaveAttribute('aria-pressed','true');
        await expect(output).toHaveAttribute('data-output',key);
        if(key==='extract')await expect(output.locator('.source')).toBeVisible();
        if(key==='rerank'&&id==='34')await expect(output.locator('.rank').first()).toContainText('#3 → #1');
        if(key==='decision3')await expect(output).toContainText('$0.0003');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      }
      for(const [j,field] of ['input','output','attributes'].entries()){
        await active.locator('nav button').nth(j+1).click();
        await expect(output.locator('details:visible')).toHaveAttribute('data-field',field);
      }
      await active.locator('nav button').first().click();
    }
    await trace.locator('.expand').click();
    await expect(trace.locator('dialog')).toBeVisible();
    await active.locator('[data-step="root"]').click();
    await page.keyboard.press('Escape');
    await expect(trace.locator('dialog')).toBeHidden();
    await expect(trace.locator('.expand')).toBeFocused();
    await expect(section.locator('table')).toHaveCount(0);
    expect(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    expect(chat).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  });
}
